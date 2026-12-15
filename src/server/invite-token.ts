import "server-only";
import { createHash, randomBytes } from "node:crypto";

/** Holds the invite while someone goes to Google and back. */
export const INVITE_COOKIE = "kitchen_invite";

const TOKEN = /^[A-Za-z0-9_-]{43}$/;

export const newInviteToken = () => randomBytes(32).toString("base64url");
export const isInviteToken = (value: unknown): value is string => typeof value === "string" && TOKEN.test(value);

/** Only this hash is stored, so a leaked database contains no usable links. */
export const hashInviteToken = (token: string) => createHash("sha256").update(token).digest("hex");
