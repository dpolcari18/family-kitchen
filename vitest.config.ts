import { tmpdir } from "node:os";
import path from "node:path";
import { defineConfig } from "vitest/config";

const db = "127.0.0.1:54329/kitchen_test";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve("src"),
      "server-only": path.resolve("tests/empty.ts"),
    },
  },
  test: {
    include: ["tests/**/*.test.ts"],
    globalSetup: "tests/global-setup.ts",
    fileParallelism: false, // the files share one database
    env: {
      ADMIN_DATABASE_URL: `postgres://postgres@${db}`,
      DATABASE_URL: `postgres://kitchen_app:local@${db}`,
      AUTH_DATABASE_URL: `postgres://kitchen_auth:local@${db}`,
      BETTER_AUTH_URL: "http://localhost:3000",
      BETTER_AUTH_SECRET: "test-only-secret-test-only-secret-1234",
      GOOGLE_CLIENT_ID: "test-client",
      GOOGLE_CLIENT_SECRET: "test-secret",
      BOOTSTRAP_OWNER_EMAIL: "first.owner@example.com",
      LOCAL_PHOTO_DIR: path.join(tmpdir(), "family-kitchen-test-photos"),
    },
  },
});
