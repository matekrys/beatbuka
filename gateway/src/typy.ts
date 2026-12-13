export interface Env {
  DB: D1Database;
  /** Sekrety (wrangler secret). Brak = funkcja wyłączona z czytelnym komunikatem. */
  ADMIN_KOD?: string;
  GH_TOKEN?: string;
  ACTIONS_SEKRET?: string;
  DIAG_TOKEN?: string;
  /** Client ID OAuth Google (jawny, ten sam co na stronie). Pusty = logowanie Google wyłączone. */
  GOOGLE_CLIENT_ID?: string;
  /** Gmail autora: logowanie Google tym adresem daje konto admina (sekret, nie w repo). */
  ADMIN_EMAIL?: string;
  /** Zmienne z wrangler.toml. */
  GH_REPO: string;
  GH_REF: string;
  WORKFLOW_DANYCH: string;
  /** Godziny automatycznego pobierania danych w Polsce, np. „5,11,16”. Brak albo pusta = wyłączone. */
  GODZINY_DANYCH?: string;
  WORKFLOW_KUPONOW_APKI: string;
  DANE_URL: string;
  /** Katalog plików <mecz>.json z identyfikatorami zdarzeń BetBuildera. Brak = łączne kursy zawsze „nieznany”. */
  LACZONE_URL?: string;
  DOZWOLONE_ORIGINY: string;
}

export type Rola = "gracz" | "admin" | "apka";

export interface Ktos {
  id: number;
  nazwa: string;
  rola: Rola;
  /** Własne limity osoby; null = wartość z ustawień. */
  limit_odswiezen: number | null;
  limit_kuponow: number | null;
}
