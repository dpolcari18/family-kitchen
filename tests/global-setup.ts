import { execFileSync } from "node:child_process";
import { Client } from "pg";
import { migrate } from "../scripts/migrate";

/** Start the local database and rebuild the test one from scratch. */
export default async function setup() {
  execFileSync("./scripts/local-db.sh", ["start"], { stdio: "inherit" });
  const db = "127.0.0.1:54329/kitchen_test"; // fixed, so this can never wipe a real database
  const admin = `postgres://postgres@${db}`;
  const client = new Client({ connectionString: admin });
  await client.connect();
  await client.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  await client.end();
  await migrate({
    admin,
    app: `postgres://kitchen_app:local@${db}`,
    auth: `postgres://kitchen_auth:local@${db}`,
  });
}
