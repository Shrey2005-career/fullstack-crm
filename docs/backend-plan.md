# CRM backend plan

> Historical planning document. See [the current architecture](architecture.md) for implemented behavior.

Use one Node.js process running Express and one PostgreSQL database. Serve the browser and API under the same origin. Group the API by feature and use a shared PostgreSQL connection pool, parameterized SQL, and versioned SQL migrations. The dashboard can read the same tables that customer and lead requests update.

## Scope and ownership

Assume each registered user owns a private customer list and pipeline. Team sharing would require a workspace and membership model. A customer represents an individual or business contact, including prospects. A lead represents one sales opportunity for a customer, so the same customer can have several leads.

## API contract

All paths below are relative to `/api/v1`. Registration and login are public. All other endpoints require a valid session. Derive ownership from the session on every query, including dashboard aggregates. Return 404 for missing records and records belonging to another user.

| Method and path | Request and result |
| --- | --- |
| POST /auth/register | Accept email and password. Create the user and session together, set the session cookie, and return the public user profile with 201. |
| POST /auth/login | Accept email and password, issue a fresh session cookie, and return the profile. Use the same 401 response for an unknown email and an incorrect password. |
| GET /auth/me | Return the current user's ID and email. |
| POST /auth/logout | Revoke the current session, clear the cookie, and return 204. |
| GET /customers | List the user's customers. Optional `q` searches name, company, and email. |
| POST /customers | Accept a required name and optional company, email, and phone. Return the created customer with 201. |
| GET /customers/:id | Return one customer. |
| PATCH /customers/:id | Update supplied contact fields and return the customer. |
| DELETE /customers/:id | Return 204 on deletion or 409 if any leads still reference the customer. |
| GET /leads | List opportunities with customer ID and name. Allow filters by stage and customer ID. |
| POST /leads | Accept a title and an owned customer ID. Start the lead in the new stage and return it with 201. |
| GET /leads/:id | Return one opportunity with its customer ID and name. |
| PATCH /leads/:id | Update title, customer ID, or stage and return the lead. Verify ownership of any replacement customer. |
| DELETE /leads/:id | Delete the opportunity and return 204. |
| GET /dashboard | Return customer count, total lead count, open lead count, and counts by stage. Include zero for empty stages. |

Use the stage values `new`, `qualified`, `proposal`, `won`, and `lost`. The first three count as open. Allow moves between any two stages, including reopening a closed opportunity. Compute dashboard counts in one SQL statement so the totals reflect the same snapshot.

Both list endpoints accept `limit` (default 25, maximum 100) and `offset` (default 0). Return `items` and the total matching count, ordered by creation time descending with ID as a tie-breaker. Return 400 for invalid fields, filters, or pagination, 401 for a missing or expired session, and 409 for duplicate registration. Use a consistent error object containing a stable code and a readable message.

## Database entities

| Table | Fields and constraints |
| --- | --- |
| users | UUID primary key, required normalized email with a unique constraint, password hash, creation timestamp. |
| sessions | Unique digest of a random session token, user foreign key, creation and expiration timestamps. Deleting a user cascades to sessions. |
| customers | UUID primary key, required owner foreign key to users, required name, optional company, email and phone, creation and update timestamps. Add a unique constraint on the pair of owner ID and customer ID for the lead relationship. |
| leads | UUID primary key, required owner ID, customer ID, title and stage, creation and update timestamps. Constrain stage to the five API values. A composite foreign key from owner ID and customer ID to customers prevents cross-owner links and restricts deletion of referenced customers. |

Index customers by owner and creation time, leads by owner and stage, and leads by owner and customer ID. Hash passwords with Argon2id. Give each session a fixed expiry, store only the token digest, and send the raw token in an HttpOnly, Secure, SameSite=Lax cookie in production. Reject cross-origin browser writes, rate-limit login and registration, and keep credentials and tokens out of logs.

## Proposed backend folder structure

```text
backend/
  src/
    server.js              Process startup and graceful shutdown
    app.js                 Express setup and route registration
    config.js              Validate runtime settings
    db/pool.js             Shared PostgreSQL connections
    middleware/            Session checks, origin checks, error responses
    features/
      auth/                Registration, login, and session lifecycle
      customers/           Contact management and search
      leads/               Opportunity management and stage changes
      dashboard/           Read-only aggregate query
  migrations/              Ordered SQL schema changes
  tests/integration/       HTTP contract tests against PostgreSQL
```

Keep route handling and input validation in each feature's routes file and SQL in its repository file. Use a service function when a workflow coordinates multiple writes, such as registration. Integration tests should cover session expiry and logout, cross-user access, customer deletion with linked leads, and dashboard counts after a lead changes stage.
