import "server-only";

// Which ways of signing in this copy of the site offers.

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Signing in without Google, for working on this computer only. It needs all
 * three: `next dev` (always off in a production build), DEV_SIGN_IN=1
 * (written only by `npm run setup`), and a localhost address.
 */
export function devSignInEnabled(): boolean {
  if (process.env.NODE_ENV !== "development") return false;
  if (process.env.DEV_SIGN_IN !== "1") return false;
  try {
    return LOCAL_HOSTS.has(new URL(process.env.BETTER_AUTH_URL ?? "").hostname);
  } catch {
    return false;
  }
}

/** Always on for the real site, which fails loudly if the Google settings are missing. */
export function googleSignInEnabled(): boolean {
  if (!devSignInEnabled()) return true;
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}
