import type { Metadata } from "next";
import { RecipeList } from "@/components/recipe-list";
import { readListing } from "@/lib/listing";
import { listRecipes } from "@/server/dal/recipes";

export const metadata: Metadata = { title: "Favorites" };

export default async function FavoritesPage({ searchParams }: PageProps<"/favorites">) {
  const listing = readListing(await searchParams);
  const result = await listRecipes({ kind: "favorites" }, listing);
  return (
    <>
      <h1>Favorites</h1>
      <RecipeList path="/favorites" listing={listing} result={result}
        empty={<p>No favorites yet. Open a recipe you like and choose “Add to favorites”. Only you can see this list.</p>} />
    </>
  );
}
