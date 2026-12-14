import assert from "node:assert/strict";
import { test } from "node:test";
import { apiRequest, ApiError, onSessionExpired } from "../src/shared/api/client.ts";
import { listLeadsPath, pipelinePage, pipelinePath } from "../src/features/leads/paths.ts";

test("pipeline links preserve filters and translate one-based pages into API offsets", () => {
  assert.equal(pipelinePath("won", "abc", 2), "/leads?stage=won&customerId=abc&page=2");
  assert.equal(pipelinePath("qualified", ""), "/leads?stage=qualified");
  assert.equal(listLeadsPath("new", "abc", pipelinePage("3")), "/leads?stage=new&customerId=abc&limit=25&offset=50");
  for (const bad of [null, "0", "-1", "2.5", "1e2", "9007199254740991"]) assert.equal(pipelinePage(bad), 1);
});

test("protected pipeline and dashboard failures invalidate the active session", async t => {
  t.mock.method(globalThis, "fetch", () => new Response(null, { status: 401 }));
  let expired = 0;
  t.after(onSessionExpired(() => expired++));
  for (const path of ["/dashboard", "/leads?stage=new", "/leads/example"]) {
    await assert.rejects(apiRequest(path), ApiError);
  }
  assert.equal(expired, 3);
});

test("sends same-origin JSON and accepts an empty 204", async t => {
  t.mock.method(globalThis, "fetch", (url, options) => {
    assert.equal(url, "/api/v1/customers");
    assert.equal(options.headers.get("Content-Type"), "application/json");
    assert.equal(options.credentials, "same-origin");
    return new Response(null, { status: 204 });
  });
  assert.equal(await apiRequest("/customers", { method: "POST", body: "{}" }), undefined);
});

test("login and startup 401s stay local while protected 401s notify subscribers", async t => {
  const denied = () => Response.json({ error: { code: "DENIED", message: "Sign in" } }, { status: 401 });
  t.mock.method(globalThis, "fetch", denied);
  let events = 0;
  t.after(onSessionExpired(() => events++));
  for (const path of ["/auth/login", "/auth/me", "/auth/register", "/customers"]) {
    await assert.rejects(apiRequest(path), e => e instanceof ApiError && e.status === 401 && e.code === "DENIED");
    assert.equal(events, path === "/customers" ? 1 : 0);
  }
});

test("a delayed 401 from an earlier session preserves a newly signed-in session", async t => {
  const { promise, resolve } = Promise.withResolvers();
  t.mock.method(globalThis, "fetch", url => url.endsWith("/customers") ? promise : Response.json({ id: "new" }));
  let events = 0;
  t.after(onSessionExpired(() => events++));
  const previous = apiRequest("/customers");
  await apiRequest("/auth/login", { method: "POST" });
  resolve(new Response(null, { status: 401 }));
  await assert.rejects(previous, ApiError);
  assert.equal(events, 0);
});
