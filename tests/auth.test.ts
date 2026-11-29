import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../server/app.js";
import { GROUP_SCOPE, setAuthDepsForTests, type AuthDeps } from "../server/auth.js";
import { setConfigForTests } from "../server/config.js";
import { MemoryStore, setStoreForTests } from "../server/store.js";

const ENV = ["K_SERVICE", "NINEBOX_AUTH", "ACCESS_GROUP", "ALLOWED_DOMAIN", "GOOGLE_OAUTH_CLIENT_ID"];
const GROUP = "group@example.com";
const MEMBER = "a@example.com";

type Claims = Awaited<ReturnType<AuthDeps["verifyIdToken"]>>;
const now = () => Math.floor(Date.now() / 1000);
const claimsFor = (email: string, extra: Partial<Claims> = {}): Claims => ({
  email, email_verified: true, name: "A", auth_time: now(), firebase: { sign_in_provider: "google.com" }, ...extra,
});

/**
 * Fake Firebase Admin and Google APIs. ID tokens are "id:<email>", access tokens "at:<email>",
 * session cookies "session:<email>". Only MEMBER is in the group.
 */
function fakeDeps(overrides: { idClaims?: Claims; tokenInfo?: Record<string, unknown> } = {}): AuthDeps {
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  return {
    verifyIdToken: async (t) => {
      if (!t.startsWith("id:")) throw new Error("bad token");
      return overrides.idClaims ?? claimsFor(t.slice(3));
    },
    createSessionCookie: async (t) => `session:${t.slice(3)}`,
    verifySessionCookie: async (c) => {
      if (!c.startsWith("session:")) throw new Error("bad cookie");
      return claimsFor(c.slice(8));
    },
    fetch: async (input) => {
      const url = new URL(String(input));
      if (url.host === "oauth2.googleapis.com") {
        const email = url.searchParams.get("access_token")!.slice(3);
        return json(overrides.tokenInfo ?? { email, scope: `openid email ${GROUP_SCOPE}`, azp: "client-1" });
      }
      if (url.pathname === "/v1/groups:lookup") return url.searchParams.get("groupKey.id") === GROUP ? json({ name: "groups/abc" }) : json({}, 404);
      if (url.pathname === "/v1/groups/abc/memberships:lookup") return url.searchParams.get("memberKey.id") === MEMBER ? json({ name: "m" }) : json({}, 404);
      return json({}, 404);
    },
  };
}

const signIn = (email: string) =>
  app.request("http://localhost/api/auth/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken: `id:${email}`, accessToken: `at:${email}` }),
  });

beforeAll(() => {
  setConfigForTests({ reviewers: [{ name: "Avery", manager: true }], employees: [{ name: "Person One", manager: "Avery" }] });
  setStoreForTests(new MemoryStore());
});
beforeEach(() => setAuthDepsForTests(fakeDeps()));
afterEach(() => ENV.forEach((k) => delete process.env[k]));

const deployed = () => Object.assign(process.env, { K_SERVICE: "api", ACCESS_GROUP: GROUP, ALLOWED_DOMAIN: "example.com" });

describe("auth", () => {
  it("is open locally unless turned on", async () => {
    expect((await app.request("/api/config")).status).toBe(200);
    expect(await (await app.request("/api/auth/me")).json()).toEqual({ authEnabled: false });
  });

  it("is always on when deployed", async () => {
    deployed();
    expect((await app.request("/api/config")).status).toBe(401);
    expect((await app.request("/api/health")).status).toBe(200);
  });

  it("signs in a group member and issues a 12-hour session cookie", async () => {
    deployed();
    const res = await signIn(MEMBER);
    expect(res.status).toBe(200);
    const setCookie = res.headers.get("set-cookie")!;
    expect(setCookie).toMatch(/^__session=session%3Aa%40example\.com;/);
    expect(setCookie).toContain("Max-Age=43200");
    expect(setCookie).toContain("HttpOnly");
    const cookie = setCookie.split(";")[0];
    expect((await app.request("/api/config", { headers: { Cookie: cookie } })).status).toBe(200);
    const me = await (await app.request("/api/auth/me", { headers: { Cookie: cookie } })).json();
    expect(me).toEqual({ authEnabled: true, user: { email: MEMBER, name: "A" } });
  });

  it("rejects a bad session cookie", async () => {
    deployed();
    expect((await app.request("/api/config", { headers: { Cookie: "__session=forged" } })).status).toBe(401);
  });

  it("denies everyone when ALLOWED_DOMAIN is unset", async () => {
    deployed();
    delete process.env.ALLOWED_DOMAIN;
    expect((await signIn(MEMBER)).status).toBe(403);
  });

  it("denies someone outside the group", async () => {
    deployed();
    expect((await signIn("b@example.com")).status).toBe(403);
  });

  it("denies another domain, a stale sign-in, and a non-Google provider", async () => {
    deployed();
    expect((await signIn("a@elsewhere.test")).status).toBe(403);
    setAuthDepsForTests(fakeDeps({ idClaims: claimsFor(MEMBER, { auth_time: now() - 3600 }) }));
    expect((await signIn(MEMBER)).status).toBe(403);
    setAuthDepsForTests(fakeDeps({ idClaims: claimsFor(MEMBER, { firebase: { sign_in_provider: "password" } }) }));
    expect((await signIn(MEMBER)).status).toBe(403);
    setAuthDepsForTests(fakeDeps({ idClaims: claimsFor(MEMBER, { email_verified: false }) }));
    expect((await signIn(MEMBER)).status).toBe(403);
  });

  it("denies an access token that belongs to someone else or lacks the groups scope", async () => {
    deployed();
    setAuthDepsForTests(fakeDeps({ tokenInfo: { email: "b@example.com", scope: GROUP_SCOPE } }));
    expect((await signIn(MEMBER)).status).toBe(403);
    setAuthDepsForTests(fakeDeps({ tokenInfo: { email: MEMBER, scope: "openid email" } }));
    expect((await signIn(MEMBER)).status).toBe(403);
  });

  it("checks the OAuth client when GOOGLE_OAUTH_CLIENT_ID is set", async () => {
    deployed();
    process.env.GOOGLE_OAUTH_CLIENT_ID = "client-2";
    expect((await signIn(MEMBER)).status).toBe(403);
    process.env.GOOGLE_OAUTH_CLIENT_ID = "client-1";
    expect((await signIn(MEMBER)).status).toBe(200);
  });

  it("lets nobody in when ACCESS_GROUP is missing", async () => {
    deployed();
    delete process.env.ACCESS_GROUP;
    expect((await signIn(MEMBER)).status).toBe(403);
  });

  it("rejects an invalid ID token", async () => {
    deployed();
    const res = await app.request("http://localhost/api/auth/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken: "forged", accessToken: "at:x" }),
    });
    expect(res.status).toBe(401);
  });
});
