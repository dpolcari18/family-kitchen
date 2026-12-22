import { readdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, test, vi } from "vitest";
import { addFamily, addInvite, addRecipe, addUser, admin, reset } from "./helpers";

let viewer: string | null = null;
vi.mock("@/server/session", () => ({
  requireUser: async () => {
    if (!viewer) throw new Error("signed out");
    return { id: viewer, firstName: "", lastName: "", email: "" };
  },
}));

const F = await import("@/server/dal/families");
const R = await import("@/server/dal/recipes");
const G = await import("@/server/dal/grocery-list");
const P = await import("@/server/dal/people");
const { withUser, pool } = await import("@/server/db/client");
const { sql } = await import("drizzle-orm");

const as = <T>(id: string | null, work: () => Promise<T>) => { viewer = id; return work(); };
const notFound = { problem: "not_found" };
const everything = { q: "", sort: "newest", page: 1 } as const;
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
const photoDir = process.env.LOCAL_PHOTO_DIR!;
const files = (recipeId: string) => readdir(path.join(photoDir, "recipes", recipeId)).catch(() => []);
const stored = (key: string) => stat(path.join(photoDir, key)).then(() => true, () => false);
const titles = (page: { items: { title: string }[] }) => page.items.map((i) => i.title).sort();
const input = (familyIds: string[]) => ({
  title: "New", description: "", ingredients: "eggs", steps: "whisk", servings: "", totalTime: "", familyIds });

// Rossi: Olive (owner), Mark, Bridget.   Chen: Chloe (owner), Bridget.   Stranger: no family.
let olive: string, mark: string, bridget: string, chloe: string, stranger: string;
let rossi: string, chen: string;
let markShared: string, markPrivate: string, chenOnly: string, bridgetBoth: string;

beforeEach(async () => {
  await reset();
  [olive, mark, bridget, chloe, stranger] =
    [await addUser("Olive"), await addUser("Mark"), await addUser("Bridget"), await addUser("Chloe"), await addUser("Stranger")];
  rossi = await addFamily("Rossi", olive, [mark, bridget]);
  chen = await addFamily("Chen", chloe, [bridget]);
  markShared = await addRecipe(mark, "Mark shared", [rossi]);
  markPrivate = await addRecipe(mark, "Mark private");
  chenOnly = await addRecipe(chloe, "Chloe dumplings", [chen]);
  bridgetBoth = await addRecipe(bridget, "Bridget both", [rossi, chen]);
});
afterAll(async () => {
  await admin.end(); await pool("DATABASE_URL").end();
  await rm(photoDir, { recursive: true, force: true });
});

// Run the same expectations twice. The second time the app connects as the
// table owner, whom row-level security ignores, so the code must hold alone.
describe.each([
  ["with both layers", process.env.DATABASE_URL!],
  ["with code checks alone", process.env.ADMIN_DATABASE_URL!],
])("%s", (_, url) => {
  beforeEach(async () => {
    if (process.env.DATABASE_URL === url) return;
    await pool("DATABASE_URL").end();
    (globalThis as unknown as { kitchenPools: Map<string, unknown> }).kitchenPools.delete("DATABASE_URL");
    process.env.DATABASE_URL = url;
  });

  test("the database protection is on or off as intended", async () => {
    const { rows } = await withUser(null, (tx) => tx.execute(sql`select count(*)::int as n from recipes`));
    expect(rows[0].n).toBe(url === process.env.ADMIN_DATABASE_URL ? 4 : 0);
  });

  test("a family list shows that family's recipes to members only", async () => {
    const list = (id: string) => R.listRecipes({ kind: "family", familyId: id }, everything);
    expect(titles(await as(olive, () => list(rossi)))).toEqual(["Bridget both", "Mark shared"]);
    expect(titles(await as(bridget, () => list(chen)))).toEqual(["Bridget both", "Chloe dumplings"]);
    await expect(as(olive, () => list(chen))).rejects.toMatchObject(notFound);
    await expect(as(stranger, () => list(rossi))).rejects.toMatchObject(notFound);
  });

  test("a person's page shows only what we share", async () => {
    const list = (id: string) => R.listRecipes({ kind: "person", personId: id }, everything);
    expect(titles(await as(olive, () => list(mark)))).toEqual(["Mark shared"]);
    expect(titles(await as(stranger, () => list(mark)))).toEqual([]);
    expect(await as(olive, () => P.getPerson(mark))).toEqual({ id: mark, firstName: "Mark", lastName: "Test" });
    await expect(as(olive, () => P.getPerson(chloe))).rejects.toMatchObject(notFound);
    await expect(as(stranger, () => P.getPerson(mark))).rejects.toMatchObject(notFound);
  });

  test("my recipes include private ones", async () => {
    expect(titles(await as(mark, () => R.listRecipes({ kind: "mine" }, everything)))).toEqual(["Mark private", "Mark shared"]);
  });

  test("opening a recipe", async () => {
    expect(await as(olive, () => R.getRecipe(markShared))).toMatchObject({ title: "Mark shared", isMine: false });
    expect(await as(mark, () => R.getRecipe(markPrivate))).toMatchObject({ isMine: true });
    await expect(as(olive, () => R.getRecipe(markPrivate))).rejects.toMatchObject(notFound);
    await expect(as(mark, () => R.getRecipe(chenOnly))).rejects.toMatchObject(notFound);
    await expect(as(stranger, () => R.getRecipe(markShared))).rejects.toMatchObject(notFound);
    await expect(as(olive, () => R.getRecipe("' or 1=1 --"))).rejects.toMatchObject(notFound);
  });

  test("a recipe never reveals families the viewer is not in", async () => {
    const seen = await as(olive, () => R.getRecipe(bridgetBoth));
    expect(seen.sharedWith.map((f) => f.name)).toEqual(["Rossi"]);
  });

  test("only the author edits or deletes, even against the family owner", async () => {
    for (const who of [olive, bridget, stranger]) {
      await expect(as(who, () => R.updateRecipe(markShared, input([])))).rejects.toMatchObject(notFound);
      await expect(as(who, () => R.deleteRecipe(markShared))).rejects.toMatchObject(notFound);
    }
    await as(mark, () => R.updateRecipe(markShared, input([])));
    await expect(as(olive, () => R.getRecipe(markShared))).rejects.toMatchObject(notFound);
    await as(mark, () => R.deleteRecipe(markShared));
  });

  test("only the author records when a recipe was last used", async () => {
    for (const who of [olive, bridget, stranger])
      await expect(as(who, () => R.setLastUsed(markShared, "2026-12-01"))).rejects.toMatchObject(notFound);
    expect(await as(olive, () => R.getRecipe(markShared))).toMatchObject({ lastUsedOn: null });
    await as(mark, () => R.setLastUsed(markShared, "2026-12-01"));
    expect(await as(olive, () => R.getRecipe(markShared))).toMatchObject({ lastUsedOn: "2026-12-01" });
    const [item] = (await as(olive, () => R.listRecipes({ kind: "person", personId: mark }, everything))).items;
    expect(item.lastUsedOn).toBe("2026-12-01");
  });

  test("only the author adds or deletes the one photo, which only viewers can fetch", async () => {
    for (const who of [olive, bridget, stranger]) {
      await expect(as(who, () => R.addPhoto(markShared, jpeg))).rejects.toMatchObject(notFound);
      await expect(as(who, () => R.getPhotoKey(markShared))).rejects.toMatchObject(notFound);
    }
    await as(mark, () => R.addPhoto(markShared, jpeg));
    const key = await as(olive, () => R.getPhotoKey(markShared));
    expect(await stored(key)).toBe(true);
    expect((await as(olive, () => R.getRecipe(markShared))).photo).toEqual(expect.stringMatching(/^[0-9a-f-]{36}$/));
    await expect(as(stranger, () => R.getPhotoKey(markShared))).rejects.toMatchObject(notFound);
    await expect(as(chloe, () => R.getPhotoKey(markShared))).rejects.toMatchObject(notFound);

    // One at a time: a second needs the first deleted, and the refused file isn't kept.
    await expect(as(mark, () => R.addPhoto(markShared, jpeg))).rejects.toMatchObject({ problem: "photo_exists" });
    expect(await files(markShared)).toHaveLength(1);
    for (const who of [olive, bridget])
      await expect(as(who, () => R.removePhoto(markShared))).rejects.toMatchObject(notFound);
    await as(mark, () => R.removePhoto(markShared));
    await as(mark, () => R.removePhoto(markShared)); // already gone is fine
    expect(await stored(key)).toBe(false);
    expect((await as(olive, () => R.getRecipe(markShared))).photo).toBeNull();
    await expect(as(olive, () => R.getPhotoKey(markShared))).rejects.toMatchObject(notFound);

    // Deleting the recipe, or the author's account, takes the file with it.
    await as(mark, () => R.addPhoto(markShared, jpeg));
    await as(mark, () => R.deleteRecipe(markShared));
    expect(await files(markShared)).toEqual([]);
    await as(bridget, () => R.addPhoto(bridgetBoth, jpeg));
    await as(bridget, () => P.deleteMyAccount());
    expect(await files(bridgetBoth)).toEqual([]);
  });

  test("two uploads at once: exactly one photo is kept", async () => {
    const attempts = await Promise.allSettled([
      as(mark, () => R.addPhoto(markPrivate, jpeg)), as(mark, () => R.addPhoto(markPrivate, jpeg))]);
    expect(attempts.map((a) => a.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await files(markPrivate)).toHaveLength(1);
  });

  test("recipes can only be shared with families you are in, and nothing is half-saved", async () => {
    await expect(as(mark, () => R.createRecipe(input([rossi, chen])))).rejects.toMatchObject(notFound);
    expect((await admin.query("SELECT 1 FROM recipes WHERE title = 'New'")).rowCount).toBe(0);
    const id = await as(mark, () => R.createRecipe(input([rossi])));
    expect(await as(olive, () => R.getRecipe(id))).toMatchObject({ title: "New" });
  });

  test("a family owner can take a recipe out of their family, and no one else can", async () => {
    for (const who of [mark, bridget, chloe, stranger])
      await expect(as(who, () => R.removeFromFamily(bridgetBoth, rossi))).rejects.toMatchObject(notFound);
    await as(olive, () => R.removeFromFamily(bridgetBoth, rossi));
    await expect(as(olive, () => R.getRecipe(bridgetBoth))).rejects.toMatchObject(notFound);
    expect(await as(chloe, () => R.getRecipe(bridgetBoth))).toMatchObject({ title: "Bridget both" });
  });

  test("favorites are private, and vanish with access", async () => {
    const mine = () => R.listRecipes({ kind: "favorites" }, everything);
    await expect(as(olive, () => R.setFavorite(markPrivate, true))).rejects.toMatchObject(notFound);
    await as(olive, () => R.setFavorite(markShared, true));
    await as(olive, () => R.setFavorite(markShared, true)); // twice is harmless
    expect(titles(await as(olive, mine))).toEqual(["Mark shared"]);
    expect(titles(await as(bridget, mine))).toEqual([]);
    await as(mark, () => F.leaveFamily(rossi));
    expect(titles(await as(olive, mine))).toEqual([]);
  });

  test("grocery lists are private, and recipes leave them when access ends", async () => {
    const mine = async () => (await G.getGroceryRecipes()).map((r) => r.title);
    for (const hidden of [markPrivate, chenOnly])
      await expect(as(olive, () => G.setOnGroceryList(hidden, true))).rejects.toMatchObject(notFound);
    await as(olive, () => G.setOnGroceryList(markShared, true));
    await as(olive, () => G.setOnGroceryList(markShared, true)); // twice is harmless
    await as(olive, () => G.setOnGroceryList(bridgetBoth, true));
    await as(bridget, () => G.setOnGroceryList(markShared, true));
    expect(await as(olive, mine)).toEqual(["Mark shared", "Bridget both"]);
    expect(await as(mark, mine)).toEqual([]);
    expect(await as(olive, () => R.getRecipe(markShared))).toMatchObject({ onGroceryList: true });
    expect(await as(mark, () => R.getRecipe(markShared))).toMatchObject({ onGroceryList: false });
    const { items } = await as(bridget, () => R.listRecipes({ kind: "family", familyId: rossi }, everything));
    expect(items.map((r) => [r.title, r.onGroceryList]).sort()).toEqual([["Bridget both", false], ["Mark shared", true]]);

    await as(mark, () => F.leaveFamily(rossi));
    expect(await as(olive, mine)).toEqual(["Bridget both"]);
    await as(olive, () => G.setOnGroceryList(bridgetBoth, false));
    expect(await as(olive, mine)).toEqual([]);
  });

  test("clearing a grocery list leaves everyone else's alone", async () => {
    for (const who of [olive, bridget]) await as(who, () => G.setOnGroceryList(markShared, true));
    await as(olive, () => G.clearGroceryList());
    expect(await as(olive, () => G.getGroceryRecipes())).toEqual([]);
    expect(await as(bridget, () => G.getGroceryRecipes())).toHaveLength(1);
  });

  test("only owners manage a family", async () => {
    for (const who of [mark, chloe, stranger]) {
      await expect(as(who, () => F.renameFamily(rossi, "Hacked"))).rejects.toMatchObject(notFound);
      await expect(as(who, () => F.createInvite(rossi))).rejects.toMatchObject(notFound);
      await expect(as(who, () => F.listOpenInvites(rossi))).rejects.toMatchObject(notFound);
      await expect(as(who, () => F.removeMember(rossi, bridget))).rejects.toMatchObject(notFound);
      await expect(as(who, () => F.makeOwner(rossi, who))).rejects.toMatchObject(notFound);
    }
    await expect(as(stranger, () => F.listMembers(rossi))).rejects.toMatchObject(notFound);
    await expect(as(stranger, () => F.getFamily(rossi))).rejects.toMatchObject(notFound);
    await as(olive, () => F.renameFamily(rossi, "The Rossis"));
    expect(await as(mark, () => F.getFamily(rossi))).toMatchObject({ name: "The Rossis", role: "member" });
  });

  test("being removed ends access at once and unshares your recipes", async () => {
    await as(olive, () => F.removeMember(rossi, mark));
    await expect(as(mark, () => F.getFamily(rossi))).rejects.toMatchObject(notFound);
    await expect(as(mark, () => R.getRecipe(bridgetBoth))).rejects.toMatchObject(notFound);
    await expect(as(olive, () => R.getRecipe(markShared))).rejects.toMatchObject(notFound);
    expect(await as(mark, () => R.getRecipe(markShared))).toMatchObject({ isMine: true, sharedWith: [] });
  });

  test("a family always keeps an owner", async () => {
    await expect(as(olive, () => F.leaveFamily(rossi))).rejects.toMatchObject({ problem: "last_owner" });
    await expect(as(olive, () => P.deleteMyAccount())).rejects.toMatchObject({ problem: "last_owner" });
    await as(olive, () => F.makeOwner(rossi, mark));
    await expect(as(mark, () => F.removeMember(rossi, olive))).rejects.toMatchObject(notFound); // owners are equals
    await as(olive, () => F.leaveFamily(rossi));
    expect(await as(mark, () => F.getFamily(rossi))).toMatchObject({ role: "owner" });
  });

  test("deleting an account removes everything about the person", async () => {
    await as(bridget, () => P.deleteMyAccount());
    for (const [table, column] of [["users", "id"], ["memberships", "user_id"], ["recipes", "author_id"]])
      expect((await admin.query(`SELECT 1 FROM ${table} WHERE ${column} = $1`, [bridget])).rowCount).toBe(0);
    expect(titles(await as(olive, () => R.listRecipes({ kind: "family", familyId: rossi }, everything)))).toEqual(["Mark shared"]);
  });

  test("invites: preview does not use them up, joining does", async () => {
    const token = await as(olive, () => F.createInvite(rossi));
    for (let i = 0; i < 3; i++)
      expect(await F.previewInvite(token)).toEqual({ familyName: "Rossi", invitedBy: "Olive" });
    await as(mark, () => F.acceptInvite(token)); // already a member: link survives
    expect(await as(stranger, () => F.acceptInvite(token))).toBe(rossi);
    expect(await F.previewInvite(token)).toBeNull();
    await expect(as(chloe, () => F.acceptInvite(token))).rejects.toMatchObject({ problem: "invite_invalid" });
  });

  test("expired, cancelled, made-up and orphaned invites fail", async () => {
    const bad = { problem: "invite_invalid" };
    const expired = await addInvite(rossi, olive, "-1 second");
    await expect(as(stranger, () => F.acceptInvite(expired))).rejects.toMatchObject(bad);
    await expect(as(stranger, () => F.acceptInvite("nope"))).rejects.toMatchObject(bad);

    const cancelled = await as(olive, () => F.createInvite(rossi));
    const [{ id }] = await as(olive, () => F.listOpenInvites(rossi));
    await as(olive, () => F.cancelInvite(rossi, id));
    await expect(as(stranger, () => F.acceptInvite(cancelled))).rejects.toMatchObject(bad);

    const orphaned = await as(olive, () => F.createInvite(rossi));
    await as(olive, () => F.makeOwner(rossi, mark));
    await as(olive, () => F.leaveFamily(rossi));
    await expect(as(stranger, () => F.acceptInvite(orphaned))).rejects.toMatchObject(bad);
  });

  test("two people racing for one invite: exactly one gets in", async () => {
    const token = await as(olive, () => F.createInvite(rossi));
    const attempts = await Promise.allSettled([
      as(stranger, () => F.acceptInvite(token)), as(chloe, () => F.acceptInvite(token))]);
    expect(attempts.map((a) => a.status).sort()).toEqual(["fulfilled", "rejected"]);
  });

  test("search, sort and paging", async () => {
    for (let i = 1; i <= 13; i++) await addRecipe(mark, `Pie ${String(i).padStart(2, "0")}`, [rossi]);
    await addRecipe(mark, "100% rye_bread", [rossi]);
    const list = (q: string, sort: "newest" | "oldest" | "az" = "az", page = 1) =>
      as(olive, () => R.listRecipes({ kind: "family", familyId: rossi }, { q, sort, page }));
    expect(await list("pie")).toMatchObject({ total: 13, pages: 2, page: 1 });
    expect((await list("PIE flour", "az", 2)).items.map((i) => i.title)).toEqual(["Pie 13"]);
    expect((await list("pie", "newest")).items[0].title).toBe("Pie 13");
    expect((await list("pie", "oldest")).items[0].title).toBe("Pie 01");
    expect(await list("pie", "az", 99)).toMatchObject({ page: 2 });
    expect(titles(await list("%"))).toEqual(["100% rye_bread"]);
    expect(titles(await list("e_b"))).toEqual(["100% rye_bread"]);
    await addRecipe(bridget, "Lentil soup", [rossi]);
    expect(titles(await list("bridget soup"))).toEqual(["Lentil soup"]);
    expect(titles(await list("LENTIL test"))).toEqual(["Lentil soup"]);
    expect(await list("mark soup")).toMatchObject({ total: 0 });
    expect(await list("mark")).toMatchObject({ total: 15 });
    expect(await list("'; drop table recipes; --")).toMatchObject({ total: 0, pages: 1 });
  });
});

// Straight SQL as the website's role: what if the code forgot every check?
describe("row-level security alone", () => {
  const url = `postgres://kitchen_app:local@127.0.0.1:54329/kitchen_test`;
  beforeEach(async () => {
    await pool("DATABASE_URL").end();
    (globalThis as unknown as { kitchenPools: Map<string, unknown> }).kitchenPools.delete("DATABASE_URL");
    process.env.DATABASE_URL = url;
  });
  const run = (who: string | null, query: ReturnType<typeof sql>) =>
    withUser(who, async (tx) => (await tx.execute(query)));
  const denied = (work: Promise<unknown>) => expect(work).rejects.toMatchObject({
    cause: { message: expect.stringMatching(/permission denied|row-level security/) } });

  test("signed out, every table is empty or closed", async () => {
    for (const table of ["families", "memberships", "recipes", "recipe_families", "favorites", "grocery_recipes"])
      expect((await run(null, sql.raw(`select * from ${table}`))).rows).toEqual([]);
    expect((await run(null, sql`select id, first_name from users`)).rows).toEqual([]);
    for (const table of ["sessions", "accounts", "verifications"])
      await denied(run(olive, sql.raw(`select * from ${table}`)));
  });

  test("reads are limited to my families", async () => {
    const names = async (who: string, query: string) =>
      (await run(who, sql.raw(query))).rows.map((r) => Object.values(r)[0]).sort();
    expect(await names(olive, "select title from recipes")).toEqual(["Bridget both", "Mark shared"]);
    expect(await names(stranger, "select title from recipes")).toEqual([]);
    expect(await names(olive, "select name from families")).toEqual(["Rossi"]);
    expect(await names(olive, "select first_name from users")).toEqual(["Bridget", "Mark", "Olive"]);
    expect(await names(mark, "select family_id from invites")).toEqual([]);
  });

  test("emails and invite hashes cannot be read", async () => {
    await denied(run(olive, sql`select email from users`));
    await denied(run(olive, sql`select token_hash from invites`));
  });

  test("writes outside my rights are refused or touch nothing", async () => {
    await denied(run(olive, sql`insert into recipes (author_id, title, ingredients, steps) values (${mark}, 'x', 'x', 'x')`));
    await denied(run(olive, sql`update recipes set author_id = ${olive}`));
    await denied(run(mark, sql`insert into memberships (family_id, user_id, role) values (${chen}, ${mark}, 'owner')`));
    await denied(run(mark, sql`update memberships set role = 'owner'`));
    await denied(run(mark, sql`insert into recipe_families (recipe_id, family_id) values (${markShared}, ${chen})`));
    await denied(run(olive, sql`insert into recipe_families (recipe_id, family_id) values (${bridgetBoth}, ${rossi})`));
    await denied(run(mark, sql`insert into invites (family_id, token_hash, created_by) values (${rossi}, ${"a".repeat(64)}, ${mark})`));
    await denied(run(olive, sql`insert into favorites (user_id, recipe_id) values (${olive}, ${markPrivate})`));
    await denied(run(olive, sql`insert into favorites (user_id, recipe_id) values (${mark}, ${markShared})`));
    await denied(run(olive, sql`insert into grocery_recipes (user_id, recipe_id) values (${olive}, ${markPrivate})`));
    await denied(run(olive, sql`insert into grocery_recipes (user_id, recipe_id) values (${mark}, ${markShared})`));
    await run(mark, sql`insert into grocery_recipes (user_id, recipe_id) values (${mark}, ${markShared})`);
    expect((await run(olive, sql`select * from grocery_recipes`)).rows).toEqual([]);
    expect((await run(olive, sql`delete from grocery_recipes`)).rowCount).toBe(0);
    expect((await run(olive, sql`update recipes set title = 'Hacked'`)).rowCount).toBe(0);
    expect((await run(olive, sql`delete from recipes`)).rowCount).toBe(0);
    expect((await run(mark, sql`update families set name = 'Hacked'`)).rowCount).toBe(0);
    expect((await run(olive, sql`update users set first_name = 'Hacked'`)).rowCount).toBe(1); // only herself
    const key = (recipeId: string) => `recipes/${recipeId}/${"0".repeat(8)}-0000-0000-0000-${"0".repeat(12)}.jpg`;
    expect((await run(olive, sql`update recipes set photo_key = ${key(markShared)} where id = ${markShared}`)).rowCount).toBe(0);
    // Even on my own recipe, only a key in its own folder.
    await expect(run(mark, sql`update recipes set photo_key = ${key(markPrivate)} where id = ${markShared}`))
      .rejects.toMatchObject({ cause: { message: expect.stringMatching(/check constraint/) } });
    await expect(run(mark, sql`update recipes set photo_key = '../../etc/passwd' where id = ${markShared}`))
      .rejects.toMatchObject({ cause: { message: expect.stringMatching(/check constraint/) } });
    expect((await run(mark, sql`update recipes set photo_key = ${key(markShared)} where id = ${markShared}`)).rowCount).toBe(1);
  });

  test("one person's identity never leaks into the next request", async () => {
    await run(olive, sql`select 1`);
    const { rows } = await pool("DATABASE_URL").query("select current_user_id() as id, (select count(*)::int from recipes) as n");
    expect(rows[0]).toEqual({ id: null, n: 0 });
  });
});
