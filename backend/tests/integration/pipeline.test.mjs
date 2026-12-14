import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { after, before, test } from "node:test";
import pg from "pg";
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
const accounts = [];
let server, base, owner, peer;
function request(path, { method = "GET", body, cookie, source = origin } = {}) {
  return fetch(base + path, {
    method, headers: { Origin: source, ...(cookie && { Cookie: cookie }), ...(body && { "Content-Type": "application/json" }) },
    body: body && JSON.stringify(body)
  });
}
async function register() {
  const email = "pipeline-" + randomUUID() + "@example.test";
  accounts.push(email);
  const response = await request("/auth/register", { method: "POST", body: { email, password: randomUUID() } });
  assert.equal(response.status, 201);
  const cookie = response.headers.get("set-cookie")?.split(";", 1)[0];
  assert.ok(cookie);
  return { ...(await response.json()), cookie };
}
async function create(account, fields) {
  const result = await request("/customers", { method: "POST", cookie: account.cookie, body: fields });
  assert.equal(result.status, 201);
  return result.json();
}

before(async () => {
  assert.equal((await pool.query("SELECT current_database() AS name")).rows[0].name, "crm_test");
  execFileSync(process.execPath, ["src/db/migrate.ts"], {
    cwd: new URL("../../", import.meta.url), env: { ...process.env, DATABASE_URL: connectionString }
  });
  server = (await createApp(pool, "development", origin, "")).listen(0, "127.0.0.1");
  await once(server, "listening");
  base = "http://127.0.0.1:" + server.address().port + "/api/v1";
  owner = await register();
  peer = await register();
});
after(async () => {
  try {
    if (server) await new Promise(resolve => server.close(resolve));
    if (accounts.length) {
      await pool.query("DELETE FROM public.leads WHERE owner_id IN (SELECT id FROM public.users WHERE email = ANY($1::text[]))", [accounts]);
      await pool.query("DELETE FROM public.customers WHERE owner_id IN (SELECT id FROM public.users WHERE email = ANY($1::text[]))", [accounts]);
      await pool.query("DELETE FROM public.users WHERE email = ANY($1::text[])", [accounts]);
    }
  } finally { await pool.end(); }
});


async function api(account, method, path, status, body) {
  const response = await request(path, { method, cookie: account.cookie, body });
  assert.equal(response.status, status, method + " " + path);
  if (status === 204) return assert.equal(await response.text(), "");
  return response.json();
}

test("dashboard includes zero stages and tracks creation, closing, reopening, reassignment and deletion", async () => {
  const account = await register();
  async function totals(customers, fresh = 0, qualified = 0, proposal = 0, won = 0, lost = 0) {
    const open = fresh + qualified + proposal;
    assert.deepEqual(await api(account, "GET", "/dashboard", 200), {
      customerCount: customers, totalLeadCount: open + won + lost, openLeadCount: open,
      countsByStage: { new: fresh, qualified, proposal, won, lost }
    });
  }
  await totals(0);
  const first = await create(account, { name: "Alex" });
  const second = await create(account, { name: "Jordan" });
  await totals(2);
  const lead = await api(account, "POST", "/leads", 201, { customerId: first.id, title: " Pilot " });
  assert.deepEqual(lead, { id: lead.id, title: "Pilot", customerName: "Alex", customerId: first.id,
    stage: "new", createdAt: new Date(lead.createdAt).toISOString(), updatedAt: new Date(lead.updatedAt).toISOString() });
  await totals(2, 1);
  const path = "/leads/" + lead.id;
  assert.equal((await api(account, "DELETE", "/customers/" + first.id, 409)).error.code, "CUSTOMER_IN_USE");
  const edited = await api(account, "PATCH", path, 200, { title: "Renewal", customerId: second.id });
  assert.deepEqual(edited, { ...lead, title: "Renewal", customerName: "Jordan", customerId: second.id, updatedAt: edited.updatedAt });
  await api(account, "DELETE", "/customers/" + first.id, 204);
  for (const [index, stage] of ["new", "qualified", "proposal", "won", "lost", "new"].entries()) {
    const moved = await api(account, "PATCH", path, 200, { stage });
    assert.equal(moved.stage, stage);
    assert.deepEqual(await api(account, "GET", path, 200), moved);
    await totals(1, ...Array.from({ length: 5 }, (_, i) => Number(i === index % 5)));
  }
  await api(account, "DELETE", path, 204);
  await api(account, "GET", path, 404);
  await totals(1);
});

test("owners cannot view or change other leads, link foreign customers or see dashboard data", async () => {
  const contact = await create(owner, { name: "Private" });
  const foreign = await create(peer, { name: "Other" });
  const lead = await api(owner, "POST", "/leads", 201, { title: "Private", customerId: contact.id });
  const path = "/leads/" + lead.id;
  for (const method of ["GET", "PATCH", "DELETE"]) {
    const body = method === "PATCH" ? { stage: "won" } : undefined;
    assert.deepEqual(await api(peer, method, path, 404, body), await api(peer, method, "/leads/" + randomUUID(), 404, body));
  }
  for (const customerId of [foreign.id, randomUUID()]) {
    await api(owner, "POST", "/leads", 404, { title: "Invalid", customerId });
    await api(owner, "PATCH", path, 404, { customerId, title: "Invalid" });
  }
  assert.deepEqual(await api(owner, "GET", path, 200), lead);
  assert.deepEqual(await api(peer, "GET", "/leads", 200), { items: [], total: 0 });
  assert.deepEqual(await api(peer, "GET", "/dashboard", 200), { customerCount: 1, totalLeadCount: 0, openLeadCount: 0,
    countsByStage: { new: 0, qualified: 0, proposal: 0, won: 0, lost: 0 } });
  for (const [customerId, title, stage, code] of [[foreign.id, "Test", "new", "23503"],
    [contact.id, " ", "new", "23514"], [contact.id, "Test", "other", "23514"]]) {
    await assert.rejects(pool.query("INSERT INTO public.leads(owner_id, customer_id, title, stage) VALUES ($1,$2,$3,$4)",
      [owner.id, customerId, title, stage]), error => error.code === code);
  }
});

test("pipeline orders ties, combines filters before pagination and preserves out-of-range totals", async () => {
  const account = await register();
  const a = await create(account, { name: "A" });
  const b = await create(account, { name: "B" });
  const { rows } = await pool.query(`INSERT INTO public.leads(owner_id, customer_id, title, stage)
    SELECT $1, CASE WHEN n <= 28 THEN $2::uuid ELSE $3::uuid END, 'Lead ' || n,
      CASE WHEN n = 1 THEN 'lost' ELSE 'new' END FROM generate_series(1,30) n RETURNING id, stage, customer_id`,
    [account.id, a.id, b.id]);
  const ids = rows.filter(row => row.customer_id === a.id && row.stage === "new").map(row => row.id).sort().reverse();
  for (const offset of [0, 25, 50]) {
    const list = await api(account, "GET", "/leads?stage=new&customerId=" + a.id + "&offset=" + offset, 200);
    assert.equal(list.total, 27);
    assert.deepEqual(list.items.map(item => item.id), ids.slice(offset, offset + 25));
  }
  assert.equal((await api(account, "GET", "/dashboard", 200)).totalLeadCount, 30);
});

test("lead fields, identifiers, filters and pagination reject malformed input", async () => {
  const customerId = randomUUID();
  for (const body of [{}, [], { title: " ", customerId }, { title: "a", customerId, stage: "new" },
    { title: "a", customerId, ownerId: peer.id }, { title: "a", customerId: "bad" }]) {
    await api(owner, "POST", "/leads", 400, body);
  }
  for (const body of [{}, { title: null }, { stage: "WON" }, { stage: ["won"] }, { customerId: null }]) {
    await api(owner, "PATCH", "/leads/" + randomUUID(), 400, body);
  }
  for (const suffix of ["/bad", "?stage=other", "?stage=new&stage=won", "?customerId=x", "?limit=101",
    "?offset=-1", "?offset=1.2", "?limit=0", "?ownerId=x"]) {
    await api(owner, "GET", "/leads" + suffix, 400);
  }
  await api(owner, "GET", "/dashboard?ownerId=x", 400);
});

test("dashboard and leads require authentication and all writes require same-origin requests", async () => {
  const path = "/leads/" + randomUUID();
  for (const [method, url] of [["GET", "/dashboard"], ["GET", "/leads"], ["GET", path],
    ["POST", "/leads"], ["PATCH", path], ["DELETE", path]]) {
    assert.equal((await request(url, { method })).status, 401);
    if (method !== "GET") assert.equal((await request(url, { method, cookie: owner.cookie, source: "https://other.example.test" })).status, 403);
  }
});
