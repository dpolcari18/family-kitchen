import type { Metadata } from "next";
import Link from "next/link";
import { RecipeList } from "@/components/recipe-list";
import { readListing } from "@/lib/listing";
import { getFamily, listMyFamilies } from "@/server/dal/families";
import { listRecipes } from "@/server/dal/recipes";
import { orNotFound } from "@/server/page";

export const metadata: Metadata = { title: "Family recipes" };

export default async function FamilyPage({ params, searchParams }: PageProps<"/families/[id]">) {
  const { id } = await params;
  const listing = readListing(await searchParams);
  const family = await orNotFound(getFamily(id));
  const [result, mine] = await Promise.all([
    orNotFound(listRecipes({ kind: "family", familyId: id }, listing)), listMyFamilies()]);
  return (
    <>
      {mine.length > 1 && (
        <nav aria-label="My families" className="flex flex-wrap gap-2">
          {mine.map((f) => (
            <Link key={f.id} href={`/families/${f.id}`} aria-current={f.id === id ? "page" : undefined}
              className={f.id === id ? "button" : "button-plain"}>{f.name}</Link>
          ))}
        </nav>
      )}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="break-words">{family.name}</h1>
        <div className="flex flex-wrap gap-3">
          <Link className="button" href={`/recipes/new?family=${id}`}>Add a recipe</Link>
          <Link className="button-plain" href={`/families/${id}/members`}>{family.role === "owner" ? "People and invitations" : "People"}</Link>
        </div>
      </div>
      <RecipeList path={`/families/${id}`} listing={listing} result={result}
        empty={<p>No recipes yet. Be the first: choose “Add a recipe” above.</p>} />
    </>
  );
}
