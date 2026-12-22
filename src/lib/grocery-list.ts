import { amountSize, parseIngredient, UNITS, unitText } from "./ingredients";

/**
 * Turns the ingredients of several recipes into one shopping list. When it isn't clear that two
 * lines are the same thing, they stay apart: an extra line is better than a wrong total.
 */

export type PickedRecipe = { id: string; title: string; ingredients: string; addedAt: Date };
export type GroceryItem = {
  /** Changes when the total or the recipes behind it change, so an old tick no longer counts. */
  key: string;
  amount: string;
  name: string;
  sources: { recipe: string; line: string }[];
};

type Line = { recipe: PickedRecipe; text: string; amount: string; unit: string; name: string; n: number | null };

const TSP_IN_ML = 4.92892;
// Every size is in teaspoons (volume) or grams (weight).
const VOLUME: Record<string, number> = {
  tsp: 1, tbsp: 3, cup: 48, pint: 96, quart: 192, ml: 1 / TSP_IN_ML, liter: 1000 / TSP_IN_ML,
};
const WEIGHT: Record<string, number> = { g: 1, kg: 1000, oz: 28.3495, lb: 453.592 };
const METRIC = ["ml", "liter", "g", "kg"];
const SPOONS = ["tsp", "tbsp"]; // used by cooks everywhere, so they don't decide between metric and US

/* ---------- Recognizing the same ingredient ---------- */

// Words that only say how to prepare something, not what to buy.
const PREPARATION = new Set(`chopped diced minced sliced grated shredded crushed smashed crumbled peeled cored seeded
  deseeded pitted trimmed halved quartered cubed torn melted softened soft cooled chilled cold warm beaten whisked
  separated sifted drained rinsed washed divided packed mashed zested juiced cut into in small medium large thick thin
  bite-sized pieces chunks cubes strips rounds slices wedges half halves quarters and or then very at room temperature
  to taste for serving garnish dusting frying greasing plus extra more optional if needed`.split(/\s+/));
const isPreparation = (words: string) =>
  words.toLowerCase().split(/[\s,]+/).filter(Boolean).every((word) => PREPARATION.has(word) || /.ly$/.test(word));

/** "onion, finely chopped" → "onion", but "boneless, skinless chicken" stays whole. */
function withoutPreparation(name: string): string {
  let rest = name.replace(/\(([^()]*)\)/g, (all, inside) => (isPreparation(inside) ? " " : all));
  const comma = [...rest.matchAll(/,/g)].find(({ index }) => isPreparation(rest.slice(index)));
  if (comma) rest = rest.slice(0, comma.index);
  return rest.replace(/\s+to taste\s*$/i, "").replace(/\s+/g, " ").trim();
}

function singular(word: string): string {
  if (/^(leaves|loaves)$/.test(word)) return word.replace("ves", "f");
  if (/..ies$/.test(word) && word.length > 4) return word.replace(/ies$/, "y");
  if (/(o|ch|sh|x|ss)es$/.test(word)) return word.slice(0, -2);
  return /[^sui]s$/.test(word) ? word.slice(0, -1) : word;
}

function plural(word: string): string {
  if (singular(word.toLowerCase()) !== word.toLowerCase()) return word; // it already is
  if (/[^aeiou]y$/i.test(word)) return word.replace(/y$/i, "ies");
  if (/(tomato|potato|ch|sh|x|s)$/i.test(word)) return `${word}es`;
  return /[a-z]$/i.test(word) ? `${word}s` : word;
}

const sameThing = (name: string) => name.toLowerCase().split(" ").map(singular).join(" ");

// "1 sprig rosemary" twice is "2 sprigs rosemary", not "2 sprig rosemaries".
const HOLDERS = /^(tin|sprig|head|stalk|rib|bag|box|bottle|tub|tube|carton|piece|knob|ball|cube|sheet|strip|fillet)\b/i;

function pluralName(name: string): string {
  if (HOLDERS.test(name)) return name.replace(HOLDERS, plural);
  return name.replace(/\S+$/, plural);
}

/* ---------- Reading a line ---------- */

function readLine(recipe: PickedRecipe, raw: string): Line {
  const text = raw.trim().replace(/^[-*•]\s+/, "");
  let item = parseIngredient(text);
  if (!item.amount) {
    // "A handful of basil" and "pinch salt" both mean one of them.
    const one = parseIngredient(`1 ${text.replace(/^an?\s+/i, "")}`);
    const unit = UNITS.find((u) => u.one === one.unit);
    const said = text.replace(/^an?\s+/i, "").split(/\s/)[0].toLowerCase();
    if (unit && (/^an?\s/i.test(text) || (item.unit && unit.one !== unit.many && said === unit.one))) item = one;
  }
  const size = item.amount ? amountSize(item.amount) : NaN;
  return {
    recipe, text, amount: item.amount, unit: item.unit, name: item.name.replace(/^of\s+/i, ""),
    n: Number.isFinite(size) && size > 0 ? size : null,
  };
}

/* ---------- Adding up ---------- */

const FRACTIONS: [number, string][] = [
  [0, ""], [1 / 8, "⅛"], [1 / 4, "¼"], [1 / 3, "⅓"], [3 / 8, "⅜"], [1 / 2, "½"],
  [5 / 8, "⅝"], [2 / 3, "⅔"], [3 / 4, "¾"], [7 / 8, "⅞"],
];

/** Rounds up to a fraction cooks use, so nobody comes home short. A sliver over (2%) is ignored. */
function asFraction(n: number): string {
  const whole = Math.floor(n + 0.001);
  const found = FRACTIONS.find(([value]) => value >= n - whole - 0.02);
  if (!found) return String(whole + 1);
  if (!whole && !found[1]) return "⅛";
  return `${whole || ""}${found[1]}`;
}

function asDecimal(n: number, places: number): string {
  const scale = 10 ** places;
  return String(Math.ceil(n * scale - 0.001) / scale);
}

const measure = (amount: string, unit: string) => [amount, unit && unitText(amount, unit)].filter(Boolean).join(" ");

function total(lines: Line[], sizes: Record<string, number>): string {
  const sum = lines.reduce((all, line) => all + line.n! * sizes[line.unit], 0);
  const units = lines.map((line) => line.unit).filter((unit) => !SPOONS.includes(unit));
  const volume = sizes === VOLUME;

  if (units.length && units.every((unit) => METRIC.includes(unit))) {
    const n = volume ? sum * TSP_IN_ML : sum;
    if (n >= 1000) return measure(asDecimal(n / 1000, 2), volume ? "liter" : "kg");
    return measure(asDecimal(n, n < 10 ? 1 : 0), volume ? "ml" : "g");
  }
  let unit: string;
  if (!volume) unit = sum >= WEIGHT.lb * 0.999 ? "lb" : "oz";
  else if (units.length === lines.length && units.every((u) => u === "pint" || u === "quart"))
    unit = sum >= VOLUME.quart ? "quart" : "pint";
  else unit = sum >= VOLUME.cup / 4 ? "cup" : sum >= VOLUME.tbsp ? "tbsp" : "tsp";
  return measure(asFraction(sum / sizes[unit]), unit);
}

function combine(lines: Line[]): Pick<GroceryItem, "amount" | "name"> {
  if (lines.length === 1) {
    const [{ amount, unit, name, text }] = lines;
    // An amount we worked out ("a handful" is 1) isn't in the text, so that line is shown whole.
    return amount && text.startsWith(amount) ? { amount: measure(amount, unit), name } : { amount: "", name: text };
  }
  const counted = lines.filter((line) => line.n !== null);
  const groups = new Map<string, Line[]>();
  for (const line of counted) {
    const group = line.unit in VOLUME ? "volume" : line.unit in WEIGHT ? "weight" : line.unit;
    groups.set(group, [...(groups.get(group) ?? []), line]);
  }
  let name = withoutPreparation((counted[0] ?? lines[0]).name);
  // Things without a unit go last, so it reads "1 cup + 2 onions".
  const order = (group: string) => (group === "volume" ? 0 : group === "weight" ? 1 : group ? 2 : 3);
  const parts = [...groups].sort(([a], [b]) => order(a) - order(b)).map(([group, some]) => {
    const sum = some.reduce((all, line) => all + line.n!, 0);
    if (!group) {
      const several = some.find((line) => line.n! > 1);
      if (several) name = withoutPreparation(several.name);
      else if (sum > 1) name = pluralName(withoutPreparation(some[0].name));
      else name = withoutPreparation(some[0].name);
    }
    if (some.length === 1) return measure(some[0].amount, some[0].unit);
    if (group === "volume") return total(some, VOLUME);
    if (group === "weight") return total(some, WEIGHT);
    return measure(asFraction(sum), group);
  });
  const extra = counted.length > 0 && counted.length < lines.length;
  return { amount: parts.join(" + "), name: extra ? `${name}, plus extra` : name };
}

/** One list for all the recipes, from A to Z. */
export function buildGroceryList(recipes: PickedRecipe[]): GroceryItem[] {
  const same = new Map<string, Line[]>();
  for (const recipe of recipes) {
    for (const raw of recipe.ingredients.split("\n")) {
      if (!raw.trim()) continue;
      const line = readLine(recipe, raw);
      const id = sameThing(withoutPreparation(line.name)) || line.text.toLowerCase();
      same.set(id, [...(same.get(id) ?? []), line]);
    }
  }
  return [...same].sort(([a], [b]) => a.localeCompare(b, "en")).map(([id, lines]) => {
    const item = combine(lines);
    const picks = [...new Set(lines.map(({ recipe }) => `${recipe.id}@${recipe.addedAt.getTime()}`))].sort();
    return {
      ...item, key: JSON.stringify([id, item.amount, ...picks]),
      sources: lines.map((line) => ({ recipe: line.recipe.title, line: line.text })),
    };
  });
}
