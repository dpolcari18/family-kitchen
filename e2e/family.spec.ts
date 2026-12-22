import { expect, test } from "@playwright/test";
import { addUser, checkPage, db, signInAs } from "./helpers";

let problems: string[];
test.beforeEach(async ({ page }) => {
  await db.query("TRUNCATE users, families, verifications CASCADE");
  problems = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !m.text().includes("404")) problems.push(m.text()); });
});
test.afterEach(() => expect(problems).toEqual([])); // includes anything the security policy blocked

async function family(name: string, owner: string, ...members: string[]) {
  const id = (await db.query("INSERT INTO families (name) VALUES ($1) RETURNING id", [name])).rows[0].id as string;
  await db.query("INSERT INTO memberships (family_id, user_id, role) VALUES ($1, $2, 'owner')", [id, owner]);
  for (const m of members) await db.query("INSERT INTO memberships (family_id, user_id) VALUES ($1, $2)", [id, m]);
  return id;
}
async function recipe(author: string, familyId: string | null, title: string, minutesAgo = 0) {
  const { rows } = await db.query(`INSERT INTO recipes (author_id, title, ingredients, steps, created_at)
    VALUES ($1, $2, 'flour', 'mix', now() - make_interval(mins => $3)) RETURNING id`, [author, title, minutesAgo]);
  if (familyId) await db.query(`INSERT INTO recipe_families VALUES ($1, $2, now() - make_interval(mins => $3))`, [rows[0].id, familyId, minutesAgo]);
  return rows[0].id as string;
}

test("from an empty account to a shared recipe, through an invitation", async ({ page, context }) => {
  const olive = await addUser("Olive");
  const grandma = await addUser("Nonna");

  await signInAs(context, olive);
  await page.goto("/");
  await checkPage(page);
  await page.getByLabel("Family name").fill("The Rossi family");
  await page.getByRole("button", { name: "Create family" }).click();
  await expect(page.getByRole("heading", { name: "The Rossi family" })).toBeVisible();
  await checkPage(page);

  await page.getByRole("link", { name: "People and invitations" }).click();
  await page.getByRole("button", { name: "Create an invitation link" }).click();
  const link = await page.getByLabel("Your new invitation link").inputValue();
  expect(link).toMatch(/^http:\/\/localhost:3100\/invite\/[\w-]{43}$/);
  await checkPage(page);

  // Signed out: the invitation explains itself and leads to Google.
  await context.clearCookies();
  await page.goto(link);
  await expect(page.getByText("Olive has invited you")).toBeVisible();
  await checkPage(page);
  let google = "";
  await page.route("https://accounts.google.com/**", (route) => { google = route.request().url(); return route.fulfill({ body: "Google" }); });
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await page.waitForURL("https://accounts.google.com/**");
  expect(new URL(google).searchParams.get("redirect_uri")).toBe("http://localhost:3100/api/auth/callback/google");
  const waiting = (await context.cookies("http://localhost:3100")).find((c) => c.name === "kitchen_invite");
  expect(waiting).toMatchObject({ httpOnly: true, sameSite: "Lax" });

  // Back from Google: join, then add a recipe.
  await signInAs(context, grandma);
  await context.addCookies([waiting!]);
  await page.goto("/join");
  await page.getByRole("button", { name: "Join The Rossi family" }).click();
  await expect(page.getByText("No recipes yet")).toBeVisible();
  await page.getByRole("link", { name: "Add a recipe" }).click();
  await expect(page.getByRole("checkbox", { name: "The Rossi family" })).toBeChecked();
  await checkPage(page);
  await page.getByLabel("Recipe name").fill("Sunday <b>gravy</b>");
  await page.getByLabel("Amount for ingredient 1").fill("2");
  await page.getByLabel("Unit for ingredient 1").selectOption("can");
  await page.getByLabel("Ingredient 1", { exact: true }).fill("tomatoes");
  await page.getByLabel("Ingredient 2", { exact: true }).fill("- 1 onion");
  await page.reload(); // an accidental refresh
  await expect(page.getByText("We kept what you were typing")).toBeVisible();
  await expect(page.getByLabel("Recipe name")).toHaveValue("Sunday <b>gravy</b>");
  await expect(page.getByLabel("Unit for ingredient 1")).toHaveValue("can");
  await page.getByLabel("Steps").fill("1. Chop\n2. Simmer");
  await page.getByRole("button", { name: "Save recipe" }).click();
  await expect(page.getByRole("heading", { name: "Sunday <b>gravy</b>" })).toBeVisible(); // shown as plain text
  await expect(page.getByRole("listitem").filter({ hasText: /^(1 onion|Chop|Simmer)$/ })).toHaveCount(3);
  await checkPage(page);

  // Nonna records when she last made it. It saves by itself and says so.
  await expect(page.getByLabel("Day you last made it")).toHaveValue("");
  let saves = 0;
  page.on("request", (request) => { if (request.headers()["next-action"]) saves++; });
  await page.getByLabel("Day you last made it").fill("2026-11-29");
  await expect(page.getByRole("status").filter({ hasText: "Saved. Last made November 29, 2026." })).toBeVisible();
  await page.getByLabel("Day you last made it").blur(); // leaving the box doesn't save the same day again
  await page.waitForTimeout(1000);
  expect(saves).toBe(1);
  await expect(page.getByText("Last used November 29, 2026")).toBeVisible();
  await checkPage(page);
  await page.reload();
  await expect(page.getByLabel("Day you last made it")).toHaveValue("2026-11-29");

  // The link is spent.
  await page.goto(link);
  await expect(page.getByRole("heading", { name: "This invitation no longer works" })).toBeVisible();

  // Olive sees it, favorites it, and visits Nonna's page.
  await signInAs(context, olive);
  await page.goto("/");
  await page.getByRole("link", { name: "Sunday" }).click();
  await expect(page.getByText("Last used November 29, 2026")).toBeVisible();
  await expect(page.getByLabel("Day you last made it")).toHaveCount(0); // only the author records it
  await page.getByRole("button", { name: "Add to favorites" }).click();
  await expect(page.getByRole("button", { name: "Remove from favorites" })).toBeVisible();
  await page.getByRole("link", { name: "Favorites", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Favorites" })).toBeVisible();
  await page.getByRole("link", { name: "Nonna Rossi" }).click();
  await expect(page.getByRole("heading", { name: "Recipes from Nonna Rossi" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Sunday" })).toBeVisible();
  await checkPage(page);
});

test("search, sort and pages, with a working Back button", async ({ page, context }) => {
  const olive = await addUser("Olive");
  const id = await family("Rossi", olive);
  for (let i = 1; i <= 15; i++) await recipe(olive, id, `Soup ${String(i).padStart(2, "0")}`, i);
  await recipe(olive, id, "Apple tart", 60);
  await signInAs(context, olive);
  await page.goto("/");
  await expect(page.getByText("Recipes 1 to 12 of 16")).toBeVisible();
  await expect(page.getByRole("heading", { level: 2 }).first()).toHaveText("Soup 01");
  await checkPage(page);
  await page.getByRole("link", { name: "Next page" }).click();
  await expect(page.getByText("Page 2 of 2")).toBeVisible();
  await page.goBack();
  await expect(page.getByText("Page 1 of 2")).toBeVisible();
  await page.getByLabel("Sort by").selectOption("A to Z");
  await expect(page.getByRole("heading", { level: 2 }).first()).toHaveText("Apple tart");
  await page.getByLabel("Search recipes").fill("tart");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page.getByText("1 recipe", { exact: false }).first()).toBeVisible();
  await expect(page.getByRole("heading", { level: 2 })).toHaveCount(1);
  await page.getByLabel("Search recipes").fill("zzz");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page.getByText("Nothing found for “zzz”")).toBeVisible();
  await page.getByRole("link", { name: "My recipes" }).click();
  await expect(page.getByRole("heading", { name: "My recipes" })).toBeVisible();
  await expect(page.getByText("Recipes 1 to 12 of 16")).toBeVisible();
});

test("changing and deleting a recipe", async ({ page, context }) => {
  const olive = await addUser("Olive");
  const id = await family("Rossi", olive);
  const soup = await recipe(olive, id, "Soup");
  await signInAs(context, olive);
  await page.goto(`/recipes/${soup}`);
  await page.getByRole("link", { name: "Change recipe" }).click();
  await page.getByLabel("Recipe name").fill("Better soup");
  await page.getByRole("checkbox", { name: "Rossi" }).uncheck();
  await expect(page.getByText("only you will see this recipe")).toBeVisible();
  await page.getByRole("button", { name: "Save recipe" }).click();
  await expect(page.getByText("Only you can see this recipe")).toBeVisible();
  await page.getByRole("button", { name: "Delete recipe" }).click();
  await checkPage(page);
  await page.getByRole("button", { name: "No, go back" }).click();
  await expect(page.getByRole("heading", { name: "Better soup" })).toBeVisible();
  await page.getByRole("button", { name: "Delete recipe" }).click();
  await page.getByRole("button", { name: "Yes, delete it" }).click();
  await expect(page.getByText("You haven’t added any recipes yet")).toBeVisible();
});

test("a grocery list: pick recipes, shop from the total, clear it", async ({ page, context }) => {
  const olive = await addUser("Olive");
  const id = await family("Rossi", olive);
  const bread = await recipe(olive, id, "Bread", 1);
  const cake = await recipe(olive, id, "Cake", 2);
  await db.query("UPDATE recipes SET ingredients = $2 WHERE id = $1", [bread, "2 cups flour\n1 tsp salt"]);
  await db.query("UPDATE recipes SET ingredients = $2 WHERE id = $1", [cake, "1 1/2 cups flour, sifted\n1 egg"]);
  await signInAs(context, olive);

  await page.goto("/grocery-list");
  await expect(page.getByText("Nothing here yet")).toBeVisible();
  await checkPage(page);

  // One from the family's list, which stays where it was, and one from the recipe itself.
  await page.goto(`/families/${id}?sort=az`);
  await page.getByRole("button", { name: "Add to grocery list (Bread)" }).click();
  await expect(page.getByRole("button", { name: "Remove from grocery list (Bread)" })).toBeVisible();
  await expect(page).toHaveURL(/sort=az/);
  await checkPage(page);
  await page.getByRole("link", { name: "Grocery list" }).click();
  await page.getByRole("checkbox", { name: /flour/ }).check();
  await page.getByRole("checkbox", { name: /salt/ }).check();
  await expect(page.getByText("2 of 2 ticked off")).toBeVisible();
  await page.goto(`/recipes/${cake}`);
  await page.getByRole("button", { name: "Add to grocery list" }).click();
  await expect(page.getByRole("button", { name: "Remove from grocery list" })).toBeVisible();
  await page.getByRole("link", { name: "Grocery list" }).click();

  // More flour is needed now, so it is no longer ticked. The salt still is.
  const flour = page.getByRole("checkbox", { name: /^3½ cups flour/ });
  await expect(flour).not.toBeChecked();
  await expect(page.getByText("Cake: 1 1/2 cups flour, sifted")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /salt/ })).toBeChecked();
  await checkPage(page);

  // Ticking works without a signal, and is remembered.
  await context.setOffline(true);
  await flour.check();
  await context.setOffline(false);
  await page.reload();
  await expect(flour).toBeChecked();
  await expect(page.getByText("2 of 3 ticked off")).toBeVisible();
  await page.getByRole("button", { name: "Untick all" }).click();
  await expect(page.getByText("0 of 3 ticked off")).toBeVisible();

  await page.getByRole("button", { name: "Remove from grocery list (Bread)" }).click();
  await expect(page.getByRole("checkbox", { name: /^1 1\/2 cups flour/ })).toBeVisible();
  await expect(page.getByRole("checkbox")).toHaveCount(2);
  await page.getByRole("button", { name: "Clear list" }).click();
  await page.getByRole("button", { name: "Yes, clear it" }).click();
  await expect(page.getByText("Nothing here yet")).toBeVisible();
});

test("one photo per recipe: add it, see it, delete it to make room", async ({ page, context }) => {
  const mark = await addUser("Mark");
  const olive = await addUser("Olive");
  const outsider = await addUser("Chloe", "Chen");
  const rossi = await family("Rossi", olive, mark);
  const id = await recipe(mark, rossi, "Plum cake");

  await signInAs(context, mark);
  await page.goto(`/recipes/${id}`);
  // A big picture, drawn here, so the browser has to shrink it.
  const drawn = await page.evaluate(() => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 2400, height: 1800 });
    const ink = canvas.getContext("2d")!;
    ink.fillStyle = "#a05a2c";
    ink.fillRect(0, 0, 2400, 1800);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  const photo = page.getByRole("img", { name: "Photo of Plum cake" });
  const choose = page.getByLabel("Add a photo");
  await choose.setInputFiles({ name: "cake.png", mimeType: "image/png", buffer: Buffer.from(drawn, "base64") });
  await page.getByRole("button", { name: "Upload photo" }).click();
  await expect(photo).toBeVisible();
  await expect.poll(() => photo.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight]))
    .toEqual([1600, 1200]);
  await expect(choose).toHaveCount(0); // no second photo until this one is deleted
  await expect(page.getByText("To use a different photo, delete this one first.")).toBeVisible();
  await checkPage(page);

  const src = (await photo.getAttribute("src"))!;
  const served = await page.request.get(src);
  expect(served.headers()["content-type"]).toBe("image/jpeg");
  expect(served.headers()["cache-control"]).toBe("private, max-age=31536000, immutable");
  expect([...(await served.body()).subarray(0, 2)]).toEqual([0xff, 0xd8]);

  // Family can see it; an outsider gets nothing.
  await signInAs(context, olive);
  await page.goto(`/recipes/${id}`);
  await expect(photo).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete photo" })).toHaveCount(0);
  await expect(page.getByLabel("Add a photo")).toHaveCount(0);
  await signInAs(context, outsider);
  expect((await page.request.get(src)).status()).toBe(404);

  await signInAs(context, mark);
  await page.goto(`/recipes/${id}`);
  await page.getByRole("button", { name: "Delete photo" }).click();
  await page.getByRole("button", { name: "Yes, delete it" }).click();
  await expect(photo).toHaveCount(0);
  await expect(page.getByLabel("Add a photo")).toBeVisible();
  expect((await page.request.get(src)).status()).toBe(404);
  await checkPage(page);
});

test("outsiders get the same answer for private and missing pages", async ({ page, context }) => {
  const [olive, mark] = [await addUser("Olive"), await addUser("Mark")];
  const id = await family("Rossi", olive);
  const soup = await recipe(olive, id, "Secret soup");
  for (const path of ["/", `/families/${id}`, `/recipes/${soup}`, `/people/${olive}`, "/account"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/sign-in$/);
  }
  await checkPage(page);
  await signInAs(context, mark);
  const missing = "00000000-0000-4000-8000-000000000000";
  for (const path of [`/families/${id}`, `/families/${id}/members`, `/recipes/${soup}`, `/recipes/${soup}/edit`,
    `/people/${olive}`, `/recipes/${missing}`, "/recipes/nonsense"]) {
    const response = await page.goto(path);
    expect(response!.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "We couldn’t find that page" })).toBeVisible();
    expect(await page.content()).not.toContain("Secret soup");
  }
});

test("people and account pages", async ({ page, context }) => {
  const [olive, mark] = [await addUser("Olive"), await addUser("Mark")];
  const id = await family("Rossi", olive, mark);
  await family("Chen", olive);
  await signInAs(context, olive);
  await page.goto("/");
  await page.getByRole("link", { name: "Chen", exact: true }).click(); // the family switcher
  await expect(page.getByRole("heading", { name: "Chen" })).toBeVisible();
  await page.goto(`/families/${id}/members`);
  await page.getByRole("button", { name: "Leave Rossi" }).click();
  await page.getByRole("button", { name: "Yes, leave" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "only organizer" })).toBeVisible();
  await page.getByRole("button", { name: "No, go back" }).click();
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await page.getByRole("button", { name: "Yes, remove" }).click();
  await expect(page.getByRole("link", { name: "Mark Rossi" })).toHaveCount(0);

  await page.goto("/account");
  await checkPage(page);
  await page.getByLabel("First name").fill("Olivia");
  await page.getByRole("button", { name: "Save my name" }).click();
  await expect(page.getByText("Name saved.")).toBeVisible();
  expect((await db.query("SELECT name FROM users WHERE id = $1", [olive])).rows[0].name).toBe("Olivia Rossi");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  expect((await db.query("SELECT 1 FROM sessions WHERE user_id = $1", [olive])).rowCount).toBe(0);
  await page.goto("/account");
  await expect(page).toHaveURL(/\/sign-in$/);

  await signInAs(context, mark);
  await page.goto("/account");
  await page.getByRole("button", { name: "Delete my account" }).click();
  await page.getByRole("button", { name: "Yes, delete everything" }).click();
  await expect(page.getByText("have been deleted")).toBeVisible();
  expect((await db.query("SELECT 1 FROM users WHERE id = $1", [mark])).rowCount).toBe(0);
});

test("a production build has no dev sign-in, even with DEV_SIGN_IN=1", async ({ page }) => {
  await page.goto("/sign-in");
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
  await expect(page.getByText("Sign in as…")).toHaveCount(0);
  await expect(page.getByRole("textbox")).toHaveCount(0);
});

test("security headers, and only the sign-in endpoints we use", async ({ request }) => {
  const response = await request.get("/sign-in");
  const headers = response.headers();
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers["content-security-policy"]).not.toContain("unsafe");
  expect(headers["x-robots-tag"]).toContain("noindex");
  expect(headers["cache-control"]).toContain("no-store");
  expect(headers["x-powered-by"]).toBeUndefined();
  for (const path of ["sign-up/email", "update-user", "change-email", "link-social", "list-sessions", "sign-in/social"])
    expect((await request.post(`/api/auth/${path}`, { data: {} })).status()).toBe(404);
});
