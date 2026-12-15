-- Family Kitchen schema, roles' privileges and row-level security.
--
-- Three database roles are involved:
--   * the owner (runs migrations, owns tables and SECURITY DEFINER functions)
--   * kitchen_app  (the website; bound by row-level security)
--   * kitchen_auth (Better Auth only; can touch only the sign-in tables)
-- The last two are created by scripts/db-migrate.ts before this file runs.

REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO kitchen_app, kitchen_auth;
-- Functions are executable by everyone unless told otherwise.
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

------------------------------------------------------------------------------
-- Sign-in tables. The CHECK constraints are deliberate: they make it
-- impossible to store personal data we promised not to keep.
------------------------------------------------------------------------------
CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  first_name text NOT NULL CHECK (char_length(first_name) BETWEEN 1 AND 60),
  last_name text NOT NULL DEFAULT '' CHECK (char_length(last_name) <= 60),
  name text NOT NULL DEFAULT '',
  email text NOT NULL UNIQUE CHECK (email = lower(email)),
  email_verified boolean NOT NULL DEFAULT false,
  image text CONSTRAINT no_profile_photo CHECK (image IS NULL),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  ip_address text CONSTRAINT no_ip_address CHECK (ip_address IS NULL),
  user_agent text CONSTRAINT no_user_agent CHECK (user_agent IS NULL),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessions_user_id ON sessions(user_id);

CREATE TABLE accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  account_id text NOT NULL,
  provider_id text NOT NULL CHECK (provider_id = 'google'),
  access_token text CHECK (access_token IS NULL),
  refresh_token text CHECK (refresh_token IS NULL),
  id_token text CHECK (id_token IS NULL),
  access_token_expires_at timestamptz,
  refresh_token_expires_at timestamptz,
  scope text,
  password text CHECK (password IS NULL),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider_id, account_id)
);
CREATE INDEX accounts_user_id ON accounts(user_id);

CREATE TABLE verifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  identifier text NOT NULL,
  value text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX verifications_identifier ON verifications(identifier);

-- "name" is required by Better Auth; keep it in step with first/last name.
CREATE FUNCTION sync_user_name() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  NEW.name := btrim(NEW.first_name || ' ' || NEW.last_name);
  RETURN NEW;
END $$;
CREATE TRIGGER users_sync_name BEFORE INSERT OR UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION sync_user_name();

------------------------------------------------------------------------------
-- Families, recipes, favorites
------------------------------------------------------------------------------
CREATE TABLE families (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE memberships (
  family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'member')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (family_id, user_id)
);
CREATE INDEX memberships_user_id ON memberships(user_id);

CREATE TABLE invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  created_by uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days',
  used_at timestamptz
);
CREATE INDEX invites_family_id ON invites(family_id);

CREATE TABLE recipes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 1000),
  ingredients text NOT NULL CHECK (char_length(btrim(ingredients)) BETWEEN 1 AND 10000),
  steps text NOT NULL CHECK (char_length(btrim(steps)) BETWEEN 1 AND 20000),
  servings text NOT NULL DEFAULT '' CHECK (char_length(servings) <= 40),
  total_time text NOT NULL DEFAULT '' CHECK (char_length(total_time) <= 40),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX recipes_author_id ON recipes(author_id);

CREATE TABLE recipe_families (
  recipe_id uuid NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  shared_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (recipe_id, family_id)
);
CREATE INDEX recipe_families_family_id ON recipe_families(family_id);

CREATE TABLE favorites (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipe_id uuid NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, recipe_id)
);
CREATE INDEX favorites_recipe_id ON favorites(recipe_id);

-- Leaving a family (for any reason) stops sharing your recipes with it.
CREATE FUNCTION unshare_on_leave() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  DELETE FROM recipe_families rf USING recipes r
   WHERE rf.recipe_id = r.id AND rf.family_id = OLD.family_id AND r.author_id = OLD.user_id;
  DELETE FROM invites
   WHERE family_id = OLD.family_id AND created_by = OLD.user_id AND used_at IS NULL;
  RETURN OLD;
END $$;
CREATE TRIGGER memberships_unshare AFTER DELETE ON memberships
  FOR EACH ROW EXECUTE FUNCTION unshare_on_leave();

------------------------------------------------------------------------------
-- Who is asking? Set per transaction by withUser(); NULL means nobody.
------------------------------------------------------------------------------
CREATE FUNCTION current_user_id() RETURNS uuid LANGUAGE sql STABLE
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT nullif(current_setting('app.user_id', true), '')::uuid
$$;

-- SECURITY DEFINER lookups: they bypass RLS, which is what prevents the
-- policies below from calling each other forever. Each answers only about
-- the current user.
CREATE FUNCTION my_family_ids() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT family_id FROM memberships WHERE user_id = current_user_id()
$$;

CREATE FUNCTION my_owned_family_ids() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT family_id FROM memberships WHERE user_id = current_user_id() AND role = 'owner'
$$;

CREATE FUNCTION my_relative_ids() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT DISTINCT other.user_id FROM memberships mine
    JOIN memberships other USING (family_id)
   WHERE mine.user_id = current_user_id()
$$;

CREATE FUNCTION recipe_ids_shared_with_me() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT rf.recipe_id FROM recipe_families rf
    JOIN memberships m USING (family_id)
   WHERE m.user_id = current_user_id()
$$;

------------------------------------------------------------------------------
-- Family and invite changes that need several steps to be all-or-nothing.
-- Every one locks the family row first, so simultaneous requests queue up.
------------------------------------------------------------------------------
CREATE FUNCTION create_family(p_name text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE v_id uuid;
BEGIN
  IF current_user_id() IS NULL THEN RAISE EXCEPTION 'not_allowed'; END IF;
  INSERT INTO families (name) VALUES (btrim(p_name)) RETURNING id INTO v_id;
  INSERT INTO memberships (family_id, user_id, role) VALUES (v_id, current_user_id(), 'owner');
  RETURN v_id;
END $$;

-- Safe to show to someone who holds the link but is not signed in yet.
CREATE FUNCTION invite_preview(p_token_hash text)
RETURNS TABLE (family_name text, invited_by text) LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT f.name, u.first_name
    FROM invites i
    JOIN families f ON f.id = i.family_id
    JOIN users u ON u.id = i.created_by
    JOIN memberships m ON m.family_id = i.family_id AND m.user_id = i.created_by AND m.role = 'owner'
   WHERE i.token_hash = p_token_hash AND i.used_at IS NULL AND i.expires_at > now()
$$;

CREATE FUNCTION accept_invite(p_token_hash text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE v_invite invites; v_me uuid := current_user_id();
BEGIN
  IF v_me IS NULL THEN RAISE EXCEPTION 'not_allowed'; END IF;

  -- The family row is locked before the invite row, as everywhere else.
  PERFORM 1 FROM families
    WHERE id = (SELECT family_id FROM invites WHERE token_hash = p_token_hash) FOR UPDATE;
  SELECT i.* INTO v_invite FROM invites i
    JOIN memberships m ON m.family_id = i.family_id AND m.user_id = i.created_by AND m.role = 'owner'
   WHERE i.token_hash = p_token_hash AND i.used_at IS NULL AND i.expires_at > now()
   FOR UPDATE OF i;
  IF NOT FOUND THEN RAISE EXCEPTION 'invite_invalid'; END IF;

  -- Already a member: don't waste the link.
  IF EXISTS (SELECT 1 FROM memberships WHERE family_id = v_invite.family_id AND user_id = v_me) THEN
    RETURN v_invite.family_id;
  END IF;

  UPDATE invites SET used_at = now() WHERE id = v_invite.id;
  INSERT INTO memberships (family_id, user_id) VALUES (v_invite.family_id, v_me);
  RETURN v_invite.family_id;
END $$;

CREATE FUNCTION leave_family(p_family uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE v_me uuid := current_user_id(); v_role text;
BEGIN
  PERFORM 1 FROM families WHERE id = p_family FOR UPDATE;
  SELECT role INTO v_role FROM memberships WHERE family_id = p_family AND user_id = v_me;
  IF v_role IS NULL THEN RAISE EXCEPTION 'not_allowed'; END IF;

  IF NOT EXISTS (SELECT 1 FROM memberships WHERE family_id = p_family AND user_id <> v_me) THEN
    DELETE FROM families WHERE id = p_family;   -- last one out
    RETURN;
  END IF;
  IF v_role = 'owner' AND NOT EXISTS (
    SELECT 1 FROM memberships WHERE family_id = p_family AND user_id <> v_me AND role = 'owner'
  ) THEN RAISE EXCEPTION 'last_owner'; END IF;
  DELETE FROM memberships WHERE family_id = p_family AND user_id = v_me;
END $$;

-- Owners can remove members, but not each other.
CREATE FUNCTION remove_member(p_family uuid, p_user uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  PERFORM 1 FROM families WHERE id = p_family FOR UPDATE;
  IF p_family NOT IN (SELECT my_owned_family_ids()) THEN RAISE EXCEPTION 'not_allowed'; END IF;
  DELETE FROM memberships WHERE family_id = p_family AND user_id = p_user AND role = 'member';
  IF NOT FOUND THEN RAISE EXCEPTION 'not_allowed'; END IF;
END $$;

CREATE FUNCTION make_owner(p_family uuid, p_user uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  PERFORM 1 FROM families WHERE id = p_family FOR UPDATE;
  IF p_family NOT IN (SELECT my_owned_family_ids()) THEN RAISE EXCEPTION 'not_allowed'; END IF;
  UPDATE memberships SET role = 'owner' WHERE family_id = p_family AND user_id = p_user;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_allowed'; END IF;
END $$;

CREATE FUNCTION delete_my_account() RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE v_me uuid := current_user_id(); v_family uuid;
BEGIN
  IF v_me IS NULL THEN RAISE EXCEPTION 'not_allowed'; END IF;
  FOR v_family IN SELECT family_id FROM memberships WHERE user_id = v_me ORDER BY family_id LOOP
    PERFORM leave_family(v_family);             -- raises last_owner if needed
  END LOOP;
  DELETE FROM users WHERE id = v_me;            -- everything else cascades
END $$;

------------------------------------------------------------------------------
-- Row-level security
------------------------------------------------------------------------------
ALTER TABLE users           ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions        ENABLE ROW LEVEL SECURITY;
ALTER TABLE accounts        ENABLE ROW LEVEL SECURITY;
ALTER TABLE verifications   ENABLE ROW LEVEL SECURITY;
ALTER TABLE families        ENABLE ROW LEVEL SECURITY;
ALTER TABLE memberships     ENABLE ROW LEVEL SECURITY;
ALTER TABLE invites         ENABLE ROW LEVEL SECURITY;
ALTER TABLE recipes         ENABLE ROW LEVEL SECURITY;
ALTER TABLE recipe_families ENABLE ROW LEVEL SECURITY;
ALTER TABLE favorites       ENABLE ROW LEVEL SECURITY;

-- Better Auth needs the sign-in tables and nothing else.
GRANT SELECT, INSERT, UPDATE ON users TO kitchen_auth;
GRANT SELECT, INSERT, UPDATE, DELETE ON sessions, accounts, verifications TO kitchen_auth;
CREATE POLICY auth_all ON users         FOR ALL TO kitchen_auth USING (true) WITH CHECK (true);
CREATE POLICY auth_all ON sessions      FOR ALL TO kitchen_auth USING (true) WITH CHECK (true);
CREATE POLICY auth_all ON accounts      FOR ALL TO kitchen_auth USING (true) WITH CHECK (true);
CREATE POLICY auth_all ON verifications FOR ALL TO kitchen_auth USING (true) WITH CHECK (true);

-- The website sees relatives' names. It has no privilege on the email column.
GRANT SELECT (id, first_name, last_name), UPDATE (first_name, last_name) ON users TO kitchen_app;
CREATE POLICY see_relatives ON users FOR SELECT TO kitchen_app
  USING (id = current_user_id() OR id IN (SELECT my_relative_ids()));
CREATE POLICY rename_self ON users FOR UPDATE TO kitchen_app
  USING (id = current_user_id()) WITH CHECK (id = current_user_id());

GRANT SELECT, UPDATE (name) ON families TO kitchen_app;
CREATE POLICY see_own ON families FOR SELECT TO kitchen_app
  USING (id IN (SELECT my_family_ids()));
CREATE POLICY owner_renames ON families FOR UPDATE TO kitchen_app
  USING (id IN (SELECT my_owned_family_ids())) WITH CHECK (id IN (SELECT my_owned_family_ids()));

GRANT SELECT ON memberships TO kitchen_app;
CREATE POLICY see_own_families ON memberships FOR SELECT TO kitchen_app
  USING (family_id IN (SELECT my_family_ids()));

-- token_hash can be written but never read back.
GRANT SELECT (id, family_id, created_by, created_at, expires_at, used_at),
      INSERT (family_id, token_hash, created_by), DELETE ON invites TO kitchen_app;
CREATE POLICY owner_sees ON invites FOR SELECT TO kitchen_app
  USING (family_id IN (SELECT my_owned_family_ids()));
CREATE POLICY owner_creates ON invites FOR INSERT TO kitchen_app
  WITH CHECK (created_by = current_user_id() AND family_id IN (SELECT my_owned_family_ids()));
CREATE POLICY owner_cancels ON invites FOR DELETE TO kitchen_app
  USING (family_id IN (SELECT my_owned_family_ids()));

GRANT SELECT, DELETE,
      INSERT (author_id, title, description, ingredients, steps, servings, total_time),
      UPDATE (title, description, ingredients, steps, servings, total_time, updated_at)
  ON recipes TO kitchen_app;
CREATE POLICY see_own_or_shared ON recipes FOR SELECT TO kitchen_app
  USING (author_id = current_user_id() OR id IN (SELECT recipe_ids_shared_with_me()));
CREATE POLICY author_adds ON recipes FOR INSERT TO kitchen_app
  WITH CHECK (author_id = current_user_id());
CREATE POLICY author_edits ON recipes FOR UPDATE TO kitchen_app
  USING (author_id = current_user_id()) WITH CHECK (author_id = current_user_id());
CREATE POLICY author_deletes ON recipes FOR DELETE TO kitchen_app
  USING (author_id = current_user_id());

GRANT SELECT, INSERT (recipe_id, family_id), DELETE ON recipe_families TO kitchen_app;
CREATE POLICY see_own_families ON recipe_families FOR SELECT TO kitchen_app
  USING (family_id IN (SELECT my_family_ids()));
CREATE POLICY author_shares ON recipe_families FOR INSERT TO kitchen_app
  WITH CHECK (family_id IN (SELECT my_family_ids())
    AND EXISTS (SELECT 1 FROM recipes r WHERE r.id = recipe_id AND r.author_id = current_user_id()));
CREATE POLICY author_or_owner_unshares ON recipe_families FOR DELETE TO kitchen_app
  USING (family_id IN (SELECT my_owned_family_ids())
    OR EXISTS (SELECT 1 FROM recipes r WHERE r.id = recipe_id AND r.author_id = current_user_id()));

GRANT SELECT, INSERT (user_id, recipe_id), DELETE ON favorites TO kitchen_app;
CREATE POLICY see_own ON favorites FOR SELECT TO kitchen_app USING (user_id = current_user_id());
CREATE POLICY add_visible ON favorites FOR INSERT TO kitchen_app
  WITH CHECK (user_id = current_user_id() AND EXISTS (SELECT 1 FROM recipes r WHERE r.id = recipe_id));
CREATE POLICY remove_own ON favorites FOR DELETE TO kitchen_app USING (user_id = current_user_id());

------------------------------------------------------------------------------
-- Function privileges: closed to everyone, then opened one by one.
------------------------------------------------------------------------------
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
GRANT EXECUTE ON FUNCTION
  current_user_id(), my_family_ids(), my_owned_family_ids(), my_relative_ids(),
  recipe_ids_shared_with_me(), create_family(text), invite_preview(text), accept_invite(text),
  leave_family(uuid), remove_member(uuid, uuid), make_owner(uuid, uuid), delete_my_account()
  TO kitchen_app;
GRANT EXECUTE ON FUNCTION invite_preview(text) TO kitchen_auth;
