import express, { type ErrorRequestHandler } from "express";
import { fileURLToPath } from "node:url";
import { isIP } from "node:net";
import type { Pool } from "pg";
import { authRouter } from "./features/auth/routes.ts";
import { customerRouter } from "./features/customers/routes.ts";
import { leadRouter } from "./features/leads/routes.ts";
import { dashboardRouter } from "./features/dashboard/routes.ts";

export async function createApp(pool: Pool, mode = process.env.NODE_ENV, origin = process.env.APP_ORIGIN, trustedProxies = process.env.TRUSTED_PROXY_IPS) {
  const production = mode === "production";
  if (production && !origin) throw new Error("Set APP_ORIGIN to the public HTTPS origin.");
  if (origin) {
    const url = new URL(origin);
    if (url.origin !== origin || !(production ? ["https:"] : ["http:", "https:"]).includes(url.protocol)) {
      throw new Error("APP_ORIGIN must be a canonical HTTP(S) origin, with HTTPS in production.");
    }
  }
  const app = express();
  if (trustedProxies) {
    const addresses = trustedProxies.split(",").map(address => address.trim());
    if (addresses.some(address => !isIP(address))) throw new Error("TRUSTED_PROXY_IPS requires literal proxy IP addresses.");
    app.set("trust proxy", addresses);
  }
  app.disable("x-powered-by");
  const api = express.Router();
  app.use("/api/v1", api);
  api.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
    const expected = origin ?? `http://${req.get("host")}`;
    let source = req.get("origin");
    if (!source && req.get("referer")) {
      try { source = new URL(req.get("referer")!).origin; } catch { /* Invalid referrer fails the check. */ }
    }
    if (source !== expected || req.get("sec-fetch-site") === "cross-site") {
      res.status(403).json({ error: { code: "ORIGIN_REJECTED", message: "A same-origin request is required." } });
      return;
    }
    next();
  });
  api.use(express.json({ limit: "8kb" }));
  api.use(await authRouter(pool, production));
  api.use(customerRouter(pool));
  api.use(leadRouter(pool));
  api.use(dashboardRouter(pool));
  api.use((_req, res) => res.status(404).json({ error: { code: "NOT_FOUND", message: "Unknown API endpoint." } }));
  const errors: ErrorRequestHandler = (error, _req, res, _next) => {
    if (error instanceof URIError && "status" in error && error.status === 400) {
      res.status(400).json({ error: { code: "INVALID_FIELDS", message: "Invalid URL encoding." } });
      return;
    }
    if (error.type === "entity.parse.failed" || error.type === "entity.too.large" || error.status === 415) {
      res.status(400).json({ error: { code: "INVALID_BODY", message: "Send a valid JSON body of up to 8 KiB." } });
      return;
    }
    res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "The request could not be completed." } });
  };
  api.use(errors);
  const assets = fileURLToPath(new URL("../../frontend/dist/", import.meta.url));
  app.use(express.static(assets));
  app.get("/{*path}", (req, res, next) => {
    if (req.path.startsWith("/api/") || !req.accepts("html") || req.path.split("/").pop()?.includes(".")) return next();
    res.set("Cache-Control", "no-cache").sendFile("index.html", { root: assets });
  });
  return app;
}
