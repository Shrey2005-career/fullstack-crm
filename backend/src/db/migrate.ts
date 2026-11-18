import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { pool } from "./pool.ts";

const directory = new URL("../../migrations/", import.meta.url);

async function migrate() {
  const names = (await readdir(directory)).filter(name => name.endsWith(".sql")).sort();
  const files = await Promise.all(names.map(async name => {
    const sql = (await readFile(new URL(name, directory), "utf8")).replace(/\r\n/g, "\n");
    const checksum = createHash("sha256").update(sql).digest("hex");
    return { name, sql, checksum };
  }));

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL search_path = pg_catalog");
    await client.query("SELECT pg_advisory_xact_lock(162907, 1)");
    await client.query(`
      CREATE TABLE IF NOT EXISTS public.schema_migrations (
        filename text PRIMARY KEY,
        checksum text NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    const { rows } = await client.query<{ filename: string; checksum: string }>(
      'SELECT filename, checksum FROM public.schema_migrations ORDER BY filename COLLATE "C"'
    );
    for (const [index, row] of rows.entries()) {
      if (files[index]?.name !== row.filename || files[index].checksum !== row.checksum) {
        throw new Error("Applied migration history differs from the SQL files.");
      }
    }

    const pending = files.slice(rows.length);
    for (const file of pending) {
      await client.query(file.sql);
      await client.query(
        "INSERT INTO public.schema_migrations (filename, checksum) VALUES ($1, $2)",
        [file.name, file.checksum]
      );
    }
    await client.query("COMMIT");
    console.log(pending.length ? `Applied: ${pending.map(file => file.name).join(", ")}` : "Database is up to date.");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

try {
  await migrate();
} catch (error) {
  // Driver messages can contain connection details. Only emit a safe diagnostic.
  if (error instanceof Error && error.message === "Applied migration history differs from the SQL files.") {
    console.error(error.message);
  } else {
    const code = error instanceof Error && "code" in error ? String(error.code) : "";
    console.error("Migration failed.", /^[A-Z0-9]{5}$/.test(code) ? `Code ${code}.` : "Check database access and migration files.");
  }
  process.exitCode = 1;
} finally {
  await pool.end();
}
