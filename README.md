# CRM · Customer directory and sales pipeline

A full-stack CRM for tracking contacts and sales opportunities in a private account. Start with a customer, attach one or more leads, then follow the dashboard counts back to the opportunities behind them.

![Sales pipeline with nine fictional opportunities across five stages](docs/screenshots/pipeline.png)

## What works today

- **Accounts** — Register, sign in, restore a session on refresh and sign out. Protected pages return you to your intended internal route after authentication.
- **Customers** — Search names, companies and emails. Create, view, edit and delete contacts. The UI asks for confirmation and the API blocks deletion while any lead references the customer.
- **Pipeline** — Create leads in New, edit or reassign them and move them between New, Qualified, Proposal, Won and Lost. Filter by stage. **Lead deletion is API-only** via `DELETE /api/v1/leads/:id`.
- **Dashboard** — See customers, total leads, open leads and every stage count. Select a stage to open that filtered pipeline. Counts cover the account, while the board groups only the current page of up to 25 leads.

| Dashboard | Customer directory |
| --- | --- |
| [![Dashboard with six open leads](docs/screenshots/dashboard.png)](docs/screenshots/dashboard.png) | [![Searchable directory of fictional contacts](docs/screenshots/customers.png)](docs/screenshots/customers.png) |

Screenshots use fictional records from an isolated database. See the [two-minute walkthrough and interview notes](docs/portfolio.md).

## Architecture

Two npm workspaces share TypeScript and one lockfile. The React 19 client uses React Router, browser fetch and plain CSS. Node.js runs Express 5 with `pg` and parameterized SQL. PostgreSQL stores business records and sessions.

```mermaid
flowchart LR
    UI[React in Chrome or another browser] -->|Development| V[Vite]
    V -->|Proxy /api| E[Express]
    UI -->|Built app and /api/v1| E
    E --> Auth[Origin and session checks]
    Auth --> Routes[Feature routes]
    Routes --> SQL[Repositories and pg pool]
    SQL --> DB[(PostgreSQL)]
    E --> Static[frontend/dist]
```

[Architecture and trade-offs](docs/architecture.md) explains how ownership, migrations and dashboard counts work.

```text
frontend/
  src/              app shell, feature pages, shared API client and stages
  tests/            API client and real-browser workflows
backend/
  src/              Express app, server, database tools and feature modules
  migrations/       ordered SQL files 001–004
  tests/integration/ HTTP tests against PostgreSQL
docs/               architecture, historical plans, portfolio and screenshots
```

## Run locally

Install Node.js 24 or later with npm and a running PostgreSQL server with `psql`. The release check used PostgreSQL 18. For browser tests install Google Chrome or Microsoft Edge. Run npm commands from the repository root.

1. Clone the repository, enter its directory and run `npm ci`. This installs both workspaces, including the native Argon2 package.
2. On a fresh local PostgreSQL instance, connect as an administrator with `psql -h 127.0.0.1 -U postgres -d postgres`. Run these commands inside psql. Choose a local password at the prompt. Skip creation of resources you already have.

   ```sql
   CREATE ROLE crm_app LOGIN;
   \password crm_app
   CREATE DATABASE crm_dev OWNER crm_app;
   CREATE DATABASE crm_test OWNER crm_app;
   \q
   ```

3. Copy `.env.example` to `.env` beside the root `package.json` using `Copy-Item .env.example .env` in PowerShell or `cp .env.example .env` in a POSIX shell. Keep existing settings if already configured. Replace the placeholders below with your local values. Percent-encode the password once, including `#` as `%23` and `%` as `%25`. Leave URL separators intact.

   ```dotenv
   PORT=3000
   DATABASE_URL=postgresql://<role>:<encoded-password>@127.0.0.1:5432/crm_dev
   ```

4. Check connectivity and apply migrations before registering. The check runs `SELECT 1`. Migration reruns verify recorded checksums and apply only pending files.

   ```sh
   npm run db:check -w backend
   npm run db:migrate -w backend
   ```

5. In separate terminals run `npm run dev -w backend` and `npm run dev -w frontend`. Open the local URL Vite prints, usually http://localhost:5173. Choose **Create an account** and use a password of at least 15 characters and at most 1,024 UTF-8 bytes. The initial dashboard links to customer creation.

Express listens without a host restriction. Local HTTP may be reachable from other machines, so use a trusted network and restrict access to the development ports.

### Configuration

Backend development, start and database scripts load the root `.env`. Process variables take precedence. Vite reads the backend port for its proxy. Restart both processes after a port change. Keep local credentials out of Git and browser configuration.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Required PostgreSQL URL for server and database scripts. |
| `PORT` | Express port, default `3000`. Also the Vite proxy target port. |
| `NODE_ENV` | Leave unset for local HTTP. Set to `production` for production cookie and origin rules. |
| `APP_ORIGIN` | Defaults locally to HTTP plus the request Host. Production requires `https://<public-host>` with any non-default port and no trailing slash. |
| `TRUSTED_PROXY_IPS` | Optional comma-separated literal proxy IPs. Forwarded addresses are ignored by default. |
| `TEST_DATABASE_URL` | Test process only. Dedicated `crm_test` URL with no query or fragment. |
| `BROWSER_CHANNEL` | Browser test channel, default `chrome`. Use `msedge` for Edge. |

### Build and test

```sh
npm run typecheck
npm run build
npm start -w backend
```

The build emits `frontend/dist` and `backend/dist`. Express serves both the compiled UI and API at http://localhost:3000 with local defaults. Building alone does not enable production mode. Stop the server with Ctrl+C.

Set `TEST_DATABASE_URL` in the **test shell**. Test scripts do not automatically load the root `.env`. Use a private shell or secret manager and replace placeholders before running.

```powershell
$env:TEST_DATABASE_URL = 'postgresql://<role>:<encoded-password>@127.0.0.1:5432/crm_test'
```

In a POSIX shell use `export TEST_DATABASE_URL='postgresql://<role>:<encoded-password>@127.0.0.1:5432/crm_test'`.

```sh
npm test -w backend
npm test -w frontend
npm run build
npm run test:browser -w frontend
git diff --check
```

The integration and browser suites check the connected database name, run migrations and clean up their own fixtures. The frontend unit tests exercise the API client and return destinations. Playwright Core launches the installed browser against Express assets and again through Vite. The workflows start their own servers.

## Security and release boundaries

Passwords use Argon2id. PostgreSQL stores SHA-256 digests of random session tokens. Cookies are HttpOnly and SameSite=Lax, with Secure and the `__Host-` prefix in production. Sessions expire after seven days. The API checks the write origin, limits JSON to 8 KiB and derives record ownership from the authenticated session. Direct write clients must supply a matching Origin or Referer.

Per 15 minutes, registration allows 10 requests per IP and login allows 60 per IP plus 10 failed attempts per normalized email. Counters live in one process and reset on restart. Behind a trusted proxy, configure it to overwrite incoming `X-Forwarded-For` and terminate TLS before forwarding to Express.

This is a portfolio MVP for individual accounts. There is no team sharing, password recovery or email verification. Potential follow-up work includes shared rate limiting, operational monitoring and backup restoration drills. Production deployment, load capacity and a comprehensive security assessment remain unverified.

The release review included a pattern-based Git history check and npm advisory audit. Windows Application Control previously blocked Codex Security on the review machine. Its setup check now passes, but a full automated source scan remains unverified.

## Development approach

AI assistance included planning, implementation support, documentation and verification. A separate read-only agent reviewed the release work. The [frontend plan](docs/frontend-plan.md), [backend plan](docs/backend-plan.md) and [implementation contract](docs/implementation-contract.md) preserve earlier decisions. Use the current code, tests and architecture notes for shipped behavior.
