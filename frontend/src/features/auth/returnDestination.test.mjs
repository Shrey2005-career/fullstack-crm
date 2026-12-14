import assert from "node:assert/strict";
import test from "node:test";
import { returnDestination } from "./returnDestination.ts";

const origin = "https://crm.example.test";

test("sign-in preserves the internal destination, search and fragment", () => {
  const path = "/customers?q=company&page=2#results";
  assert.equal(returnDestination({ from: path }, origin), path);
});

test("missing destinations, external paths and auth loops fall back to the dashboard", () => {
  for (const from of [undefined, {}, "https://other.example", "//other.example", "/\\other.example",
    "/a/..//other.example", "/\t/other.example", "/login?next=/customers", "/REGISTER/"]) {
    assert.equal(returnDestination({ from }, origin), "/dashboard");
  }
  assert.equal(returnDestination(null, origin), "/dashboard");
});
