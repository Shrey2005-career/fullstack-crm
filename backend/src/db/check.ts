import { pool } from "./pool.ts";

try {
  await pool.query("SELECT 1");
  console.log("PostgreSQL connection succeeded");
} catch {
  // URL parsing errors can include the original connection string.
  console.error("PostgreSQL connection failed. Check DATABASE_URL and database availability.");
  process.exitCode = 1;
} finally {
  await pool.end();
}
