import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig(async () => {
  const migrations = await readD1Migrations("./migrations");
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: "./wrangler.toml" },
        miniflare: {
          bindings: {
            TEST_MIGRATIONS: migrations,
            ADMIN_KOD: "ADMIN-TESTOWY-KOD",
            ACTIONS_SEKRET: "sekret-actions-testowy",
            GH_TOKEN: "gh-token-testowy",
            DIAG_TOKEN: "diag-testowy",
            ADMIN_EMAIL: "Autor.Testowy@gmail.com",
            GOOGLE_CLIENT_ID: "test-klient.apps.googleusercontent.com",
          },
        },
      }),
    ],
    test: { setupFiles: ["./test/migracje.ts"] },
  };
});
