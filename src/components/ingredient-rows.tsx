"use client";
import { useEffect, useState } from "react";
import { UNITS, parseIngredients, unitText, type Ingredient } from "@/lib/ingredients";

export type Row = Ingredient & { key: number };

let nextKey = 0;
export const blankRow = (): Row => ({ key: nextKey++, amount: "", unit: "", name: "" });
export const toRows = (text: string): Row[] => parseIngredients(text).map((item) => ({ ...item, key: nextKey++ }));

/** One line per ingredient, each with its own amount and unit. */
export function IngredientRows({ rows, onChange, error }: {
  rows: Row[]; onChange: (rows: Row[]) => void; error?: string;
}) {
  const [focus, setFocus] = useState<string | null>(null);
  useEffect(() => {
    if (!focus) return;
    document.getElementById(`ingredient-${focus}`)?.focus();
    // Focus moves once the new row is on the page.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFocus(null);
  }, [focus]);

  const update = (index: number, change: Partial<Ingredient>) =>
    onChange(rows.map((row, i) => (i === index ? { ...row, ...change } : row)));
  function insertAfter(index: number, added: Row[] = [blankRow()]) {
    onChange([...rows.slice(0, index + 1), ...added, ...rows.slice(index + 1)]);
    setFocus(`amount-${index + added.length}`);
  }
  function remove(index: number) {
    if (rows.length === 1) { onChange([blankRow()]); setFocus("add"); return; }
    onChange(rows.filter((_, i) => i !== index));
    setFocus(`name-${Math.min(index, rows.length - 2)}`);
  }
  // Pasting a whole list fills one row per line.
  function paste(index: number, event: React.ClipboardEvent<HTMLInputElement>) {
    const text = event.clipboardData.getData("text");
    if (!text.includes("\n")) return;
    event.preventDefault();
    const pasted = toRows(text);
    if (pasted.length === 0) return;
    const row = rows[index];
    const empty = !row.amount && !row.unit && !row.name;
    if (empty) {
      onChange([...rows.slice(0, index), ...pasted, ...rows.slice(index + 1)]);
      setFocus(`name-${index + pasted.length - 1}`);
    } else insertAfter(index, pasted);
  }
  // Enter starts the next ingredient instead of saving the recipe.
  const enter = (index: number) => (event: React.KeyboardEvent) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    insertAfter(index);
  };

  return (
    <fieldset aria-describedby={["ingredients-hint", error && "ingredients-error"].filter(Boolean).join(" ")}>
      <legend className="label">Ingredients</legend>
      <p id="ingredients-hint" className="hint">One ingredient on each line. Amount and unit are optional.</p>
      {error && <p id="ingredients-error" className="mb-2 font-semibold text-brick">{error}</p>}
      <div aria-hidden className="mb-1 hidden grid-cols-[6rem_9rem_1fr_auto] gap-2 text-soft sm:grid">
        <span>Amount</span><span>Unit</span><span>Ingredient</span>
      </div>
      <ul className="grid gap-3">
        {rows.map((row, i) => {
          const n = i + 1;
          return (
            <li key={row.key} className="grid grid-cols-[5.5rem_1fr_auto] gap-2 border-b border-rule pb-3 sm:grid-cols-[6rem_9rem_1fr_auto] sm:border-0 sm:pb-0">
              <input id={`ingredient-amount-${i}`} type="text" inputMode="decimal" className="field px-3" maxLength={20}
                aria-label={`Amount for ingredient ${n}`} placeholder={i === 0 ? "2" : undefined} value={row.amount}
                onChange={(e) => update(i, { amount: e.target.value })} onKeyDown={enter(i)} onPaste={(e) => paste(i, e)} />
              <select id={`ingredient-unit-${i}`} className="field px-3" aria-label={`Unit for ingredient ${n}`}
                value={row.unit} onChange={(e) => update(i, { unit: e.target.value })} onKeyDown={enter(i)}>
                <option value="">No unit</option>
                {UNITS.map((unit) => <option key={unit.one} value={unit.one}>{unitText(row.amount || "2", unit.one)}</option>)}
              </select>
              <input id={`ingredient-name-${i}`} type="text" className="field col-span-3 sm:col-span-1" maxLength={300}
                aria-label={`Ingredient ${n}`} placeholder={i === 0 ? "flour" : undefined} value={row.name}
                onChange={(e) => update(i, { name: e.target.value })} onKeyDown={enter(i)} onPaste={(e) => paste(i, e)} />
              <button type="button" className="button-plain col-start-3 row-start-1 px-4 sm:col-start-4"
                aria-label={`Remove ingredient ${n}${row.name ? `, ${row.name}` : ""}`} onClick={() => remove(i)}>
                Remove
              </button>
            </li>
          );
        })}
      </ul>
      <button id="ingredient-add" type="button" className="button-plain mt-3" onClick={() => insertAfter(rows.length - 1)}>
        Add another ingredient
      </button>
    </fieldset>
  );
}
