-- The day the author last cooked a recipe. Only the author can set it:
-- the existing author_edits policy limits UPDATE to their own recipes.
ALTER TABLE recipes ADD COLUMN last_used_on date
  CHECK (last_used_on BETWEEN DATE '1900-01-01' AND DATE '2999-12-31');

GRANT UPDATE (last_used_on) ON recipes TO kitchen_app;
