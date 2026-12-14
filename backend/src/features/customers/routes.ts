import express, { type Response } from "express";
import type { Pool } from "pg";
import { createCustomer, deleteCustomer, getCustomer, listCustomers, updateCustomer, type CustomerFields } from "./repository.ts";

function invalid(res: Response, fields: Record<string, string>) {
  res.status(400).json({ error: { code: "INVALID_FIELDS", message: "Check the submitted fields.", fields } });
}

function missing(res: Response) {
  res.status(404).json({ error: { code: "CUSTOMER_NOT_FOUND", message: "Customer not found." } });
}

function contactFields(body: unknown, creating: boolean, res: Response) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    invalid(res, { body: "Send a customer as a JSON object." });
    return;
  }
  const fields: Partial<CustomerFields> = {};
  const errors: Record<string, string> = Object.create(null);
  if (creating && !Object.hasOwn(body, "name")) errors.name = "Enter a customer name.";
  if (!creating && Object.keys(body).length === 0) errors.body = "Supply at least one contact field.";
  for (const [key, value] of Object.entries(body)) {
    if (key !== "name" && key !== "company" && key !== "email" && key !== "phone") {
      errors[key] = "Unknown customer field.";
    } else if (key !== "name" && value === null) {
      fields[key] = null;
    } else if (typeof value !== "string" || value.includes("\0")) {
      errors[key] = "Enter text for this field.";
    } else if (key === "name" && !value.trim()) {
      errors.name = "Enter a customer name.";
    } else if (key === "email" && !/^[^\s@\x00-\x1f\x7f]+@[^\s@\x00-\x1f\x7f]+\.[^\s@\x00-\x1f\x7f]+$/u.test(value.trim())) {
      errors.email = "Enter a valid email address.";
    } else {
      fields[key] = value.trim();
    }
  }
  if (Object.keys(errors).length) {
    invalid(res, errors);
    return;
  }
  return fields;
}

function integer(raw: unknown, fallback: number) {
  if (raw === undefined) return fallback;
  if (typeof raw !== "string" || !/^\d+$/.test(raw)) return NaN;
  const value = Number(raw);
  return Number.isSafeInteger(value) ? value : NaN;
}

export function customerRouter(pool: Pool) {
  const router = express.Router();
  router.param("id", (_req, res, next, id: string) => {
    if (!/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(id)) {
      return invalid(res, { id: "Enter a valid customer ID." });
    }
    next();
  });

  router.get("/customers", async (req, res) => {
    const query = req.query;
    const search = query.q ?? "";
    const limit = integer(query.limit, 25);
    const offset = integer(query.offset, 0);
    const errors: Record<string, string> = Object.create(null);
    for (const key of Object.keys(query)) {
      if (!["q", "limit", "offset"].includes(key)) errors[key] = "Unknown filter.";
    }
    if (!(limit >= 1 && limit <= 100)) errors.limit = "Use an integer from 1 to 100.";
    if (!(offset >= 0)) errors.offset = "Use a nonnegative integer.";
    if (typeof search !== "string" || search.includes("\0")) errors.q = "Supply one search string.";
    if (Object.keys(errors).length || typeof search !== "string") return invalid(res, errors);
    res.json(await listCustomers(pool, res.locals.profile.id, search.trim(), limit, offset));
  });

  router.post("/customers", async (req, res) => {
    const fields = contactFields(req.body, true, res);
    if (fields) res.status(201).json(await createCustomer(pool, res.locals.profile.id, fields));
  });

  router.get("/customers/:id", async (req, res) => {
    const customer = await getCustomer(pool, res.locals.profile.id, req.params.id);
    if (!customer) return missing(res);
    res.json(customer);
  });

  router.patch("/customers/:id", async (req, res) => {
    const fields = contactFields(req.body, false, res);
    if (!fields) return;
    const customer = await updateCustomer(pool, res.locals.profile.id, req.params.id, fields);
    if (!customer) return missing(res);
    res.json(customer);
  });

  router.delete("/customers/:id", async (req, res) => {
    try {
      const deleted = await deleteCustomer(pool, res.locals.profile.id, req.params.id);
      if (!deleted) return missing(res);
      res.status(204).end();
    } catch (error) {
      // PostgreSQL reports restrict_violation or foreign_key_violation for a referenced row.
      if (!(error instanceof Error && "code" in error && (error.code === "23001" || error.code === "23503"))) throw error;
      res.status(409).json({ error: { code: "CUSTOMER_IN_USE", message: "A lead references this customer." } });
    }
  });
  return router;
}
