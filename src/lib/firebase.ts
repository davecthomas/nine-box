import { initializeApp, type FirebaseOptions } from "firebase/app";
import {
  browserPopupRedirectResolver,
  GoogleAuthProvider,
  inMemoryPersistence,
  initializeAuth,
  signInWithPopup,
  signOut,
  type Auth,
} from "firebase/auth";
import { ApiError } from "./api";

// Google sign-in through Firebase Auth. The popup also asks for read access to Google Groups, so the
// server can check group membership with the person's own token. Firebase keeps nothing in the
// browser: once the server has issued its session cookie, the Firebase sign-in is dropped.

const GROUP_SCOPE = "https://www.googleapis.com/auth/cloud-identity.groups.readonly";
/** Optional: limits Google's account picker to this domain. The server enforces ALLOWED_DOMAIN either way. */
const DOMAIN = import.meta.env.VITE_ALLOWED_DOMAIN?.trim() ?? "";

/** Firebase Hosting serves the project's web config at this path. Locally, set VITE_FIREBASE_* instead. */
async function webConfig(): Promise<FirebaseOptions> {
  const env = import.meta.env;
  if (env.VITE_FIREBASE_API_KEY) {
    return { apiKey: env.VITE_FIREBASE_API_KEY, authDomain: env.VITE_FIREBASE_AUTH_DOMAIN, projectId: env.VITE_FIREBASE_PROJECT_ID, appId: env.VITE_FIREBASE_APP_ID };
  }
  const res = await fetch("/__/firebase/init.json");
  if (!res.ok) throw new Error("Firebase config not found");
  return res.json();
}

let authPromise: Promise<Auth> | null = null;

/** Loads Firebase ahead of the click, so the popup opens straight from the click and isn't blocked. */
export function prepareSignIn(): Promise<Auth> {
  authPromise ??= webConfig().then((cfg) =>
    initializeAuth(initializeApp(cfg), { persistence: inMemoryPersistence, popupRedirectResolver: browserPopupRedirectResolver }),
  );
  authPromise.catch(() => {
    authPromise = null;
  });
  return authPromise;
}

export type SignInResult = "ok" | "denied" | "canceled";

/** Call with the Auth from prepareSignIn(), directly from a click handler. */
export async function signIn(auth: Auth): Promise<SignInResult> {
  const provider = new GoogleAuthProvider();
  provider.addScope("email");
  provider.addScope(GROUP_SCOPE);
  provider.setCustomParameters(DOMAIN ? { hd: DOMAIN, prompt: "select_account" } : { prompt: "select_account" });
  let result;
  try {
    result = await signInWithPopup(auth, provider);
  } catch (e) {
    const code = (e as { code?: string }).code ?? "";
    if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request" || code === "auth/user-cancelled") return "canceled";
    throw e;
  }
  try {
    const accessToken = GoogleAuthProvider.credentialFromResult(result)?.accessToken;
    if (!accessToken) throw new Error("Google didn't return an access token");
    const res = await fetch("/api/auth/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken: await result.user.getIdToken(), accessToken }),
    });
    if (res.status === 403) return "denied";
    if (!res.ok) throw new ApiError(`Sign-in failed (${res.status})`, res.status);
    return "ok";
  } finally {
    await signOut(auth).catch(() => undefined);
  }
}
