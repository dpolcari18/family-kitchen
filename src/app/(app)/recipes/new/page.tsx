import type { Metadata } from "next";
import { RecipeForm } from "@/components/recipe-form";
import { listMyFamilies } from "@/server/dal/families";

export const metadata: Metadata = { title: "Add a recipe" };

export default async function NewRecipePage({ searchParams }: PageProps<"/recipes/new">) {
  const { family } = await searchParams;
  const families = await listMyFamilies();
  // Coming from a family ticks that family; otherwise tick the only one there is.
  const chosen = families.find((f) => f.id === family) ?? (families.length === 1 ? families[0] : undefined);
  return (
    <>
      <h1>Add a recipe</h1>
      <RecipeForm recipeId={null} families={families} cancelHref={chosen ? `/families/${chosen.id}` : "/my-recipes"}
        initial={{ title: "", ingredients: "", steps: "", description: "", servings: "", totalTime: "", familyIds: chosen ? [chosen.id] : [] }} />
    </>
  );
}
