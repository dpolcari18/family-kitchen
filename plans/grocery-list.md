# Plan: grocery list

Pick one or more recipes and get a single combined list of ingredients, with amounts converted and
added together, to take to the store.

## How it will work

1. Every recipe, in lists and on its own page, gets an **Add to grocery list** button. Once added, it
   becomes **Remove from grocery list**.
2. A new **Grocery list** page in the main menu shows the chosen recipes and one combined list.
3. Each item shows the total to buy, with the recipes it came from underneath:

   > ☐ **5 cloves** garlic
   > Sunday tomato sauce: 3 cloves garlic · Pasta e ceci: 2 cloves garlic

4. In the store, tap an item to tick it off. **Untick all** and **Clear list** start over.

## Main decisions

| Decision | Choice | Why |
|---|---|---|
| Whose list | One private list per person | Works like favorites. Sharing needs new access rules. |
| What is stored | Only which recipes were picked | The list is worked out on each visit, so recipe edits show up and lost access takes effect at once. |
| Where picks are stored | Database | Pick on a laptop, open on a phone. |
| Where ticks are stored | That device's `localStorage` | Ticking works without signal. Ticks do not follow you to another device. |
| Unclear matches | Keep separate | Two lines are a nuisance; a wrong total ruins dinner. |

## Adding ingredients together

This is the hard part. It goes in a new file, `src/lib/grocery-list.ts`, as a pure function that takes
recipes (id, title, ingredients text) and returns grocery items. `parseIngredient` keeps its current
behavior, because the recipe form relies on it to save text back unchanged.

**Matching names.** Compare a simplified name; show the original one.

- Ignore capitals, extra spaces, a leading "of", preparation notes in parentheses or after a
  comma, and "to taste". So "onion, finely chopped" matches "onion", but "boneless, skinless chicken
  thighs" and "1 can (28 oz)" keep their full names.
- Treat simple plurals as the same: onion/onions, tomato/tomatoes, berry/berries.
- Read "a handful of basil" as 1 handful of basil.
- Keep descriptive words: "large eggs" and "eggs", or "brown sugar" and "sugar", stay separate.

**Converting amounts.**

- Volume: tsp, tbsp, cup, pint, quart, ml and liter add together.
- Weight: oz, lb, g and kg add together. `oz` always means weight.
- Everything else (cloves, cans, plain counts) adds only to the same unit.
- Never convert between volume and weight, since that depends on the ingredient. Show both:
  "2 cups + 250 g flour".
- Use metric when every convertible line is metric (spoons fit either), otherwise US units.
- Move up to a sensible unit: 3 tsp → 1 tbsp, 4 tbsp → ¼ cup, 16 oz → 1 lb, 1000 g → 1 kg.
- Round US totals up to the next common fraction, so nobody comes home short. Allow for tiny
  floating-point errors first, so three lots of ⅓ cup make 1 cup.

**Awkward amounts.**

- A range such as "2-3 cloves" counts as the larger number.
- "Salt" plus "1 tsp salt" becomes "1 tsp salt, plus extra".
- Lines with no readable amount, such as "Zest and juice of 1 lemon", appear as written.
- An item from a single line keeps its original wording, with no conversion.
- `1,000 g` must mean one thousand; today's number reader treats it as 1. `1/0` counts as unreadable.

To share the number reading, split the sum inside `size()` in `src/lib/ingredients.ts` into an
exported helper, and fix the thousands case there.

## Build steps

### 1. Combining logic
- Add `src/lib/grocery-list.ts` and `tests/grocery-list.test.ts`, covering every rule above plus the
  seed recipes. No database or screens needed.

### 2. Storage and access
- `drizzle/0004_grocery_list.sql`: table `grocery_recipes (user_id, recipe_id, created_at)`, with
  cascading deletes, an index on `recipe_id`, row-level security, and the same three policies and
  limited grants as `favorites`.
- Add the table to `src/server/db/schema.ts`.
- New `src/server/dal/grocery-list.ts`: `getGroceryRecipes`, `setOnGroceryList`, `clearGroceryList`.
  Each starts with `requireUser()`, and reads and adds also check `visibleTo` (exported from
  `recipes.ts`), so both privacy layers hold.
- Return `onGroceryList` from `listRecipes` and `getRecipe`.
- Extend `tests/authorization.test.ts`: lists are private, unseen recipes can't be added, and a
  recipe disappears from the list when access ends. Check the database rules separately too.

### 3. Picking recipes
- Add the actions to `src/app/actions.ts`, and one shared button used by `recipe-list.tsx` and the
  recipe page. Its accessible name includes the recipe title.
- Picks save immediately, so they survive searching and changing pages.

### 4. Grocery list page
- `src/app/(app)/grocery-list/page.tsx`: chosen recipes, the combined list from A to Z, and a helpful
  message when empty. Add **Grocery list** to `nav.tsx`.
- `src/components/grocery-list.tsx`: large tappable rows with real checkboxes. Ticked items are
  crossed out but stay in place.
- Remember a tick by item, total and the recipes behind it, so adding a recipe that needs more flour unticks flour.
  Signing out already clears `localStorage`.

### 5. Finish
- Browser test on phone and desktop: pick two recipes, check a combined total, tick, reload, remove a
  recipe, clear. Run the existing accessibility check on the page.
- Run `npm test`, `npm run test:e2e`, `npm run typecheck` and `npm run lint`.
- Tick the feature off in `FEATURES.md`.
- When launching, run `npm run db:migrate:launch` **before** deploying, because recipe pages will
  read the new table.

Read the relevant guides in `node_modules/next/dist/docs/app` before steps 3 and 4, as `AGENTS.md` asks.

## Known limits

- **No signal:** an open page keeps working, but opening or reloading it needs a connection. Fixing
  that means keeping private family data on the device, which deserves its own decision.
- **Tins and cans:** "tin" is not a known unit, so "2 tins tomatoes" and "1 can tomatoes" stay separate.

## Not included

A list shared by the family, adding items by hand (milk, paper towels), sorting by store aisle, and
multiplying recipes. That last one is the separate "Scalable recipes" idea; it can later add a
multiplier to each picked recipe.
