import { dzienPL } from "./czas";
import { kuponyDnia, listaZlecen, uruchomNalezneZlecenia, usunZlecenie, utworzZlecenie, zapiszKuponyApki, zapiszZuzycieApi, zmienZlecenie, zuzycieApi } from "./apka";
import { testSofascore } from "./diag";
import { BladHttp, blad, cialo, dodajNaglowki, json } from "./http";
import { czytajDziennik, sprzataj, wpisz } from "./dziennik";
import {
  akceptujProsbe,
  ktoPyta,
  listaOsob,
  listaProsb,
  logowanieGoogle,
  nowyKodOsoby,
  odrzucProsbe,
  resetDostepu,
  rowneSekrety,
  usunKod,
  usunProsbe,
  utworzOsobe,
  wyloguj,
  wymagajActions,
  wymagajAdmina,
  wymagajKodu,
  zablokuj,
  zmienOsobe,
  zmienWlasnaKsywke,
} from "./osoby";
import { stanLimitow } from "./limity";
import { CELE_APKI, filtrSql, kombinacjaZ, MODELE, PROGI, WARIANTY_BB, poprawKupon, wczytajKupony, zakres, zapiszKuponKodu, type TrybPodatku } from "./kupony";
import { czytajZestawy, laczneKursy } from "./laczne";
import { odswiez, stan } from "./odswiez";
import { czytajWyniki, doRozliczenia, dziennikRozliczen, GODZ_DO_RECZNEGO, kolejkaReczna, przeliczKupony, rozliczKupon, zapiszWyniki } from "./rozliczanie";
import { bilansKuponu, kombinacjeApki, policzStatystyki, type BrakApki } from "./statystyki";
import type { Env } from "./typy";
import { czytajUstawienia, DOMYSLNE, zapiszUstawienia } from "./ustawienia";

export const WERSJA = "1.4.0";

export interface Zaleznosci {
  teraz: () => Date;
  fetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  /** Pamięć podręczna na czas życia izolatu Workera. */
  pamiec: Map<string, unknown>;
}

type Kontekst = { req: Request; env: Env; z: Zaleznosci; url: URL; p: string[] };
type Obsluga = (k: Kontekst) => Promise<Response>;

const trasy: [string, RegExp, Obsluga][] = [];
function trasa(metoda: string, wzor: string, f: Obsluga) {
  trasy.push([metoda, new RegExp(`^${wzor.replace(/:(\w+)/g, "([^/]+)")}/?$`), f]);
}

function idZ(s: string | undefined): number {
  const n = Number(s);
  if (!Number.isInteger(n) || n < 1) throw new BladHttp(400, "zle_id", "Nieprawidłowy identyfikator.");
  return n;
}

function tryb(v: string | null): TrybPodatku {
  const t = v ?? "jak";
  if (t === "jak" || t === "12" || t === "0") return t;
  throw new BladHttp(400, "zly_podatek", "Podatek: jak, 12 albo 0.");
}

// ---------- Publiczne, logowanie i zalogowani ----------

trasa("GET", "/zdrowie", async () => json({ ok: true, wersja: WERSJA }));

async function ja({ req, env, z }: Kontekst): Promise<Response> {
  const teraz = z.teraz();
  const k = await wymagajKodu(env, req, teraz);
  return json({ ok: true, osoba: k, nazwa: k.nazwa, rola: k.rola, limity: await stanLimitow(env.DB, k, await czytajUstawienia(env.DB), teraz) });
}
trasa("GET", "/auth/ja", ja);
trasa("PUT", "/auth/ja", async ({ req, env, z }) => {
  const teraz = z.teraz();
  const k = await wymagajKodu(env, req, teraz);
  const ksywka = await zmienWlasnaKsywke(env, k, await cialo(req), teraz);
  const osoba = { ...k, nazwa: ksywka };
  return json({ ok: true, osoba, nazwa: ksywka, rola: k.rola, limity: await stanLimitow(env.DB, osoba, await czytajUstawienia(env.DB), teraz) });
});
trasa("POST", "/kod/sprawdz", async (k) => {
  const r = await ja(k);
  const kto = await ktoPyta(k.env, k.req, k.z.teraz());
  await wpisz(k.env.DB, kto!.id, "logowanie", "kod", k.z.teraz());
  return r;
});

trasa("POST", "/auth/google", async ({ req, env, z }) => {
  const teraz = z.teraz();
  const d = await cialo<{ credential?: unknown }>(req);
  const w = await logowanieGoogle(env, req, d.credential, z.fetch, z.pamiec, teraz);
  return json({ ok: true, token: w.token, wygasa: w.wygasa, osoba: w.osoba, limity: await stanLimitow(env.DB, w.osoba, await czytajUstawienia(env.DB), teraz) });
});

trasa("POST", "/auth/wyloguj", async ({ req, env, z }) => {
  const teraz = z.teraz();
  const k = await wymagajKodu(env, req, teraz);
  return json({ ok: true, sesja_usunieta: await wyloguj(env, req, k, teraz) });
});

trasa("GET", "/stan", async ({ req, env, z }) => {
  const k = await ktoPyta(env, req, z.teraz());
  return json(await stan(env, z, k));
});

// Bez logowania: kupony na stronie też go nie wymagają. Limity i pamięć podręczna w laczne.ts.
trasa("POST", "/kursy/laczne", async ({ req, env, z }) => {
  const zestawy = czytajZestawy(await cialo(req));
  return json({ kursy: await laczneKursy(env, z, zestawy, req.headers.get("CF-Connecting-IP") ?? "nieznane", z.teraz()) });
});

trasa("POST", "/odswiez", async ({ req, env, z }) => {
  const k = await wymagajKodu(env, req, z.teraz());
  // Decyzja autora z 2026-12-04: przebieg danych uruchamia tylko administrator.
  if (k.rola !== "admin") throw new BladHttp(403, "odswiezanie_tylko_admin", "Odświeżanie danych jest dostępne wyłącznie dla administratora. Dane aktualizują się automatycznie.");
  return json(await odswiez(env, z, k));
});

trasa("POST", "/kupony", async ({ req, env, z }) => {
  const teraz = z.teraz();
  const k = await wymagajKodu(env, req, teraz);
  const id = await zapiszKuponKodu(env, k, await cialo(req), teraz);
  const [kupon] = await wczytajKupony(env.DB, { sql: "c.id = ?", parametry: [id], anonimowy: false }, "1 = 1", teraz);
  return json({ ok: true, kupon, limity: await stanLimitow(env.DB, k, await czytajUstawienia(env.DB), teraz) }, 201);
});

trasa("PATCH", "/kupony/:id", async ({ req, env, z, p }) => {
  const teraz = z.teraz();
  const k = await wymagajKodu(env, req, teraz);
  const id = idZ(p[0]);
  await poprawKupon(env, k, id, await cialo(req), teraz);
  const [kupon] = await wczytajKupony(env.DB, { sql: "c.id = ?", parametry: [id], anonimowy: false }, "1 = 1", teraz);
  return json({ ok: true, kupon });
});

trasa("GET", "/kupony", async ({ req, env, z, url }) => {
  const teraz = z.teraz();
  const k = await wymagajKodu(env, req, teraz);
  const zak = zakres(k, url.searchParams.get("zakres"));
  if (zak.anonimowy) throw new BladHttp(403, "tylko_zbiorczo", "Kupony innych użytkowników są dostępne wyłącznie w statystykach zbiorczych.");
  const t = tryb(url.searchParams.get("podatek"));
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit") ?? 50) || 50, 1), 200);
  const przed = url.searchParams.get("przed") ? idZ(url.searchParams.get("przed")!) : null;
  const filtr = filtrSql(url.searchParams.get("filtr"), "wszystkie");
  const kupony = await wczytajKupony(env.DB, zak, filtr, teraz, { limit: limit + 1, przed, status: url.searchParams.get("status"), kombinacja: kombinacjaZ(url.searchParams) });
  const strona = kupony.slice(0, limit).map((c) => ({ ...c, edytowalny: c.edytowalny && c.osoba_id === k.id, bilans: bilansKuponu(c, t) }));
  return json({ kupony: strona, podatek: t, dalej: kupony.length > limit ? strona[strona.length - 1]!.id : null });
});

trasa("GET", "/statystyki", async ({ req, env, z, url }) => {
  const teraz = z.teraz();
  const k = await wymagajKodu(env, req, teraz);
  const zakresTekst = url.searchParams.get("zakres") ?? "moje";
  const zak = zakres(k, zakresTekst);
  const domyslnyFiltr = zakresTekst === "apka" || zakresTekst.startsWith("zlecenie:") ? "wszystkie" : "zagrane";
  const kb = kombinacjaZ(url.searchParams);
  const kupony = await wczytajKupony(env.DB, zak, filtrSql(url.searchParams.get("filtr"), domyslnyFiltr), teraz, { kombinacja: kb });
  const s = policzStatystyki(kupony, tryb(url.searchParams.get("podatek")));
  const braki = zakresTekst === "apka" ? (await brakiApki(env.DB, kb)).length : undefined;
  return json({
    zakres: zakresTekst,
    filtr: url.searchParams.get("filtr") ?? domyslnyFiltr,
    ...s,
    ...(zak.anonimowy ? { osoby: new Set(kupony.map((c) => c.osoba_id)).size } : {}),
    ...(braki !== undefined ? { braki } : {}),
  });
});

async function brakiApki(db: D1Database, kb: ReturnType<typeof kombinacjaZ>): Promise<BrakApki[]> {
  const w = ["1 = 1"];
  const p: unknown[] = [];
  if (kb.przedzial) (w.push("przedzial = ?"), p.push(kb.przedzial));
  if (kb.model) (w.push("model = ?"), p.push(kb.model));
  if (kb.prog != null) (w.push("ABS(prog - ?) < 0.001"), p.push(kb.prog));
  if (kb.wariant_bb) (w.push("wariant_bb = ?"), p.push(kb.wariant_bb));
  // „brak kuponu” dotyczy całej kombinacji, czyli miejsca najlepszego kuponu
  if (kb.miejsce != null && kb.miejsce !== 0) w.push("0 = 1");
  const { results } = await db.prepare(`SELECT przedzial, model, prog, wariant_bb FROM apka_braki WHERE ${w.join(" AND ")}`).bind(...p).all<BrakApki>();
  return results;
}

/**
 * Zestawienie kombinacji kuponów apki: 90 kombinacji od 2026-12-11 (cel ~2,5/~3,5/~5 × model × próg 70–90% × wariant
 * BetBuildera), plus kombinacje sprzed tej daty, jeśli mają kupony. `?miejsce=0|1|2` zawęża do najlepszego kuponu
 * albo alternatywy; bez niego miejsca się sumują. Kupony apki widzi każdy zalogowany.
 */
trasa("GET", "/statystyki/kombinacje", async ({ req, env, z, url }) => {
  const teraz = z.teraz();
  const k = await wymagajKodu(env, req, teraz);
  const kb = kombinacjaZ(url.searchParams);
  const miejsce = { miejsce: kb.miejsce ?? null };
  const kupony = await wczytajKupony(env.DB, zakres(k, "apka"), "1 = 1", teraz, { kombinacja: miejsce });
  const t = tryb(url.searchParams.get("podatek"));
  return json({ podatek: t, ...kombinacjeApki(kupony, await brakiApki(env.DB, miejsce), t, { przedzialy: CELE_APKI, modele: MODELE, progi: PROGI, warianty: WARIANTY_BB }) });
});

// ---------- GitHub Actions (sekret X-Actions-Sekret) ----------

trasa("GET", "/actions/do-rozliczenia", async ({ req, env, z }) => {
  await wymagajActions(env, req, z.teraz());
  return json({ zdarzenia: await doRozliczenia(env.DB, z.teraz()) });
});

trasa("POST", "/actions/wyniki", async ({ req, env, z }) => {
  const teraz = z.teraz();
  await wymagajActions(env, req, teraz);
  return json({ ok: true, ...(await zapiszWyniki(env.DB, czytajWyniki(await cialo(req)), "actions", teraz)) });
});

trasa("GET", "/actions/zlecenia", async ({ req, env, z }) => {
  await wymagajActions(env, req, z.teraz());
  return json({ zlecenia: await listaZlecen(env.DB, z.teraz(), true) });
});

trasa("POST", "/actions/kupony-apki", async ({ req, env, z }) => {
  const teraz = z.teraz();
  await wymagajActions(env, req, teraz);
  return json({ ok: true, ...(await zapiszKuponyApki(env.DB, await cialo(req), teraz)) }, 201);
});

trasa("GET", "/actions/kupony-dnia", async ({ req, env, z, url }) => {
  await wymagajActions(env, req, z.teraz());
  const dzien = url.searchParams.get("dzien") ?? dzienPL(z.teraz());
  return json({ dzien, idem: await kuponyDnia(env.DB, dzien) });
});

trasa("POST", "/actions/zuzycie-api", async ({ req, env, z }) => {
  const teraz = z.teraz();
  await wymagajActions(env, req, teraz);
  return json({ ok: true, zapisane: await zapiszZuzycieApi(env.DB, await cialo(req), teraz) });
});

// ---------- Admin ----------

trasa("GET", "/admin/przeglad", async ({ req, env, z }) => {
  const teraz = z.teraz();
  await wymagajAdmina(env, req, teraz);
  const db = env.DB;
  const [osoby, kupony, reczne, odsw, blad_, api, prosby] = await db.batch([
    db.prepare("SELECT SUM(aktywny = 1) AS aktywne, COUNT(*) AS wszystkie, SUM(email IS NOT NULL) AS z_google, SUM(kod_hash IS NOT NULL) AS z_kodem FROM osoby WHERE znacznik IS NULL"),
    db.prepare("SELECT COUNT(*) AS wszystkie, SUM(status = 'otwarty') AS otwarte, SUM(utworzono >= ?) AS ostatnie_24h FROM kupony").bind(new Date(teraz.getTime() - 86_400_000).toISOString()),
    db
      .prepare("SELECT COUNT(DISTINCT klucz) AS zdarzenia, COUNT(DISTINCT kupon_id) AS kupony FROM zdarzenia WHERE wynik = 'reczne' OR (wynik = 'otwarte' AND start_utc <= ?)")
      .bind(new Date(teraz.getTime() - GODZ_DO_RECZNEGO * 3_600_000).toISOString()),
    db.prepare("SELECT o.czas, o.wynik, o.szczegol, k.ksywka FROM odswiezenia o JOIN osoby k ON k.id = o.osoba_id ORDER BY o.czas DESC LIMIT 10"),
    db.prepare("SELECT czas, szczegol FROM odswiezenia WHERE wynik = 'blad' ORDER BY czas DESC LIMIT 1"),
    db.prepare("SELECT zrodlo, dzien, zapytania, limit_dzienny, miesiac, limit_miesieczny FROM api_zuzycie WHERE dzien = ?").bind(dzienPL(teraz)),
    db.prepare("SELECT COUNT(*) AS czeka FROM prosby WHERE status = 'czeka'"),
  ]);
  return json({
    wersja: WERSJA,
    sekrety: {
      kod_admina: !!env.ADMIN_KOD,
      email_admina: !!env.ADMIN_EMAIL,
      token_github: !!env.GH_TOKEN,
      sekret_actions: !!env.ACTIONS_SEKRET,
      google_client_id: !!env.GOOGLE_CLIENT_ID,
    },
    konfiguracja: { repo: env.GH_REPO, workflow_danych: env.WORKFLOW_DANYCH, workflow_kuponow_apki: env.WORKFLOW_KUPONOW_APKI || null, dane_url: env.DANE_URL },
    osoby: osoby!.results[0],
    prosby_czekajace: (prosby!.results[0] as { czeka: number }).czeka,
    kupony: kupony!.results[0],
    reczne_zalegle: reczne!.results[0],
    ostatnie_odswiezenia: odsw!.results,
    ostatni_blad_github: blad_!.results[0] ?? null,
    zuzycie_api_dzis: api!.results,
  });
});

trasa("GET", "/admin/osoby", async ({ req, env, z }) => {
  await wymagajAdmina(env, req, z.teraz());
  return json({ osoby: await listaOsob(env) });
});

trasa("POST", "/admin/osoby", async ({ req, env, z }) => {
  const teraz = z.teraz();
  const a = await wymagajAdmina(env, req, teraz);
  const o = await utworzOsobe(env, a, await cialo(req), teraz);
  return json({ ...o, ...(o.kod ? { uwaga: "Kod jest widoczny tylko teraz. Później dostępna jest wyłącznie jego końcówka." } : {}) }, 201);
});

trasa("GET", "/admin/osoby/:id", async ({ req, env, z, p, url }) => {
  const teraz = z.teraz();
  await wymagajAdmina(env, req, teraz);
  const id = idZ(p[0]);
  const osoba = (await listaOsob(env)).find((o) => o.id === id);
  if (!osoba) throw new BladHttp(404, "nie_ma_osoby", "Nie znaleziono osoby.");
  const ktos = { id, nazwa: osoba.ksywka, rola: osoba.rola as "gracz", limit_odswiezen: osoba.limit_odswiezen as number | null, limit_kuponow: osoba.limit_kuponow as number | null };
  const kupony = await wczytajKupony(env.DB, { sql: "c.osoba_id = ?", parametry: [id], anonimowy: false }, filtrSql(url.searchParams.get("filtr"), "zagrane"), teraz);
  return json({
    osoba,
    limity: await stanLimitow(env.DB, ktos, await czytajUstawienia(env.DB), teraz),
    statystyki: policzStatystyki(kupony, tryb(url.searchParams.get("podatek"))),
    dziennik: (await czytajDziennik(env.DB, { osoba: id, limit: 50 })).wpisy,
  });
});

trasa("PUT", "/admin/osoby/:id", async ({ req, env, z, p }) => {
  const teraz = z.teraz();
  const a = await wymagajAdmina(env, req, teraz);
  await zmienOsobe(env, a, idZ(p[0]), await cialo(req), teraz);
  return json({ ok: true });
});

trasa("POST", "/admin/osoby/:id/zablokuj", async ({ req, env, z, p }) => {
  const teraz = z.teraz();
  const a = await wymagajAdmina(env, req, teraz);
  await zablokuj(env, a, idZ(p[0]), true, teraz);
  return json({ ok: true });
});

trasa("POST", "/admin/osoby/:id/odblokuj", async ({ req, env, z, p }) => {
  const teraz = z.teraz();
  const a = await wymagajAdmina(env, req, teraz);
  await zablokuj(env, a, idZ(p[0]), false, teraz);
  return json({ ok: true });
});

trasa("POST", "/admin/osoby/:id/reset", async ({ req, env, z, p }) => {
  const teraz = z.teraz();
  const a = await wymagajAdmina(env, req, teraz);
  return json({ ok: true, ...(await resetDostepu(env, a, idZ(p[0]), teraz)) });
});

trasa("POST", "/admin/osoby/:id/kod", async ({ req, env, z, p }) => {
  const teraz = z.teraz();
  const a = await wymagajAdmina(env, req, teraz);
  return json({ ok: true, kod: await nowyKodOsoby(env, a, idZ(p[0]), teraz), uwaga: "Poprzedni kod przestał działać. Historia kuponów została zachowana." });
});

trasa("DELETE", "/admin/osoby/:id/kod", async ({ req, env, z, p }) => {
  const teraz = z.teraz();
  const a = await wymagajAdmina(env, req, teraz);
  await usunKod(env, a, idZ(p[0]), teraz);
  return json({ ok: true });
});

trasa("GET", "/admin/prosby", async ({ req, env, z }) => {
  await wymagajAdmina(env, req, z.teraz());
  return json({ prosby: await listaProsb(env) });
});

trasa("POST", "/admin/prosby/:id/akceptuj", async ({ req, env, z, p }) => {
  const teraz = z.teraz();
  const a = await wymagajAdmina(env, req, teraz);
  return json(await akceptujProsbe(env, a, idZ(p[0]), await cialo(req), teraz), 201);
});

trasa("POST", "/admin/prosby/:id/odrzuc", async ({ req, env, z, p }) => {
  const teraz = z.teraz();
  const a = await wymagajAdmina(env, req, teraz);
  await odrzucProsbe(env, a, idZ(p[0]), teraz);
  return json({ ok: true });
});

trasa("DELETE", "/admin/prosby/:id", async ({ req, env, z, p }) => {
  await wymagajAdmina(env, req, z.teraz());
  await usunProsbe(env, idZ(p[0]));
  return json({ ok: true });
});

trasa("GET", "/admin/dziennik", async ({ req, env, z, url }) => {
  await wymagajAdmina(env, req, z.teraz());
  const q = url.searchParams;
  return json(
    await czytajDziennik(env.DB, {
      osoba: q.get("osoba") ? idZ(q.get("osoba")!) : null,
      akcja: q.get("akcja"),
      limit: Number(q.get("limit") ?? 100) || 100,
      przed: q.get("przed") ? idZ(q.get("przed")!) : null,
    }),
  );
});

trasa("GET", "/admin/ustawienia", async ({ req, env, z }) => {
  await wymagajAdmina(env, req, z.teraz());
  return json({ ustawienia: await czytajUstawienia(env.DB), domyslne: DOMYSLNE });
});

trasa("PUT", "/admin/ustawienia", async ({ req, env, z }) => {
  await wymagajAdmina(env, req, z.teraz());
  return json({ ustawienia: await zapiszUstawienia(env.DB, await cialo(req)) });
});

trasa("GET", "/admin/reczne", async ({ req, env, z }) => {
  await wymagajAdmina(env, req, z.teraz());
  return json({ zdarzenia: await kolejkaReczna(env.DB, z.teraz()) });
});

trasa("POST", "/admin/reczne", async ({ req, env, z }) => {
  const teraz = z.teraz();
  const a = await wymagajAdmina(env, req, teraz);
  const wpisy = czytajWyniki(await cialo(req), true);
  const w = await zapiszWyniki(env.DB, wpisy, "admin", teraz, a.id);
  await wpisz(env.DB, a.id, "admin", `ręczne rozliczenie: ${wpisy.length} ${wpisy.length === 1 ? "zdarzenie" : "zdarzeń"}`, teraz);
  return json({ ok: true, ...w });
});

trasa("POST", "/admin/kupony/:id/rozlicz", async ({ req, env, z, p }) => {
  const teraz = z.teraz();
  const a = await wymagajAdmina(env, req, teraz);
  const id = idZ(p[0]);
  const w = await rozliczKupon(env.DB, id, await cialo(req), a.id, teraz);
  await wpisz(env.DB, a.id, "admin", `ręczne rozliczenie kuponu #${id}`, teraz);
  const [kupon] = await wczytajKupony(env.DB, { sql: "c.id = ?", parametry: [id], anonimowy: false }, "1 = 1", teraz);
  return json({ ok: true, ...w, kupon });
});

trasa("GET", "/admin/rozliczenia", async ({ req, env, z, url }) => {
  await wymagajAdmina(env, req, z.teraz());
  const przed = url.searchParams.get("przed");
  return json(await dziennikRozliczen(env.DB, Number(url.searchParams.get("limit") ?? 100) || 100, przed ? idZ(przed) : null));
});

trasa("DELETE", "/admin/kupony/:id", async ({ req, env, z, p }) => {
  await wymagajAdmina(env, req, z.teraz());
  const id = idZ(p[0]);
  const r = await env.DB.batch([env.DB.prepare("DELETE FROM zdarzenia WHERE kupon_id = ?").bind(id), env.DB.prepare("DELETE FROM kupony WHERE id = ?").bind(id)]);
  if (!r[1]!.meta.changes) throw new BladHttp(404, "nie_ma_kuponu", "Nie znaleziono kuponu.");
  return json({ ok: true });
});

trasa("POST", "/admin/kupony/:id/przelicz", async ({ req, env, z, p }) => {
  const teraz = z.teraz();
  await wymagajAdmina(env, req, teraz);
  await przeliczKupony(env.DB, [idZ(p[0])], teraz);
  return json({ ok: true });
});

trasa("GET", "/admin/zlecenia", async ({ req, env, z }) => {
  await wymagajAdmina(env, req, z.teraz());
  return json({ zlecenia: await listaZlecen(env.DB, z.teraz()) });
});

trasa("POST", "/admin/zlecenia", async ({ req, env, z }) => {
  const teraz = z.teraz();
  await wymagajAdmina(env, req, teraz);
  const id = await utworzZlecenie(env.DB, await cialo(req), teraz);
  return json({ ok: true, id }, 201);
});

trasa("PUT", "/admin/zlecenia/:id", async ({ req, env, z, p }) => {
  const teraz = z.teraz();
  await wymagajAdmina(env, req, teraz);
  await zmienZlecenie(env.DB, idZ(p[0]), await cialo(req), teraz);
  return json({ ok: true });
});

trasa("DELETE", "/admin/zlecenia/:id", async ({ req, env, z, p }) => {
  const teraz = z.teraz();
  await wymagajAdmina(env, req, teraz);
  return json({ ok: true, wynik: await usunZlecenie(env.DB, idZ(p[0]), teraz) });
});

trasa("GET", "/admin/zuzycie-api", async ({ req, env, z, url }) => {
  await wymagajAdmina(env, req, z.teraz());
  return json(await zuzycieApi(env.DB, Number(url.searchParams.get("dni") ?? 14) || 14, z.teraz()));
});

trasa("GET", "/admin/odswiezenia", async ({ req, env, z }) => {
  await wymagajAdmina(env, req, z.teraz());
  const { results } = await env.DB.prepare(
    "SELECT o.id, o.czas, o.wynik, o.szczegol, k.ksywka FROM odswiezenia o JOIN osoby k ON k.id = o.osoba_id ORDER BY o.czas DESC LIMIT 100",
  ).all();
  return json({ odswiezenia: results });
});

trasa("GET", "/admin/test/sofascore", async ({ req, env, z }) => {
  const diag = req.headers.get("X-Diag-Token");
  if (!(env.DIAG_TOKEN && diag && (await rowneSekrety(diag, env.DIAG_TOKEN)))) await wymagajAdmina(env, req, z.teraz());
  return json(await testSofascore(z.fetch, z.teraz()));
});

// ---------- Obsługa ----------

export async function obsluz(req: Request, env: Env, z: Zaleznosci): Promise<Response> {
  const origin = req.headers.get("Origin");
  let res: Response;
  try {
    if (req.method === "OPTIONS") {
      res = new Response(null, { status: 204 });
    } else {
      const url = new URL(req.url);
      let znaleziona: { f: Obsluga; p: string[] } | null = null;
      let zlaMetoda = false;
      for (const [m, wzor, f] of trasy) {
        const dop = wzor.exec(url.pathname);
        if (!dop) continue;
        if (m !== req.method) {
          zlaMetoda = true;
          continue;
        }
        znaleziona = { f, p: dop.slice(1).map(decodeURIComponent) };
        break;
      }
      if (znaleziona) res = await znaleziona.f({ req, env, z, url, p: znaleziona.p });
      else if (zlaMetoda) res = blad(405, "zla_metoda", "Metoda niedozwolona dla tego adresu.");
      else res = blad(404, "nie_znaleziono", "Nie znaleziono zasobu.");
    }
  } catch (e) {
    if (e instanceof BladHttp) res = blad(e.status, e.kod, e.message, e.dodatki);
    else {
      console.error("Błąd bramki:", e instanceof Error ? e.message : "nieznany");
      res = blad(500, "blad_bramki", "Wystąpił błąd serwera. Spróbuj ponownie za chwilę.");
    }
  }
  return dodajNaglowki(res, origin, env.DOZWOLONE_ORIGINY);
}

export { sprzataj, uruchomNalezneZlecenia };
