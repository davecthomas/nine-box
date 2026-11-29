// Bundles the API into functions/lib/index.js for Cloud Functions.
// firebase-admin and firebase-functions stay external; functions/package.json installs them in the cloud.
import { build } from "esbuild";

await build({
  entryPoints: ["server/functions.ts"],
  outfile: "functions/lib/index.js",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  external: ["firebase-admin", "firebase-admin/*", "firebase-functions", "firebase-functions/*"],
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
  logLevel: "info",
});
