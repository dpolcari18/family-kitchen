import "server-only";
import { and, asc, eq, sql } from "drizzle-orm";
import { withUser } from "@/server/db/client";
import { groceryRecipes, recipes } from "@/server/db/schema";
import { requireUser } from "@/server/session";
import { AppError, checkId } from "./errors";
import { visibleTo } from "./recipes";

/** The recipes I picked, in the order I picked them, leaving out any I can no longer see. */
export async function getGroceryRecipes() {
  const me = await requireUser();
  return withUser(me.id, (tx) => tx.select({
    id: recipes.id, title: recipes.title, ingredients: recipes.ingredients, addedAt: groceryRecipes.createdAt,
  }).from(groceryRecipes).innerJoin(recipes, eq(recipes.id, groceryRecipes.recipeId))
    .where(and(eq(groceryRecipes.userId, me.id), visibleTo(me.id)))
    .orderBy(asc(groceryRecipes.createdAt), asc(recipes.id)));
}

export async function setOnGroceryList(recipeId: string, on: boolean) {
  const me = await requireUser();
  checkId(recipeId);
  await withUser(me.id, async (tx) => {
    if (!on) {
      await tx.delete(groceryRecipes)
        .where(and(eq(groceryRecipes.recipeId, recipeId), eq(groceryRecipes.userId, me.id)));
      return;
    }
    const [visible] = await tx.select({ id: recipes.id }).from(recipes)
      .where(and(eq(recipes.id, recipeId), visibleTo(me.id)));
    if (!visible) throw new AppError("not_found");
    await tx.execute(sql`insert into grocery_recipes (user_id, recipe_id)
      values (${me.id}, ${recipeId}) on conflict do nothing`);
  });
}

export async function clearGroceryList() {
  const me = await requireUser();
  await withUser(me.id, (tx) => tx.delete(groceryRecipes).where(eq(groceryRecipes.userId, me.id)));
}
