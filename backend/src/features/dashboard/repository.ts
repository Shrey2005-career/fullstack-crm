import type { Pool } from "pg";

export async function getDashboard(pool: Pool, ownerId: string) {
  const { rows } = await pool.query(
    `SELECT (SELECT count(*) FROM public.customers WHERE owner_id = $1) AS "customerCount",
            count(*) AS "totalLeadCount",
            count(*) FILTER (WHERE stage IN ('new', 'qualified', 'proposal')) AS "openLeadCount",
            json_build_object(
              'new',       count(*) FILTER (WHERE stage = 'new'),
              'qualified', count(*) FILTER (WHERE stage = 'qualified'),
              'proposal',  count(*) FILTER (WHERE stage = 'proposal'),
              'won',       count(*) FILTER (WHERE stage = 'won'),
              'lost',      count(*) FILTER (WHERE stage = 'lost')
            ) AS "countsByStage"
       FROM public.leads WHERE owner_id = $1`,
    [ownerId]
  );
  const { customerCount, totalLeadCount, openLeadCount, countsByStage } = rows[0];
  return {
    customerCount: Number(customerCount),
    totalLeadCount: Number(totalLeadCount),
    openLeadCount: Number(openLeadCount),
    countsByStage,
  };
}
