-- At most one photo per recipe: the column holds it, so a second one has
-- nowhere to go. The file itself is in Vercel Blob (private), at this key.
-- Only the author can set it: the existing author_edits policy limits UPDATE
-- to their own recipes. The fixed shape, under the recipe's own
-- folder, keeps keys to ones our code makes.
ALTER TABLE recipes ADD COLUMN photo_key text
  CHECK (photo_key ~ ('^recipes/' || id::text || '/[0-9a-f-]{36}\.jpg$'));

GRANT UPDATE (photo_key) ON recipes TO kitchen_app;
