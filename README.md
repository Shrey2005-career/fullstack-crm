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

For database access, use a local PostgreSQL instance with a database and login you control. Copy `backend/.env.example` to `backend/.env`, replace `DATABASE_URL` with that database's connection URL, then run `npm run db:check -w backend`. The check runs `SELECT 1`. Both development servers can start before you configure PostgreSQL.

Vite forwards requests under `/api` to port 3000 during development. If you change `PORT` in the backend environment, update the proxy target in `frontend/vite.config.ts` too.
