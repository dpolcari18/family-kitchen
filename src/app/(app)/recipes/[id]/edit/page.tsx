import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RecipeForm } from "@/components/recipe-form";
import { listMyFamilies } from "@/server/dal/families";
import { getRecipe } from "@/server/dal/recipes";
import { orNotFound } from "@/server/page";

export const metadata: Metadata = { title: "Change recipe" };

export default async function EditRecipePage({ params }: PageProps<"/recipes/[id]/edit">) {
  const { id } = await params;
  const recipe = await orNotFound(getRecipe(id));
  if (!recipe.isMine) notFound();
  const { title, ingredients, steps, description, servings, totalTime } = recipe;
  return (
    <>
      <h1>Change recipe</h1>
      <RecipeForm recipeId={id} families={await listMyFamilies()} cancelHref={`/recipes/${id}`}
        initial={{ title, ingredients, steps, description, servings, totalTime, familyIds: recipe.sharedWith.map((f) => f.id) }} />
    </>
  );
}
