import Link from "next/link";
import { formatDay } from "@/lib/dates";
import { listingHref, type Listing } from "@/lib/listing";
import type { RecipePage } from "@/server/dal/recipes";
import { GroceryButton } from "./grocery-button";
import { ListControls } from "./list-controls";

/** Search, sort, results and page numbers. Used by all four recipe lists. */
export function RecipeList({ path, listing, result, empty, showAuthor = true }: {
  path: string; listing: Listing; result: RecipePage; empty: React.ReactNode; showAuthor?: boolean;
}) {
  const { items, total, page, pages } = result;
  if (total === 0 && !listing.q) return <div className="notice">{empty}</div>;

  const first = (page - 1) * 12 + 1;
  return (
    <section aria-label="Recipes" className="grid gap-6">
      <ListControls path={path} listing={listing} />
      <p role="status" className="text-soft">
        {total === 0 ? <>Nothing found for “{listing.q}”. Try fewer or different words.</>
          : total === 1 ? "1 recipe" : pages === 1 ? `${total} recipes` : `Recipes ${first} to ${first + items.length - 1} of ${total}`}
        {listing.q && <> <Link className="link" href={listingHref(path, { ...listing, q: "", page: 1 })}>Show all recipes</Link></>}
      </p>
      <ul className="border-t-2 border-rule">
        {items.map((recipe) => (
          <li key={recipe.id} className="border-b-2 border-rule py-5">
            <h2 className="text-xl">
              <Link className="link inline-block py-1 break-words" href={`/recipes/${recipe.id}`}>{recipe.title}</Link>
            </h2>
            {recipe.description && <p className="line-clamp-2 break-words">{recipe.description}</p>}
            <p className="text-soft">
              {showAuthor && <>From <Link className="link inline-block py-1" href={`/people/${recipe.authorId}`}>
                {`${recipe.authorFirstName} ${recipe.authorLastName}`.trim()}</Link></>}
              {showAuthor && recipe.totalTime && " · "}
              {recipe.totalTime}
              {(showAuthor || recipe.totalTime) && recipe.lastUsedOn && " · "}
              {recipe.lastUsedOn && `Last used ${formatDay(recipe.lastUsedOn)}`}
            </p>
            <div className="mt-3"><GroceryButton recipeId={recipe.id} title={recipe.title} on={recipe.onGroceryList} /></div>
          </li>
        ))}
      </ul>
      {pages > 1 && (
        <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-4">
          {page > 1 ? <Link className="button-plain" href={listingHref(path, { ...listing, page: page - 1 })}>Previous page</Link> : <span />}
          <span className="font-semibold">Page {page} of {pages}</span>
          {page < pages ? <Link className="button-plain" href={listingHref(path, { ...listing, page: page + 1 })}>Next page</Link> : <span />}
        </nav>
      )}
    </section>
  );
}
