// Fills the local database with a small family to try the site with:
// the Rossi family, organized by Rosa, with Marco as a member, and a few
// shared recipes. Sign in as either of them with "Sign in as…".
//   npm run db:seed
// Running it again puts the example people back as they started. Nobody else
// is touched. It refuses any database that isn't on this computer.
import { Client } from "pg";

const url = process.env.ADMIN_DATABASE_URL;
if (!url) {
  console.error("Missing database settings. Run `npm run setup` first.");
  process.exit(1);
}
if (!["127.0.0.1", "localhost", "[::1]"].includes(new URL(url).hostname)) {
  console.error("Refusing to seed: ADMIN_DATABASE_URL is not a database on this computer.");
  process.exit(1);
}

const people = [
  { key: "rosa", first: "Rosa", last: "Rossi", role: "owner" },
  { key: "marco", first: "Marco", last: "Rossi", role: "member" },
] as const;
const email = (key: string) => `${key}@family-kitchen.test`;

const recipes = [
  {
    author: "rosa", title: "Sunday tomato sauce", servings: "6", totalTime: "3 hours", lastUsed: 3,
    description: "The sauce that simmers all morning while everyone arrives.",
    ingredients: "2 tins whole tomatoes\n1 onion, finely chopped\n3 cloves garlic\n4 tbsp olive oil\nA handful of basil\nSalt",
    steps: "Soften the onion in the oil over low heat.\nAdd the garlic for a minute.\nCrush in the tomatoes and simmer, partly covered, for 2½ to 3 hours.\nTear in the basil and season at the end.",
  },
  {
    author: "rosa", title: "Lemon ricotta cookies", servings: "24 cookies", totalTime: "40 minutes", lastUsed: null,
    description: "",
    ingredients: "250 g ricotta\n115 g butter, soft\n200 g sugar\n1 egg\nZest and juice of 1 lemon\n280 g flour\n1 tsp baking powder",
    steps: "Beat the butter and sugar, then the egg, ricotta and lemon.\nStir in the flour and baking powder.\nDrop spoonfuls onto a lined tray and bake at 180 °C for 15 minutes.",
  },
  {
    author: "marco", title: "Weeknight pasta e ceci", servings: "4", totalTime: "30 minutes", lastUsed: 10,
    description: "Rosa's version takes all day. This one doesn't.",
    ingredients: "1 tin chickpeas\n200 g small pasta\n2 cloves garlic\n1 sprig rosemary\n1 tbsp tomato paste\n1 litre stock",
    steps: "Fry the garlic and rosemary, then the tomato paste.\nAdd the chickpeas and stock and simmer 10 minutes.\nMash some chickpeas, add the pasta and cook until tender and thick.",
  },
];

async function seed() {
  const db = new Client({ connectionString: url });
  await db.connect();
  try {
    await db.query("BEGIN");
    const emails = people.map((p) => email(p.key));

    // Start over: families with only example people in them, then the people
    // (their recipes, memberships and favorites go with them).
    await db.query(
      `DELETE FROM families f WHERE EXISTS (SELECT 1 FROM memberships m WHERE m.family_id = f.id)
         AND NOT EXISTS (SELECT 1 FROM memberships m JOIN users u ON u.id = m.user_id
                         WHERE m.family_id = f.id AND u.email <> ALL($1))`, [emails]);
    await db.query("DELETE FROM users WHERE email = ANY($1)", [emails]);

    const family = (await db.query("INSERT INTO families (name) VALUES ('The Rossi family') RETURNING id")).rows[0].id;
    const ids: Record<string, string> = {};
    for (const p of people) {
      ids[p.key] = (await db.query(
        "INSERT INTO users (first_name, last_name, email, email_verified) VALUES ($1, $2, $3, true) RETURNING id",
        [p.first, p.last, email(p.key)])).rows[0].id;
      await db.query("INSERT INTO memberships (family_id, user_id, role) VALUES ($1, $2, $3)", [family, ids[p.key], p.role]);
    }

    for (const r of recipes) {
      const recipe = (await db.query(
        `INSERT INTO recipes (author_id, title, description, ingredients, steps, servings, total_time, last_used_on)
         VALUES ($1, $2, $3, $4, $5, $6, $7, CASE WHEN $8::int IS NULL THEN NULL ELSE current_date - $8::int END)
         RETURNING id`,
        [ids[r.author], r.title, r.description, r.ingredients, r.steps, r.servings, r.totalTime, r.lastUsed])).rows[0].id;
      await db.query("INSERT INTO recipe_families (recipe_id, family_id) VALUES ($1, $2)", [recipe, family]);
    }
    // Marco has saved one of his mother's recipes.
    await db.query(
      "INSERT INTO favorites (user_id, recipe_id) SELECT $1, id FROM recipes WHERE author_id = $2 AND title = 'Sunday tomato sauce'",
      [ids.marco, ids.rosa]);

    await db.query("COMMIT");
    console.log("Seeded the Rossi family: Rosa (organizer, 2 recipes) and Marco (member, 1 recipe).");
  } catch (error) {
    await db.query("ROLLBACK");
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  } finally {
    await db.end();
  }
}

seed();
