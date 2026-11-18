import express from "express";
import { fileURLToPath } from "node:url";
import { demoCustomers } from "./demo/customers.ts";

const app = express();
// Register this temporary, unauthenticated endpoint only in explicit development mode.
if (process.env.NODE_ENV === "development") {
  app.get("/api/v1/demo/customers", (_request, response) => {
    response.json({ items: demoCustomers, total: demoCustomers.length });
  });
}

const frontend = fileURLToPath(new URL("../../frontend/dist/", import.meta.url));
app.use(express.static(frontend));

const port = Number(process.env.PORT ?? 3000);
app.listen(port, () => console.log(`CRM server listening on port ${port}`));
