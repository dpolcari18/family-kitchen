/**
 * Ingredients are kept as plain lines of text ("2 cups flour"), so search and old recipes keep working.
 * The form splits each line into an amount, a unit and the rest, and joins them back the same way.
 */

type Unit = { one: string; many: string; aliases?: string[] };

export const UNITS: Unit[] = [
  { one: "tsp", many: "tsp", aliases: ["teaspoon", "teaspoons", "tsps"] },
  { one: "tbsp", many: "tbsp", aliases: ["tablespoon", "tablespoons", "tbsps", "tbs", "tbl"] },
  { one: "cup", many: "cups" },
  { one: "oz", many: "oz", aliases: ["ounce", "ounces"] },
  { one: "lb", many: "lb", aliases: ["pound", "pounds", "lbs"] },
  { one: "pint", many: "pints", aliases: ["pt"] },
  { one: "quart", many: "quarts", aliases: ["qt"] },
  { one: "g", many: "g", aliases: ["gram", "grams", "gr"] },
  { one: "kg", many: "kg", aliases: ["kilogram", "kilograms", "kilo", "kilos"] },
  { one: "ml", many: "ml", aliases: ["milliliter", "milliliters", "millilitre", "millilitres"] },
  { one: "liter", many: "liters", aliases: ["l", "litre", "litres"] },
  { one: "pinch", many: "pinches" },
  { one: "dash", many: "dashes" },
  { one: "clove", many: "cloves" },
  { one: "can", many: "cans" },
  { one: "jar", many: "jars" },
  { one: "package", many: "packages", aliases: ["pkg", "packet", "packets"] },
  { one: "stick", many: "sticks" },
  { one: "slice", many: "slices" },
  { one: "bunch", many: "bunches" },
  { one: "handful", many: "handfuls" },
];

export type Ingredient = { amount: string; unit: string; name: string };

const FRACTIONS: Record<string, number> = {
  "½": 1 / 2, "⅓": 1 / 3, "⅔": 2 / 3, "¼": 1 / 4, "¾": 3 / 4, "⅛": 1 / 8, "⅜": 3 / 8, "⅝": 5 / 8, "⅞": 7 / 8,
};
const NUMBER = String.raw`(?:\d+\s+\d+\/\d+|\d+\/\d+|\d*[½⅓⅔¼¾⅛⅜⅝⅞]|\d+(?:[.,]\d+)?)`;
const AMOUNT = new RegExp(String.raw`^(${NUMBER}(?:\s*(?:-|–|to)\s*${NUMBER})?)(?![\d/])\s*`);

/** Finds the unit a word stands for: "Tablespoons" is tbsp. Only exact names count without an amount. */
function findUnit(word: string, loose: boolean): Unit | undefined {
  const plain = word.replace(/\.$/, "");
  if (!loose) return UNITS.find((u) => plain === u.one || plain === u.many);
  const lower = plain.toLowerCase();
  return UNITS.find((u) => lower === u.one || lower === u.many || u.aliases?.includes(lower));
}

/** "2 cups flour" → { amount: "2", unit: "cup", name: "flour" }. Anything unusual stays in the name. */
export function parseIngredient(line: string): Ingredient {
  let rest = line.trim().replace(/^[-*•]\s+/, "");
  const amount = AMOUNT.exec(rest);
  if (amount) rest = rest.slice(amount[0].length);
  // After an amount, a unit can end the line ("2 cups"); otherwise something must follow it.
  const word = (amount ? /^([^\s\d]+)(?:\s+(?=\S)|\s*$)/ : /^([^\s\d]+)\s+(?=\S)/).exec(rest);
  const unit = word && findUnit(word[1], Boolean(amount));
  if (unit) rest = rest.slice(word[0].length);
  return { amount: amount?.[1] ?? "", unit: unit?.one ?? "", name: rest };
}

/** The largest number in an amount: "1-2" is 2, "1 1/2" is 1.5, "1,000" is a thousand but "1,5" is 1.5. */
export function amountSize(amount: string): number {
  const parts = amount.split(/\s*(?:-|–|to)\s*/);
  return Math.max(...parts.map((part) => part.trim().split(/\s+/).reduce((sum, piece) => {
    const fraction = /^(\d*)([½⅓⅔¼¾⅛⅜⅝⅞])$/.exec(piece);
    if (fraction) return sum + Number(fraction[1] || 0) + FRACTIONS[fraction[2]];
    if (/^[1-9]\d{0,2},\d{3}$/.test(piece)) return sum + Number(piece.replace(",", ""));
    const [top, bottom] = piece.split("/");
    return sum + (bottom ? Number(top) / Number(bottom) : Number(top.replace(",", ".")));
  }, 0)));
}

/** The unit as it reads after this amount: "1 cup", "2 cups". */
export function unitText(amount: string, unit: string): string {
  const known = UNITS.find((u) => u.one === unit);
  if (!known) return unit;
  const n = amountSize(amount.trim());
  return amount.trim() && !(n <= 1) ? known.many : known.one;
}

export function formatIngredient({ amount, unit, name }: Ingredient): string {
  return [amount.trim(), unit && unitText(amount, unit), name.trim()].filter(Boolean).join(" ");
}

export function parseIngredients(text: string): Ingredient[] {
  return text.split("\n").filter((line) => line.trim()).map(parseIngredient);
}

export function formatIngredients(items: Ingredient[]): string {
  return items.map(formatIngredient).filter(Boolean).join("\n");
}
