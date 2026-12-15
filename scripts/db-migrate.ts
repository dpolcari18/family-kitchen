import { migrate } from "./migrate";

const { ADMIN_DATABASE_URL, DATABASE_URL, AUTH_DATABASE_URL } = process.env;
if (!ADMIN_DATABASE_URL || !DATABASE_URL || !AUTH_DATABASE_URL) {
  console.error("Missing database settings. Run `npm run setup` first.");
  process.exit(1);
}
migrate({ admin: ADMIN_DATABASE_URL, app: DATABASE_URL, auth: AUTH_DATABASE_URL })
  .then(() => console.log("Database is up to date."))
  .catch((error) => { console.error(error.message); process.exit(1); });
