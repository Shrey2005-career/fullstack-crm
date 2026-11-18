import express, { type CookieOptions, type Request, type Response } from "express";
import { randomBytes } from "node:crypto";
import * as argon2 from "argon2";
import { parse } from "cookie";
import { rateLimit } from "express-rate-limit";
import type { Pool } from "pg";
import { digest, establishSession, findAccount, revokeSession, sessionLifetimeMs, sessionProfile } from "./repository.ts";

const hashOptions = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;
const rateError = { error: { code: "RATE_LIMITED", message: "Too many attempts. Try again later." } };

function limiter(limit: number) {
  return rateLimit({ limit, windowMs: 15 * 60_000, standardHeaders: "draft-8", legacyHeaders: false, message: rateError });
}

function credentials(body: unknown, registering: boolean, response: Response) {
  const { email: input, password } = body && typeof body === "object" ? body as Record<string, unknown> : {};
  const email = typeof input === "string" ? input.trim().toLowerCase() : "";
  const fields: Record<string, string> = {};
  if (email.length > 254 || !/^[^\s\x00-\x1f\x7f@]+@[^\s\x00-\x1f\x7f@]+\.[^\s\x00-\x1f\x7f@]+$/u.test(email)) {
    fields.email = "Enter a valid email address.";
  }
  if (typeof password !== "string" || !password || Buffer.byteLength(password) > 1024) {
    fields.password = "Enter a password of up to 1024 bytes.";
  } else if (registering && Array.from(password).length < 15) {
    fields.password = "Use at least 15 characters.";
  }
  if (Object.keys(fields).length) {
    response.status(400).json({ error: { code: "INVALID_FIELDS", message: "Check the submitted fields.", fields } });
    return;
  }
  return { email, password: password as string };
}

export async function authRouter(pool: Pool, production: boolean) {
  const router = express.Router();
  const name = production ? "__Host-crm_session" : "crm_session";
  const cookie: CookieOptions = { path: "/", httpOnly: true, secure: production, sameSite: "lax" };
  const dummy = await argon2.hash(randomBytes(32), hashOptions);
  const tokenFrom = (request: Request) => {
    const value = parse(request.headers.cookie ?? "")[name];
    return value && /^[A-Za-z0-9_-]{43}$/.test(value) ? value : undefined;
  };

  router.post("/auth/register", limiter(10), async (req, res) => {
    const input = credentials(req.body, true, res);
    if (!input) return;
    const hash = await argon2.hash(input.password, hashOptions);
    const session = await establishSession(pool, { email: input.email, hash }, tokenFrom(req));
    if (!session) {
      res.status(409).json({ error: { code: "EMAIL_IN_USE", message: "This email is already registered." } });
      return;
    }
    res.cookie(name, session.token, { ...cookie, maxAge: sessionLifetimeMs }).status(201).json(session.profile);
  });

  const accountLimit = rateLimit({
    limit: 10, windowMs: 15 * 60_000, standardHeaders: "draft-8", legacyHeaders: false,
    skipSuccessfulRequests: true, message: rateError,
    keyGenerator: (_req, res) => digest(res.locals.login.email).toString("hex")
  });
  router.post("/auth/login", limiter(60), (req, res, next) => {
    const input = credentials(req.body, false, res);
    if (!input) return;
    res.locals.login = input;
    next();
  }, accountLimit, async (req, res) => {
    const { email, password } = res.locals.login;
    const account = await findAccount(pool, email);
    const valid = await argon2.verify(account?.password_hash ?? dummy, password);
    if (!valid || !account) {
      res.status(401).json({ error: { code: "INVALID_CREDENTIALS", message: "Invalid email or password." } });
      return;
    }
    const session = await establishSession(pool, { id: account.id, email: account.email }, tokenFrom(req));
    if (!session) throw new Error("Session creation failed");
    res.cookie(name, session.token, { ...cookie, maxAge: sessionLifetimeMs }).json(session.profile);
  });

  router.use(async (req, res, next) => {
    const token = tokenFrom(req);
    const profile = token && await sessionProfile(pool, token);
    if (!profile) {
      res.status(401).json({ error: { code: "UNAUTHENTICATED", message: "Sign in to continue." } });
      return;
    }
    res.locals.profile = profile;
    next();
  });
  router.get("/auth/me", (_req, res) => { res.json(res.locals.profile); });
  router.post("/auth/logout", async (req, res) => {
    await revokeSession(pool, tokenFrom(req)!);
    res.clearCookie(name, cookie).status(204).end();
  });
  return router;
}
