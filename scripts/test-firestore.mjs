// Runs the API tests against a real Firestore database that holds nothing else.
// The tests empty that database before and after, so this refuses the default database.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

let project = process.env.GOOGLE_CLOUD_PROJECT;
if (!project) {
  try {
    project = JSON.parse(readFileSync(".firebaserc", "utf8")).projects?.default;
  } catch {
    // No .firebaserc yet.
  }
}
if (!project) {
  console.error("No Firebase project. Run `npx firebase use --add <project-id>` or set GOOGLE_CLOUD_PROJECT.");
  process.exit(1);
}

const database = process.env.NINEBOX_FIRESTORE_DATABASE || "nine-box-test";
if (database === "(default)") {
  console.error("Refusing to run tests against the default database, which holds the real data.");
  process.exit(1);
}

console.log(`Testing against Firestore database "${database}" in project ${project}`);
const run = spawnSync("npx", ["vitest", "run", "tests/api.test.ts", "--testTimeout=30000", "--hookTimeout=60000"], {
  stdio: "inherit",
  env: { ...process.env, GOOGLE_CLOUD_PROJECT: project, NINEBOX_STORE: "firestore", NINEBOX_FIRESTORE_DATABASE: database },
});
process.exit(run.status ?? 1);
