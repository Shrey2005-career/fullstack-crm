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

Run `npm run db:check -w backend` from the repository root, or `npm run db:check` from `backend/`. Both commands load the same root `.env` and run `SELECT 1`. A value already set in the process environment takes precedence. Both development servers can start before you configure PostgreSQL.

Vite forwards requests under `/api` to port 3000 during development. If you change `PORT` in the backend environment, update the proxy target in `frontend/vite.config.ts` too.
