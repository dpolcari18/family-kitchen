import "server-only";
import { sql } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { env } from "@/server/env";

// Reuse pools across hot reloads in development.
const store = globalThis as unknown as { kitchenPools?: Map<string, Pool> };

export function pool(setting: "DATABASE_URL" | "AUTH_DATABASE_URL"): Pool {
  const pools = (store.kitchenPools ??= new Map());
  let found = pools.get(setting);
  if (!found) {
    found = new Pool({ connectionString: env(setting), max: 5, idleTimeoutMillis: 10_000 });
    // An idle connection dropping (the database went to sleep) must not crash us.
    found.on("error", () => console.error("An idle database connection was closed."));
    pools.set(setting, found);
  }
  return found;
}

export type Tx = Parameters<Parameters<NodePgDatabase["transaction"]>[0]>[0];

/**
 * The only way to reach the database. Runs `work` in a transaction that
 * belongs to one person, which is what row-level security checks. The setting
 * is local to the transaction, so it cannot leak to the next request.
 * Pass null for someone who is not signed in: they can see no rows.
 */
export function withUser<T>(userId: string | null, work: (tx: Tx) => Promise<T>): Promise<T> {
  return drizzle({ client: pool("DATABASE_URL") }).transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', ${userId ?? ""}, true)`);
    return work(tx);
  });
}
