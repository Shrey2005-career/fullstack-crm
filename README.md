# Full-stack CRM

This project will be a full-stack customer relationship management (CRM) application with a web frontend and a Node.js backend.

## Local development

Install Node.js 24 or later with npm. From the repository root, run `npm ci` to install both workspaces from the lockfile.

Start each app in its own terminal.

| Command from the repository root | Result |
| --- | --- |
| `npm run dev -w frontend` | Starts Vite with hot reload. Open the local URL printed in the terminal. |
| `npm run dev -w backend` | Starts Express on port 3000 and restarts it when the source changes. |
| `npm run typecheck` | Checks TypeScript in both workspaces. |
| `npm run build` | Builds the browser assets in `frontend/dist` and compiles the server into `backend/dist`. |
| `npm start -w backend` | Runs the compiled server. After a full build, open http://localhost:3000 to see the frontend served by Express. |

For local PostgreSQL access, keep `.env` beside the root `package.json`. For a new setup, copy the root `.env.example` to `.env` and fill in your connection details. When assembling `DATABASE_URL`, percent-encode the raw password once. For example, a literal `#` becomes `%23` and a literal `%` becomes `%25`. Keep URL separators such as `://`, `@` and `/` intact.

Run `npm run db:check -w backend` from the repository root, or `npm run db:check` from `backend/`. Both commands load the same root `.env` and run `SELECT 1`. A value already set in the process environment takes precedence. The backend requires a configured database URL. Run `npm run db:migrate -w backend` before using authentication.

Vite forwards requests under `/api` to the backend and preserves the browser's Host header. Both processes read `PORT` from the root `.env`, defaulting to 3000. Restart both after changing the port.

## Authentication

In production, set `NODE_ENV=production` and `APP_ORIGIN` to the public HTTPS origin, including any non-default port and omitting the trailing slash. Terminate TLS at the server or its reverse proxy. In local HTTP development, the backend checks the request host by default. Set `APP_ORIGIN` to the browser origin if the development proxy rewrites the host. API writes require a matching Origin or Referer header. Clients making direct HTTP calls should send Origin.

Registration accepts passwords from 15 characters up to 1024 UTF-8 bytes. Sessions expire seven days after issuance. Signing in replaces the session presented by that browser. Logout revokes its current session.

The single server process limits registration to 10 requests and login to 60 requests per client IP per 15 minutes. Login also limits failed attempts to 10 per normalized email in that window. Counters reset on process restart. Behind a reverse proxy, set `TRUSTED_PROXY_IPS` to a comma-separated list of its literal IP addresses so each client receives its own quota. Configure the edge proxy to overwrite incoming `X-Forwarded-For` with the client address. Express ignores forwarded addresses by default.

### Tests

Provision a dedicated PostgreSQL database named `crm_test`. Set `TEST_DATABASE_URL` in the test process environment to its connection URL without query parameters, then run `npm test -w backend` from the repository root. The suite verifies the connected database name, applies migrations there, and removes its own test accounts after the run.

Run `npm test -w frontend` for the shared API client and return-route tests. After `npm run build`, run `npm run test:browser -w frontend` with the same test database configuration and an installed Chrome browser. Set `BROWSER_CHANNEL=msedge` to use Edge. The browser suite runs against Express-served assets and the Vite proxy on loopback.
