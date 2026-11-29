import type { App } from "firebase-admin/app";

/** The Firebase Admin app. In Cloud Functions it picks up the project and credentials on its own. */
export async function adminApp(): Promise<App> {
  const { getApps, initializeApp } = await import("firebase-admin/app");
  return getApps()[0] ?? initializeApp();
}
