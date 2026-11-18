import { pool } from "./pool.ts";

try {
  await pool.query("SELECT 1");
  console.log("PostgreSQL connection succeeded");
} finally {
  await pool.end();
}
