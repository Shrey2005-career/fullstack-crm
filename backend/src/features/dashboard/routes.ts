import express from "express";
import type { Pool } from "pg";
import { getDashboard } from "./repository.ts";

export function dashboardRouter(pool: Pool) {
  const router = express.Router();
  router.get("/dashboard", async (req, res) => {
    if (Object.keys(req.query).length) {
      res.status(400).json({ error: { code: "INVALID_FIELDS", message: "The dashboard does not accept query parameters." } });
      return;
    }
    res.json(await getDashboard(pool, res.locals.profile.id));
  });
  return router;
}
