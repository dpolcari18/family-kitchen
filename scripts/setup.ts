// Writes the settings file so nobody has to invent passwords or secrets.
//   npm run setup          -> .env.local, for running on this computer
//   npm run setup:launch   -> .env.launch, for the real website
// Existing values are never changed. Both files are ignored by Git.
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseEnv } from "node:util";

const launch = process.argv[2] === "launch";
const file = launch ? ".env.launch" : ".env.local";
const current = existsSync(file) ? parseEnv(readFileSync(file, "utf8")) : {};
const secret = () => randomBytes(32).toString("hex");

const local = "127.0.0.1:54329/kitchen_dev";
const admin = current.ADMIN_DATABASE_URL || (launch ? "" : `postgres://postgres@${local}`);

/** The same database, reached as one of the two restricted roles. */
function urlFor(role: string) {
  if (!admin) return "";
  const url = new URL(admin);
  url.username = role;
  url.password = launch ? secret() : "local";
  // Neon's pooled address copes better with many short visits.
  if (url.hostname.endsWith(".neon.tech") && !url.hostname.includes("-pooler"))
    url.hostname = url.hostname.replace(".", "-pooler.");
  return url.href;
}

const defaults: Record<string, () => string> = {
  ADMIN_DATABASE_URL: () => admin,
  DATABASE_URL: () => urlFor("kitchen_app"),
  AUTH_DATABASE_URL: () => urlFor("kitchen_auth"),
  BETTER_AUTH_URL: () => (launch ? "" : "http://localhost:3001"),
  BETTER_AUTH_SECRET: secret,
  // On this computer, "Sign in as…" replaces Google (see src/server/sign-in-methods.ts).
  ...(launch
    ? { GOOGLE_CLIENT_ID: () => "", GOOGLE_CLIENT_SECRET: () => "", BOOTSTRAP_OWNER_EMAIL: () => "" }
    : { DEV_SIGN_IN: () => "1" }),
};
const settings = Object.entries(defaults).map(([name, make]) => [name, current[name] || make()] as const);
const extra = Object.entries(current).filter(([name]) => !(name in defaults));
writeFileSync(file, [...settings, ...extra].map(([k, v]) => `${k}=${JSON.stringify(v ?? "")}\n`).join(""), { mode: 0o600 });

const missing = settings.filter(([, value]) => !value).map(([name]) => name);
console.log(`Wrote ${file}.`);
if (missing.length) console.log(`Still to fill in by hand: ${missing.join(", ")}`);
