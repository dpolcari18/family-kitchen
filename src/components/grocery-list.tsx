"use client";
import { useEffect, useState } from "react";
import type { GroceryItem } from "@/lib/grocery-list";

const STORE = "grocery-ticks";

/** The list to shop from. Ticks stay on this device, so they work without a signal. */
export function GroceryList({ items }: { items: GroceryItem[] }) {
  const [ticked, setTicked] = useState<string[]>([]);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE) ?? "[]");
      // The browser's saved ticks are only readable after the page loads.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (Array.isArray(saved)) setTicked(saved);
    } catch { /* storage is unavailable; ticks last until the page closes */ }
  }, []);

  function save(next: string[]) {
    setTicked(next);
    try { localStorage.setItem(STORE, JSON.stringify(next)); } catch { /* as above */ }
  }
  // Ticks for items no longer on the list are dropped along the way.
  const current = items.map((item) => item.key).filter((key) => ticked.includes(key));

  return (
    <section aria-labelledby="to-buy" className="grid gap-4">
      <div className="flex min-h-13 flex-wrap items-center justify-between gap-4">
        <div>
          <h2 id="to-buy">To buy</h2>
          <p role="status" className="text-soft">{current.length} of {items.length} ticked off</p>
        </div>
        {current.length > 0 && <button type="button" className="button-plain" onClick={() => save([])}>Untick all</button>}
      </div>
      <ul className="border-t-2 border-rule">
        {items.map(({ key, amount, name, sources }) => {
          const done = current.includes(key);
          return (
            <li key={key} className="border-b-2 border-rule">
              <label className="flex min-h-13 cursor-pointer items-start gap-4 py-3">
                <input type="checkbox" className="mt-1 size-7 shrink-0 accent-leaf" checked={done}
                  onChange={() => save(done ? current.filter((k) => k !== key) : [...current, key])} />
                <span className="min-w-0">
                  <span className={`block text-xl break-words ${done ? "text-soft line-through" : ""}`}>
                    {amount && <strong className="font-semibold">{amount}</strong>}{amount && name && " "}{name}
                  </span>
                  {sources.map(({ recipe, line }, i) => (
                    // With one recipe, its line would only repeat the item.
                    <span key={i} className="block break-words text-soft">{sources.length > 1 ? `${recipe}: ${line}` : recipe}</span>
                  ))}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
