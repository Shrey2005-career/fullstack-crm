import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID, createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { after, before, test } from "node:test";
import pg from "pg";
import * as argon2 from "argon2";
import { createApp } from "../../src/app.ts";

const connectionString = process.env.TEST_DATABASE_URL;
function dedicatedTestUrl(value) {
  try {
    const url = new URL(value);
    return ["postgresql:", "postgres:"].includes(url.protocol) &&
      url.pathname === "/crm_test" && !url.search && !url.hash;
  } catch { return false; }
}
if (!dedicatedTestUrl(connectionString)) {
  throw new Error("Set TEST_DATABASE_URL to a dedicated crm_test database URL without query parameters.");
}
const pool = new pg.Pool({ connectionString, connectionTimeoutMillis: 5000 });
const origin = "https://crm.example.test";
const password = " correct horse battery staple ";
const accounts = [];
const servers = [];
let app;
let migrationsReady = false;

function account() {
  const email = `auth-${randomUUID()}@example.test`;
  accounts.push(email);
  return email;
}

async function listen(mode = "development", trustedProxies = "") {
  const expressApp = await createApp(pool, mode, origin, trustedProxies);
  const server = expressApp.listen(0, "127.0.0.1");
  await once(server, "listening");
  servers.push(server);
  return `http://127.0.0.1:${server.address().port}/api/v1`;
}

function request(path, { base = app, body, cookie, source = origin, headers = {} } = {}) {
  const method = path === "/auth/me" || path === "/demo/customers" ? "GET" : "POST";
  return fetch(base + path, {
    method,
    headers: { ...(source && { Origin: source }), ...(cookie && { Cookie: cookie }),
      ...(body && { "Content-Type": "application/json" }), ...headers },
    body: body && JSON.stringify(body)
  });
}
function session(response) {
  return response.headers.get("set-cookie")?.split(";", 1)[0];
}
function register(email, base = app) {
  return request("/auth/register", { base, body: { email, password } });
}
before(async () => {
  const db = await pool.query("SELECT current_database() AS name");
  assert.equal(db.rows[0].name, "crm_test");
  execFileSync(process.execPath, ["src/db/migrate.ts"], {
    cwd: new URL("../../", import.meta.url), env: { ...process.env, DATABASE_URL: connectionString }
  });
  migrationsReady = true;
  app = await listen();
});
after(async () => {
  try {
    await Promise.all(servers.map(server => new Promise(resolve => server.close(resolve))));
    if (migrationsReady) await pool.query("DELETE FROM public.users WHERE email = ANY($1::text[])", [accounts]);
  } finally { await pool.end(); }
});

test("registration hashes the password, stores only the token digest, and restores the profile across app instances", async () => {
  const email = account();
  const res = await register("  " + email.toUpperCase() + "  ");
  assert.equal(res.status, 201);
  const profile = await res.json();
  assert.match(profile.id, /^[a-f0-9-]{36}$/);
  assert.deepEqual(profile, { id: profile.id, email });
  const cookie = session(res);
  assert.ok(cookie);
  for (const flag of ["HttpOnly", "SameSite=Lax", "Path=/", "Max-Age=604800"]) {
    assert.ok(res.headers.get("set-cookie").includes(flag));
  }
  const result = await pool.query(
    `SELECT u.password_hash, s.token_digest, s.expires_at - s.created_at = interval '7 days' AS fixed
     FROM public.users u JOIN public.sessions s ON s.user_id = u.id WHERE u.id = $1`, [profile.id]
  );
  const row = result.rows[0];
  assert.ok(row.password_hash.startsWith("$argon2id$"));
  assert.ok(await argon2.verify(row.password_hash, password));
  assert.ok(row.token_digest.equals(createHash("sha256").update(cookie.split("=")[1]).digest()));
  assert.ok(row.fixed);
  const me = await request("/auth/me", { cookie, base: await listen() });
  assert.equal(me.status, 200);
  assert.equal(me.headers.get("cache-control"), "no-store");
  assert.deepEqual(await me.json(), profile);
});

test("concurrent canonical duplicates create one user and one session", async () => {
  const email = account();
  const results = await Promise.all([register(email), register(email.toUpperCase())]);
  assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
  const conflict = results.find(r => r.status === 409);
  assert.equal((await conflict.json()).error.code, "EMAIL_IN_USE");
  assert.equal(session(conflict), undefined);
  const sessions = await pool.query("SELECT s.user_id FROM public.sessions s JOIN public.users u ON s.user_id = u.id WHERE u.email = $1", [email]);
  assert.equal(sessions.rowCount, 1);
});

test("login rotates the presented session and logout invalidates the replacement on the server", async () => {
  const email = account();
  const registered = await register(email);
  const old = session(registered);
  const login = await request("/auth/login", { cookie: old, body: { email: email.toUpperCase(), password } });
  assert.equal(login.status, 200);
  assert.deepEqual(await login.json(), await registered.json());
  const cookie = session(login);
  assert.ok(cookie && cookie !== old);
  assert.equal((await request("/auth/me", { cookie: old })).status, 401);
  assert.equal((await request("/auth/me", { cookie })).status, 200);
  const logout = await request("/auth/logout", { cookie });
  assert.equal(logout.status, 204);
  assert.equal(await logout.text(), "");
  assert.ok(logout.headers.get("set-cookie").includes("Expires=Thu, 01 Jan 1970"));
  assert.equal((await request("/auth/me", { cookie })).status, 401);
  assert.equal((await request("/auth/logout", { cookie })).status, 401);
});

test("wrong password and unknown email return identical 401 errors", async () => {
  const email = account();
  await register(email);
  const errors = [];
  for (const address of [email, account()]) {
    const res = await request("/auth/login", { body: { email: address, password: "incorrect" } });
    assert.equal(res.status, 401);
    assert.equal(session(res), undefined);
    errors.push(await res.json());
  }
  assert.equal(errors[0].error.code, "INVALID_CREDENTIALS");
  assert.deepEqual(errors[0], errors[1]);
});

test("missing, malformed, unknown and expired sessions cannot access protected endpoints", async () => {
  const email = account();
  const res = await register(email);
  const cookie = session(res);
  await pool.query(`UPDATE public.sessions SET created_at = now() - interval '8 days',
    expires_at = now() - interval '1 day' WHERE user_id = (SELECT id FROM public.users WHERE email = $1)`, [email]);
  for (const candidate of [undefined, "crm_session=short", "crm_session=" + "a".repeat(43), cookie]) {
    for (const path of ["/auth/me", "/auth/logout", "/demo/customers"]) {
      const denied = await request(path, { cookie: candidate });
      assert.equal(denied.status, 401);
      assert.equal((await denied.json()).error.code, "UNAUTHENTICATED");
    }
  }
});

test("cross-origin and missing-origin writes fail before any session or account change", async () => {
  const email = account();
  for (const options of [{ source: "https://other.example.test" }, { source: "" },
    { source: "null" }, { headers: { "Sec-Fetch-Site": "cross-site" } }]) {
    const denied = await request("/auth/register", { ...options, body: { email, password } });
    assert.equal(denied.status, 403);
  }
  const res = await register(email);
  assert.equal(res.status, 201);
  const cookie = session(res);
  for (const path of ["/auth/login", "/auth/logout"]) {
    const denied = await request(path, { cookie, source: "https://other.example.test", body: { email, password } });
    assert.equal(denied.status, 403);
    assert.equal(session(denied), undefined);
  }
  assert.equal((await request("/auth/me", { cookie })).status, 200);
  assert.equal((await request("/auth/logout", { cookie, source: "", headers: { Referer: origin + "/" } })).status, 204);
});

test("invalid fields and malformed JSON return contract errors", async () => {
  const res = await request("/auth/register", { body: { email: "bad", password: "short" } });
  assert.equal(res.status, 400);
  assert.deepEqual(Object.keys((await res.json()).error.fields).sort(), ["email", "password"]);
  const broken = await fetch(app + "/auth/login", { method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body: "{" });
  assert.equal(broken.status, 400);
  assert.equal((await broken.json()).error.code, "INVALID_BODY");
});

test("production cookies are Secure, host-only and HttpOnly at issuance and clearing", async () => {
  const base = await listen("production");
  const registered = await register(account(), base);
  assert.equal(registered.status, 201);
  const logout = await request("/auth/logout", { base, cookie: session(registered) });
  assert.equal(logout.status, 204);
  for (const res of [registered, logout]) {
    const header = res.headers.get("set-cookie");
    assert.ok(header.startsWith("__Host-crm_session="));
    for (const flag of ["Secure", "HttpOnly", "SameSite=Lax", "Path=/"]) assert.ok(header.includes(flag));
    assert.ok(!header.includes("Domain="));
  }
});

test("registration, per-account login and per-IP login limits return 429 with Retry-After", async () => {
  const base = await listen();
  const email = account();
  for (let i = 0; i < 10; i++) {
    assert.equal((await request("/auth/register", { base, body: {} })).status, 400);
    assert.equal((await request("/auth/login", { base, body: { email, password } })).status, 401);
  }
  const responses = [await register(email, base), await request("/auth/login", { base, body: { email, password } })];
  for (let i = 11; i < 60; i++) assert.equal((await request("/auth/login", { base, body: {} })).status, 400);
  responses.push(await request("/auth/login", { base, body: {} }));
  for (const res of responses) {
    assert.equal(res.status, 429);
    assert.equal((await res.json()).error.code, "RATE_LIMITED");
    assert.ok(Number(res.headers.get("retry-after")) > 0);
  }
});

test("registration quotas distinguish clients of an explicitly trusted proxy", async () => {
  const base = await listen("production", "127.0.0.1");
  const submit = ip => request("/auth/register", { base, body: {}, headers: { "X-Forwarded-For": ip } });
  for (let i = 0; i < 10; i++) assert.equal((await submit("192.0.2.1")).status, 400);
  assert.equal((await submit("192.0.2.1")).status, 429);
  assert.equal((await submit("192.0.2.2")).status, 400);
  await assert.rejects(createApp(pool, "production", origin, "true"), /literal proxy IP/);
});
