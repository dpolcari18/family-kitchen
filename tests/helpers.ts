import { Pool } from "pg";
import { hashInviteToken, newInviteToken } from "@/server/invite-token";

/** Connects as the table owner, which row-level security does not limit. */
export const admin = new Pool({ connectionString: process.env.ADMIN_DATABASE_URL, max: 4 });

export async function reset() {
  await admin.query("TRUNCATE users, families, verifications CASCADE");
}

export async function addUser(firstName: string) {
  const { rows } = await admin.query(
    "INSERT INTO users (first_name, last_name, email, email_verified) VALUES ($1, 'Test', $2, true) RETURNING id",
    [firstName, `${firstName.toLowerCase()}@example.com`]);
  return rows[0].id as string;
}

export async function addFamily(name: string, owner: string, members: string[] = []) {
  const { rows } = await admin.query("INSERT INTO families (name) VALUES ($1) RETURNING id", [name]);
  const id = rows[0].id as string;
  await admin.query("INSERT INTO memberships (family_id, user_id, role) VALUES ($1, $2, 'owner')", [id, owner]);
  for (const member of members)
    await admin.query("INSERT INTO memberships (family_id, user_id) VALUES ($1, $2)", [id, member]);
  return id;
}

export async function addRecipe(author: string, title: string, families: string[] = []) {
  const { rows } = await admin.query(
    "INSERT INTO recipes (author_id, title, ingredients, steps) VALUES ($1, $2, 'flour', 'mix') RETURNING id",
    [author, title]);
  for (const family of families)
    await admin.query("INSERT INTO recipe_families (recipe_id, family_id) VALUES ($1, $2)", [rows[0].id, family]);
  return rows[0].id as string;
}

export async function addInvite(family: string, createdBy: string, expires = "7 days") {
  const token = newInviteToken();
  await admin.query(
    "INSERT INTO invites (family_id, token_hash, created_by, expires_at) VALUES ($1, $2, $3, now() + $4::interval)",
    [family, hashInviteToken(token), createdBy, expires]);
  return token;
}
