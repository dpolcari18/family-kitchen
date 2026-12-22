import { setOnGroceryList } from "@/app/actions";
import { SubmitButton } from "./submit-button";

/** Puts a recipe on my grocery list, or takes it off. */
export function GroceryButton({ recipeId, title, on }: { recipeId: string; title: string; on: boolean }) {
  return (
    <form action={setOnGroceryList.bind(null, recipeId, !on)}>
      <SubmitButton className="button-plain">
        {on ? "Remove from grocery list" : "Add to grocery list"}<span className="sr-only"> ({title})</span>
      </SubmitButton>
    </form>
  );
}
