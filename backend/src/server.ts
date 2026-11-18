import { createApp } from "./app.ts";
import { pool } from "./db/pool.ts";

const app = await createApp(pool);
const port = Number(process.env.PORT ?? 3000);
app.listen(port, () => console.log(`CRM server listening on port ${port}`));
