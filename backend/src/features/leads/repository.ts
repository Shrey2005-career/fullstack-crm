import type { Pool } from "pg";

export const stages = ["new", "qualified", "proposal", "won", "lost"] as const;
export type Stage = (typeof stages)[number];
export type LeadFields = { title: string; customerId: string; stage: Stage };

const columns = `l.id, l.title, l.customer_id AS "customerId", c.name AS "customerName",
  l.stage, l.created_at AS "createdAt", l.updated_at AS "updatedAt"`;
const customerJoin = "JOIN public.customers c ON c.owner_id = l.owner_id AND c.id = l.customer_id";

export async function listLeads(pool: Pool, owner: string, stage: Stage | undefined,
  customerId: string | undefined, limit: number, offset: number) {
  const filters = `l.owner_id = $1 AND ($2::text IS NULL OR l.stage = $2)
    AND ($3::uuid IS NULL OR l.customer_id = $3)`;
  const { rows } = await pool.query(
    `SELECT page.*, counts.total
     FROM (SELECT COUNT(*) AS total FROM public.leads l WHERE ${filters}) counts
     LEFT JOIN (
       SELECT ${columns} FROM public.leads l ${customerJoin}
       WHERE ${filters} ORDER BY l.created_at DESC, l.id DESC LIMIT $4 OFFSET $5
     ) page ON true ORDER BY page."createdAt" DESC, page.id DESC`,
    [owner, stage, customerId, limit, offset]
  );
  return { items: rows.filter(row => row.id !== null).map(({ total, ...lead }) => lead), total: Number(rows[0].total) };
}

export async function getLead(pool: Pool, owner: string, id: string) {
  const { rows } = await pool.query(
    `SELECT ${columns} FROM public.leads l ${customerJoin} WHERE l.owner_id = $1 AND l.id = $2`,
    [owner, id]
  );
  return rows[0];
}

export async function createLead(pool: Pool, owner: string, title: string, customerId: string) {
  const { rows } = await pool.query(
    `WITH created AS (
       INSERT INTO public.leads (owner_id, title, customer_id) VALUES ($1, $2, $3) RETURNING *
     ) SELECT ${columns} FROM created l ${customerJoin}`,
    [owner, title, customerId]
  );
  return rows[0];
}

export async function updateLead(pool: Pool, owner: string, id: string, fields: Partial<LeadFields>) {
  const { rows } = await pool.query(
    `WITH updated AS (
       UPDATE public.leads SET title = COALESCE($3, title), customer_id = COALESCE($4, customer_id),
         stage = COALESCE($5, stage), updated_at = statement_timestamp()
       WHERE owner_id = $1 AND id = $2 RETURNING *
     ) SELECT ${columns} FROM updated l ${customerJoin}`,
    [owner, id, fields.title, fields.customerId, fields.stage]
  );
  return rows[0];
}

export async function deleteLead(pool: Pool, owner: string, id: string) {
  const { rowCount } = await pool.query("DELETE FROM public.leads WHERE owner_id = $1 AND id = $2", [owner, id]);
  return rowCount === 1;
}
