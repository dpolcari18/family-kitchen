import { createHmac, randomBytes } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, type BrowserContext, type Page } from "@playwright/test";
import { Pool } from "pg";
import { SECRET } from "../playwright.config";

export const db = new Pool({ connectionString: "postgres://postgres@127.0.0.1:54329/kitchen_test" });

export async function addUser(first: string, last = "Rossi") {
  const { rows } = await db.query(
    "INSERT INTO users (first_name, last_name, email, email_verified) VALUES ($1, $2, $3, true) RETURNING id",
    [first, last, `${first.toLowerCase()}@example.com`]);
  return rows[0].id as string;
}

/** Puts a session straight into the test database. The site has no such door. */
export async function signInAs(context: BrowserContext, userId: string) {
  const token = randomBytes(24).toString("hex");
  await db.query("INSERT INTO sessions (user_id, token, expires_at) VALUES ($1, $2, now() + interval '1 day')", [userId, token]);
  const signature = createHmac("sha256", SECRET).update(token).digest("base64");
  await context.clearCookies();
  await context.addCookies([{
    name: "better-auth.session_token", value: encodeURIComponent(`${token}.${signature}`),
    domain: "localhost", path: "/", httpOnly: true, sameSite: "Lax",
  }]);
}

/** Accessibility rules, large-enough buttons, and no sideways scrolling. */
export async function checkPage(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(" | ")}`)).toEqual([]);
  const { overflow, small } = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    small: [...document.querySelectorAll("button, input:not([type=checkbox]), select, .button, .button-plain")]
      .filter((e) => { const h = e.getBoundingClientRect().height; return h > 0 && h < 48; }).map((e) => e.outerHTML),
  }));
  expect(overflow).toBeLessThanOrEqual(0);
  expect(small).toEqual([]);
}
