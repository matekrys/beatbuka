import { chwilaPL, dodajDni, dzienPL, dzienTygodniaPL, godzinaPL } from "./czas";
import { uruchomWorkflow } from "./github";
import { BladHttp } from "./http";
import { czytajKupon, czytajPodatek, KATEGORIE, MIEJSCA, MODELE, PROGI, WARIANTY_BB, zapiszKupon } from "./kupony";
import type { Env } from "./typy";

export const DNI = ["pn", "wt", "sr", "cz", "pt", "so", "nd"] as const;
type Dzien = (typeof DNI)[number];
type DzienOkna = Dzien | "dzis" | "jutro";

export interface DefinicjaZlecenia {
  kurs_od: number;
  kurs_do: number | null;
  okno: { od: { dzien: DzienOkna; godz: string }; do: { dzien: DzienOkna; godz: string } };
  ligi: string[];
  rynki: string[];
  maks_zdarzen: number | null;
  min_pewnosc: number | null;
  podatek: 0 | 0.12;
  harmonogram: { dni: Dzien[]; godz: string };
}

const GODZ = /^([01]\d|2[0-3]):[0-5]\d$/;

function zle(opis: string): never {
  throw new BladHttp(400, "zle_zlecenie", opis);
}

function godz(v: unknown, pole: string): string {
  if (typeof v !== "string" || !GODZ.test(v)) zle(`${pole}: godzina HH:MM, np. 18:00.`);
  return v as string;
}

function dzienOkna(v: unknown, pole: string): DzienOkna {
  if (v === "dzis" || v === "jutro" || DNI.includes(v as Dzien)) return v as DzienOkna;
  zle(`${pole}: dzis, jutro albo ${DNI.join("/")}.`);
}

function listaTekstow(v: unknown, pole: string, dozwolone?: readonly string[]): string[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || v.length > 60 || v.some((x) => typeof x !== "string" || !x || x.length > 40)) zle(`${pole}: lista tekstów.`);
  if (dozwolone) for (const x of v as string[]) if (!dozwolone.includes(x)) zle(`${pole}: dozwolone ${dozwolone.join(", ")}.`);
  return v as string[];
}

export function czytajZlecenie(d: Record<string, unknown>): { nazwa: string; aktywne: boolean; definicja: DefinicjaZlecenia } {
  if (typeof d.nazwa !== "string" || !d.nazwa.trim() || d.nazwa.length > 60) zle("nazwa: od 1 do 60 znaków.");
  const kurs_od = Number(d.kurs_od);
  const kurs_do = d.kurs_do == null ? null : Number(d.kurs_do);
  if (!Number.isFinite(kurs_od) || kurs_od < 1.01 || kurs_od > 100_000) zle("kurs_od: liczba od 1,01.");
  if (kurs_do !== null && (!Number.isFinite(kurs_do) || kurs_do <= kurs_od)) zle("kurs_do: większy niż kurs_od albo pusty (bez górnej granicy).");
  const okno = (d.okno ?? {}) as Record<string, Record<string, unknown>>;
  const harm = (d.harmonogram ?? {}) as Record<string, unknown>;
  if (!Array.isArray(harm.dni) || !harm.dni.length || harm.dni.some((x) => !DNI.includes(x))) zle(`harmonogram.dni: lista z ${DNI.join("/")}.`);
  const maks = d.maks_zdarzen == null ? null : Number(d.maks_zdarzen);
  if (maks !== null && (!Number.isInteger(maks) || maks < 1 || maks > 40)) zle("maks_zdarzen: od 1 do 40.");
  const minP = d.min_pewnosc == null ? null : Number(d.min_pewnosc);
  if (minP !== null && (!Number.isFinite(minP) || minP < 0 || minP > 1)) zle("min_pewnosc: od 0 do 1.");
  return {
    nazwa: d.nazwa.trim(),
    aktywne: d.aktywne !== false,
    definicja: {
      kurs_od,
      kurs_do,
      okno: {
        od: { dzien: dzienOkna(okno.od?.dzien, "okno.od.dzien"), godz: godz(okno.od?.godz, "okno.od.godz") },
        do: { dzien: dzienOkna(okno.do?.dzien, "okno.do.dzien"), godz: godz(okno.do?.godz, "okno.do.godz") },
      },
      ligi: listaTekstow(d.ligi, "ligi"),
      rynki: listaTekstow(d.rynki, "rynki", KATEGORIE),
      maks_zdarzen: maks,
      min_pewnosc: minP,
      podatek: czytajPodatek(d.podatek),
      harmonogram: { dni: [...new Set(harm.dni as Dzien[])], godz: godz(harm.godz, "harmonogram.godz") },
    },
  };
}

/** Najbliższy dzień (od `start` włącznie) pasujący do opisu okna. */
function dzienDla(opis: DzienOkna, start: string): string {
  if (opis === "dzis") return start;
  if (opis === "jutro") return dodajDni(start, 1);
  const cel = DNI.indexOf(opis);
  const dzis = dzienTygodniaPL(chwilaPL(start, "12:00"));
  return dodajDni(start, (cel - dzis + 7) % 7);
}

export interface TerminZlecenia {
  termin: string; // ISO: ostatni termin z harmonogramu (dziś o godzinie zlecenia)
  do_wykonania: boolean;
  okno_utc: { od: string; do: string };
}

/** Czy zlecenie jest dziś do wykonania i jakie okno meczów obejmuje. */
export function terminZlecenia(def: DefinicjaZlecenia, ostatnio: string | null, teraz: Date): TerminZlecenia {
  const dzis = dzienPL(teraz);
  const dzisTyg = DNI[dzienTygodniaPL(teraz)]!;
  const terminDzis = chwilaPL(dzis, def.harmonogram.godz);
  const dzisWHarmonogramie = def.harmonogram.dni.includes(dzisTyg) && godzinaPL(teraz) >= def.harmonogram.godz;
  const wykonaneOdTerminu = !!ostatnio && new Date(ostatnio) >= terminDzis;
  const odDzien = dzienDla(def.okno.od.dzien, dzis);
  let od = chwilaPL(odDzien, def.okno.od.godz);
  if (od < terminDzis && def.okno.od.dzien === "dzis") od = terminDzis;
  let doDzien = dzienDla(def.okno.do.dzien, odDzien);
  let do_ = chwilaPL(doDzien, def.okno.do.godz);
  if (do_ <= od) {
    doDzien = dodajDni(doDzien, 7);
    do_ = chwilaPL(doDzien, def.okno.do.godz);
  }
  return { termin: terminDzis.toISOString(), do_wykonania: dzisWHarmonogramie && !wykonaneOdTerminu, okno_utc: { od: od.toISOString(), do: do_.toISOString() } };
}

export async function listaZlecen(db: D1Database, teraz: Date, tylkoAktywne = false) {
  const { results } = await db
    .prepare(
      `SELECT z.*, COUNT(c.id) AS kupony FROM zlecenia z LEFT JOIN kupony c ON c.zlecenie_id = z.id
       ${tylkoAktywne ? "WHERE z.aktywne = 1" : ""} GROUP BY z.id ORDER BY z.id`,
    )
    .all<{ id: number; nazwa: string; definicja: string; aktywne: number; utworzono: string; zmieniono: string | null; ostatnio_wykonane: string | null; ostatnio_uruchomione: string | null; kupony: number }>();
  return results.map((r) => {
    const definicja = JSON.parse(r.definicja) as DefinicjaZlecenia;
    return {
      id: r.id,
      nazwa: r.nazwa,
      aktywne: !!r.aktywne,
      utworzono: r.utworzono,
      zmieniono: r.zmieniono,
      ostatnio_wykonane: r.ostatnio_wykonane,
      ostatnio_uruchomione: r.ostatnio_uruchomione,
      kupony: r.kupony,
      ...definicja,
      ...terminZlecenia(definicja, r.ostatnio_wykonane, teraz),
    };
  });
}

export async function utworzZlecenie(db: D1Database, d: Record<string, unknown>, teraz: Date): Promise<number> {
  const z = czytajZlecenie(d);
  const r = await db
    .prepare("INSERT INTO zlecenia (nazwa, definicja, aktywne, utworzono) VALUES (?, ?, ?, ?) RETURNING id")
    .bind(z.nazwa, JSON.stringify(z.definicja), z.aktywne ? 1 : 0, teraz.toISOString())
    .first<{ id: number }>();
  return r!.id;
}

export async function zmienZlecenie(db: D1Database, id: number, d: Record<string, unknown>, teraz: Date): Promise<void> {
  const z = czytajZlecenie(d);
  const r = await db
    .prepare("UPDATE zlecenia SET nazwa = ?, definicja = ?, aktywne = ?, zmieniono = ? WHERE id = ?")
    .bind(z.nazwa, JSON.stringify(z.definicja), z.aktywne ? 1 : 0, teraz.toISOString(), id)
    .run();
  if (!r.meta.changes) throw new BladHttp(404, "nie_ma_zlecenia", "Nie ma takiego zlecenia.");
}

/** Usunięcie: zlecenie z kuponami tylko się wyłącza, żeby jego statystyki zostały. */
export async function usunZlecenie(db: D1Database, id: number, teraz: Date): Promise<"usuniete" | "wylaczone"> {
  const z = await db.prepare("SELECT (SELECT COUNT(*) FROM kupony WHERE zlecenie_id = ?) AS n FROM zlecenia WHERE id = ?").bind(id, id).first<{ n: number }>();
  if (!z) throw new BladHttp(404, "nie_ma_zlecenia", "Nie ma takiego zlecenia.");
  if (z.n > 0) {
    await db.prepare("UPDATE zlecenia SET aktywne = 0, zmieniono = ? WHERE id = ?").bind(teraz.toISOString(), id).run();
    return "wylaczone";
  }
  await db.prepare("DELETE FROM zlecenia WHERE id = ?").bind(id).run();
  return "usuniete";
}

function idemApki(v: unknown): string | null {
  return typeof v === "string" && v ? `apka:${v.slice(0, 100)}` : null;
}

/**
 * Kombinacja z kuponu apki: model stat/pokrycia, próg 0,7–0,9 (co 0,05), od 2026-12-11 też wariant BetBuildera
 * (dowolny / tylko / bez) i miejsce (0 najlepszy, 1–2 alternatywy). Brak = kupon bez kombinacji, np. zlecenie.
 * Stary skrypt (bez wariant_bb i miejsce) działa bez zmian.
 */
function kombinacja(o: Record<string, unknown>, i: number, pole: string): { model: string | null; prog: number | null; wariant_bb: string | null; miejsce: number | null } {
  const model = o.model == null ? null : String(o.model);
  if (model !== null && !MODELE.includes(model as never)) throw new BladHttp(400, "zla_kombinacja", `${pole}[${i}].model: ${MODELE.join(" albo ")}.`);
  const prog = o.prog == null ? null : Number(o.prog);
  if (prog !== null && !PROGI.some((p) => Math.abs(p - prog) < 0.001)) throw new BladHttp(400, "zla_kombinacja", `${pole}[${i}].prog: ${PROGI.join(", ")}.`);
  const wariant_bb = o.wariant_bb == null ? null : String(o.wariant_bb);
  if (wariant_bb !== null && !WARIANTY_BB.includes(wariant_bb as never)) throw new BladHttp(400, "zla_kombinacja", `${pole}[${i}].wariant_bb: ${WARIANTY_BB.join(", ")}.`);
  const miejsce = o.miejsce == null ? null : Number(o.miejsce);
  if (miejsce !== null && !MIEJSCA.includes(miejsce as never)) throw new BladHttp(400, "zla_kombinacja", `${pole}[${i}].miejsce: 0, 1 albo 2.`);
  return { model, prog, wariant_bb, miejsce };
}

/**
 * Kupony apki z przebiegu Actions. `idem` czyni ponowne wysłanie bezpiecznym. Kupony dzienne mają kombinację
 * (`przedzial`, `model`, `prog`) i szansę zapowiedzianą (`szansa`); kombinacja bez kuponu przychodzi w `braki`
 * (zapis „brak kuponu” bez stawki). Kupon i brak z tym samym `idem` wykluczają się: pierwszy zapis dnia wygrywa.
 * BetBuilder (kilka zdarzeń z meczu, kurs orientacyjny) jest dozwolony od 2026-12-04 (rodzaj kuponu „Dowolny”).
 */
export async function zapiszKuponyApki(db: D1Database, d: Record<string, unknown>, teraz: Date): Promise<{ zapisane: number; pominiete: number; braki: number }> {
  const apka = await db.prepare("SELECT id FROM osoby WHERE znacznik = 'apka'").first<{ id: number }>();
  const kupony = Array.isArray(d.kupony) ? d.kupony : [];
  const braki = Array.isArray(d.braki) ? d.braki : [];
  if (kupony.length > 100) throw new BladHttp(400, "za_duzo", "Najwyżej 100 kuponów naraz.");
  if (braki.length > 100) throw new BladHttp(400, "za_duzo", "Najwyżej 100 braków naraz.");
  // Najpierw sprawdzenie wszystkiego, potem zapis: zła pozycja nie zostawia połowy partii.
  const doZapisu = kupony.map((k, i) => {
    const o = (k ?? {}) as Record<string, unknown>;
    const szansa = o.szansa == null ? null : Number(o.szansa);
    if (szansa !== null && !(Number.isFinite(szansa) && szansa >= 0 && szansa <= 1)) throw new BladHttp(400, "zly_kupon", `kupony[${i}].szansa: od 0 do 1.`);
    return {
      wejscie: czytajKupon({ ...o, zagrany: true, stawka_j: 1 }, teraz),
      zlecenie_id: o.zlecenie_id == null ? null : Number(o.zlecenie_id),
      idem: idemApki(o.idem),
      szansa,
      ...kombinacja(o, i, "kupony"),
    };
  });
  const brakiDoZapisu = braki.map((b, i) => {
    const o = (b ?? {}) as Record<string, unknown>;
    const idem = idemApki(o.idem);
    const kb = kombinacja(o, i, "braki");
    if (!idem || !kb.model || kb.prog === null || typeof o.przedzial !== "string" || !o.przedzial || o.przedzial.length > 20) {
      throw new BladHttp(400, "zla_kombinacja", `braki[${i}]: wymagane idem, przedzial, model i prog.`);
    }
    const dzien = typeof o.dzien === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.dzien) ? o.dzien : dzienPL(teraz);
    const zdarzen = o.zdarzen == null ? null : Math.max(0, Math.round(Number(o.zdarzen)) || 0);
    return { idem, dzien, przedzial: o.przedzial, model: kb.model, prog: kb.prog, wariant_bb: kb.wariant_bb, zdarzen };
  });

  let zapisane = 0;
  let pominiete = 0;
  for (const k of doZapisu) {
    if (k.idem && (await db.prepare("SELECT 1 FROM apka_braki WHERE idem = ?").bind(k.idem).first())) {
      pominiete++;
      continue;
    }
    const id = await zapiszKupon(db, apka!, k.wejscie, teraz, { zlecenie_id: k.zlecenie_id, idem: k.idem, model: k.model, prog: k.prog, szansa: k.szansa, wariant_bb: k.wariant_bb, miejsce: k.miejsce });
    id === null ? pominiete++ : zapisane++;
  }
  let zapisaneBraki = 0;
  for (const b of brakiDoZapisu) {
    const r = await db
      .prepare(
        `INSERT INTO apka_braki (idem, dzien, przedzial, model, prog, wariant_bb, zdarzen, utworzono)
         SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM kupony WHERE idem = ?)
         ON CONFLICT (idem) DO NOTHING`,
      )
      .bind(b.idem, b.dzien, b.przedzial, b.model, b.prog, b.wariant_bb, b.zdarzen, teraz.toISOString(), b.idem)
      .run();
    if (r.meta.changes) zapisaneBraki++;
    else pominiete++;
  }
  const wykonane = new Set<number>();
  for (const k of doZapisu) if (k.zlecenie_id != null) wykonane.add(k.zlecenie_id);
  if (Array.isArray(d.wykonane_zlecenia)) for (const x of d.wykonane_zlecenia) wykonane.add(Number(x));
  const ids = [...wykonane].filter(Number.isInteger);
  if (ids.length) {
    await db.batch(ids.map((id) => db.prepare("UPDATE zlecenia SET ostatnio_wykonane = ? WHERE id = ?").bind(teraz.toISOString(), id)));
  }
  return { zapisane, pominiete, braki: zapisaneBraki };
}

/** Kombinacje dnia już zapisane (kupon albo „brak kuponu”): skrypt nie liczy ich drugi raz. Zwraca `idem` bez przedrostka. */
export async function kuponyDnia(db: D1Database, dzien: string): Promise<string[]> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dzien)) throw new BladHttp(400, "zly_dzien", "dzien: RRRR-MM-DD.");
  const wzor = `apka:dzien:${dzien}:%`;
  const { results } = await db
    .prepare("SELECT idem FROM kupony WHERE idem LIKE ? UNION SELECT idem FROM apka_braki WHERE idem LIKE ?")
    .bind(wzor, wzor)
    .all<{ idem: string }>();
  return results.map((r) => r.idem.slice("apka:".length)).sort();
}

// ---------- Zużycie limitów API ----------

export async function zapiszZuzycieApi(db: D1Database, d: Record<string, unknown>, teraz: Date): Promise<number> {
  if (!Array.isArray(d.wpisy) || d.wpisy.length > 20) throw new BladHttp(400, "zle_wpisy", "wpisy: lista do 20 pozycji.");
  const liczbaLubNull = (v: unknown) => (v == null ? null : Number.isFinite(Number(v)) ? Math.round(Number(v)) : null);
  const zapytania = d.wpisy.map((w, i) => {
    const o = (w ?? {}) as Record<string, unknown>;
    if (typeof o.zrodlo !== "string" || !/^[a-z0-9-]{2,30}$/.test(o.zrodlo)) throw new BladHttp(400, "zle_wpisy", `wpisy[${i}].zrodlo: np. apifootball, oddspapi.`);
    const dzien = typeof o.dzien === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.dzien) ? o.dzien : dzienPL(teraz);
    const szczegoly = o.szczegoly === undefined ? null : JSON.stringify(o.szczegoly).slice(0, 2000);
    return db
      .prepare(
        `INSERT INTO api_zuzycie (zrodlo, dzien, zapytania, limit_dzienny, miesiac, limit_miesieczny, szczegoly, zapisano)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (zrodlo, dzien) DO UPDATE SET zapytania = excluded.zapytania, limit_dzienny = excluded.limit_dzienny,
           miesiac = excluded.miesiac, limit_miesieczny = excluded.limit_miesieczny, szczegoly = excluded.szczegoly, zapisano = excluded.zapisano`,
      )
      .bind(o.zrodlo, dzien, liczbaLubNull(o.zapytania) ?? 0, liczbaLubNull(o.limit_dzienny), liczbaLubNull(o.miesiac), liczbaLubNull(o.limit_miesieczny), szczegoly, teraz.toISOString());
  });
  if (zapytania.length) await db.batch(zapytania);
  return zapytania.length;
}

export async function zuzycieApi(db: D1Database, dni: number, teraz: Date) {
  const od = dodajDni(dzienPL(teraz), -Math.max(1, Math.min(dni, 90)) + 1);
  const { results } = await db
    .prepare("SELECT * FROM api_zuzycie WHERE dzien >= ? ORDER BY dzien DESC, zrodlo")
    .bind(od)
    .all<Record<string, unknown>>();
  const wpisy: Record<string, unknown>[] = results.map((r) => ({ ...r, szczegoly: r.szczegoly ? JSON.parse(r.szczegoly as string) : null }));
  const najnowsze: Record<string, unknown> = {};
  for (const w of wpisy) if (!(String(w.zrodlo) in najnowsze)) najnowsze[String(w.zrodlo)] = w;
  return { najnowsze, wpisy };
}

// ---------- Cron: zlecenia kuponów apki ----------

export async function uruchomNalezneZlecenia(env: Env, f: Parameters<typeof uruchomWorkflow>[0], teraz: Date): Promise<string> {
  if (!env.WORKFLOW_KUPONOW_APKI) return "wyłączone (brak WORKFLOW_KUPONOW_APKI)";
  const zlecenia = (await listaZlecen(env.DB, teraz, true)).filter(
    (z) => z.do_wykonania && (!z.ostatnio_uruchomione || z.ostatnio_uruchomione < z.termin),
  );
  if (!zlecenia.length) return "nic do zrobienia";
  const g = await uruchomWorkflow(f, env, env.WORKFLOW_KUPONOW_APKI, { zlecenia: zlecenia.map((z) => z.id).join(",") });
  if (g.ok) {
    await env.DB.batch(zlecenia.map((z) => env.DB.prepare("UPDATE zlecenia SET ostatnio_uruchomione = ? WHERE id = ?").bind(teraz.toISOString(), z.id)));
  }
  return g.ok ? `uruchomiono dla ${zlecenia.length}` : `błąd: ${g.komunikat}`;
}
