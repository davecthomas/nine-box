// Cloud Functions entry. Firebase Hosting rewrites /api/** here (see firebase.json), keeping the path,
// so the Hono app sees the same URLs it sees locally. Bundled into functions/lib by scripts/build-functions.mjs.
import { getRequestListener } from "@hono/node-server";
import { onRequest } from "firebase-functions/v2/https";
import { app } from "./app.js";

// @hono/node-server reads the body from req.rawBody, which Cloud Functions has already buffered.
const listener = getRequestListener(app.fetch);

export const api = onRequest(
  {
    region: "us-central1",
    // Hosting calls the function without credentials, so it must allow public invocation. The app checks sessions itself.
    invoker: "public",
    secrets: ["NINEBOX_CONFIG"],
    memory: "256MiB",
    maxInstances: 5,
  },
  (req, res) => listener(req, res),
);
