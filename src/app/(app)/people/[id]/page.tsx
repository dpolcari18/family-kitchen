import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { RecipeList } from "@/components/recipe-list";
import { readListing } from "@/lib/listing";
import { getPerson } from "@/server/dal/people";
import { listRecipes } from "@/server/dal/recipes";
import { orNotFound } from "@/server/page";
import { requireUser } from "@/server/session";

export const metadata: Metadata = { title: "Recipes by a family member" };

export default async function PersonPage({ params, searchParams }: PageProps<"/people/[id]">) {
  const { id } = await params;
  if (id === (await requireUser()).id) redirect("/my-recipes");
  const listing = readListing(await searchParams);
  const person = await orNotFound(getPerson(id));
  const result = await orNotFound(listRecipes({ kind: "person", personId: id }, listing));
  return (
    <>
      <h1 className="break-words">Recipes from {`${person.firstName} ${person.lastName}`.trim()}</h1>
      <RecipeList path={`/people/${id}`} listing={listing} result={result} showAuthor={false}
        empty={<p>{person.firstName} hasn’t shared any recipes with you yet.</p>} />
    </>
  );
}
