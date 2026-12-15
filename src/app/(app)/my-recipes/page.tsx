import type { Metadata } from "next";
import Link from "next/link";
import { RecipeList } from "@/components/recipe-list";
import { readListing } from "@/lib/listing";
import { listRecipes } from "@/server/dal/recipes";

export const metadata: Metadata = { title: "My recipes" };

export default async function MyRecipesPage({ searchParams }: PageProps<"/my-recipes">) {
  const listing = readListing(await searchParams);
  const result = await listRecipes({ kind: "mine" }, listing);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1>My recipes</h1>
        <Link className="button" href="/recipes/new">Add a recipe</Link>
      </div>
      <RecipeList path="/my-recipes" listing={listing} result={result} showAuthor={false}
        empty={<p>You haven’t added any recipes yet. Choose “Add a recipe” to write your first one.</p>} />
    </>
  );
}
