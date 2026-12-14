import express, { type ErrorRequestHandler, type Response } from "express";
import type { Pool } from "pg";
import { createLead, deleteLead, getLead, listLeads, stages, updateLead, type LeadFields, type Stage } from "./repository.ts";

function isId(value: unknown): value is string {
  return typeof value === "string" && /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(value);
}

function isStage(value: unknown): value is Stage {
  return stages.some(stage => stage === value);
}

function integer(value: unknown, fallback: number) {
  if (value === undefined) return fallback;
  if (typeof value !== "string" || !/^\d+$/.test(value)) return NaN;
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : NaN;
}

function invalid(res: Response, fields: Record<string, string>) {
  res.status(400).json({ error: { code: "INVALID_FIELDS", message: "Check the submitted fields.", fields } });
}

function missing(res: Response) {
  res.status(404).json({ error: { code: "LEAD_NOT_FOUND", message: "Lead not found." } });
}

function leadFields(body: unknown, creating: boolean, res: Response) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    invalid(res, { body: "Send a lead as a JSON object." });
    return;
  }
  const errors: Record<string, string> = Object.create(null);
  const fields: Partial<LeadFields> = {};
  if (creating && !Object.hasOwn(body, "title")) errors.title = "Enter a lead title.";
  if (creating && !Object.hasOwn(body, "customerId")) errors.customerId = "Select a customer.";
  if (!creating && !Object.keys(body).length) errors.body = "Supply at least one lead field.";
  for (const [key, value] of Object.entries(body)) {
    if (key === "title") {
      if (typeof value === "string" && value.trim() && !value.includes("\0")) fields.title = value.trim();
      else errors.title = "Enter a lead title.";
    } else if (key === "customerId") {
      if (isId(value)) fields.customerId = value;
      else errors.customerId = "Select a valid customer.";
    } else if (key === "stage") {
      if (creating) errors.stage = "New leads start in the new stage.";
      else if (isStage(value)) fields.stage = value;
      else errors.stage = "Select a valid pipeline stage.";
    } else {
      errors[key] = "Unknown lead field.";
    }
  }
  if (Object.keys(errors).length) {
    invalid(res, errors);
    return;
  }
  return fields;
}

export function leadRouter(pool: Pool) {
  const router = express.Router();
  router.param("id", (_req, res, next, id: string) => {
    if (!isId(id)) return invalid(res, { id: "Enter a valid lead ID." });
    next();
  });
  router.get("/leads", async (req, res) => {
    const { stage, customerId } = req.query;
    const limit = integer(req.query.limit, 25);
    const offset = integer(req.query.offset, 0);
    const errors: Record<string, string> = Object.create(null);
    for (const key of Object.keys(req.query)) {
      if (!["stage", "customerId", "limit", "offset"].includes(key)) errors[key] = "Unknown filter.";
    }
    if (!(limit >= 1 && limit <= 100)) errors.limit = "Use an integer from 1 to 100.";
    if (!(offset >= 0)) errors.offset = "Use a nonnegative integer.";
    if (stage !== undefined && !isStage(stage)) errors.stage = "Select a valid pipeline stage.";
    if (customerId !== undefined && !isId(customerId)) errors.customerId = "Select a valid customer.";
    if (Object.keys(errors).length) return invalid(res, errors);
    res.json(await listLeads(pool, res.locals.profile.id, stage as Stage | undefined, customerId as string | undefined, limit, offset));
  });
  router.get("/leads/:id", async (req, res) => {
    const lead = await getLead(pool, res.locals.profile.id, req.params.id);
    if (!lead) return missing(res);
    res.json(lead);
  });
  router.post("/leads", async (req, res) => {
    const fields = leadFields(req.body, true, res);
    if (fields?.title === undefined || fields.customerId === undefined) return;
    res.status(201).json(await createLead(pool, res.locals.profile.id, fields.title, fields.customerId));
  });
  router.patch("/leads/:id", async (req, res) => {
    const fields = leadFields(req.body, false, res);
    if (!fields) return;
    const lead = await updateLead(pool, res.locals.profile.id, req.params.id, fields);
    if (!lead) return missing(res);
    res.json(lead);
  });
  router.delete("/leads/:id", async (req, res) => {
    if (!await deleteLead(pool, res.locals.profile.id, req.params.id)) return missing(res);
    res.status(204).end();
  });

  // The composite foreign key verifies ownership during the write, including concurrent deletes.
  const relationshipError: ErrorRequestHandler = (error, _req, res, next) => {
    if (error.code !== "23503" || error.constraint !== "leads_owner_customer_fk") return next(error);
    res.status(404).json({ error: { code: "CUSTOMER_NOT_FOUND", message: "Customer not found." } });
  };
  router.use(relationshipError);
  return router;
}
