import { serve } from "@hono/node-server";
import { app } from "./app.js";
import { authEnabled } from "./auth.js";

const port = Number(process.env.API_PORT ?? 8787);
serve({ fetch: app.fetch, port }, () => {
  const store = process.env.NINEBOX_STORE === "firestore" ? "Firestore" : "local data in .data/store.json";
  console.log(`API on http://localhost:${port}/api (${store}, sign-in ${authEnabled() ? "on" : "off"})`);
});
