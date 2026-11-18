import express from "express";
import { fileURLToPath } from "node:url";

const app = express();
const frontend = fileURLToPath(new URL("../../frontend/dist/", import.meta.url));
app.use(express.static(frontend));

const port = Number(process.env.PORT ?? 3000);
app.listen(port, () => console.log(`CRM server listening on port ${port}`));
