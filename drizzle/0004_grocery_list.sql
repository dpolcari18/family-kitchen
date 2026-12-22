-- The recipes each person has picked for their grocery list. The list itself is
-- worked out from the recipes, so it follows their changes. Private, like favorites.
CREATE TABLE grocery_recipes (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipe_id uuid NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, recipe_id)
);
CREATE INDEX grocery_recipes_recipe_id ON grocery_recipes(recipe_id);

ALTER TABLE grocery_recipes ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT (user_id, recipe_id), DELETE ON grocery_recipes TO kitchen_app;
CREATE POLICY see_own ON grocery_recipes FOR SELECT TO kitchen_app USING (user_id = current_user_id());
CREATE POLICY add_visible ON grocery_recipes FOR INSERT TO kitchen_app
  WITH CHECK (user_id = current_user_id() AND EXISTS (SELECT 1 FROM recipes r WHERE r.id = recipe_id));
CREATE POLICY remove_own ON grocery_recipes FOR DELETE TO kitchen_app USING (user_id = current_user_id());
