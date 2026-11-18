import { createHash, randomBytes } from "node:crypto";
import type { Pool, PoolClient } from "pg";

export interface Profile {
  id: string;
  email: string;
}

export const sessionLifetimeMs = 7 * 24 * 60 * 60 * 1000;

export function digest(token: string) {
  return createHash("sha256").update(token).digest();
}

async function issueSession(client: PoolClient, userId: string, previous?: string) {
  const token = randomBytes(32).toString("base64url");
  await client.query("DELETE FROM public.sessions WHERE expires_at <= now()");
  if (previous) {
    await client.query("DELETE FROM public.sessions WHERE token_digest = $1", [digest(previous)]);
  }
  await client.query(
    "INSERT INTO public.sessions (token_digest, user_id, expires_at) VALUES ($1, $2, now() + $3 * interval '1 millisecond')",
    [digest(token), userId, sessionLifetimeMs]
  );
  return token;
}

export async function establishSession(pool: Pool, account: Profile | { email: string; hash: string }, previous?: string) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    let profile: Profile;
    if ("hash" in account) {
      const result = await client.query<Profile>(
        "INSERT INTO public.users (email, password_hash) VALUES ($1, $2) ON CONFLICT (email) DO NOTHING RETURNING id, email",
        [account.email, account.hash]
      );
      if (!result.rowCount) {
        await client.query("ROLLBACK");
        return null;
      }
      profile = result.rows[0];
    } else {
      profile = account;
    }
    const token = await issueSession(client, profile.id, previous);
    await client.query("COMMIT");
    return { profile, token };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function findAccount(pool: Pool, email: string) {
  const result = await pool.query<Profile & { password_hash: string }>(
    "SELECT id, email, password_hash FROM public.users WHERE email = $1", [email]
  );
  return result.rows[0];
}

export async function sessionProfile(pool: Pool, token: string) {
  const result = await pool.query<Profile>(
    `SELECT u.id, u.email FROM public.sessions s JOIN public.users u ON u.id = s.user_id
     WHERE s.token_digest = $1 AND s.expires_at > now()`, [digest(token)]
  );
  return result.rows[0];
}

export async function revokeSession(pool: Pool, token: string) {
  await pool.query("DELETE FROM public.sessions WHERE token_digest = $1", [digest(token)]);
}
