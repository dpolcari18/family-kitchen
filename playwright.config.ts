import { tmpdir } from "node:os";
import path from "node:path";
import { defineConfig } from "@playwright/test";

const db = "127.0.0.1:54329/kitchen_test";
export const SECRET = "test-only-secret-test-only-secret-1234";

export default defineConfig({
  testDir: "e2e",
  globalSetup: "./tests/global-setup.ts",
  workers: 1, // the tests share one database
  use: { baseURL: "http://localhost:3100", channel: "chrome", trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { viewport: { width: 1280, height: 900 } } },
    { name: "phone", use: { viewport: { width: 375, height: 740 }, hasTouch: true, isMobile: true } },
  ],
  webServer: {
    command: "npx next start -p 3100 -H 127.0.0.1",
    url: "http://localhost:3100/favicon.ico",
    reuseExistingServer: false,
    env: {
      DATABASE_URL: `postgres://kitchen_app:local@${db}`,
      AUTH_DATABASE_URL: `postgres://kitchen_auth:local@${db}`,
      BETTER_AUTH_URL: "http://localhost:3100",
      BETTER_AUTH_SECRET: SECRET,
      GOOGLE_CLIENT_ID: "test-client",
      GOOGLE_CLIENT_SECRET: "test-secret",
      DEV_SIGN_IN: "1", // switched on to prove a production build ignores it
      LOCAL_PHOTO_DIR: path.join(tmpdir(), "family-kitchen-e2e-photos"),
    },
  },
});
