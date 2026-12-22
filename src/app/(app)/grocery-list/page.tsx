import type { Metadata } from "next";
import Link from "next/link";
import { clearGroceryList } from "@/app/actions";
import { ConfirmButton } from "@/components/confirm-button";
import { GroceryButton } from "@/components/grocery-button";
import { GroceryList } from "@/components/grocery-list";
import { buildGroceryList } from "@/lib/grocery-list";
import { getGroceryRecipes } from "@/server/dal/grocery-list";

export const metadata: Metadata = { title: "Grocery list" };

export default async function GroceryListPage() {
  const recipes = await getGroceryRecipes();
  if (recipes.length === 0) return (
    <>
      <h1>Grocery list</h1>
      <div className="notice"><p>Nothing here yet. Choose “Add to grocery list” on any recipes you plan to make, and
        everything you need to buy will be added up here. Only you can see this list.</p></div>
    </>
  );
  return (
    <>
      <h1>Grocery list</h1>
      <GroceryList items={buildGroceryList(recipes)} />
      <section aria-labelledby="picked" className="grid justify-items-start gap-4">
        <h2 id="picked">Recipes on this list</h2>
        <ul className="w-full border-t-2 border-rule">
          {recipes.map(({ id, title }) => (
            <li key={id} className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-rule py-3">
              <Link className="link inline-block min-w-0 py-1 break-words" href={`/recipes/${id}`}>{title}</Link>
              <GroceryButton recipeId={id} title={title} on />
            </li>
          ))}
        </ul>
        <ConfirmButton label="Clear list" confirm="Yes, clear it" question="Clear your grocery list?"
          detail="Every recipe comes off the list. The recipes themselves stay where they are." action={clearGroceryList} />
      </section>
    </>
  );
}
