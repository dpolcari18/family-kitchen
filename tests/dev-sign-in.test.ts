import { afterAll, afterEach, beforeEach, expect, test, vi } from "vitest";
import { auth } from "@/server/auth";
import { listDevPeople, startDevSession } from "@/server/dev-sign-in";
import { devSignInEnabled, googleSignInEnabled } from "@/server/sign-in-methods";
import { addUser, admin, reset } from "./helpers";

function switchOn() {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("DEV_SIGN_IN", "1");
}

beforeEach(() => reset());
afterEach(() => vi.unstubAllEnvs());
afterAll(() => admin.end());

test("is off unless running `next dev` with DEV_SIGN_IN=1 on a localhost address", () => {
  expect(devSignInEnabled()).toBe(false); // tests run as NODE_ENV=test

  switchOn();
  expect(devSignInEnabled()).toBe(true);

  vi.stubEnv("NODE_ENV", "production");
  expect(devSignInEnabled()).toBe(false);

  switchOn();
  vi.stubEnv("DEV_SIGN_IN", "");
  expect(devSignInEnabled()).toBe(false);

  switchOn();
  vi.stubEnv("BETTER_AUTH_URL", "https://kitchen.example.com");
  expect(devSignInEnabled()).toBe(false);
  vi.stubEnv("BETTER_AUTH_URL", "not a url");
  expect(devSignInEnabled()).toBe(false);
});

test("Google stays required everywhere dev sign-in is off", () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("DEV_SIGN_IN", "1");
  vi.stubEnv("GOOGLE_CLIENT_ID", "");
  expect(googleSignInEnabled()).toBe(true);

  switchOn();
  expect(googleSignInEnabled()).toBe(false);
  vi.stubEnv("GOOGLE_CLIENT_ID", "test-client");
  expect(googleSignInEnabled()).toBe(true);
});

test("refuses to do anything while off", async () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("DEV_SIGN_IN", "1");
  await expect(startDevSession({ firstName: "Mallory" })).rejects.toThrow("off");
  expect(await listDevPeople()).toEqual([]);
  expect((await admin.query("SELECT 1 FROM users")).rowCount).toBe(0);
});

const sessionFor = async (cookie: { name: string; value: string }) =>
  auth().api.getSession({ headers: new Headers({ cookie: `${cookie.name}=${encodeURIComponent(cookie.value)}` }) });

test("adds a new person and signs them in", async () => {
  switchOn();
  const session = await sessionFor(await startDevSession({ firstName: " Zoë " }));
  expect(session?.user).toMatchObject({ firstName: "Zoë", email: "zoe@family-kitchen.test" });

  // The same name again is the same person.
  const again = await sessionFor(await startDevSession({ firstName: "Zoë" }));
  expect(again?.user.id).toBe(session?.user.id);
});

test("signs in as someone already there", async () => {
  switchOn();
  const olive = await addUser("Olive");
  expect((await listDevPeople()).map((p) => p.id)).toEqual([olive]);
  const session = await sessionFor(await startDevSession({ userId: olive }));
  expect(session?.user.id).toBe(olive);
  await expect(startDevSession({ userId: crypto.randomUUID() })).rejects.toThrow();
});
