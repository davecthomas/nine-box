/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Local sign-in only. Deployed, the app reads Firebase's config from /__/firebase/init.json. */
  readonly VITE_FIREBASE_API_KEY?: string;
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string;
  readonly VITE_FIREBASE_PROJECT_ID?: string;
  readonly VITE_FIREBASE_APP_ID?: string;
  readonly VITE_ALLOWED_DOMAIN?: string;
}
