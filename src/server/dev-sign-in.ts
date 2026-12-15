import "server-only";
import { makeSignature } from "better-auth/crypto";
import { auth } from "@/server/auth";
import { pool } from "@/server/db/client";
import { env } from "@/server/env";
import { devSignInEnabled } from "@/server/sign-in-methods";

// Signing in without Google, on this computer only. See sign-in-methods.ts.

export type DevPerson = { id: string; firstName: string; lastName: string; email: string };

export async function listDevPeople(): Promise<DevPerson[]> {
  if (!devSignInEnabled()) return [];
  const { rows } = await pool("AUTH_DATABASE_URL").query(
    `SELECT id, first_name AS "firstName", last_name AS "lastName", email FROM users ORDER BY first_name, last_name`);
  return rows;
}

/** A pretend address in a domain reserved for testing, so it can't reach anyone. */
const devEmail = (firstName: string) =>
  `${firstName.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, ".").replace(/^\.|\.$/g, "") || "person"}@family-kitchen.test`;

/**
 * Finds or creates a person, starts a session for them and returns the cookie
 * to set. Throws unless dev sign-in is switched on.
 */
export async function startDevSession(who: { userId: string } | { firstName: string }) {
  if (!devSignInEnabled()) throw new Error("Dev sign-in is off");
  const db = pool("AUTH_DATABASE_URL");

  let userId: string;
  if ("userId" in who) {
    const { rows } = await db.query("SELECT id FROM users WHERE id = $1", [who.userId]);
    if (!rows[0]) throw new Error("No such person");
    userId = rows[0].id;
  } else {
    const firstName = who.firstName.trim().slice(0, 60);
    if (!firstName) throw new Error("A first name is needed");
    const { rows } = await db.query(
      `INSERT INTO users (first_name, email, email_verified) VALUES ($1, $2, true)
       ON CONFLICT (email) DO UPDATE SET email = EXCLUDED.email RETURNING id`,
      [firstName, devEmail(firstName)]);
    userId = rows[0].id;
  }

  const context = await auth().$context;
  const session = await context.internalAdapter.createSession(userId);
  const value = `${session.token}.${await makeSignature(session.token, env("BETTER_AUTH_SECRET"))}`;
  return {
    name: context.authCookies.sessionToken.name,
    value,
    options: { httpOnly: true, sameSite: "lax" as const, path: "/", expires: new Date(session.expiresAt) },
  };
}
