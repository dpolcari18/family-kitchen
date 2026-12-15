import { afterAll, afterEach, beforeEach, expect, test, vi } from "vitest";
import { auth } from "@/server/auth";
import { INVITE_COOKIE } from "@/server/invite-token";
import { addFamily, addInvite, addUser, admin, reset } from "./helpers";

const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

/** Walk through the real sign-in code with a stand-in for Google's servers. */
async function signIn(profile: Record<string, unknown>, invite?: string) {
  const idToken = `${b64({ alg: "RS256" })}.${b64({
    iss: "https://accounts.google.com", aud: "test-client", email_verified: true,
    picture: "https://lh3.googleusercontent.com/face.jpg", locale: "en", ...profile,
  })}.signature`;
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url !== "https://oauth2.googleapis.com/token") throw new Error(`Unexpected request to ${url}`);
    return Response.json({
      access_token: "secret-access", refresh_token: "secret-refresh", id_token: idToken,
      token_type: "Bearer", expires_in: 3600, scope: "openid email profile",
    });
  });

  const start = await auth().api.signInSocial({
    body: { provider: "google", callbackURL: "/join" }, asResponse: true,
  });
  const google = new URL((await start.json()).url);
  const cookies = start.headers.getSetCookie().map((c) => c.split(";")[0]);
  if (invite) cookies.push(`${INVITE_COOKIE}=${invite}`);

  const response = await auth().handler(new Request(
    `http://localhost:3000/api/auth/callback/google?code=abc&state=${google.searchParams.get("state")}`,
    { headers: { cookie: cookies.join("; "), "user-agent": "Grandma's iPad", "x-forwarded-for": "203.0.113.9" } }));
  return { google, location: response.headers.get("location") ?? "", cookies: response.headers.getSetCookie() };
}

const maria = { sub: "1001", email: "Maria@Example.com", given_name: "Maria", family_name: "Rossi", name: "Maria Rossi" };
const signedIn = (r: { cookies: string[] }) => r.cookies.some((c) => /session_token=[^;]/.test(c));

let owner: string, family: string;
beforeEach(async () => {
  await reset();
  owner = await addUser("Olive");
  family = await addFamily("Rossi", owner);
});
afterEach(() => vi.unstubAllGlobals());
afterAll(() => admin.end());

test("asks Google only for name and email", async () => {
  const { google } = await signIn(maria, await addInvite(family, owner));
  expect(google.origin).toBe("https://accounts.google.com");
  expect(google.searchParams.get("scope")?.split(" ").sort()).toEqual(["email", "openid", "profile"]);
});

test("stores name and email, and no other personal data", async () => {
  const result = await signIn(maria, await addInvite(family, owner));
  expect(result.location).toContain("/join");
  expect(signedIn(result)).toBe(true);

  const user = (await admin.query("SELECT * FROM users WHERE email = 'maria@example.com'")).rows[0];
  expect(user).toMatchObject({ first_name: "Maria", last_name: "Rossi", name: "Maria Rossi", image: null });

  const session = (await admin.query("SELECT * FROM sessions WHERE user_id = $1", [user.id])).rows[0];
  expect(session).toMatchObject({ ip_address: null, user_agent: null });

  const account = (await admin.query("SELECT * FROM accounts WHERE user_id = $1", [user.id])).rows[0];
  expect(account).toMatchObject({
    account_id: "1001", access_token: null, refresh_token: null, id_token: null, password: null,
  });

  const everything = JSON.stringify(await Promise.all(["users", "sessions", "accounts", "verifications"]
    .map(async (t) => (await admin.query(`SELECT * FROM ${t}`)).rows)));
  for (const leak of ["googleusercontent", "secret-", "iPad", "203.0.113.9"]) expect(everything).not.toContain(leak);
});

test("the session cookie is hidden from scripts and other sites", async () => {
  const { cookies } = await signIn(maria, await addInvite(family, owner));
  const cookie = cookies.find((c) => c.includes("session_token="))!;
  expect(cookie).toMatch(/HttpOnly/i);
  expect(cookie).toMatch(/SameSite=Lax/i);
});

test("signing in again works without an invite and does not duplicate or store tokens", async () => {
  await signIn(maria, await addInvite(family, owner));
  const again = await signIn(maria);
  expect(signedIn(again)).toBe(true);
  expect((await admin.query("SELECT 1 FROM users")).rowCount).toBe(2);
  expect((await admin.query("SELECT 1 FROM accounts WHERE access_token IS NOT NULL")).rowCount).toBe(0);
});

test.each([
  ["no invite", async () => undefined],
  ["a made-up invite", async () => "x".repeat(43)],
  ["an expired invite", async () => addInvite(family, owner, "-1 minute")],
])("strangers with %s are turned away", async (_, makeInvite) => {
  const result = await signIn(maria, await makeInvite());
  expect(signedIn(result)).toBe(false);
  expect(result.location).toContain("/sign-in?error=");
  expect((await admin.query("SELECT 1 FROM users WHERE email = 'maria@example.com'")).rowCount).toBe(0);
});

test("an unverified email is turned away even with an invite", async () => {
  const result = await signIn({ ...maria, email_verified: false }, await addInvite(family, owner));
  expect(signedIn(result)).toBe(false);
});

test("the first owner can sign in without an invite", async () => {
  expect(signedIn(await signIn({ ...maria, email: "first.owner@example.com" }))).toBe(true);
});

test("a different Google account with the same email cannot take over", async () => {
  await signIn(maria, await addInvite(family, owner));
  expect(signedIn(await signIn({ ...maria, sub: "9999" }, await addInvite(family, owner)))).toBe(false);
});
