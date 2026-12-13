// Prawdziwy łączny kurs zestawu zdarzeń z jednego meczu (BetBuilder): POST /kursy/laczne.
// Przeglądarka pyta bramkę, a nie bukmachera, więc w ruchu strony nie ma jego adresu (decyzja autora 2026-12-12).
// Identyfikatory zdarzeń: data/wyjscie/laczone/<mecz>.json z gałęzi `dane` (zapisuje je przebieg „Pobierz dane”).
// Opis zapytania i przykłady: docs/swieze-kursy.md.
import { BladHttp } from "./http";
import type { Env } from "./typy";

type Fetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
export type StanZestawu = "dostepny" | "niedostepny" | "nieznany";
export interface Zestaw {
  mecz: string;
  zdarzenia: string[];
}
export interface KursZestawu extends Zestaw {
  stan: StanZestawu;
  /** Łączny kurs; null, gdy zestawu nie da się połączyć albo sprawdzenie się nie udało. */
  kurs: number | null;
}

const ADRES = "https://production-superbet-bmb.freetls.fastly.net/betbuilder/v2/getSgaOddPrice";

export const MAKS_ZESTAWOW = 15;
export const MAKS_ZDARZEN = 20;
/** Kursy przed meczem zmieniają się co kilka–kilkanaście minut. */
export const WAZNOSC_MIN = 10;
/** Zapytań do bukmachera na minutę łącznie (średnio 1 na sekundę) i z jednego adresu IP. */
export const TEMPO_NA_MINUTE = 60;
export const TEMPO_IP_NA_MINUTE = 40;
const CZAS_ZAPYTANIA_MS = 4000;
/** Po tylu błędach z rzędu bramka nie pyta przez minutę (bukmacher nie działa albo odmawia). */
const BLEDOW_DO_PRZERWY = 2;

const ZDARZENIE = /^\d{1,9}\|[^|&#]{1,12}\|(-?\d{1,4}(\.\d{1,2})?)?$/;

export function czytajZestawy(d: Record<string, unknown>): Zestaw[] {
  const zle = () => new BladHttp(400, "zle_zestawy", `Podaj od 1 do ${MAKS_ZESTAWOW} zestawów po 2–${MAKS_ZDARZEN} różnych zdarzeń z jednego meczu.`);
  if (!Array.isArray(d.grupy) || !d.grupy.length || d.grupy.length > MAKS_ZESTAWOW) throw zle();
  return d.grupy.map((g: unknown) => {
    const { mecz, zdarzenia } = (g ?? {}) as Record<string, unknown>;
    if (typeof mecz !== "string" || !/^\d{1,12}$/.test(mecz) || !Array.isArray(zdarzenia)) throw zle();
    if (zdarzenia.length < 2 || zdarzenia.length > MAKS_ZDARZEN || new Set(zdarzenia).size !== zdarzenia.length) throw zle();
    if (!zdarzenia.every((x) => typeof x === "string" && ZDARZENIE.test(x))) throw zle();
    return { mecz, zdarzenia: zdarzenia as string[] };
  });
}

/** Jak kluczGrupy w kupony/kupony.ts: kolejność zdarzeń nie ma znaczenia. */
const klucz = (z: Zestaw) => `${z.mecz}#${[...z.zdarzenia].sort().join("&")}`;

/** Identyfikatory zdarzeń meczu; null = nie wiadomo (brak pliku, błąd sieci). Pamięć 5 min, jak po stronie GitHuba. */
async function identyfikatory(f: Fetch, baza: string | undefined, pamiec: Map<string, unknown>, mecz: string, teraz: Date): Promise<Record<string, string> | null> {
  if (!baza) return null;
  const k = `laczone:${mecz}`;
  const wpis = pamiec.get(k) as { do: number; dane: Record<string, string> | null } | undefined;
  if (wpis && wpis.do > teraz.getTime()) return wpis.dane;
  let dane: Record<string, string> | null = null;
  try {
    const r = await f(`${baza}${mecz}.json`, { signal: AbortSignal.timeout(CZAS_ZAPYTANIA_MS) });
    const j = r.ok ? ((await r.json()) as { zdarzenia?: unknown }) : null;
    if (j?.zdarzenia && typeof j.zdarzenia === "object") dane = j.zdarzenia as Record<string, string>;
  } catch {
    /* brak sieci albo zły plik: nie wiadomo */
  }
  pamiec.set(k, { do: teraz.getTime() + (dane ? 300_000 : 60_000), dane });
  return dane;
}

/** Jedno zapytanie o zestaw. `price` liczy się tylko przy ACTIVE: zablokowany zestaw ma w nim 1 albo przypadkową liczbę. */
async function zapytaj(f: Fetch, mecz: string, id: string[]): Promise<Pick<KursZestawu, "stan" | "kurs">> {
  const nieznany = { stan: "nieznany", kurs: null } as const;
  try {
    const q = new URLSearchParams({ match_id: mecz, selected_odds_uuids: id.join(","), lang: "pl-PL", target: "SB_PL" });
    const r = await f(`${ADRES}?${q}`, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(CZAS_ZAPYTANIA_MS) });
    const j = (await r.json()) as { status?: unknown; price?: unknown; errorCode?: unknown };
    if (r.ok && j.status === "ACTIVE" && typeof j.price === "number" && j.price > 1) return { stan: "dostepny", kurs: j.price };
    if (r.ok && j.status === "BLOCKED") return { stan: "niedostepny", kurs: null };
    // zdarzenie zniknęło z listy BetBuildera po pobraniu danych
    if (r.status === 404 && j.errorCode === "ODD_NOT_FOUND") return { stan: "niedostepny", kurs: null };
    return nieznany;
  } catch {
    return nieznany;
  }
}

async function wolnoPytac(db: D1Database, teraz: Date): Promise<boolean> {
  const r = await db
    .prepare("INSERT INTO laczne_tempo (minuta, ile) VALUES (?, 1) ON CONFLICT (minuta) DO UPDATE SET ile = ile + 1 WHERE ile < ?")
    .bind(teraz.toISOString().slice(0, 16), TEMPO_NA_MINUTE)
    .run();
  return r.meta.changes > 0;
}

/** Tempo z jednego adresu: tylko w pamięci izolatu, adres IP nie trafia do bazy. */
function wolnoIp(pamiec: Map<string, unknown>, ip: string, teraz: Date): boolean {
  const minuta = teraz.toISOString().slice(0, 16);
  let t = pamiec.get("laczne:ip") as { minuta: string; ile: Map<string, number> } | undefined;
  if (t?.minuta !== minuta) pamiec.set("laczne:ip", (t = { minuta, ile: new Map() }));
  const n = (t!.ile.get(ip) ?? 0) + 1;
  t!.ile.set(ip, n);
  return n <= TEMPO_IP_NA_MINUTE;
}

/**
 * Stan każdego zestawu, w kolejności zapytania. Po wyczerpaniu limitu albo przy awarii zestaw jest „nieznany”
 * (strona pokazuje wtedy kurs orientacyjny), więc endpoint nie kończy się błędem z powodu bukmachera.
 */
export async function laczneKursy(env: Env, z: { fetch: Fetch; pamiec: Map<string, unknown> }, zestawy: Zestaw[], ip: string, teraz: Date): Promise<KursZestawu[]> {
  const klucze = zestawy.map(klucz);
  const { results } = await env.DB.prepare(`SELECT klucz, stan, kurs FROM laczne_kursy WHERE czas > ? AND klucz IN (${klucze.map(() => "?").join(",")})`)
    .bind(new Date(teraz.getTime() - WAZNOSC_MIN * 60_000).toISOString(), ...klucze)
    .all<{ klucz: string; stan: StanZestawu; kurs: number | null }>();
  const znane = new Map<string, Pick<KursZestawu, "stan" | "kurs">>(results.map((r) => [r.klucz, { stan: r.stan, kurs: r.kurs }]));
  const nowe: string[] = [];
  let bledy = 0;
  for (const [i, zestaw] of zestawy.entries()) {
    const k = klucze[i]!;
    if (znane.has(k)) continue;
    const przerwa = (z.pamiec.get("laczne:przerwa") as number | undefined) ?? 0;
    if (przerwa > teraz.getTime()) break;
    const id = await identyfikatory(z.fetch, env.LACZONE_URL, z.pamiec, zestaw.mecz, teraz);
    if (!id) continue;
    const uuidy = zestaw.zdarzenia.map((x) => (Object.hasOwn(id, x) ? id[x]! : null));
    if (uuidy.some((u) => !u)) {
      znane.set(k, { stan: "niedostepny", kurs: null }); // zdarzenia nie ma na liście BetBuildera meczu
      continue;
    }
    if (!wolnoIp(z.pamiec, ip, teraz) || !(await wolnoPytac(env.DB, teraz))) break;
    const w = await zapytaj(z.fetch, zestaw.mecz, uuidy as string[]);
    if (w.stan === "nieznany") {
      if (++bledy >= BLEDOW_DO_PRZERWY) z.pamiec.set("laczne:przerwa", teraz.getTime() + 60_000);
      continue;
    }
    bledy = 0;
    znane.set(k, w);
    nowe.push(k);
  }
  if (nowe.length) {
    const s = env.DB.prepare("INSERT INTO laczne_kursy (klucz, stan, kurs, czas) VALUES (?, ?, ?, ?) ON CONFLICT (klucz) DO UPDATE SET stan = excluded.stan, kurs = excluded.kurs, czas = excluded.czas");
    await env.DB.batch(nowe.map((k) => s.bind(k, znane.get(k)!.stan, znane.get(k)!.kurs, teraz.toISOString())));
  }
  return zestawy.map((zestaw, i) => ({ ...zestaw, ...(znane.get(klucze[i]!) ?? { stan: "nieznany" as const, kurs: null }) }));
}
