export interface Env {
  DB: D1Database;
  /** Sekrety (wrangler secret). Brak = funkcja wyłączona z czytelnym komunikatem. */
  ADMIN_KOD?: string;
  GH_TOKEN?: string;
  ACTIONS_SEKRET?: string;
  DIAG_TOKEN?: string;
  /** Zmienne z wrangler.toml. */
  GH_REPO: string;
  GH_REF: string;
  WORKFLOW_DANYCH: string;
  WORKFLOW_KUPONOW_APKI: string;
  DANE_URL: string;
  DOZWOLONE_ORIGINY: string;
}

export type Rola = "kod" | "admin" | "apka";

export interface Ktos {
  id: number;
  nazwa: string;
  rola: Rola;
}
