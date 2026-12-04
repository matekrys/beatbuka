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
      db.prepare(`SELECT id, kurs, status, status_reczny FROM kupony WHERE id IN (${znaki})`).bind(...czesc),
      db.prepare(`SELECT kupon_id, kurs, wynik FROM zdarzenia WHERE kupon_id IN (${znaki})`).bind(...czesc),
    ]) as [D1Result<{ id: number; kurs: number; status: StatusKuponu; status_reczny: StatusKuponu | null }>, D1Result<{ kupon_id: number; kurs: number; wynik: WynikZdarzenia }>];
    const aktualizacje: D1PreparedStatement[] = [];
    for (const k of kupony) {
      const z = zdarzenia.filter((e) => e.kupon_id === k.id);
      // Ręczne rozliczenie kuponu przez admina ma pierwszeństwo przed wynikiem ze zdarzeń.
      const status = k.status_reczny ?? statusKuponu(z.map((e) => e.wynik));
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
  wynik: (typeof WYNIKI_KONCOWE)[number] | "otwarte";
  uwagi: string | null;
}

/** `admin`: dodatkowo `otwarte` = cofnięcie ręcznego rozliczenia (zdarzenie wraca do automatu). */
export function czytajWyniki(d: Record<string, unknown>, admin = false): WpisWyniku[] {
  if (!Array.isArray(d.wyniki) || d.wyniki.length > 2000) throw new BladHttp(400, "zle_wyniki", "wyniki: lista do 2000 pozycji.");
  const dozwolone: readonly string[] = admin ? [...WYNIKI_KONCOWE, "otwarte"] : WYNIKI_KONCOWE;
  return d.wyniki.map((w, i) => {
    const o = (w ?? {}) as Record<string, unknown>;
    if (typeof o.klucz !== "string" || !o.klucz) throw new BladHttp(400, "zle_wyniki", `wyniki[${i}].klucz: tekst.`);
    if (!dozwolone.includes(o.wynik as string)) throw new BladHttp(400, "zle_wyniki", `wyniki[${i}].wynik: ${dozwolone.join(", ")}.`);
    return { klucz: o.klucz, wynik: o.wynik as WpisWyniku["wynik"], uwagi: typeof o.uwagi === "string" && o.uwagi.trim() ? o.uwagi.trim().slice(0, 300) : null };
  });
}

/**
 * Zapisuje wyniki zdarzeń. Actions nie nadpisuje rozstrzygnięć admina; admin może poprawić wszystko
 * (każda jego zmiana trafia do dziennika rozliczeń: kto, kiedy, z czego na co). Wynik admina `otwarte`
 * cofa ręczne rozliczenie: zdarzenie wraca do automatu. Zwraca liczbę zmienionych zdarzeń i przeliczonych kuponów.
 */
export async function zapiszWyniki(
  db: D1Database,
  wpisy: WpisWyniku[],
  kto: "actions" | "admin",
  teraz: Date,
  adminId: number | null = null,
): Promise<{ zdarzenia: number; kupony: number }> {
  let zmienione = 0;
  const kupony = new Set<number>();
  for (let i = 0; i < wpisy.length; i += 50) {
    const czesc = wpisy.slice(i, i + 50);
    const przed = new Map<string, { wynik: string; opis: string }>();
    if (kto === "admin") {
      const r = await db.batch(
        czesc.map((w) => db.prepare("SELECT wynik, rozliczyl, mecz, rynek FROM zdarzenia WHERE klucz = ? LIMIT 1").bind(w.klucz)),
      );
      czesc.forEach((w, j) => {
        const x = (r[j] as D1Result<{ wynik: string; rozliczyl: string | null; mecz: string; rynek: string }>).results[0];
        if (x) przed.set(w.klucz, { wynik: `${x.wynik}${x.rozliczyl ? ` (${x.rozliczyl === "admin" ? "admin" : "automat"})` : ""}`, opis: `${x.mecz}: ${x.rynek}` });
      });
    }
    const warunek = kto === "actions" ? "AND wynik IN ('otwarte', 'reczne') AND (rozliczyl IS NULL OR rozliczyl = 'actions')" : "";
    const wyniki = await db.batch(
      czesc.map((w) => {
        const cofniecie = w.wynik === "otwarte";
        return db
          .prepare(`UPDATE zdarzenia SET wynik = ?, uwagi = ?, rozliczyl = ?, rozliczono = ? WHERE klucz = ? ${warunek} RETURNING kupon_id`)
          .bind(w.wynik, w.uwagi, cofniecie ? null : kto, cofniecie ? null : teraz.toISOString(), w.klucz);
      }),
    );
    const dziennik: D1PreparedStatement[] = [];
    (wyniki as D1Result<{ kupon_id: number }>[]).forEach((r, j) => {
      zmienione += r.results.length;
      for (const x of r.results) kupony.add(x.kupon_id);
      const w = czesc[j]!;
      const p = przed.get(w.klucz);
      if (kto === "admin" && adminId !== null && r.results.length && p) {
        dziennik.push(
          db
            .prepare("INSERT INTO rozliczenia_reczne (czas, osoba_id, obiekt, klucz, opis, z_wyniku, na_wynik, uwagi) VALUES (?, ?, 'zdarzenie', ?, ?, ?, ?, ?)")
            .bind(teraz.toISOString(), adminId, w.klucz, p.opis.slice(0, 200), p.wynik, w.wynik === "otwarte" ? "automat" : w.wynik, w.uwagi),
        );
      }
    });
    if (dziennik.length) await db.batch(dziennik);
  }
  await przeliczKupony(db, [...kupony], teraz);
  return { zdarzenia: zmienione, kupony: kupony.size };
}

export const WYNIKI_KUPONU = ["wygrany", "przegrany", "zwrot", "auto"] as const;

/**
 * Ręczne rozliczenie całego kuponu przez admina (np. Superbet unieważnił kupon). Ma pierwszeństwo przed wynikiem
 * ze zdarzeń i automat go nie nadpisuje. `auto` = cofnięcie: status znów wynika ze zdarzeń.
 */
export async function rozliczKupon(db: D1Database, id: number, d: Record<string, unknown>, adminId: number, teraz: Date) {
  const wynik = d.wynik as (typeof WYNIKI_KUPONU)[number];
  if (!WYNIKI_KUPONU.includes(wynik)) throw new BladHttp(400, "zly_wynik", `wynik: ${WYNIKI_KUPONU.join(", ")}.`);
  const uwagi = typeof d.uwagi === "string" && d.uwagi.trim() ? d.uwagi.trim().slice(0, 300) : null;
  const k = await db.prepare("SELECT status, status_reczny, kurs FROM kupony WHERE id = ?").bind(id).first<{ status: string; status_reczny: string | null; kurs: number }>();
  if (!k) throw new BladHttp(404, "nie_ma_kuponu", "Nie znaleziono kuponu.");
  const nowy = wynik === "auto" ? null : wynik;
  await db.batch([
    db.prepare("UPDATE kupony SET status_reczny = ?, uwagi = ? WHERE id = ?").bind(nowy, nowy ? uwagi : null, id),
    db
      .prepare("INSERT INTO rozliczenia_reczne (czas, osoba_id, obiekt, kupon_id, opis, z_wyniku, na_wynik, uwagi) VALUES (?, ?, 'kupon', ?, ?, ?, ?, ?)")
      .bind(teraz.toISOString(), adminId, id, `Kupon #${id}, kurs ${k.kurs}`, `${k.status}${k.status_reczny ? " (admin)" : ""}`, nowy ?? "automat", uwagi),
  ]);
  await przeliczKupony(db, [id], teraz);
  const po = await db.prepare("SELECT status FROM kupony WHERE id = ?").bind(id).first<{ status: string }>();
  return { status: po!.status };
}

export async function dziennikRozliczen(db: D1Database, limit: number, przed: number | null) {
  const { results } = await db
    .prepare(
      `SELECT r.id, r.czas, r.obiekt, r.klucz, r.kupon_id, r.opis, r.z_wyniku, r.na_wynik, r.uwagi, o.ksywka AS kto
       FROM rozliczenia_reczne r LEFT JOIN osoby o ON o.id = r.osoba_id
       WHERE ? IS NULL OR r.id < ? ORDER BY r.id DESC LIMIT ?`,
    )
    .bind(przed, przed, Math.min(Math.max(limit, 1), 500) + 1)
    .all<{ id: number }>();
  const n = Math.min(Math.max(limit, 1), 500);
  const strona = results.slice(0, n);
  return { wpisy: strona, dalej: results.length > n ? strona[strona.length - 1]!.id : null };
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

/** Po tylu godzinach od startu meczu nierozliczone zdarzenie trafia na listę „Do ręcznego rozliczenia”. */
export const GODZ_DO_RECZNEGO = 72;

/**
 * Kolejka admina: zdarzenia oznaczone przez automat jako „do ręcznego” oraz otwarte ponad 72 h po starcie meczu
 * (automat ich nie rozliczył). `stan`: reczne albo zalegle.
 */
export async function kolejkaReczna(db: D1Database, teraz: Date): Promise<unknown[]> {
  const granica = new Date(teraz.getTime() - GODZ_DO_RECZNEGO * 3_600_000).toISOString();
  const { results } = await db
    .prepare(
      `SELECT klucz, mecz_id, mecz, liga, start_utc, rynek, typ, linia, kategoria, MAX(uwagi) AS uwagi, COUNT(*) AS kupony,
              CASE WHEN MAX(wynik = 'reczne') = 1 THEN 'reczne' ELSE 'zalegle' END AS stan
       FROM zdarzenia WHERE wynik = 'reczne' OR (wynik = 'otwarte' AND start_utc <= ?)
       GROUP BY klucz ORDER BY start_utc`,
    )
    .bind(granica)
    .all<Record<string, unknown>>();
  return results.map((r) => ({
    ...r,
    uwagi: r.uwagi ?? (r.stan === "zalegle" ? `Brak rozliczenia automatycznego ${GODZ_DO_RECZNEGO} h po starcie meczu.` : null),
  }));
}
