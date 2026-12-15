"use client";
import { useActionState, useEffect, useRef, useTransition } from "react";
import { markUsed } from "@/app/actions";
import { localToday } from "@/lib/dates";

/** For the recipe's author: the day they last made it. Saves on its own when changed. */
export function MarkUsedForm({ recipeId, lastUsedOn }: { recipeId: string; lastUsedOn: string | null }) {
  const [state, action] = useActionState(markUsed.bind(null, recipeId), {});
  const [saving, startSaving] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // The day last sent, so leaving the box after a change doesn't save it twice.
  const sent = useRef(lastUsedOn ?? "");

  // "Today" depends on the person's clock, so the limit is set on their device.
  useEffect(() => {
    if (input.current) input.current.max = localToday();
    return () => clearTimeout(timer.current);
  }, []);

  function save() {
    clearTimeout(timer.current);
    const field = input.current;
    // Typing a date passes through half-finished ones (year "0002"); wait for a whole, sensible day.
    if (!field?.value || !field.validity.valid) return;
    if (field.value === sent.current && !state.error) return; // already saved; after an error, let them retry
    sent.current = field.value;
    const form = new FormData();
    form.set("day", field.value);
    startSaving(() => action(form));
  }

  const error = state.fields?.day ?? state.error;
  return (
    <form onSubmit={(event) => { event.preventDefault(); save(); }} className="flex flex-wrap items-end gap-3">
      <div>
        <label className="label" htmlFor="day">Day you last made it</label>
        {error && <p id="day-error" role="alert" className="mb-2 font-semibold text-brick">{error}</p>}
        <input ref={input} id="day" name="day" type="date" required min="1900-01-01" className="field"
          defaultValue={lastUsedOn ?? undefined}
          onChange={() => { clearTimeout(timer.current); timer.current = setTimeout(save, 700); }}
          onBlur={save}
          aria-describedby={error ? "day-error" : undefined} aria-invalid={error ? true : undefined} />
      </div>
      <p role="status" className="min-h-13 content-center font-semibold text-leaf empty:hidden">
        {saving ? "Saving…" : !error && state.done}
      </p>
    </form>
  );
}
