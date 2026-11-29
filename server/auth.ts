import type { Context, Hono, MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import { isDeployed } from "./env.js";

// Sign-in with Firebase Auth (Google), limited to members of one Google Group.
//
// 1. The browser signs in with a Google popup that also asks for read access to Google Groups.
// 2. It posts the Firebase ID token and the Google access token to /api/auth/session.
// 3. The server checks the ID token, then asks Google's Cloud Identity API, using the person's own
//    access token, whether they are in ACCESS_GROUP. Only then does it issue a session cookie.
//
// Sign-in is always on when deployed. Locally it is off unless NINEBOX_AUTH=on.

/** Firebase Hosting forwards only this cookie name to Cloud Functions. */
export const SESSION = "__session";
const SESSION_HOURS = 12;
/** The popup sign-in must be this recent when it is turned into a session. */
const MAX_SIGNIN_AGE_S = 5 * 60;
export const GROUP_SCOPE = "https://www.googleapis.com/auth/cloud-identity.groups.readonly";

export type User = { email: string; name: string };

type Claims = { email?: string; email_verified?: boolean; name?: string; auth_time?: number; firebase?: { sign_in_provider?: string } };

/** The Firebase Admin calls auth needs. Tests swap in fakes. */
export type AuthDeps = {
  verifyIdToken(idToken: string): Promise<Claims>;
  createSessionCookie(idToken: string, expiresInMs: number): Promise<string>;
  verifySessionCookie(cookie: string): Promise<Claims>;
  fetch: typeof fetch;
};

let deps: AuthDeps | null = null;

async function getDeps(): Promise<AuthDeps> {
  if (deps) return deps;
  const { getAuth } = await import("firebase-admin/auth");
  const { adminApp } = await import("./admin.js");
  const auth = getAuth(await adminApp());
  deps = {
    verifyIdToken: (t) => auth.verifyIdToken(t, true),
    createSessionCookie: (t, ms) => auth.createSessionCookie(t, { expiresIn: ms }),
    verifySessionCookie: (c) => auth.verifySessionCookie(c),
    fetch: (...args) => fetch(...args),
  };
  return deps;
}

export function setAuthDepsForTests(d: AuthDeps | null) {
  deps = d;
}

const env = () => ({
  group: process.env.ACCESS_GROUP?.trim().toLowerCase() ?? "",
  /** Email domain people must sign in with, such as example.com. Required: unset, nobody can sign in. */
  domain: process.env.ALLOWED_DOMAIN?.trim().replace(/^@/, "").toLowerCase() ?? "",
  /** Optional: the OAuth client Firebase uses for Google sign-in. When set, the access token must come from it. */
  oauthClientId: process.env.GOOGLE_OAUTH_CLIENT_ID?.trim() ?? "",
});

export const authEnabled = () => isDeployed() || process.env.NINEBOX_AUTH === "on";

const isLocalHost = (c: Context) => ["localhost", "127.0.0.1"].includes(new URL(c.req.url).hostname);

function userFrom(claims: Claims): User | null {
  const email = claims.email?.toLowerCase() ?? "";
  const { domain } = env();
  if (!email || !domain || claims.email_verified !== true || !email.endsWith(`@${domain}`)) return null;
  return { email, name: claims.name ?? email };
}

export async function readSession(c: Context): Promise<User | null> {
  const cookie = getCookie(c, SESSION);
  if (!cookie) return null;
  try {
    return userFrom(await (await getDeps()).verifySessionCookie(cookie));
  } catch {
    return null;
  }
}

/** Guards every API route except sign-in and health. */
export const requireUser: MiddlewareHandler = async (c, next) => {
  const path = new URL(c.req.url).pathname;
  if (path.startsWith("/api/auth/") || path === "/api/health") return next();
  if (!authEnabled()) return next();
  const user = await readSession(c);
  if (!user) return c.json({ error: "Sign in required" }, 401);
  c.set("user" as never, user as never);
  return next();
};

/** Is `email` in `group`? Asks Cloud Identity with the person's own access token. */
async function inGroup(f: typeof fetch, accessToken: string, group: string, email: string): Promise<boolean> {
  const headers = { Authorization: `Bearer ${accessToken}` };
  const g = await f(`https://cloudidentity.googleapis.com/v1/groups:lookup?groupKey.id=${encodeURIComponent(group)}`, { headers });
  if (!g.ok) {
    console.error("Group lookup failed", g.status, await g.text());
    return false;
  }
  const { name } = (await g.json()) as { name: string };
  const m = await f(`https://cloudidentity.googleapis.com/v1/${name}/memberships:lookup?memberKey.id=${encodeURIComponent(email)}`, { headers });
  if (m.status === 404) return false;
  if (!m.ok) console.error("Membership lookup failed", m.status, await m.text());
  return m.ok;
}

/** Does the Google access token belong to `email`, carry the groups scope, and (if configured) come from our OAuth client? */
async function accessTokenFits(f: typeof fetch, accessToken: string, email: string): Promise<boolean> {
  const res = await f(`https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(accessToken)}`);
  if (!res.ok) return false;
  const info = (await res.json()) as { email?: string; scope?: string; azp?: string; aud?: string };
  const { oauthClientId } = env();
  return (
    info.email?.toLowerCase() === email &&
    (info.scope ?? "").split(" ").includes(GROUP_SCOPE) &&
    (!oauthClientId || info.azp === oauthClientId || info.aud === oauthClientId)
  );
}

const SessionBody = z.object({ idToken: z.string().min(1), accessToken: z.string().min(1) });

export function mountAuth(app: Hono) {
  app.get("/auth/me", async (c) => {
    if (!authEnabled()) return c.json({ authEnabled: false });
    const user = await readSession(c);
    return c.json({ authEnabled: true, user }, user ? 200 : 401);
  });

  app.post("/auth/session", async (c) => {
    if (!authEnabled()) return c.json({ error: "Sign-in is off" }, 404);
    const parsed = SessionBody.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: "Expected { idToken, accessToken }" }, 400);
    const { idToken, accessToken } = parsed.data;
    const d = await getDeps();
    const denied = () => c.json({ error: "denied" }, 403);

    let claims: Claims;
    try {
      claims = await d.verifyIdToken(idToken);
    } catch {
      return c.json({ error: "Invalid sign-in token" }, 401);
    }
    if (!env().domain) {
      console.error("ALLOWED_DOMAIN is not set, so nobody can sign in.");
      return denied();
    }
    const user = userFrom(claims);
    const fresh = !!claims.auth_time && Date.now() / 1000 - claims.auth_time < MAX_SIGNIN_AGE_S;
    if (!user || !fresh || claims.firebase?.sign_in_provider !== "google.com") return denied();

    const { group } = env();
    if (!group) {
      console.error("ACCESS_GROUP is not set, so nobody can sign in.");
      return denied();
    }
    if (!(await accessTokenFits(d.fetch, accessToken, user.email))) return denied();
    if (!(await inGroup(d.fetch, accessToken, group, user.email))) return denied();

    const cookie = await d.createSessionCookie(idToken, SESSION_HOURS * 3600_000);
    setCookie(c, SESSION, cookie, {
      httpOnly: true, secure: !isLocalHost(c), sameSite: "Lax", path: "/", maxAge: SESSION_HOURS * 3600,
    });
    return c.json({ user });
  });

  app.post("/auth/logout", (c) => {
    deleteCookie(c, SESSION, { path: "/", secure: !isLocalHost(c) });
    return c.body(null, 204);
  });
}
