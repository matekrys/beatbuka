import { BladHttp } from "./http";
import type { StatusKuponu, WynikZdarzenia } from "./kupony";

export const WYNIKI_KONCOWE = ["wygrane", "przegrane", "zwrot", "reczne"] as const;

/** Status kuponu z wyników zdarzeń (reguły jak w Superbecie, opis w planie Etapu 6). */
export function statusKuponu(wyniki: WynikZdarzenia[]): StatusKuponu {
  if (wyniki.includes("przegrane")) return "przegrany";
  if (wyniki.includes("reczne")) return "reczne";
  if (wyniki.includes("otwarte")) return "otwarty";
  if (wyniki.every((w) => w === "zwrot")) return "zwrot";
  return "wygrany";
}

/** Kurs po zwrotach: zdarzenie ze zwrotem liczy się jako kurs 1,00. */
export function kursEfektywny(kurs: number, zdarzenia: { kurs: number; wynik: WynikZdarzenia }[]): number {
  const zwroty = zdarzenia.filter((z) => z.wynik === "zwrot").reduce((a, z) => a * z.kurs, 1);
  return Math.max(Math.round((kurs / zwroty) * 10_000) / 10_000, 1);
}

/** Wypłata w j: stawka × (1 − podatek) × kurs. */
export function wyplata(status: StatusKuponu, stawka: number, podatek: number, kursEf: number | null): number | null {
  if (status === "przegrany") return 0;
  if (status === "zwrot") return stawka * (1 - podatek);
  if (status === "wygrany") return stawka * (1 - podatek) * (kursEf ?? 1);
  return null;
}

/** Przelicza statusy podanych kuponów po zmianie wyników zdarzeń. */
export async function przeliczKupony(db: D1Database, ids: number[], teraz: Date): Promise<void> {
  for (let i = 0; i < ids.length; i += 90) {
    const czesc = ids.slice(i, i + 90);
    const znaki = czesc.map(() => "?").join(",");
    const [{ results: kupony }, { results: zdarzenia }] = await db.batch([
      db.prepare(`SELECT id, kurs, status FROM kupony WHERE id IN (${znaki})`).bind(...czesc),
      db.prepare(`SELECT kupon_id, kurs, wynik FROM zdarzenia WHERE kupon_id IN (${znaki})`).bind(...czesc),
    ]) as [D1Result<{ id: number; kurs: number; status: StatusKuponu }>, D1Result<{ kupon_id: number; kurs: number; wynik: WynikZdarzenia }>];
    const aktualizacje: D1PreparedStatement[] = [];
    for (const k of kupony) {
      const z = zdarzenia.filter((e) => e.kupon_id === k.id);
      const status = statusKuponu(z.map((e) => e.wynik));
      const koncowy = status === "wygrany" || status === "przegrany" || status === "zwrot";
      aktualizacje.push(
        db
          .prepare("UPDATE kupony SET status = ?, kurs_efektywny = ?, rozliczono = ? WHERE id = ?")
          .bind(status, koncowy ? kursEfektywny(k.kurs, z) : null, koncowy ? teraz.toISOString() : null, k.id),
      );
    }
    if (aktualizacje.length) await db.batch(aktualizacje);
  }
}

export interface WpisWyniku {
  klucz: string;
  wynik: (typeof WYNIKI_KONCOWE)[number];
  uwagi: string | null;
}

export function czytajWyniki(d: Record<string, unknown>): WpisWyniku[] {
  if (!Array.isArray(d.wyniki) || d.wyniki.length > 2000) throw new BladHttp(400, "zle_wyniki", "wyniki: lista do 2000 pozycji.");
  return d.wyniki.map((w, i) => {
    const o = (w ?? {}) as Record<string, unknown>;
    if (typeof o.klucz !== "string" || !o.klucz) throw new BladHttp(400, "zle_wyniki", `wyniki[${i}].klucz: tekst.`);
    if (!WYNIKI_KONCOWE.includes(o.wynik as never)) throw new BladHttp(400, "zle_wyniki", `wyniki[${i}].wynik: ${WYNIKI_KONCOWE.join(", ")}.`);
    return { klucz: o.klucz, wynik: o.wynik as WpisWyniku["wynik"], uwagi: typeof o.uwagi === "string" ? o.uwagi.slice(0, 300) : null };
  });
}

/**
 * Zapisuje wyniki zdarzeń. Actions nie nadpisuje rozstrzygnięć admina; admin może poprawić wszystko.
 * Zwraca liczbę zmienionych zdarzeń i przeliczonych kuponów.
 */
export async function zapiszWyniki(db: D1Database, wpisy: WpisWyniku[], kto: "actions" | "admin", teraz: Date): Promise<{ zdarzenia: number; kupony: number }> {
  let zmienione = 0;
  const kupony = new Set<number>();
  for (let i = 0; i < wpisy.length; i += 50) {
    const czesc = wpisy.slice(i, i + 50);
    const warunek = kto === "actions" ? "AND wynik IN ('otwarte', 'reczne') AND (rozliczyl IS NULL OR rozliczyl = 'actions')" : "";
    const wyniki = await db.batch(
      czesc.map((w) =>
        db
          .prepare(`UPDATE zdarzenia SET wynik = ?, uwagi = ?, rozliczyl = ?, rozliczono = ? WHERE klucz = ? ${warunek} RETURNING kupon_id`)
          .bind(w.wynik, w.uwagi, kto, teraz.toISOString(), w.klucz),
      ),
    );
    for (const r of wyniki as D1Result<{ kupon_id: number }>[]) {
      zmienione += r.results.length;
      for (const x of r.results) kupony.add(x.kupon_id);
    }
  }
  await przeliczKupony(db, [...kupony], teraz);
  return { zdarzenia: zmienione, kupony: kupony.size };
}

/** Otwarte zdarzenia po starcie meczu: lista dla skryptu rozliczającego (jeden wpis na klucz). */
export async function doRozliczenia(db: D1Database, teraz: Date): Promise<unknown[]> {
  const { results } = await db
    .prepare(
      `SELECT klucz, mecz_id, mecz, liga, start_utc, rynek, typ, linia, kategoria, COUNT(*) AS kupony
       FROM zdarzenia WHERE wynik = 'otwarte' AND start_utc <= ?
       GROUP BY klucz ORDER BY start_utc LIMIT 2000`,
    )
    .bind(teraz.toISOString())
    .all();
  return results;
}

export async function kolejkaReczna(db: D1Database): Promise<unknown[]> {
  const { results } = await db
    .prepare(
      `SELECT klucz, mecz_id, mecz, liga, start_utc, rynek, typ, linia, kategoria, MAX(uwagi) AS uwagi, COUNT(*) AS kupony
       FROM zdarzenia WHERE wynik = 'reczne' GROUP BY klucz ORDER BY start_utc`,
    )
    .all();
  return results;
}
