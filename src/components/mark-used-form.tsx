"use client";
import { useActionState, useEffect, useRef } from "react";
import { markUsed } from "@/app/actions";
import { localToday } from "@/lib/dates";
import { SubmitButton } from "./submit-button";

/** For the recipe's author: record the day they last made it. Starts on today. */
export function MarkUsedForm({ recipeId }: { recipeId: string }) {
  const [state, action] = useActionState(markUsed.bind(null, recipeId), {});
  const input = useRef<HTMLInputElement>(null);
  // "Today" depends on the person's clock, so fill it in on their device.
  useEffect(() => {
    if (!input.current) return;
    input.current.max = localToday();
    if (!input.current.value) input.current.value = localToday();
  }, []);
  const error = state.fields?.day ?? state.error;
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <div>
        <label className="label" htmlFor="day">Day you last made it</label>
        {error && <p id="day-error" role="alert" className="mb-2 font-semibold text-brick">{error}</p>}
        <input ref={input} id="day" name="day" type="date" required min="1900-01-01" className="field"
          aria-describedby={error ? "day-error" : undefined} aria-invalid={error ? true : undefined} />
      </div>
      <SubmitButton className="button-plain">Save last used</SubmitButton>
      <p role="status" className="self-center font-semibold text-leaf empty:hidden">{state.done}</p>
    </form>
  );
}
