# CRM frontend plan

> Historical planning document. See [the current architecture](architecture.md) for implemented behavior.

Build a single React and TypeScript application with Vite. Use React Router for navigation and protected routes, plain CSS for layout and form styling, and the browser's fetch API to communicate with the Node.js backend. Organize the application by feature so that each page, its domain components, and its requests can evolve together.

## Pages and components

| Route | Page | Main components and interactions |
| --- | --- | --- |
| `/login` | Sign in | `LoginForm` collects credentials, shows submission errors, and returns the user to their intended internal route after sign-in. Default to the dashboard. |
| `/dashboard` | Dashboard | `SummaryCards` displays customer and open-lead totals. `PipelineSummary` shows counts by stage and links each stage to the corresponding filtered pipeline. |
| `/customers` | Customer directory | `CustomerTable` lists customers and links to their records. Keep search and page number in the URL so returning from a record restores the list. Provide an add-customer action. |
| `/customers/new`, `/customers/:customerId/edit` | Create or edit customer | Both routes use `CustomerForm`. Show field errors inline, retain entered values on failure, and open the customer record after a successful save. |
| `/customers/:customerId` | Customer record | `CustomerDetails` shows contact information and an edit action. Handle missing records with a link back to the directory. |
| `/leads` | Lead pipeline | `PipelineBoard` groups `LeadCard` items by stage. A labeled stage selector supports keyboard operation. A stage filter in the URL also supports links from the dashboard. |
| `/leads/new`, `/leads/:leadId/edit` | Create or edit lead | Reuse `LeadForm` for lead details and stage selection. Return to the pipeline after saving. |

Route `/` to the dashboard. Place signed-in pages under one `AppShell` with navigation, a sign-out action, and a main content area. Give unmatched routes a fallback page with a link home.

## State and backend integration

- Keep session status and the current user in a small React context. A route guard waits for the initial session check before rendering a protected page or redirecting to sign-in. Plan for a same-origin API using a server-managed HttpOnly session cookie. The backend must authorize each request.
- Let each page load its data through a feature-specific API module. Use a shared HTTP client for response parsing and consistent error handling. Keep form drafts and pending submissions local to their components. Ignore stale search responses when the user changes the query.
- Request dashboard aggregates from the backend so totals cover all records, including customers outside the current page. Use the same stage identifiers and order for dashboard counts, lead forms, and the board.
- Confirm a stage change with the backend before moving the card. Disable the selector while saving and keep the original stage visible if the update fails. Load fresh summaries when the dashboard opens.
- Distinguish loading, empty, and failed requests. For example, offer to create a lead when the pipeline is empty and offer to clear the filter when a selected stage has no matches. Display a retry action when loading fails.

## Proposed folder structure

```text
frontend/
  index.html
  src/
    main.tsx                 Application entry point
    app/                     Router, AppShell, navigation, fallback page
    features/
      auth/                  Login page, LoginForm, session context, route guard, auth API
      customers/             Directory, record and form pages, customer components and API
      leads/                 Pipeline and form pages, stage controls and lead API
      dashboard/             Summary page, cards, pipeline summary and dashboard API
    shared/
      api/                   HTTP client and common request errors
      ui/                    Reused loading, empty and error displays
    styles/                  Base styles, layout rules and shared form styling
```

Keep feature types beside their owning API module. Share a type when two features consume the same backend contract, as with pipeline stages. Confirm the session flow, stage definitions, and dashboard count definitions with the backend before implementing the pages.
