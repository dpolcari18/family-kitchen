import type { Metadata } from "next";
import Link from "next/link";
import { deleteRecipe, removeFromFamily, setFavorite } from "@/app/actions";
import { ConfirmButton } from "@/components/confirm-button";
import { GroceryButton } from "@/components/grocery-button";
import { MarkUsedForm } from "@/components/mark-used-form";
import { RecipePhoto } from "@/components/recipe-photo";
import { SubmitButton } from "@/components/submit-button";
import { formatDay } from "@/lib/dates";
import { parseIngredient, unitText } from "@/lib/ingredients";
import { getRecipe } from "@/server/dal/recipes";
import { orNotFound } from "@/server/page";

export const metadata: Metadata = { title: "Recipe" };

const lines = (text: string) => text.split("\n").map((line) => line.trim()).filter(Boolean);

export default async function RecipePage({ params }: PageProps<"/recipes/[id]">) {
  const { id } = await params;
  const recipe = await orNotFound(getRecipe(id));
  // People often type their own bullets and numbers; don't show them twice.
  const ingredients = lines(recipe.ingredients).map(parseIngredient);
  const steps = lines(recipe.steps).map((line) => line.replace(/^\d{1,2}[.)]\s+/, ""));
  const removable = recipe.isMine ? [] : recipe.sharedWith.filter((f) => f.role === "owner");
  return (
    <article className="grid gap-8">
      <header className="grid gap-3">
        <h1 className="break-words">{recipe.title}</h1>
        <p className="text-soft">
          From <Link className="link inline-block py-1" href={recipe.isMine ? "/my-recipes" : `/people/${recipe.authorId}`}>
            {recipe.isMine ? "you" : `${recipe.authorFirstName} ${recipe.authorLastName}`.trim()}</Link>
          {recipe.servings && <> · Serves {recipe.servings}</>}
          {recipe.totalTime && <> · {recipe.totalTime}</>}
          {recipe.lastUsedOn && <> · Last used {formatDay(recipe.lastUsedOn)}</>}
        </p>
        {recipe.description && <p className="max-w-2xl text-xl break-words whitespace-pre-line">{recipe.description}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <form action={setFavorite.bind(null, id, !recipe.isFavorite)}>
            <SubmitButton className={recipe.isFavorite ? "button-plain" : "button"}>
              {recipe.isFavorite ? "Remove from favorites" : "Add to favorites"}</SubmitButton>
          </form>
          <GroceryButton recipeId={id} title={recipe.title} on={recipe.onGroceryList} />
          {recipe.isMine && <Link className="button-plain" href={`/recipes/${id}/edit`}>Change recipe</Link>}
        </div>
        {recipe.isMine && <MarkUsedForm recipeId={id} lastUsedOn={recipe.lastUsedOn} />}
      </header>

      <RecipePhoto recipeId={id} title={recipe.title} photo={recipe.photo} isMine={recipe.isMine} />

      <div className="grid gap-10 md:grid-cols-[2fr_3fr]">
        <section>
          <h2 className="mb-3">Ingredients</h2>
          <ul className="text-xl">
            {ingredients.map(({ amount, unit, name }, i) => {
              // Only an amount is worth picking out; "pinch salt" reads fine as it is.
              if (!amount && unit) name = `${unit} ${name}`;
              const measure = amount && [amount, unit && unitText(amount, unit)].filter(Boolean).join(" ");
              return <li key={i} className="border-b border-rule py-2 break-words">
                {measure && <strong className="font-semibold">{measure}</strong>}{measure && name && " "}{name}
              </li>;
            })}
          </ul>
        </section>
        <section>
          <h2 className="mb-3">Steps</h2>
          <ol className="grid list-decimal gap-5 pl-8 text-xl marker:font-bold marker:text-leaf">
            {steps.map((line, i) => <li key={i} className="pl-2 break-words">{line}</li>)}
          </ol>
        </section>
      </div>

      <footer className="grid justify-items-start gap-4 border-t-2 border-rule pt-6">
        {recipe.isMine && (
          <p className="text-soft">{recipe.sharedWith.length
            ? `Shared with ${recipe.sharedWith.map((f) => f.name).join(", ")}.` : "Only you can see this recipe."}</p>
        )}
        {recipe.isMine && (
          <ConfirmButton label="Delete recipe" confirm="Yes, delete it" question={`Delete “${recipe.title}”?`}
            detail="It will be gone for everyone, and it can’t be brought back." action={deleteRecipe.bind(null, id)} />
        )}
        {removable.map((family) => (
          <ConfirmButton key={family.id} label={`Remove from ${family.name}`} confirm="Yes, remove it"
            question={`Remove this recipe from ${family.name}?`}
            detail={`The family will no longer see it here. ${recipe.authorFirstName} keeps the recipe.`}
            action={removeFromFamily.bind(null, id, family.id)} />
        ))}
      </footer>
    </article>
  );
}
