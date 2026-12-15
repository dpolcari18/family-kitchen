import "server-only";
import { betterAuth } from "better-auth";
import { parseCookies } from "better-auth/cookies";
import { nextCookies } from "better-auth/next-js";
import { pool } from "@/server/db/client";
import { env } from "@/server/env";
import { googleSignInEnabled } from "@/server/sign-in-methods";
import { hashInviteToken, INVITE_COOKIE, isInviteToken } from "@/server/invite-token";

const DAY = 60 * 60 * 24;

async function holdsValidInvite(cookieHeader: string | null | undefined) {
  const token = parseCookies(cookieHeader ?? "").get(INVITE_COOKIE);
  if (!isInviteToken(token)) return false;
  const { rowCount } = await pool("AUTH_DATABASE_URL")
    .query("SELECT 1 FROM invite_preview($1)", [hashInviteToken(token)]);
  return rowCount === 1;
}

const isFirstOwner = (email: string) => {
  const allowed = process.env.BOOTSTRAP_OWNER_EMAIL?.trim().toLowerCase();
  return Boolean(allowed) && email.toLowerCase() === allowed;
};

function createAuth() {
  return betterAuth({
    appName: "Family Kitchen",
    baseURL: env("BETTER_AUTH_URL"),
    secret: env("BETTER_AUTH_SECRET"),
    database: pool("AUTH_DATABASE_URL"),
    telemetry: { enabled: false },
    onAPIError: { errorURL: "/sign-in" },

    // Required on the real site. On this computer, dev sign-in can stand in.
    socialProviders: googleSignInEnabled() ? {
      google: {
        clientId: env("GOOGLE_CLIENT_ID"),
        clientSecret: env("GOOGLE_CLIENT_SECRET"),
        prompt: "select_account",
        includeGrantedScopes: false,
        mapProfileToUser: (profile) => ({
          image: undefined, // never keep the profile photo
          firstName: (profile.given_name || profile.name || "Family member").trim().slice(0, 60),
          lastName: (profile.family_name || "").trim().slice(0, 60),
        }),
      },
    } : {},

    user: {
      modelName: "users",
      fields: { emailVerified: "email_verified", createdAt: "created_at", updatedAt: "updated_at" },
      additionalFields: {
        firstName: { type: "string", required: true, fieldName: "first_name" },
        lastName: { type: "string", required: false, fieldName: "last_name" },
      },
    },
    session: {
      modelName: "sessions",
      fields: {
        userId: "user_id", expiresAt: "expires_at", ipAddress: "ip_address",
        userAgent: "user_agent", createdAt: "created_at", updatedAt: "updated_at",
      },
      expiresIn: 60 * DAY,
      updateAge: DAY,
      cookieCache: { enabled: false }, // so signing someone out is immediate
    },
    account: {
      modelName: "accounts",
      fields: {
        userId: "user_id", accountId: "account_id", providerId: "provider_id",
        accessToken: "access_token", refreshToken: "refresh_token", idToken: "id_token",
        accessTokenExpiresAt: "access_token_expires_at",
        refreshTokenExpiresAt: "refresh_token_expires_at",
        createdAt: "created_at", updatedAt: "updated_at",
      },
      updateAccountOnSignIn: false,
      // Identity is Google's permanent account number, never a matching email.
      accountLinking: { enabled: false, disableImplicitLinking: true },
    },
    verification: {
      modelName: "verifications",
      fields: { expiresAt: "expires_at", createdAt: "created_at", updatedAt: "updated_at" },
    },

    advanced: {
      database: { generateId: "uuid" },
      ipAddress: { disableIpTracking: true },
    },

    // The database also refuses these values (see drizzle/0001_init.sql).
    databaseHooks: {
      user: {
        create: {
          before: async (user, context) => {
            if (!user.emailVerified) return false;
            const cookies = context?.headers?.get("cookie");
            if (!isFirstOwner(user.email) && !(await holdsValidInvite(cookies))) return false;
            return { data: { ...user, image: null } };
          },
        },
      },
      session: {
        create: { before: async (session) => ({ data: { ...session, ipAddress: null, userAgent: null } }) },
      },
      account: {
        create: {
          before: async (account) => ({
            data: {
              ...account, accessToken: null, refreshToken: null, idToken: null,
              accessTokenExpiresAt: null, refreshTokenExpiresAt: null,
            },
          }),
        },
      },
    },

    plugins: [nextCookies()], // must stay last
  });
}

// Created on first use so that `next build` needs no secrets.
let instance: ReturnType<typeof createAuth> | undefined;
export const auth = () => (instance ??= createAuth());
