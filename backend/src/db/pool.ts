import pg from "pg";

const connectionString = process.env.DATABASE_URL;
if (!connectionString?.trim()) {
  throw new Error("Set DATABASE_URL before connecting to PostgreSQL.");
}

export const pool = new pg.Pool({
  connectionString,
  connectionTimeoutMillis: 5000,
});
