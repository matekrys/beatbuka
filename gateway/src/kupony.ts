import { BladHttp } from "./http";
import { wpisy } from "./dziennik";
import { zuzyj, zuzyjTempo } from "./limity";
import type { Env, Ktos } from "./typy";
import { czytajUstawienia } from "./ustawienia";

export const KATEGORIE = ["wynik", "gole", "rozne", "kartki", "strzaly", "faule", "spalone", "inne"] as const;
export type Kategoria = (typeof KATEGORIE)[number];
export type WynikZdarzenia = "otwarte" | "wygrane" | "przegrane" | "zwrot" | "reczne";
export type StatusKuponu = "otwarty" | "wygrany" | "przegrany" | "zwrot" | "reczne";

/** Ile po starcie meczu wolno jeszcze zapisać zdarzenie (zakład tuż przed gwizdkiem, zapis chwilę później). */
const TOLERANCJA_STARTU_MIN = 10;
const MAKS_ZDARZEN = 40;

export interface ZdarzenieWejscie {
  mecz_id: string;
  mecz: string;
  liga: string | null;
  start_utc: string;
  rynek: string;
  typ: string;
  linia: number | null;
  kategoria: Kategoria;
  kurs: number;
  pewnosc: number | null;
  betbuilder: boolean;
}

export interface KuponWejscie {
  kurs: number;
  stawka_j: number;
  podatek: 0 | 0.12;
  zagrany: boolean;
  przedzial: string | null;
  zdarzenia: ZdarzenieWejscie[];
}

function zly(pole: string, opis: string): never {
  throw new BladHttp(400, "zly_kupon", `${pole}: ${opis}`);
}

function tekst(v: unknown, pole: string, maks = 120): string {
  if (typeof v === "number") v = String(v);
  if (typeof v !== "string" || !v.trim() || v.length > maks) zly(pole, `tekst od 1 do ${maks} znaków`);
  return (v as string).trim();
}

function liczba(v: unknown, pole: string, od: number, do_: number): number {
  if (typeof v === "string" && v.trim()) v = Number(v.replace(",", "."));
  if (typeof v !== "number" || !Number.isFinite(v) || v < od || v > do_) zly(pole, `liczba od ${od} do ${do_}`);
  return v as number;
}

export function czytajPodatek(v: unknown): 0 | 0.12 {
  if (v === 0 || v === "0" || v === 0.0) return 0;
  if (v === 0.12 || v === 12 || v === "12" || v === "0.12" || v === undefined) return 0.12;
  zly("podatek", "0 albo 12 (%)");
}

export function kluczZdarzenia(z: Pick<ZdarzenieWejscie, "mecz_id" | "rynek" | "typ" | "linia">): string {
  return `${z.mecz_id}|${z.rynek}|${z.typ}|${z.linia ?? ""}`;
}

export function czytajKupon(d: Record<string, unknown>, teraz: Date): KuponWejscie {
  if (!Array.isArray(d.zdarzenia) || d.zdarzenia.length < 1 || d.zdarzenia.length > MAKS_ZDARZEN) {
    zly("zdarzenia", `lista od 1 do ${MAKS_ZDARZEN} zdarzeń`);
  }
  const zdarzenia = (d.zdarzenia as unknown[]).map((e, i): ZdarzenieWejscie => {
    if (!e || typeof e !== "object") zly(`zdarzenia[${i}]`, "obiekt");
    const o = e as Record<string, unknown>;
    const start = new Date(String(o.start_utc));
    if (Number.isNaN(start.getTime())) zly(`zdarzenia[${i}].start_utc`, "data ISO");
    if (start.getTime() < teraz.getTime() - TOLERANCJA_STARTU_MIN * 60_000) {
      throw new BladHttp(400, "mecz_rozpoczety", `Mecz ${String(o.mecz ?? "")} już się rozpoczął. Kupon można zapisać tylko przed meczem.`);
    }
    const kat = (o.kategoria ?? "inne") as Kategoria;
    if (!KATEGORIE.includes(kat)) zly(`zdarzenia[${i}].kategoria`, KATEGORIE.join(", "));
    return {
      mecz_id: tekst(o.mecz_id, `zdarzenia[${i}].mecz_id`, 40),
      mecz: tekst(o.mecz, `zdarzenia[${i}].mecz`),
      liga: o.liga == null ? null : tekst(o.liga, `zdarzenia[${i}].liga`, 40),
      start_utc: start.toISOString(),
      rynek: tekst(o.rynek, `zdarzenia[${i}].rynek`),
      typ: tekst(o.typ, `zdarzenia[${i}].typ`, 80),
      linia: o.linia == null ? null : liczba(o.linia, `zdarzenia[${i}].linia`, -1000, 1000),
      kategoria: kat,
      kurs: liczba(o.kurs, `zdarzenia[${i}].kurs`, 1.01, 1000),
      pewnosc: o.pewnosc == null ? null : liczba(o.pewnosc, `zdarzenia[${i}].pewnosc`, 0, 1),
      betbuilder: o.betbuilder === true,
    };
  });
  const klucze = new Set(zdarzenia.map(kluczZdarzenia));
  if (klucze.size !== zdarzenia.length) zly("zdarzenia", "to samo zdarzenie dwa razy");
  return {
    kurs: liczba(d.kurs, "kurs", 1.01, 1_000_000),
    stawka_j: d.stawka_j === undefined ? 1 : liczba(d.stawka_j, "stawka_j", 0.01, 1000),
    podatek: czytajPodatek(d.podatek),
    zagrany: d.zagrany === undefined ? true : d.zagrany === true,
    przedzial: d.przedzial == null ? null : tekst(d.przedzial, "przedzial", 20),
    zdarzenia,
  };
}

function zaokr(n: number, miejsca = 4): number {
  const m = 10 ** miejsca;
  return Math.round(n * m) / m;
}

export async function zapiszKupon(
  db: D1Database,
  wlasciciel: { id: number },
  k: KuponWejscie,
  teraz: Date,
  extra: { zlecenie_id?: number | null; idem?: string | null; model?: string | null; prog?: number | null; szansa?: number | null; wariant_bb?: string | null; miejsce?: number | null } = {},
): Promise<number | null> {
  const pierwszy = k.zdarzenia.map((z) => z.start_utc).sort()[0]!;
  const wyliczony = zaokr(k.zdarzenia.reduce((a, z) => a * z.kurs, 1));
  const r = await db
    .prepare(
      `INSERT INTO kupony (osoba_id, zlecenie_id, przedzial, utworzono, pierwszy_start, kurs, kurs_wyliczony, stawka_j, podatek, zagrany, idem, model, prog, szansa, wariant_bb, miejsce)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (idem) DO NOTHING RETURNING id`,
    )
    .bind(
      wlasciciel.id, extra.zlecenie_id ?? null, k.przedzial, teraz.toISOString(), pierwszy, k.kurs, wyliczony, k.stawka_j, k.podatek, k.zagrany ? 1 : 0,
      extra.idem ?? null, extra.model ?? null, extra.prog ?? null, extra.szansa ?? null, extra.wariant_bb ?? null, extra.miejsce ?? null,
    )
    .first<{ id: number }>();
  if (!r) return null; // duplikat idem
  await db.batch(
    k.zdarzenia.map((z) =>
      db
        .prepare(
          `INSERT INTO zdarzenia (kupon_id, klucz, mecz_id, mecz, liga, start_utc, rynek, typ, linia, kategoria, kurs, pewnosc, betbuilder)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(r.id, kluczZdarzenia(z), z.mecz_id, z.mecz, z.liga, z.start_utc, z.rynek, z.typ, z.linia, z.kategoria, z.kurs, z.pewnosc, z.betbuilder ? 1 : 0),
    ),
  );
  return r.id;
}

export async function zapiszKuponKodu(env: Env, ktos: Ktos, d: Record<string, unknown>, teraz: Date): Promise<number> {
  const k = czytajKupon(d, teraz);
  const u = await czytajUstawienia(env.DB);
  // Techniczna ochrona przed botami (decyzja autora z 2026-12-04: bez dziennego limitu dla ludzi).
  if (!(await zuzyjTempo(env.DB, ktos, teraz))) {
    throw new BladHttp(429, "za_szybko", "Zbyt wiele zapisów w krótkim czasie. Spróbuj ponownie za minutę.");
  }
  if (!(await zuzyj(env.DB, ktos, "kupon", u, teraz))) {
    throw new BladHttp(429, "limit_kuponow", "Osiągnięto dobowy limit zapisów kuponów. Kolejny zapis będzie dostępny jutro.", {
      limit: ktos.limit_kuponow ?? u.limit_kuponow,
    });
  }
  const id = (await zapiszKupon(env.DB, ktos, k, teraz))!;
  await env.DB.batch(wpisy(env.DB, ktos.id, "kupon", `#${id}, kurs ${k.kurs}, ${k.zdarzenia.length} zd., ${k.zagrany ? "zagrany" : "zapisany"}`, teraz));
  return id;
}

/** Poprawka kursu, stawki, podatku lub flagi „zagrałem” — tylko właściciel i tylko przed pierwszym meczem. */
export async function poprawKupon(env: Env, ktos: Ktos, id: number, d: Record<string, unknown>, teraz: Date): Promise<void> {
  const k = await env.DB.prepare("SELECT osoba_id, pierwszy_start FROM kupony WHERE id = ?").bind(id).first<{ osoba_id: number; pierwszy_start: string }>();
  if (!k || k.osoba_id !== ktos.id) throw new BladHttp(404, "nie_ma_kuponu", "Nie znaleziono kuponu.");
  if (new Date(k.pierwszy_start) <= teraz) {
    throw new BladHttp(409, "po_starcie", "Pierwszy mecz kuponu już się rozpoczął. Kuponu nie można zmienić.");
  }
  const zmiany: [string, unknown][] = [];
  if (d.kurs !== undefined) zmiany.push(["kurs", liczba(d.kurs, "kurs", 1.01, 1_000_000)]);
  if (d.stawka_j !== undefined) zmiany.push(["stawka_j", liczba(d.stawka_j, "stawka_j", 0.01, 1000)]);
  if (d.podatek !== undefined) zmiany.push(["podatek", czytajPodatek(d.podatek)]);
  if (d.zagrany !== undefined) zmiany.push(["zagrany", d.zagrany === true ? 1 : 0]);
  if (!zmiany.length) throw new BladHttp(400, "brak_zmian", "Brak zmian. Dostępne pola: kurs, stawka_j, podatek, zagrany.");
  await env.DB.prepare(`UPDATE kupony SET ${zmiany.map(([k]) => `${k} = ?`).join(", ")} WHERE id = ?`)
    .bind(...zmiany.map(([, v]) => v), id)
    .run();
  await env.DB.batch(wpisy(env.DB, ktos.id, "poprawka_kuponu", `#${id}: ${zmiany.map(([k, v]) => `${k}=${v}`).join(", ")}`, teraz));
}

// ---------- Odczyt ----------

export type TrybPodatku = "jak" | "12" | "0";
export type Filtr = "zagrane" | "zapisane" | "wszystkie";

export interface ZdarzenieWyjscie {
  id: number;
  klucz: string;
  mecz_id: string;
  mecz: string;
  liga: string | null;
  start_utc: string;
  rynek: string;
  typ: string;
  linia: number | null;
  kategoria: string;
  kurs: number;
  pewnosc: number | null;
  betbuilder: boolean;
  wynik: WynikZdarzenia;
  uwagi: string | null;
  /** Kto ostatnio rozliczył: actions (automat) albo admin; null = otwarte. */
  rozliczyl: string | null;
}

export interface KuponWyjscie {
  id: number;
  osoba_id: number;
  kto: string;
  zlecenie_id: number | null;
  przedzial: string | null;
  utworzono: string;
  pierwszy_start: string;
  kurs: number;
  kurs_wyliczony: number | null;
  kurs_efektywny: number | null;
  stawka_j: number;
  podatek: number;
  zagrany: boolean;
  status: StatusKuponu;
  rozliczono: string | null;
  edytowalny: boolean;
  /** Kombinacja kuponu apki (null w kuponach graczy i starszych kuponach apki). */
  model: string | null;
  prog: number | null;
  szansa: number | null;
  /** Kupony apki od 2026-12-11: wariant BetBuildera (dowolny / tylko / bez) i miejsce (0 najlepszy, 1–2 alternatywy). */
  wariant_bb?: string | null;
  miejsce?: number | null;
  /** Ręczne rozliczenie całego kuponu przez admina (ma pierwszeństwo) i uwagi. */
  status_reczny: "wygrany" | "przegrany" | "zwrot" | null;
  uwagi: string | null;
  zdarzenia: ZdarzenieWyjscie[];
}

export interface Zakres {
  sql: string; // warunek WHERE na tabeli kupony (alias c) i osoby (alias k)
  parametry: unknown[];
  anonimowy: boolean;
}

/** Zakres danych z parametru `zakres` z kontrolą, kto co widzi. */
export function zakres(ktos: Ktos, z: string | null, domyslny = "moje"): Zakres {
  const wartosc = z ?? domyslny;
  if (wartosc === "moje") return { sql: "c.osoba_id = ?", parametry: [ktos.id], anonimowy: false };
  if (wartosc === "apka") return { sql: "k.rola = 'apka'", parametry: [], anonimowy: false };
  if (wartosc === "wszyscy") return { sql: "k.rola IN ('gracz', 'admin')", parametry: [], anonimowy: true };
  let m = /^zlecenie:(\d+)$/.exec(wartosc);
  if (m) return { sql: "k.rola = 'apka' AND c.zlecenie_id = ?", parametry: [Number(m[1])], anonimowy: false };
  if (ktos.rola === "admin") {
    if (wartosc === "wszystkie") return { sql: "1 = 1", parametry: [], anonimowy: false };
    m = /^(?:osoba|kod):(\d+)$/.exec(wartosc);
    if (m) return { sql: "c.osoba_id = ?", parametry: [Number(m[1])], anonimowy: false };
  }
  throw new BladHttp(ktos.rola === "admin" ? 400 : 403, "zly_zakres", "Dostępne zakresy: moje, wszyscy (zbiorczo), apka, zlecenie:ID; administrator także wszystkie i osoba:ID.");
}

// ---------- Kombinacje kuponów apki (cel kursu × model × próg pewności × wariant BetBuildera × miejsce) ----------

export const MODELE = ["stat", "pokrycia"] as const;
/** Progi pewności kombinacji: do 2026-12-10 70/80/90, od 2026-12-11 co 5 (decyzja autora). */
export const PROGI = [0.7, 0.75, 0.8, 0.85, 0.9] as const;
/** Cele kursu kuponów apki od 2026-12-11 (zestawienie pokazuje je zawsze, także bez kuponów). */
export const CELE_APKI = ["~2,5", "~3,5", "~5"] as const;
/** Przedziały kuponów apki do 2026-12-10: w zestawieniu tylko, gdy mają kupony. */
export const PRZEDZIALY_APKI = ["2,5–3,5", "3,5–5", "5–10", "100+"] as const;
export const WARIANTY_BB = ["dowolny", "tylko", "bez"] as const;
export const MIEJSCA = [0, 1, 2] as const;

export interface Kombinacja {
  przedzial?: string | null;
  model?: string | null;
  prog?: number | null;
  wariant_bb?: string | null;
  miejsce?: number | null;
}

/** Filtr kombinacji z parametrów adresu: przedzial, model (stat/pokrycia), prog (0.7 albo 70), wariant (BetBuilder), miejsce (0–2). */
export function kombinacjaZ(q: URLSearchParams): Kombinacja {
  const przedzial = q.get("przedzial");
  const model = q.get("model");
  const progT = q.get("prog");
  const wariant = q.get("wariant");
  const miejsceT = q.get("miejsce");
  if (model && !MODELE.includes(model as never)) throw new BladHttp(400, "zly_model", "Model: stat albo pokrycia.");
  let prog: number | null = null;
  if (progT) {
    const n = Number(progT.replace(",", "."));
    prog = n > 1 ? n / 100 : n;
    if (!PROGI.some((p) => Math.abs(p - prog!) < 0.001)) throw new BladHttp(400, "zly_prog", "Próg pewności: 70, 75, 80, 85 albo 90.");
  }
  if (wariant && !WARIANTY_BB.includes(wariant as never)) throw new BladHttp(400, "zly_wariant", "Wariant BetBuildera: dowolny, tylko albo bez.");
  const miejsce = miejsceT ? Number(miejsceT) : null;
  if (miejsce !== null && !MIEJSCA.includes(miejsce as never)) throw new BladHttp(400, "zle_miejsce", "Miejsce: 0 (najlepszy), 1 albo 2 (alternatywy).");
  if (przedzial && przedzial.length > 20) throw new BladHttp(400, "zly_przedzial", "Nieprawidłowy przedział.");
  return { przedzial: przedzial || null, model: model || null, prog, wariant_bb: wariant || null, miejsce };
}

export function filtrSql(f: string | null, domyslny: Filtr = "zagrane"): string {
  const w = (f ?? domyslny) as Filtr;
  if (w === "zagrane") return "c.zagrany = 1";
  if (w === "zapisane") return "c.zagrany = 0";
  if (w === "wszystkie") return "1 = 1";
  throw new BladHttp(400, "zly_filtr", "Filtr: zagrane, zapisane albo wszystkie.");
}

export async function wczytajKupony(
  db: D1Database,
  z: Zakres,
  filtr: string,
  teraz: Date,
  opcje: { limit?: number; przed?: number | null; status?: string | null; kombinacja?: Kombinacja } = {},
): Promise<KuponWyjscie[]> {
  const warunki = [z.sql, filtr];
  const parametry = [...z.parametry];
  const kb = opcje.kombinacja ?? {};
  if (kb.przedzial) {
    warunki.push("c.przedzial = ?");
    parametry.push(kb.przedzial);
  }
  if (kb.model) {
    warunki.push("c.model = ?");
    parametry.push(kb.model);
  }
  if (kb.prog != null) {
    warunki.push("ABS(c.prog - ?) < 0.001");
    parametry.push(kb.prog);
  }
  if (kb.wariant_bb) {
    warunki.push("c.wariant_bb = ?");
    parametry.push(kb.wariant_bb);
  }
  if (kb.miejsce != null) {
    // kupony apki sprzed 2026-12-11 (bez miejsca) to najlepsze kupony swoich kombinacji
    warunki.push(kb.miejsce === 0 ? "COALESCE(c.miejsce, 0) = 0" : "c.miejsce = ?");
    if (kb.miejsce !== 0) parametry.push(kb.miejsce);
  }
  if (opcje.przed) {
    warunki.push("c.id < ?");
    parametry.push(opcje.przed);
  }
  if (opcje.status) {
    warunki.push("c.status = ?");
    parametry.push(opcje.status);
  }
  const limit = opcje.limit ?? 100_000;
  const wybor = `SELECT c.id FROM kupony c JOIN osoby k ON k.id = c.osoba_id WHERE ${warunki.join(" AND ")} ORDER BY c.id DESC LIMIT ?`;
  // Kupony i ich zdarzenia: dwa zapytania niezależnie od liczby kuponów (dawniej jedno na 90 kuponów, co przy ~270 kuponach
  // apki dziennie po kilku tygodniach przekraczało limit zapytań D1 na jedno wywołanie Workera w darmowym planie).
  const wyniki = await db.batch<Record<string, unknown>>([
    db
      .prepare(`SELECT c.*, k.ksywka AS kto FROM kupony c JOIN osoby k ON k.id = c.osoba_id WHERE c.id IN (${wybor}) ORDER BY c.id DESC`)
      .bind(...parametry, limit),
    db.prepare(`SELECT * FROM zdarzenia WHERE kupon_id IN (${wybor}) ORDER BY start_utc, id`).bind(...parametry, limit),
  ]);
  const kupony = wyniki[0]!.results;
  const zdarzenia = wyniki[1]!.results;
  if (!kupony.length) return [];
  const wgKuponu = new Map<number, ZdarzenieWyjscie[]>();
  for (const e of zdarzenia) {
    const lista = wgKuponu.get(e.kupon_id as number) ?? [];
    lista.push({
      id: e.id as number,
      klucz: e.klucz as string,
      mecz_id: e.mecz_id as string,
      mecz: e.mecz as string,
      liga: e.liga as string | null,
      start_utc: e.start_utc as string,
      rynek: e.rynek as string,
      typ: e.typ as string,
      linia: e.linia as number | null,
      kategoria: e.kategoria as string,
      kurs: e.kurs as number,
      pewnosc: e.pewnosc as number | null,
      betbuilder: !!e.betbuilder,
      wynik: e.wynik as WynikZdarzenia,
      uwagi: (e.uwagi as string | null) ?? null,
      rozliczyl: (e.rozliczyl as string | null) ?? null,
    });
    wgKuponu.set(e.kupon_id as number, lista);
  }
  return kupony.map((c) => ({
    id: c.id as number,
    osoba_id: c.osoba_id as number,
    kto: c.kto as string,
    zlecenie_id: (c.zlecenie_id as number | null) ?? null,
    przedzial: (c.przedzial as string | null) ?? null,
    utworzono: c.utworzono as string,
    pierwszy_start: c.pierwszy_start as string,
    kurs: c.kurs as number,
    kurs_wyliczony: (c.kurs_wyliczony as number | null) ?? null,
    kurs_efektywny: (c.kurs_efektywny as number | null) ?? null,
    stawka_j: c.stawka_j as number,
    podatek: c.podatek as number,
    zagrany: !!c.zagrany,
    status: c.status as StatusKuponu,
    rozliczono: (c.rozliczono as string | null) ?? null,
    edytowalny: new Date(c.pierwszy_start as string) > teraz,
    model: (c.model as string | null) ?? null,
    prog: (c.prog as number | null) ?? null,
    szansa: (c.szansa as number | null) ?? null,
    wariant_bb: (c.wariant_bb as string | null) ?? null,
    miejsce: (c.miejsce as number | null) ?? null,
    status_reczny: (c.status_reczny as KuponWyjscie["status_reczny"]) ?? null,
    uwagi: (c.uwagi as string | null) ?? null,
    zdarzenia: wgKuponu.get(c.id as number) ?? [],
  }));
}
