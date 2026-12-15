import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { Client } from "pg";

const ROLES = ["kitchen_app", "kitchen_auth"] as const;

/**
 * Creates the two restricted roles if needed, then applies every new file in
 * drizzle/ in order, each in its own transaction.
 */
export async function migrate(urls: { admin: string; app: string; auth: string }) {
  const client = new Client({ connectionString: urls.admin });
  await client.connect();
  try {
    await client.query("SELECT pg_advisory_lock(727001)");

    for (const [role, url] of [[ROLES[0], urls.app], [ROLES[1], urls.auth]] as const) {
      const parsed = new URL(url);
      if (parsed.username !== role) throw new Error(`Expected the connection for ${role}, got user "${parsed.username}".`);
      const { rowCount } = await client.query("SELECT 1 FROM pg_roles WHERE rolname = $1", [role]);
      if (!rowCount) {
        const password = client.escapeLiteral(decodeURIComponent(parsed.password));
        await client.query(`CREATE ROLE ${role} LOGIN PASSWORD ${password}`);
      }
    }
    // A role that can skip row-level security would silently undo it.
    const { rows } = await client.query(
      "SELECT rolname FROM pg_roles WHERE rolname = ANY($1) AND (rolsuper OR rolbypassrls)", [[...ROLES]]);
    if (rows.length) throw new Error(`These roles can bypass row-level security: ${rows.map((r) => r.rolname)}`);

    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
    const dir = path.join(process.cwd(), "drizzle");
    const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();
    for (const file of files) {
      const done = await client.query("SELECT 1 FROM schema_migrations WHERE name = $1", [file]);
      if (done.rowCount) continue;
      await client.query("BEGIN");
      try {
        await client.query(await readFile(path.join(dir, file), "utf8"));
        await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [file]);
        await client.query("COMMIT");
        console.log(`Applied ${file}`);
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    }
  } finally {
    await client.end();
  }
}
