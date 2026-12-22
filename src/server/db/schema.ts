// Types for queries. The source of truth is drizzle/*.sql, which also holds
// the row-level security rules. Sign-in tables are deliberately absent:
// the website's database role has no access to them.
import { date, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

const when = (name: string) => timestamp(name, { withTimezone: true }).notNull().defaultNow();

export const users = pgTable("users", {
  id: uuid("id").primaryKey(),
  firstName: text("first_name").notNull(),
  lastName: text("last_name").notNull(),
});

export const families = pgTable("families", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  createdAt: when("created_at"),
});

export const memberships = pgTable("memberships", {
  familyId: uuid("family_id").notNull(),
  userId: uuid("user_id").notNull(),
  role: text("role", { enum: ["owner", "member"] }).notNull(),
  joinedAt: when("joined_at"),
}, (t) => [primaryKey({ columns: [t.familyId, t.userId] })]);

export const invites = pgTable("invites", {
  id: uuid("id").primaryKey().defaultRandom(),
  familyId: uuid("family_id").notNull(),
  tokenHash: text("token_hash").notNull(),
  createdBy: uuid("created_by").notNull(),
  createdAt: when("created_at"),
  expiresAt: when("expires_at"),
  usedAt: timestamp("used_at", { withTimezone: true }),
});

export const recipes = pgTable("recipes", {
  id: uuid("id").primaryKey().defaultRandom(),
  authorId: uuid("author_id").notNull(),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  ingredients: text("ingredients").notNull(),
  steps: text("steps").notNull(),
  servings: text("servings").notNull().default(""),
  totalTime: text("total_time").notNull().default(""),
  lastUsedOn: date("last_used_on", { mode: "string" }),
  photoKey: text("photo_key"),
  createdAt: when("created_at"),
  updatedAt: when("updated_at"),
});

export const recipeFamilies = pgTable("recipe_families", {
  recipeId: uuid("recipe_id").notNull(),
  familyId: uuid("family_id").notNull(),
  sharedAt: when("shared_at"),
}, (t) => [primaryKey({ columns: [t.recipeId, t.familyId] })]);

export const favorites = pgTable("favorites", {
  userId: uuid("user_id").notNull(),
  recipeId: uuid("recipe_id").notNull(),
  createdAt: when("created_at"),
}, (t) => [primaryKey({ columns: [t.userId, t.recipeId] })]);

export const groceryRecipes = pgTable("grocery_recipes", {
  userId: uuid("user_id").notNull(),
  recipeId: uuid("recipe_id").notNull(),
  createdAt: when("created_at"),
}, (t) => [primaryKey({ columns: [t.userId, t.recipeId] })]);
