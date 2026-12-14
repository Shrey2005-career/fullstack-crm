import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { test } from "node:test";
import pg from "pg";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { createApp } from "../../backend/dist/app.js";

const value = process.env.TEST_DATABASE_URL;
const url = URL.canParse(value) ? new URL(value) : null;
if (!url || !["postgres:", "postgresql:"].includes(url.protocol) || url.pathname !== "/crm_test" || url.search || url.hash) {
  throw new Error("Set TEST_DATABASE_URL to a dedicated crm_test database URL without query parameters.");
}

for (const mode of ["built assets", "Vite proxy"]) {
  test("browser authentication, customers, pipeline and dashboard through " + mode, async t => {
    const pool = new pg.Pool({ connectionString: url.href, connectionTimeoutMillis: 5000 });
    const accounts = [randomUUID() + "@example.test", randomUUID() + "@example.test"];
    const password = randomUUID();
    let server, vite, browser, verified = false;
    t.after(async () => {
      try {
        await browser?.close();
        await vite?.close();
        if (server) await new Promise(resolve => server.close(resolve));
        if (verified) {
          await pool.query("DELETE FROM public.leads WHERE owner_id IN (SELECT id FROM public.users WHERE email = ANY($1))", [accounts]);
          await pool.query("DELETE FROM public.customers WHERE owner_id IN (SELECT id FROM public.users WHERE email = ANY($1))", [accounts]);
          await pool.query("DELETE FROM public.users WHERE email = ANY($1)", [accounts]);
        }
      } finally { await pool.end(); }
    });
    assert.equal((await pool.query("SELECT current_database() AS db")).rows[0].db, "crm_test");
    execFileSync(process.execPath, ["src/db/migrate.ts"], {
      cwd: new URL("../../backend/", import.meta.url), env: { ...process.env, DATABASE_URL: url.href }
    });
    verified = true;
    delete process.env.APP_ORIGIN;
    server = (await createApp(pool, "development", undefined, "")).listen(0, "127.0.0.1");
    await once(server, "listening");
    let port = server.address().port;
    if (mode === "Vite proxy") {
      process.env.PORT = String(port);
      vite = await createServer({ logLevel: "error", server: { host: "127.0.0.1", port: 0 } });
      await vite.listen();
      port = vite.httpServer.address().port;
    }
    const base = "http://127.0.0.1:" + port;
    browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", chromiumSandbox: true });
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on("pageerror", e => errors.push(e.name));
    async function credentials(tab, email, pass, submit, expected = submit === "Sign in" ? 200 : 201) {
      await tab.getByRole("heading", { name: submit, exact: true }).waitFor();
      await tab.getByLabel("Email address").fill(email);
      await tab.getByLabel("Password", { exact: true }).fill(pass);
      const route = submit === "Sign in" ? "/auth/login" : "/auth/register";
      const [response] = await Promise.all([
        tab.waitForResponse(r => r.url().endsWith(route)),
        tab.getByRole("button", { name: submit, exact: true }).click(),
      ]);
      assert.equal(response.status(), expected);
    }
    await page.goto(base + "/customers/new");
    await page.getByRole("link", { name: "Create an account" }).click();
    await credentials(page, accounts[0], password, "Create an account");
    await page.waitForURL("**/customers/new");
    await page.getByLabel("Name (required)").fill("Mira Shah");
    await page.getByLabel("Company").fill("Northwind Studio");
    await page.getByRole("button", { name: "Save customer" }).click();
    await page.getByRole("heading", { name: "Mira Shah" }).waitFor();
    const record = page.url();
    const id = new URL(record).pathname.split("/").pop();
    assert.equal((await pool.query("SELECT company FROM public.customers WHERE id = $1", [id])).rows[0].company, "Northwind Studio");
    await page.reload();
    await page.getByRole("heading", { name: "Mira Shah" }).waitFor();
    await page.getByRole("link", { name: "Edit customer" }).click();
    await page.getByLabel("Name (required)").fill("Mira Rao");
    await page.getByRole("button", { name: "Save customer" }).click();
    await page.getByRole("heading", { name: "Mira Rao" }).waitFor();
    await pool.query(`INSERT INTO public.customers (owner_id, name)
      SELECT u.id, 'Directory fixture ' || n FROM public.users u CROSS JOIN generate_series(1, 25) n WHERE u.email = $1`, [accounts[0]]);
    await page.getByRole("link", { name: "Back to directory" }).click();
    await page.getByRole("link", { name: "Next page" }).click();
    await page.getByText("Page 2 of 2").waitFor();
    assert.equal(new URL(page.url()).searchParams.get("page"), "2");
    await page.getByRole("searchbox").fill("northwind");
    await page.getByRole("button", { name: "Search" }).click();
    await page.getByRole("link", { name: "Mira Rao" }).waitFor();
    assert.equal(new URL(page.url()).searchParams.get("q"), "northwind");
    assert.equal(new URL(page.url()).searchParams.has("page"), false);
    const peer = await browser.newPage();
    await peer.goto(base + "/register");
    await credentials(peer, accounts[1], password, "Create an account");
    await peer.getByRole("heading", { name: "Dashboard" }).waitFor();
    await peer.getByRole("link", { name: "Add your first customer" }).waitFor();
    assert.deepEqual(await peer.locator("dd").allTextContents(), ["0", "0", "0"]);
    await peer.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Customers" }).click();
    await peer.getByText(/Your directory is empty/).waitFor();
    await peer.goto(record);
    await peer.getByText("Customer not found.").waitFor();
    await page.getByRole("link", { name: "Pipeline", exact: true }).click();
    await page.getByText("Your pipeline is empty.").waitFor();
    await page.getByRole("link", { name: "Add lead" }).click();
    await page.getByRole("button", { name: "Save lead" }).click();
    await page.getByText("Enter a lead title.").waitFor();
    const title = page.getByLabel("Title (required)");
    await title.fill("Pilot");
    await page.getByRole("button", { name: "Next customers" }).click();
    await page.getByLabel("Customer (required)").selectOption(id);
    await page.getByRole("button", { name: "Save lead" }).click();
    await page.getByRole("link", { name: "Pilot" }).click();
    const editUrl = page.url();
    const leadId = new URL(editUrl).pathname.split("/")[2];
    assert.equal(await title.inputValue(), "Pilot");
    const changed = await page.request.patch(base + "/api/v1/leads/" + leadId, {
      headers: { Origin: base }, data: { stage: "qualified" },
    });
    assert.equal(changed.status(), 200);
    await title.fill("Renewal");
    await page.getByRole("button", { name: "Save lead" }).click();
    const selector = page.getByLabel("Stage for Renewal");
    assert.equal(await selector.inputValue(), "qualified");
    await page.reload();
    assert.equal(await selector.inputValue(), "qualified");
    await peer.goto(editUrl);
    await peer.getByText("Lead not found.").waitFor();
    await peer.goto(base + "/dashboard");
    await peer.getByRole("link", { name: "Qualified 0" }).waitFor();
    await page.getByRole("link", { name: "Dashboard" }).click();
    await page.getByRole("link", { name: "Qualified 1" }).waitFor();
    assert.deepEqual(await page.locator("dd").allTextContents(), ["26", "1", "1"]);
    await page.getByRole("link", { name: "Qualified 1" }).click();
    await page.route("**/api/v1/leads/" + leadId, route => route.fulfill({
      status: 409, json: { error: { code: "CONFLICT", message: "Move failed." } },
    }), { times: 1 });
    await selector.selectOption("lost");
    await page.getByText("Move failed.").waitFor();
    assert.equal(await selector.inputValue(), "qualified");
    await selector.selectOption("won");
    await page.getByText("No leads match these filters.").waitFor();
    await page.getByRole("link", { name: "Dashboard" }).click();
    await page.getByRole("link", { name: "Won 1" }).waitFor();
    assert.deepEqual(await page.locator("dd").allTextContents(), ["26", "1", "0"]);
    await page.goto(record);
    await page.getByRole("button", { name: "Delete customer" }).click();
    await page.getByRole("button", { name: "Confirm deletion" }).click();
    await page.getByText("A lead references this customer.").waitFor();
    const removed = await page.request.delete(base + "/api/v1/leads/" + leadId, { headers: { Origin: base } });
    assert.equal(removed.status(), 204);
    await page.goto(base + "/dashboard");
    await page.getByRole("link", { name: "Create your first lead" }).waitFor();
    assert.deepEqual(await page.locator("dd").allTextContents(), ["26", "0", "0"]);
    await page.goto(base + "/customers?q=northwind");
    await page.getByRole("link", { name: "Mira Rao" }).waitFor();
    await pool.query(`UPDATE public.sessions SET created_at = now() - interval '8 days', expires_at = now() - interval '1 day'
      WHERE user_id = (SELECT id FROM public.users WHERE email = $1)`, [accounts[0]]);
    await page.getByRole("link", { name: "Mira Rao" }).click();
    await page.getByText(/Your session has ended/).waitFor();
    await credentials(page, accounts[0], randomUUID(), "Sign in", 401);
    await page.getByText("Invalid email or password.").waitFor();
    await credentials(page, accounts[0], password, "Sign in");
    await page.getByRole("heading", { name: "Mira Rao" }).waitFor();
    await page.getByRole("button", { name: "Delete customer" }).click();
    await page.getByRole("button", { name: "Cancel" }).click();
    await page.getByRole("button", { name: "Delete customer" }).click();
    await page.getByRole("button", { name: "Confirm deletion" }).click();
    await page.getByText("Customer deleted.").waitFor();
    assert.equal((await pool.query("SELECT id FROM public.customers WHERE id = $1", [id])).rowCount, 0);
    const otherTab = await page.context().newPage();
    await otherTab.goto(base + "/customers/new");
    await otherTab.getByLabel("Name (required)").fill("Unsubmitted private draft");
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.waitForURL("**/login");
    await otherTab.waitForURL("**/login");
    await credentials(page, accounts[1], password, "Sign in");
    await otherTab.waitForURL("**/customers/new");
    assert.equal(await otherTab.getByLabel("Name (required)").inputValue(), "");
    await page.getByRole("button", { name: "Sign out" }).click();
    await otherTab.waitForURL("**/login");
    await page.goto(record);
    await page.getByRole("heading", { name: "Sign in" }).waitFor();
    assert.deepEqual(errors, []);
  });
}
