# CRM portfolio notes

A private sales workspace where a user can find contacts, track multiple opportunities per customer and follow dashboard counts into a filtered pipeline. The project uses React, TypeScript, Express and PostgreSQL. AI agents assisted with development and release review.

## Résumé bullets

- Built a full-stack CRM with AI coding assistance, connecting React forms and URL-based search, filters and pagination to an Express API.
- Implemented PostgreSQL-backed sessions, owner-scoped queries and a composite foreign key that prevents leads from linking to another account’s customers.
- Verified authentication, record isolation and pipeline changes with 22 backend integration tests, seven frontend tests and two Chrome workflows covering built assets and the Vite proxy.

## GitHub listing

**Description**

Full-stack CRM with private customer records, a five-stage sales pipeline and a PostgreSQL dashboard, built with React, TypeScript and Express.

**Suggested topics**

`crm` `sales-pipeline` `react` `typescript` `nodejs` `express` `postgresql` `vite` `playwright`

## Two-minute demonstration

Use a disposable local database with fictional contacts. Prepare one Proposal lead before the demo. Start signed in and keep credentials off screen.

| Time | Action and talking point |
| --- | --- |
| 0:00–0:15 | Open Dashboard. Point out total versus open leads and note the Proposal count. |
| 0:15–0:35 | Search Customers by company. Open a record, edit its phone number and return to the directory. Show the retained search in the URL. |
| 0:35–0:55 | Open Pipeline and choose Add lead. Search for that customer, select the record and save a new opportunity. All leads start in New. |
| 0:55–1:15 | Move the new card to Proposal. Open Dashboard and follow the Proposal count to the filtered board. |
| 1:15–1:40 | Change the new opportunity to Won. It leaves the filter. Revisit Dashboard and explain why open leads fell by one while total leads stayed constant since the previous view. |
| 1:40–2:00 | Show the customer deletion confirmation and the linked-lead restriction using the disposable record. Explain that lead deletion is API-only. Sign out. |

## Interview preparation

Be ready to trace an actual request through [the architecture](architecture.md) and explain these decisions.

- **Who authorizes a change?** React controls navigation. Express resolves a server session and scopes SQL by owner. The composite key separately protects customer links. Explain why knowing a UUID gives no access.
- **Why store a session digest?** A random token travels in an HttpOnly cookie. A database lookup supports immediate revocation and fixed expiry, with a database read per protected request. Argon2id serves a different purpose for human-chosen passwords.
- **Why can board and dashboard numbers differ?** The board groups one filtered page. A single dashboard query counts every owned lead in one snapshot. Explain what happens on reopening.
- **What happens on a failed migration?** The advisory lock coordinates runners and checksums detect edits. Pending changes and their tracking rows roll back together.
- **What remains unproven?** Local tests exercise real PostgreSQL and Chrome. They do not establish production capacity, operational resilience or comprehensive security. Rate limits are process-local.
- **How was AI used?** Describe which decisions you made, what the agents proposed or implemented, what you checked personally and which evidence came from automated tests. Use only claims you can substantiate. A separate agent reviewed the publication work.
