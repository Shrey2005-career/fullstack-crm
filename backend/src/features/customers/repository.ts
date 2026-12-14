import type { Pool } from "pg";

export type CustomerFields = {
  name: string;
  company: string | null;
  email: string | null;
  phone: string | null;
};

const columns = 'id, name, company, email, phone, created_at AS "createdAt", updated_at AS "updatedAt"';

export async function listCustomers(pool: Pool, owner: string, search: string, limit: number, offset: number) {
  // Keep the count and page in one snapshot, including when the requested page is empty.
  const { rows } = await pool.query(
    `WITH matches AS (
       SELECT ${columns} FROM public.customers
       WHERE owner_id = $1 AND ($2 = '' OR strpos(lower(name), lower($2)) > 0
         OR strpos(lower(company), lower($2)) > 0 OR strpos(lower(email), lower($2)) > 0)
     ), page AS (
       SELECT * FROM matches ORDER BY "createdAt" DESC, id DESC LIMIT $3 OFFSET $4
     )
     SELECT page.*, counts.total FROM (SELECT count(*) AS total FROM matches) counts
     LEFT JOIN page ON true ORDER BY page."createdAt" DESC, page.id DESC`,
    [owner, search, limit, offset]
  );
  return { items: rows.filter(row => row.id !== null).map(({ total, ...customer }) => customer), total: Number(rows[0].total) };
}

export async function createCustomer(pool: Pool, owner: string, fields: Partial<CustomerFields>) {
  const result = await pool.query(
    `INSERT INTO public.customers (owner_id, name, company, email, phone) VALUES ($1,$2,$3,$4,$5) RETURNING ${columns}`,
    [owner, fields.name, fields.company, fields.email, fields.phone]
  );
  return result.rows[0];
}

export async function getCustomer(pool: Pool, owner: string, id: string) {
  const result = await pool.query(`SELECT ${columns} FROM public.customers WHERE owner_id = $1 AND id = $2`, [owner, id]);
  return result.rows[0];
}

export async function updateCustomer(pool: Pool, owner: string, id: string, fields: Partial<CustomerFields>) {
  // Identifiers come only from this fixed column list. Bind even explicitly null values.
  const keys = (["name", "company", "email", "phone"] as const).filter(key => Object.hasOwn(fields, key));
  const assignments = keys.map((key, index) => `${key} = $${index + 3}`);
  const result = await pool.query(
    `UPDATE public.customers SET ${assignments.join(", ")}, updated_at = now() WHERE owner_id = $1 AND id = $2 RETURNING ${columns}`,
    [owner, id, ...keys.map(key => fields[key])]
  );
  return result.rows[0];
}

export async function deleteCustomer(pool: Pool, owner: string, id: string) {
  const result = await pool.query("DELETE FROM public.customers WHERE owner_id = $1 AND id = $2", [owner, id]);
  return result.rowCount === 1;
}
