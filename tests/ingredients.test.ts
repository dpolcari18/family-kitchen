import { expect, test } from "vitest";
import { formatIngredient, formatIngredients, parseIngredient, parseIngredients } from "@/lib/ingredients";

test("splits a line into amount, unit and the rest", () => {
  expect(parseIngredient("2 cups flour")).toEqual({ amount: "2", unit: "cup", name: "flour" });
  expect(parseIngredient("- 1 1/2 Tablespoons olive oil")).toEqual({ amount: "1 1/2", unit: "tbsp", name: "olive oil" });
  expect(parseIngredient("½ tsp salt")).toEqual({ amount: "½", unit: "tsp", name: "salt" });
  expect(parseIngredient("2-3 cloves garlic")).toEqual({ amount: "2-3", unit: "clove", name: "garlic" });
  expect(parseIngredient("12oz pasta")).toEqual({ amount: "12", unit: "oz", name: "pasta" });
  expect(parseIngredient("1 onion")).toEqual({ amount: "1", unit: "", name: "onion" });
  expect(parseIngredient("pinch salt")).toEqual({ amount: "", unit: "pinch", name: "salt" });
  expect(parseIngredient("Salt to taste")).toEqual({ amount: "", unit: "", name: "Salt to taste" });
  expect(parseIngredient("L'oignon")).toEqual({ amount: "", unit: "", name: "L'oignon" });
  expect(parseIngredient("2 l milk")).toEqual({ amount: "2", unit: "liter", name: "milk" });
});

test("an amount keeps its unit, or lack of one, when the recipe is changed again", () => {
  for (const row of [
    { amount: "1", unit: "", name: "onion" },
    { amount: "3", unit: "", name: "large eggs" },
    { amount: "2", unit: "", name: "14-oz cans tomatoes" },
    { amount: "1 1/2", unit: "", name: "lemons" },
    { amount: "2", unit: "", name: "" },
    { amount: "2", unit: "cup", name: "" },
    { amount: "1", unit: "pinch", name: "salt" },
  ]) expect(parseIngredient(formatIngredient(row))).toEqual(row);
});

test("uses the plural only for more than one", () => {
  expect(formatIngredient({ amount: "1", unit: "cup", name: "sugar" })).toBe("1 cup sugar");
  expect(formatIngredient({ amount: "1/2", unit: "cup", name: "sugar" })).toBe("1/2 cup sugar");
  expect(formatIngredient({ amount: "1 ½", unit: "cup", name: "sugar" })).toBe("1 ½ cups sugar");
  expect(formatIngredient({ amount: "1-2", unit: "pinch", name: "salt" })).toBe("1-2 pinches salt");
  expect(formatIngredient({ amount: "", unit: "", name: "  " })).toBe("");
});

test("saving what was read gives back the same text", () => {
  const text = "2 cans tomatoes\n1 onion\n3 cloves garlic\nSalt to taste\n1 tbsp oil";
  expect(formatIngredients(parseIngredients(text))).toBe(text);
});
