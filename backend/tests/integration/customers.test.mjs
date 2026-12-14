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
  const email = "customers-" + randomUUID() + "@example.test";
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
      await pool.query("DELETE FROM public.customers WHERE owner_id IN (SELECT id FROM public.users WHERE email = ANY($1::text[]))", [accounts]);
      await pool.query("DELETE FROM public.users WHERE email = ANY($1::text[])", [accounts]);
    }
  } finally { await pool.end(); }
});

test("a customer persists with its owner, serializes timestamps and supports partial edits, explicit nulls and deletion", async () => {
  const record = await create(owner, { name: " Harper ", phone: "+01 234" });
  assert.deepEqual(record, {
    id: record.id, name: "Harper", company: null, email: null, phone: "+01 234",
    createdAt: new Date(record.createdAt).toISOString(), updatedAt: new Date(record.updatedAt).toISOString()
  });
  assert.equal((await pool.query("SELECT owner_id FROM public.customers WHERE id = $1", [record.id])).rows[0].owner_id, owner.id);
  const path = "/customers/" + record.id;
  const options = { cookie: owner.cookie };
  assert.deepEqual(await (await request(path, options)).json(), record);
  const patch = await request(path, { ...options, method: "PATCH", body: { company: "Juniper", phone: null } });
  assert.equal(patch.status, 200);
  const changed = await patch.json();
  assert.deepEqual(changed, { ...record, company: "Juniper", phone: null, updatedAt: changed.updatedAt });
  assert.ok(Date.parse(changed.updatedAt) >= Date.parse(record.updatedAt));
  assert.deepEqual(await (await request(path, options)).json(), changed);
  const deleted = await request(path, { ...options, method: "DELETE" });
  assert.equal(deleted.status, 204);
  assert.equal(await deleted.text(), "");
  assert.equal((await request(path, options)).status, 404);
});

test("list totals, record reads, updates and deletes are private to the signed-in owner", async () => {
  const record = await create(peer, { name: "Peer-only contact" });
  const path = "/customers/" + record.id;
  const result = await request("/customers?q=Peer-only", { cookie: owner.cookie });
  assert.deepEqual(await result.json(), { items: [], total: 0 });
  const missingPath = "/customers/" + randomUUID();
  for (const method of ["GET", "PATCH", "DELETE"]) {
    const options = { method, cookie: owner.cookie, body: method === "PATCH" ? { name: "Changed" } : undefined };
    const [unowned, missing] = await Promise.all([request(path, options), request(missingPath, options)]);
    assert.equal(unowned.status, 404);
    assert.equal(missing.status, 404);
    assert.deepEqual(await unowned.json(), await missing.json());
  }
  assert.deepEqual(await (await request(path, { cookie: peer.cookie })).json(), record);
});

for (const action of ["RESTRICT", "NO ACTION"]) {
  test("a referencing foreign key with ON DELETE " + action + " returns 409 and preserves the customer", async () => {
    const record = await create(owner, { name: "Referenced contact" });
    // Exercise a real restrictive FK without introducing a leads migration.
    const fixture = "public.test_customer_ref_" + randomUUID().replaceAll("-", "");
    await pool.query(`CREATE TABLE ${fixture} (customer_id uuid REFERENCES public.customers(id) ON DELETE ${action})`);
    try {
      await pool.query(`INSERT INTO ${fixture} VALUES ($1)`, [record.id]);
      const path = "/customers/" + record.id;
      const response = await request(path, { method: "DELETE", cookie: owner.cookie });
      assert.equal(response.status, 409);
      assert.equal((await response.json()).error.code, "CUSTOMER_IN_USE");
      assert.deepEqual(await (await request(path, { cookie: owner.cookie })).json(), record);
    } finally {
      await pool.query(`DROP TABLE ${fixture}`);
    }
  });
}

test("list searches literal name, company and email substrings and paginates by creation time then ID", async () => {
  const fixtures = [];
  for (const fields of [
    { name: "Sample One" }, { name: "Two", company: "Sample_100%" }, { name: "Three", email: "sample@example.test" }
  ]) fixtures.push(await create(owner, fields));
  const ids = fixtures.map(record => record.id);
  await pool.query("UPDATE public.customers SET created_at = '2020-01-01' WHERE owner_id = $1 AND id = ANY($2::uuid[])", [owner.id, ids]);
  await pool.query("UPDATE public.customers SET created_at = '2021-01-01' WHERE owner_id = $1 AND id = $2", [owner.id, ids[0]]);
  const ordered = [ids[0], ...ids.slice(1).sort().reverse()];
  for (const offset of [0, 1, 2, 99]) {
    const result = await request("/customers?q=sAmPlE&limit=1&offset=" + offset, { cookie: owner.cookie });
    assert.equal(result.status, 200);
    const { items, total } = await result.json();
    assert.equal(total, 3);
    assert.deepEqual(items.map(item => item.id), ordered.slice(offset, offset + 1));
  }
  const literal = await request("/customers?q=_100%25", { cookie: owner.cookie });
  assert.equal((await literal.json()).total, 1);
});

test("invalid fields, IDs and list parameters return validation errors", async () => {
  const malformed = await request("/customers/%", { cookie: owner.cookie });
  assert.equal(malformed.status, 400);
  assert.equal((await malformed.json()).error.code, "INVALID_FIELDS");
  const path = "/customers/" + randomUUID();
  for (const [method, url, body] of [
    ["POST", "/customers", {}], ["POST", "/customers", { name: " \t" }],
    ["POST", "/customers", { name: "M", ownerId: peer.id }], ["POST", "/customers", { name: "M", email: 1 }],
    ["PATCH", path, {}], ["PATCH", path, { phone: [] }], ["PATCH", path, { name: null }],
    ["GET", "/customers/bad-id"], ...["limit=0", "limit=101", "limit=2.1", "offset=-1", "offset=x", "q=a&q=b", "stage=new"].map(query => ["GET", "/customers?" + query])
  ]) {
    const result = await request(url, { method, body, cookie: owner.cookie });
    assert.equal(result.status, 400);
    const { error } = await result.json();
    assert.equal(error.code, "INVALID_FIELDS");
    assert.ok(Object.keys(error.fields).length);
  }
});

test("customer requests require a session and writes require a same-origin request", async () => {
  const record = await create(owner, { name: "Origins check" });
  const recordPath = "/customers/" + record.id;
  for (const [method, path, body] of [
    ["GET", "/customers"], ["GET", recordPath], ["POST", "/customers", { name: "Other customer" }],
    ["PATCH", recordPath, { name: "Updated" }], ["DELETE", recordPath]
  ]) {
    assert.equal((await request(path, { method, body })).status, 401);
    if (method !== "GET") {
      assert.equal((await request(path, { method, body, cookie: owner.cookie, source: "https://other.example.test" })).status, 403);
    }
  }
  assert.deepEqual(await (await request(recordPath, { cookie: owner.cookie })).json(), record);
});
