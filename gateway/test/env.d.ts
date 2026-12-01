import type { D1Migration } from "cloudflare:test";

declare global {
  namespace Cloudflare {
    interface Env {
      DB: D1Database;
      ADMIN_KOD?: string;
      GH_TOKEN?: string;
      ACTIONS_SEKRET?: string;
      DIAG_TOKEN?: string;
      GOOGLE_CLIENT_ID?: string;
      ADMIN_EMAIL?: string;
      GH_REPO: string;
      GH_REF: string;
      WORKFLOW_DANYCH: string;
      WORKFLOW_KUPONOW_APKI: string;
      DANE_URL: string;
      DOZWOLONE_ORIGINY: string;
      TEST_MIGRATIONS: D1Migration[];
    }
  }
}
export {};
