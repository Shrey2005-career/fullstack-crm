# CRM implementation contract

> Historical planning document. See [the current architecture](architecture.md) for implemented behavior. The original deletion scope below changed. Customers can be deleted in the UI. Lead deletion remains API-only.

## Stack and four features

One React and TypeScript app uses Vite, React Router, plain CSS and browser fetch. One Node.js process runs Express and serves the app and API under the same origin. PostgreSQL uses a shared connection pool, parameterized SQL and versioned SQL migrations.

| Feature | User workflow |
| --- | --- |
| Authentication | Register, sign in, restore a session on refresh and sign out. |
| Customers | Search the directory, open a contact, and create or edit a contact. |
| Leads | Create opportunities for customers, edit details and move cards between stages. A customer can have several leads. |
| Dashboard | See customer and open-lead totals and follow a stage count to the filtered pipeline. |

## HTTP contract

Paths are relative to `/api/v1`. Send JSON for request bodies. Successful reads, login and updates return 200. Return single objects directly, lists as `{items, total}`, and 204 responses with an empty body. JSON keys use camelCase and IDs are UUID strings.

| Object | Response fields |
| --- | --- |
| Profile | `id, email` |
| Customer | `id, name, company, email, phone, createdAt, updatedAt` |
| Lead | `id, title, customerId, customerName, stage, createdAt, updatedAt` |
| Dashboard | `customerCount, totalLeadCount, openLeadCount, countsByStage` |

Timestamps are UTC ISO 8601 strings. Optional contact fields default to null. PATCH changes only supplied fields. Send null to clear an optional field. Customer names and lead titles must contain non-whitespace text.

| Method and path | Request | Success |
| --- | --- | --- |
| POST /auth/register | Email and password as `email, password` | 201 profile and session cookie |
| POST /auth/login | `email, password` | Profile and fresh session cookie |
| GET /auth/me | — | Profile |
| POST /auth/logout | — | Revoke session, clear cookie, return 204 |
| GET /customers | Optional `q, limit, offset`. Search name, company and email | Customer list |
| POST /customers | Required `name`, optional `company, email, phone` | 201 customer |
| GET /customers/:id | — | Customer |
| PATCH /customers/:id | Any supplied customer contact fields | Updated customer |
| DELETE /customers/:id | — | 204, or 409 if a lead references the customer |
| GET /leads | Optional `stage, customerId, limit, offset`. Combine supplied filters | Lead list |
| POST /leads | Required `title, customerId` | 201 lead in stage `new`. A supplied stage returns 400 |
| GET /leads/:id | — | Lead |
| PATCH /leads/:id | Any supplied `title, customerId, stage` | Updated lead |
| DELETE /leads/:id | — | 204 |
| GET /dashboard | — | Dashboard for the signed-in user |

Errors use `{error: {code, message, fields?}}` with a stable machine-readable code, a readable message and optional field-to-message entries for inline errors. Return 400 for invalid fields, filters or pagination, 401 for invalid credentials or a missing or expired session, 404 for missing or unowned records, and 409 for duplicate registration or blocked customer deletion. Unknown emails and incorrect passwords receive the same login error.

## Sessions and ownership

Only registration and login are public API endpoints. Normalize emails, enforce uniqueness, hash passwords with Argon2id and create the user and initial session together. Give sessions a fixed expiry, store only a digest of the random token and use an HttpOnly, SameSite=Lax cookie with Secure in production. Reject cross-origin browser writes, rate-limit registration and login, and keep credentials and tokens out of logs.

The four tables are `users`, `sessions`, `customers` and `leads`. Each session belongs to a user. Every customer and lead has an owner. Derive the owner from the session for every CRM operation, including lists and counts. Verify the customer on lead creation and reassignment. An unknown or unowned customer reference returns 404. A composite foreign key on owner and customer ID enforces the same-owner relationship and restricts customer deletion.

## Stages, pages and counts

- Use this stage order everywhere: `new`, `qualified`, `proposal`, `won`, `lost`. The server sets the initial stage. Editing permits any transition, including reopening a closed lead.
- Both list endpoints accept integer `limit` (1–100, default 25) and `offset` (at least 0, default 0). Apply ownership and filters first. Return the matching count in `total`, order by `createdAt DESC, id DESC`, then slice the items. An offset beyond the result returns an empty array and the matching total.
- The directory and pipeline use one-based URL `page` (default 1), page size 25 and `offset = (page - 1) * 25`. Preserve search or filters in the URL and reset to page 1 when they change. Group the current lead page into columns and show its range and matching total.
- Fetch the dashboard on entry. Compute all counts across the owner's records in one SQL statement. `countsByStage` maps every stage to an integer, including zero. Its five values sum to `totalLeadCount`. The first three sum to `openLeadCount`. Each stage links to `/leads?stage=<stage>`.

## Browser integration and decisions

- Add `/register` alongside `/login` so a new user can enter the CRM. Either success establishes a session. On startup, wait for `/auth/me` before routing. After sign-in, restore the intended internal route or default to `/dashboard`. A protected request returning 401 clears session state. A login 401 stays on the form.
- Keep the planned customer and lead routes. Customer saves open the record. Lead saves return to the pipeline. Keep delete endpoints API-only for the initial release to preserve the planned UI scope.
- The shared lead form displays **New** on creation and enables stage selection on edit, resolving the plans' disagreement over initial stage selection. Its customer picker searches and pages through the directory so every owned customer is reachable. Link to customer creation when the user has none.
- Use feature-specific requests through one shared client. Skip JSON parsing on 204. Keep form values on failure, display field errors inline, and ignore stale search responses. Give loading, empty and error states distinct UI, with retry on load failure.
- On a card move, disable the labeled stage selector during PATCH and keep the original stage on failure. On success, reload the filtered page so cards leaving a stage disappear from that view. If the page is now past the end, return to the last available page.
