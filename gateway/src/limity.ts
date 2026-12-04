import { dzienPL } from "./czas";
import type { Ktos } from "./typy";
import type { Ustawienia } from "./ustawienia";

export type Akcja = "odswiezenie" | "kupon";

/** Limit osoby: własny, jeśli admin go nadał, inaczej z ustawień. */
export function limitDla(akcja: Akcja, u: Ustawienia, ktos: Ktos): number {
  if (akcja === "odswiezenie") return ktos.limit_odswiezen ?? u.limit_odswiezen;
  return ktos.limit_kuponow ?? u.limit_kuponow;
}

/**
 * Atomowo zużywa 1 z limitu dziennego. false = limit wyczerpany.
 * Admin nie ma limitów (licznik i tak rośnie, żeby było widać zużycie).
 */
export async function zuzyj(db: D1Database, ktos: Ktos, akcja: Akcja, u: Ustawienia, teraz: Date): Promise<boolean> {
  const limit = ktos.rola === "admin" ? Number.MAX_SAFE_INTEGER : limitDla(akcja, u, ktos);
  if (limit <= 0) return false;
  const r = await db
    .prepare(
      `INSERT INTO zuzycie (osoba_id, dzien, akcja, ile) VALUES (?, ?, ?, 1)
       ON CONFLICT (osoba_id, dzien, akcja) DO UPDATE SET ile = ile + 1 WHERE ile < ?`,
    )
    .bind(ktos.id, dzienPL(teraz), akcja, limit)
    .run();
  return r.meta.changes > 0;
}

/** Ochrona tempa zapisów kuponów (boty): najwyżej tyle zapisów na minutę na osobę. Normalny użytkownik tego nie zauważy. */
export const TEMPO_KUPONOW_NA_MINUTE = 15;

/** Atomowo liczy zapis w bieżącej minucie (UTC). false = za szybko. Admin bez ograniczenia. */
export async function zuzyjTempo(db: D1Database, ktos: Ktos, teraz: Date): Promise<boolean> {
  if (ktos.rola === "admin") return true;
  const r = await db
    .prepare(
      `INSERT INTO zuzycie (osoba_id, dzien, akcja, ile) VALUES (?, ?, 'kupon_tempo', 1)
       ON CONFLICT (osoba_id, dzien, akcja) DO UPDATE SET ile = ile + 1 WHERE ile < ?`,
    )
    .bind(ktos.id, teraz.toISOString().slice(0, 16), TEMPO_KUPONOW_NA_MINUTE)
    .run();
  return r.meta.changes > 0;
}

export async function oddaj(db: D1Database, ktos: Ktos, akcja: Akcja, teraz: Date): Promise<void> {
  await db
    .prepare("UPDATE zuzycie SET ile = MAX(ile - 1, 0) WHERE osoba_id = ? AND dzien = ? AND akcja = ?")
    .bind(ktos.id, dzienPL(teraz), akcja)
    .run();
}

export interface StanLimitu {
  limit: number | null;
  zuzyte: number;
  zostalo: number | null;
}

export async function stanLimitow(db: D1Database, ktos: Ktos, u: Ustawienia, teraz: Date): Promise<Record<Akcja, StanLimitu>> {
  const { results } = await db
    .prepare("SELECT akcja, ile FROM zuzycie WHERE osoba_id = ? AND dzien = ?")
    .bind(ktos.id, dzienPL(teraz))
    .all<{ akcja: Akcja; ile: number }>();
  const ile = (a: Akcja) => results.find((r) => r.akcja === a)?.ile ?? 0;
  const jeden = (a: Akcja): StanLimitu => {
    if (ktos.rola === "admin") return { limit: null, zuzyte: ile(a), zostalo: null };
    const limit = limitDla(a, u, ktos);
    return { limit, zuzyte: ile(a), zostalo: Math.max(limit - ile(a), 0) };
  };
  return { odswiezenie: jeden("odswiezenie"), kupon: jeden("kupon") };
}
