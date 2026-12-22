import { describe, expect, test } from "vitest";
import { buildGroceryList } from "@/lib/grocery-list";
import { amountSize, formatIngredient } from "@/lib/ingredients";

const picked = (...recipes: string[]) => recipes.map((ingredients, i) => ({
  id: `r${i}`, title: `Recipe ${i + 1}`, ingredients, addedAt: new Date(1_000 + i),
}));
/** The list as it reads, one recipe per argument. */
const list = (...recipes: string[]) =>
  buildGroceryList(picked(...recipes)).map(({ amount, name }) => [amount, name].filter(Boolean).join(" "));

describe("recognizing the same ingredient", () => {
  test.each([
    [["1 onion, finely chopped", "2 Onions"], ["3 Onions"]],
    [["1 egg", "1 egg"], ["2 eggs"]],
    [["1 tomato", "3 tomatoes (diced)"], ["4 tomatoes"]],
    [["1 cup berries", "1 cup berry"], ["2 cups berries"]],
    [["115 g butter, soft", "100 g butter"], ["215 g butter"]],
    [["1 cup of milk", "1 cup milk"], ["2 cups milk"]],
    [["1 sprig rosemary", "1 sprig rosemary"], ["2 sprigs rosemary"]],
    [["A handful of basil", "2 handfuls basil"], ["3 handfuls basil"]],
    [["pinch salt", "1 pinch salt"], ["2 pinches salt"]],
  ])("%j → %j", (recipes, expected) => expect(list(...recipes)).toEqual(expected));

  test.each([
    [["1 cup sugar", "1 cup brown sugar"]],
    [["2 eggs", "2 large eggs"]],
    [["1 lb boneless, skinless chicken breasts", "1 lb boneless, skinless chicken thighs"]],
    [["2 peeled, chopped tomatoes", "2 peeled, chopped potatoes"]],
    [["1 can (14 oz) tomatoes", "1 can (28 oz) tomatoes"]],
    [["1 tsp oregano, dried", "1 tsp oregano"]],
    [["A little olive oil", "2 tbsp olive oil"]],
  ])("keeps %j apart", (recipes) => expect(list(...recipes)).toHaveLength(2));
});

describe("adding amounts", () => {
  test.each([
    [["1 tsp salt", "2 tsp salt"], "1 tbsp salt"],
    [["2 tbsp oil", "2 tbsp oil"], "¼ cup oil"],
    [["1/3 cup rice", "⅓ cup rice", "1/3 cup rice"], "1 cup rice"],
    [["1 1/2 cups flour", "¾ cup flour"], "2¼ cups flour"],
    [["1 cup flour", "3 tbsp flour"], "1¼ cups flour"], // rounded up
    [["1 pint cream", "1 pint cream"], "1 quart cream"],
    [["1 cup milk", "240 ml milk"], "2 cups milk"],
    [["8 oz cheese", "8 oz cheese"], "1 lb cheese"],
    [["1 lb beef", "500 g beef"], "2⅛ lb beef"],
    [["600 g flour", "650 g flour"], "1.25 kg flour"],
    [["1,000 g flour", "200 g flour"], "1.2 kg flour"],
    [["100 ml oil", "1 tbsp oil"], "115 ml oil"],
    [["2.5 g yeast", "2 g yeast"], "4.5 g yeast"],
    [["2-3 cloves garlic", "2 cloves garlic"], "5 cloves garlic"],
    [["½ onion", "1 onion"], "1½ onions"],
    [["2 cups flour", "250 g flour", "1 cup flour"], "3 cups + 250 g flour"],
    [["2 onions", "1 cup onion, diced"], "1 cup + 2 onions"],
    [["Salt", "1 tsp salt"], "1 tsp salt, plus extra"],
    [["Salt", "Salt to taste"], "Salt"],
    [["1/0 cup rice", "1 cup rice"], "1 cup rice, plus extra"],
  ])("%j → %j", (recipes, expected) => expect(list(...recipes)).toEqual([expected]));

  test("adds within one recipe too", () => {
    expect(list("1 cup sugar\n2 tbsp butter\n1 cup sugar")).toEqual(["2 tbsp butter", "2 cups sugar"]);
  });

  test("a line on its own stays as it was written", () => {
    for (const line of ["6 tsp vanilla", "2-3 cloves garlic, minced", "Zest and juice of 1 lemon", "A handful of basil",
      "2 14-oz cans tomatoes", "Salt to taste"]) expect(list(line)).toEqual([line]);
  });
});

test("the seeded recipes make a sensible list, from A to Z", () => {
  expect(list(
    "2 tins whole tomatoes\n1 onion, finely chopped\n3 cloves garlic\n4 tbsp olive oil\nA handful of basil\nSalt",
    "1 tin chickpeas\n200 g small pasta\n2 cloves garlic\n1 sprig rosemary\n1 tbsp tomato paste\n1 litre stock",
  )).toEqual(["A handful of basil", "5 cloves garlic", "4 tbsp olive oil", "1 onion, finely chopped", "Salt", "200 g small pasta",
    "1 sprig rosemary", "1 liter stock", "1 tin chickpeas", "2 tins whole tomatoes", "1 tbsp tomato paste"]);
});

test("shows where each item came from", () => {
  expect(buildGroceryList(picked("- 1 onion", "2 onions, sliced"))[0].sources).toEqual([
    { recipe: "Recipe 1", line: "1 onion" }, { recipe: "Recipe 2", line: "2 onions, sliced" }]);
});

test("an item counts as new when its total changes or its recipe is picked again", () => {
  const key = (recipes: ReturnType<typeof picked>) => buildGroceryList(recipes)[0].key;
  const before = picked("2 cups flour");
  expect(key(before)).toBe(key(picked("2 cups flour\n1 egg").slice(0, 1).map((r) => ({ ...r, ingredients: "2 cups flour" }))));
  expect(key(before)).not.toBe(key(picked("3 cups flour")));
  expect(key(before)).not.toBe(key([{ ...before[0], addedAt: new Date(9_999) }]));
});

test("reads thousands and decimal commas", () => {
  expect([amountSize("1,000"), amountSize("1,5"), amountSize("0,250"), amountSize("1 1/2")]).toEqual([1000, 1.5, 0.25, 1.5]);
  expect(formatIngredient({ amount: "1,000", unit: "cup", name: "rice" })).toBe("1,000 cups rice");
});
