"use client";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState } from "react";
import { saveRecipe, type FormState } from "@/app/actions";
import { IngredientRows, blankRow, toRows, type Row } from "./ingredient-rows";
import { formatIngredients } from "@/lib/ingredients";
import { Field } from "./name-forms";
import { SubmitButton } from "./submit-button";

type Draft = {
  title: string; ingredients: string; steps: string; description: string;
  servings: string; totalTime: string; familyIds: string[];
};
type Editing = Omit<Draft, "ingredients"> & { ingredients: Row[] };

function editing(draft: Draft): Editing {
  const rows = toRows(draft.ingredients);
  // A new recipe starts with a few empty lines to fill in.
  while (rows.length < (draft.ingredients ? 1 : 3)) rows.push(blankRow());
  return { ...draft, ingredients: rows };
}

/** Keeps what was typed if the page is refreshed by accident. */
function readDraft(key: string): Partial<Editing> | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (saved && typeof saved.ingredients === "string") saved.ingredients = editing(saved).ingredients;
    return saved;
  } catch { return null; }
}

export function RecipeForm({ recipeId, initial, families, cancelHref }: {
  recipeId: string | null; initial: Draft; families: { id: string; name: string }[]; cancelHref: string;
}) {
  const router = useRouter();
  const draftKey = `draft:${recipeId ?? "new"}`;
  const [draft, setDraft] = useState(() => editing(initial));
  const [restored, setRestored] = useState(false);
  const alert = useRef<HTMLParagraphElement>(null);

  const [state, action] = useActionState(async (previous: FormState, form: FormData) => {
    const result = await saveRecipe(recipeId, previous, form);
    if (result.savedId) {
      sessionStorage.removeItem(draftKey);
      router.push(`/recipes/${result.savedId}`);
    }
    return result;
  }, {});

  useEffect(() => {
    const saved = readDraft(draftKey);
    if (!saved) return;
    // The browser's saved draft is only readable after the page loads.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDraft({ ...editing(initial), ...saved });
    setRestored(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftKey]);
  useEffect(() => { if (state.error) alert.current?.focus(); }, [state]);

  function change(next: Editing) {
    setDraft(next);
    try { sessionStorage.setItem(draftKey, JSON.stringify(next)); } catch { /* private browsing */ }
  }
  const bind = (name: Exclude<keyof Draft, "familyIds" | "ingredients">) => ({
    name, value: draft[name], error: state.fields?.[name],
    onChange: (event: { target: { value: string } }) => change({ ...draft, [name]: event.target.value }),
  });
  const discard = () => sessionStorage.removeItem(draftKey);

  return (
    <form action={action} className="grid max-w-2xl gap-7">
      {state.error && <p ref={alert} tabIndex={-1} role="alert" className="error">{state.error}</p>}
      {restored && (
        <div role="status" className="notice">
          <p>We kept what you were typing.</p>
          <button type="button" className="link mt-1 min-h-12" onClick={() => { discard(); setDraft(editing(initial)); setRestored(false); }}>
            Start over instead
          </button>
        </div>
      )}
      <Field {...bind("title")} label="Recipe name" maxLength={120} />
      <input type="hidden" name="ingredients" value={formatIngredients(draft.ingredients)} />
      <IngredientRows rows={draft.ingredients} error={state.fields?.ingredients}
        onChange={(ingredients) => change({ ...draft, ingredients })} />
      <Field {...bind("steps")} label="Steps" hint="Put each step on its own line. We’ll number them for you." rows={10} maxLength={20000} />
      <Field {...bind("description")} label="A few words about it" hint="Where it comes from, or who loves it." optional rows={3} maxLength={1000} />
      <div className="grid gap-7 sm:grid-cols-2">
        <Field {...bind("servings")} label="Serves" optional maxLength={40} />
        <Field {...bind("totalTime")} label="Time needed" optional maxLength={40} />
      </div>
      {families.length > 0 && (
        <fieldset>
          <legend className="label">Who can see this recipe?</legend>
          <div className="grid gap-2">
            {families.map((family) => (
              <label key={family.id} className="flex min-h-13 items-center gap-4 rounded-lg border-2 border-line bg-white px-4 py-2">
                <input type="checkbox" name="familyIds" value={family.id} className="size-6 shrink-0 accent-leaf"
                  checked={draft.familyIds.includes(family.id)}
                  onChange={(event) => change({ ...draft, familyIds: event.target.checked
                    ? [...draft.familyIds, family.id] : draft.familyIds.filter((id) => id !== family.id) })} />
                {family.name}
              </label>
            ))}
          </div>
          <p role="status" className="mt-2 text-soft">
            {draft.familyIds.length === 0 && "Nothing is ticked, so only you will see this recipe."}
          </p>
        </fieldset>
      )}
      <div className="flex flex-wrap gap-3">
        <SubmitButton busy="Saving…">Save recipe</SubmitButton>
        <button type="button" className="button-plain" onClick={() => { discard(); router.push(cancelHref); }}>Cancel</button>
      </div>
    </form>
  );
}
