import "server-only";
import { and, asc, count, desc, eq, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { PAGE_SIZE, type Listing } from "@/lib/listing";
import { withUser, type Tx } from "@/server/db/client";
import { families, favorites, groceryRecipes, memberships, recipeFamilies, recipes, users } from "@/server/db/schema";
import { deletePhotos, newPhotoKey, photoVersion, savePhoto } from "@/server/photos";
import { requireUser } from "@/server/session";
import { AppError, checkId } from "./errors";
import { requireMember } from "./families";

export type RecipeInput = {
  title: string; description: string; ingredients: string; steps: string;
  servings: string; totalTime: string; familyIds: string[];
};

/** Mine, or shared with a family I'm in. Repeats what the database enforces. */
export const visibleTo = (userId: string) => or(
  eq(recipes.authorId, userId),
  sql`exists (select 1 from ${recipeFamilies} rf join ${memberships} m on m.family_id = rf.family_id
      where rf.recipe_id = ${recipes.id} and m.user_id = ${userId})`,
)!;

const onGroceryListOf = (userId: string) => sql<boolean>`exists (select 1 from ${groceryRecipes} g
  where g.recipe_id = ${recipes.id} and g.user_id = ${userId})`;

/** Every word must appear somewhere in the title, description, ingredients or author's name. */
function matches(q: string): SQL | undefined {
  const words = q.split(/\s+/).filter(Boolean).slice(0, 8);
  return and(...words.map((word) => {
    const pattern = `%${word.replace(/[\\%_]/g, "\\$&")}%`;
    return sql`concat_ws(' ', ${recipes.title}, ${recipes.description}, ${recipes.ingredients},
      ${users.firstName}, ${users.lastName}) ilike ${pattern}`;
  }));
}

export type Scope =
  | { kind: "family"; familyId: string }
  | { kind: "person"; personId: string }
  | { kind: "mine" }
  | { kind: "favorites" };

/** The one query behind all four recipe lists. */
export async function listRecipes(scope: Scope, { q, sort, page }: Listing) {
  const me = await requireUser();
  if (scope.kind === "family") checkId(scope.familyId);
  if (scope.kind === "person") checkId(scope.personId);

  return withUser(me.id, async (tx) => {
    // "Newest" means most recently added to the list you are looking at.
    let added: SQL | typeof recipes.createdAt = recipes.createdAt;
    let within: SQL | undefined;
    if (scope.kind === "family") {
      await requireMember(tx, scope.familyId, me.id);
      added = sql`(select rf.shared_at from ${recipeFamilies} rf
        where rf.recipe_id = ${recipes.id} and rf.family_id = ${scope.familyId})`;
      within = sql`exists (select 1 from ${recipeFamilies} rf
        where rf.recipe_id = ${recipes.id} and rf.family_id = ${scope.familyId})`;
    } else if (scope.kind === "favorites") {
      added = sql`(select f.created_at from ${favorites} f
        where f.recipe_id = ${recipes.id} and f.user_id = ${me.id})`;
      within = sql`exists (select 1 from ${favorites} f
        where f.recipe_id = ${recipes.id} and f.user_id = ${me.id})`;
    } else {
      within = eq(recipes.authorId, scope.kind === "mine" ? me.id : scope.personId);
    }

    const where = and(visibleTo(me.id), within, matches(q));
    const [{ total }] = await tx.select({ total: count() }).from(recipes)
      .innerJoin(users, eq(users.id, recipes.authorId)).where(where);
    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const current = Math.min(page, pages);
    const order = { newest: desc(added), oldest: asc(added), az: asc(sql`lower(${recipes.title})`) }[sort];

    const items = await tx.select({
      id: recipes.id, title: recipes.title, description: recipes.description, totalTime: recipes.totalTime,
      lastUsedOn: recipes.lastUsedOn, authorId: users.id, authorFirstName: users.firstName, authorLastName: users.lastName,
      onGroceryList: onGroceryListOf(me.id),
    }).from(recipes).innerJoin(users, eq(users.id, recipes.authorId))
      .where(where).orderBy(order, asc(recipes.id))
      .limit(PAGE_SIZE).offset((current - 1) * PAGE_SIZE);
    return { items, total, pages, page: current };
  });
}
export type RecipePage = Awaited<ReturnType<typeof listRecipes>>;

export async function getRecipe(recipeId: string) {
  const me = await requireUser();
  checkId(recipeId);
  return withUser(me.id, async (tx) => {
    const [recipe] = await tx.select({
      id: recipes.id, title: recipes.title, description: recipes.description,
      ingredients: recipes.ingredients, steps: recipes.steps,
      servings: recipes.servings, totalTime: recipes.totalTime, createdAt: recipes.createdAt,
      lastUsedOn: recipes.lastUsedOn, photoKey: recipes.photoKey,
      authorId: users.id, authorFirstName: users.firstName, authorLastName: users.lastName,
      onGroceryList: onGroceryListOf(me.id),
    }).from(recipes).innerJoin(users, eq(users.id, recipes.authorId))
      .where(and(eq(recipes.id, recipeId), visibleTo(me.id)));
    if (!recipe) throw new AppError("not_found");
    const { photoKey, ...shown } = recipe;

    // Only families the viewer is in; others are nobody's business.
    const sharedWith = await tx.select({ id: families.id, name: families.name, role: memberships.role })
      .from(recipeFamilies)
      .innerJoin(families, eq(families.id, recipeFamilies.familyId))
      .innerJoin(memberships, and(eq(memberships.familyId, families.id), eq(memberships.userId, me.id)))
      .where(eq(recipeFamilies.recipeId, recipeId)).orderBy(asc(families.name));
    const saved = await tx.select({ id: favorites.recipeId }).from(favorites)
      .where(and(eq(favorites.recipeId, recipeId), eq(favorites.userId, me.id)));
    return {
      ...shown, sharedWith, isMine: recipe.authorId === me.id, isFavorite: saved.length > 0,
      photo: photoKey ? photoVersion(photoKey) : null,
    };
  });
}

async function shareWith(tx: Tx, recipeId: string, familyIds: string[], userId: string) {
  for (const familyId of familyIds) {
    await requireMember(tx, familyId, userId);
    await tx.execute(sql`insert into recipe_families (recipe_id, family_id)
      values (${recipeId}, ${familyId}) on conflict do nothing`);
  }
}

export async function createRecipe({ familyIds, ...recipe }: RecipeInput) {
  const me = await requireUser();
  checkId(...familyIds);
  return withUser(me.id, async (tx) => {
    const { rows } = await tx.execute<{ id: string }>(sql`
      insert into recipes (author_id, title, description, ingredients, steps, servings, total_time)
      values (${me.id}, ${recipe.title}, ${recipe.description}, ${recipe.ingredients}, ${recipe.steps},
              ${recipe.servings}, ${recipe.totalTime}) returning id`);
    await shareWith(tx, rows[0].id, familyIds, me.id);
    return rows[0].id;
  });
}

export async function updateRecipe(recipeId: string, { familyIds, ...recipe }: RecipeInput) {
  const me = await requireUser();
  checkId(recipeId, ...familyIds);
  await withUser(me.id, async (tx) => {
    const changed = await tx.update(recipes).set({ ...recipe, updatedAt: new Date() })
      .where(and(eq(recipes.id, recipeId), eq(recipes.authorId, me.id))).returning({ id: recipes.id });
    if (!changed.length) throw new AppError("not_found");
    // Remove only what was unticked, so the rest keep their place in "newest".
    const current = await tx.select({ id: recipeFamilies.familyId }).from(recipeFamilies)
      .where(eq(recipeFamilies.recipeId, recipeId));
    const unticked = current.map((f) => f.id).filter((id) => !familyIds.includes(id));
    if (unticked.length) await tx.delete(recipeFamilies)
      .where(and(eq(recipeFamilies.recipeId, recipeId), inArray(recipeFamilies.familyId, unticked)));
    await shareWith(tx, recipeId, familyIds, me.id);
  });
}

export async function deleteRecipe(recipeId: string) {
  const me = await requireUser();
  checkId(recipeId);
  const photoKey = await withUser(me.id, async (tx) => {
    const [gone] = await tx.delete(recipes)
      .where(and(eq(recipes.id, recipeId), eq(recipes.authorId, me.id))).returning({ photoKey: recipes.photoKey });
    if (!gone) throw new AppError("not_found");
    return gone.photoKey;
  });
  await deletePhotos([photoKey]);
}

/** Where a recipe's photo is kept, for anyone who can see the recipe. */
export async function getPhotoKey(recipeId: string) {
  const me = await requireUser();
  checkId(recipeId);
  return withUser(me.id, async (tx) => {
    const [recipe] = await tx.select({ photoKey: recipes.photoKey }).from(recipes)
      .where(and(eq(recipes.id, recipeId), visibleTo(me.id)));
    if (!recipe?.photoKey) throw new AppError("not_found");
    return recipe.photoKey;
  });
}

/**
 * The author adds the recipe's one photo (a JPEG already checked by the caller).
 * A recipe that has one must have it deleted first; nothing is ever replaced.
 */
export async function addPhoto(recipeId: string, jpeg: Uint8Array) {
  const me = await requireUser();
  checkId(recipeId);
  const mine = and(eq(recipes.id, recipeId), eq(recipes.authorId, me.id));
  // Check before uploading, so nobody can fill the store through someone else's recipe.
  await withUser(me.id, async (tx) => {
    const [recipe] = await tx.select({ photoKey: recipes.photoKey }).from(recipes).where(mine);
    if (!recipe) throw new AppError("not_found");
    if (recipe.photoKey) throw new AppError("photo_exists");
  });
  const key = newPhotoKey(recipeId);
  await savePhoto(key, jpeg);
  // Only fills an empty place, so two uploads at once can't both win.
  const placed = await withUser(me.id, (tx) => tx.update(recipes).set({ photoKey: key })
    .where(and(mine, isNull(recipes.photoKey))).returning({ id: recipes.id }))
    .catch(async (error) => { await deletePhotos([key]); throw error; });
  if (!placed.length) {
    await deletePhotos([key]);
    throw new AppError("photo_exists");
  }
}

/** The author deletes the recipe's photo. Deleting one that is already gone is fine. */
export async function removePhoto(recipeId: string) {
  const me = await requireUser();
  checkId(recipeId);
  const photoKey = await withUser(me.id, async (tx) => {
    const [recipe] = await tx.select({ photoKey: recipes.photoKey }).from(recipes)
      .where(and(eq(recipes.id, recipeId), eq(recipes.authorId, me.id))).for("update");
    if (!recipe) throw new AppError("not_found");
    if (recipe.photoKey) await tx.update(recipes).set({ photoKey: null }).where(eq(recipes.id, recipeId));
    return recipe.photoKey;
  });
  await deletePhotos([photoKey]);
}

/** The author records the day they last cooked it (YYYY-MM-DD), or clears it with null. */
export async function setLastUsed(recipeId: string, day: string | null) {
  const me = await requireUser();
  checkId(recipeId);
  await withUser(me.id, async (tx) => {
    const changed = await tx.update(recipes).set({ lastUsedOn: day })
      .where(and(eq(recipes.id, recipeId), eq(recipes.authorId, me.id))).returning({ id: recipes.id });
    if (!changed.length) throw new AppError("not_found");
  });
}

/** A family owner takes someone's recipe out of their family. The author keeps it. */
export async function removeFromFamily(recipeId: string, familyId: string) {
  const me = await requireUser();
  checkId(recipeId, familyId);
  await withUser(me.id, async (tx) => {
    await requireMember(tx, familyId, me.id, "owner");
    await tx.delete(recipeFamilies)
      .where(and(eq(recipeFamilies.recipeId, recipeId), eq(recipeFamilies.familyId, familyId)));
  });
}

export async function setFavorite(recipeId: string, favorite: boolean) {
  const me = await requireUser();
  checkId(recipeId);
  await withUser(me.id, async (tx) => {
    if (!favorite) {
      await tx.delete(favorites).where(and(eq(favorites.recipeId, recipeId), eq(favorites.userId, me.id)));
      return;
    }
    const [visible] = await tx.select({ id: recipes.id }).from(recipes)
      .where(and(eq(recipes.id, recipeId), visibleTo(me.id)));
    if (!visible) throw new AppError("not_found");
    await tx.execute(sql`insert into favorites (user_id, recipe_id)
      values (${me.id}, ${recipeId}) on conflict do nothing`);
  });
}
