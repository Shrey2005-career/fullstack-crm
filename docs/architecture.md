# How the CRM works

The browser owns navigation and drafts. Express decides which records a request may touch. PostgreSQL enforces relationships and supplies the dashboard directly from those records.

## From a click to a response

Consider changing a lead from Proposal to Won.

1. React Router keeps the stage filter and page in the URL. The card disables its labeled selector and sends `PATCH /api/v1/leads/:id` through the shared fetch client with a JSON stage and same-origin credentials.
2. Express sets `Cache-Control: no-store` for the API. Writes require an exact Origin match or, when absent, a matching Referer origin. Cross-site Fetch Metadata also causes a 403. JSON parsing has an 8 KiB limit.
3. The auth router handles registration and login before its session guard. For protected calls the guard resolves the cookie to a profile or returns 401. Downstream routes use `res.locals.profile.id`.
4. The lead route validates the UUID, allowed fields and stage. The repository binds values through the shared `pg` pool and updates the row matching both owner and ID. A missing or unowned row yields 404. Unexpected errors produce a generic 500 response.
5. On success the board refetches the page. The card leaves a Proposal-only view and an out-of-range page redirects to the last valid page. On failure the original stage remains and the card displays an error.

Vite proxies `/api` during development and preserves Host. After a full build, Express serves static files and returns the SPA entry point for eligible HTML routes. Sharing an origin simplifies cookies and browser requests. It also couples the built server to the location of `frontend/dist`.

## Authentication and sessions

Registration trims and lowercases email, validates credentials and hashes passwords with Argon2id. A transaction inserts the account and issues its first session. A uniqueness conflict rolls back and returns 409. Login verifies against a dummy hash for unknown accounts and uses the same 401 message as a wrong password.

Session issuance removes expired rows, revokes any presented valid-format token and inserts a digest of a fresh 32-byte random token in the transaction. The browser receives the raw token in an HttpOnly, SameSite=Lax cookie scoped to `/`. Production uses Secure and a host-only `__Host-` name. Each protected request checks the SHA-256 digest and fixed seven-day expiry. Logout deletes the current digest and clears the cookie. Other devices can stay signed in.

React checks `GET /auth/me` at startup. A failed connection offers retry. A protected 401 clears the current identity, while a session version check prevents an old response from clearing a newer login. BroadcastChannel signals other tabs to recheck after authentication changes. The route guard is a navigation aid. Server authorization applies even when callers bypass React.

## Data model and ownership

| Table | Invariants |
| --- | --- |
| `users` | UUID key, unique lowercase email without whitespace and an Argon2id hash prefix check. |
| `sessions` | 32-byte digest key, expiry after creation and a user reference with cascading deletion. |
| `customers` | UUID key, nonblank name, optional company, email and phone. Owner references a user with restricted deletion. The pair `(owner_id, id)` is unique. |
| `leads` | UUID key, nonblank title and one of five stages, defaulting to `new`. The pair `(owner_id, customer_id)` must match a customer pair. |

The composite foreign key rejects cross-account creation and reassignment, even when the customer UUID exists. Malformed customer IDs return 400. A well-formed ID that is missing or belongs to someone else returns 404. Deleting a referenced customer returns 409, including for closed leads. Users can delete an unreferenced customer from its detail page. Removing leads requires the API.

Ownership predicates apply to reads, mutations, joins and counts. The schema protects relationships, but there is no row-level security policy. New queries must include the owner. Integration tests exercise two-account isolation.

## Lists and dashboard

Customer search matches literal case-insensitive substrings in name, company and email. Lead filters combine stage and customer ID. Each list uses one statement for matching total and page, ordered by creation time then UUID descending. The UI requests 25 rows at a time. Offset pagination supports shareable page numbers but concurrent inserts can shift page boundaries.

`GET /api/v1/dashboard` runs one statement with an owner-scoped customer subquery and filtered lead counts. One statement gives the counts a common snapshot. New, Qualified and Proposal are open. Won and Lost are closed. Empty stages return zero. Moving Proposal to Won reduces open leads by one and leaves total leads unchanged. Reopening reverses that change.

The dashboard reloads on entry. There are no live subscriptions or precomputed counters. This avoids synchronization jobs at the cost of performing the aggregation on each request.

## Migration discipline

`backend/src/db/migrate.ts` sorts SQL filenames, normalizes CRLF to LF and hashes each file with SHA-256. On one connection it starts a transaction, restricts the local search path to `pg_catalog` and takes a transaction-scoped advisory lock. Concurrent runners using that lock serialize.

`public.schema_migrations` records filename, checksum and application time. The recorded sequence must match the beginning of the local file list. The runner executes all pending SQL and inserts tracking rows before one commit. A mismatch or SQL failure rolls back the batch. Append new numbered files and keep applied migrations unchanged. This approach requires transactional SQL and provides no automatic down migrations.
