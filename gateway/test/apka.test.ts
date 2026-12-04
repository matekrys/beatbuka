import { describe, expect, it } from "vitest";
import { terminZlecenia, type DefinicjaZlecenia } from "../src/apka";
import { chwilaPL } from "../src/czas";
import { obsluz, uruchomNalezneZlecenia } from "../src/app";
import { env } from "cloudflare:test";
import { ACTIONS, ADMIN, nowyKod, wywolaj, zaleznosci } from "./pomoc";

const akcje = { "X-Actions-Sekret": ACTIONS };
const weekend = {
  nazwa: "Weekend 5–10",
  kurs_od: 5,
  kurs_do: 10,
  okno: { od: { dzien: "pt", godz: "18:00" }, do: { dzien: "nd", godz: "23:59" } },
  ligi: ["polska-1", "anglia-1"],
  rynki: ["gole", "rozne"],
  podatek: 12,
  harmonogram: { dni: ["pt"], godz: "12:00" },
};

describe("zlecenia kuponów apki", () => {
  it("termin i okno: piątek 12:00, weekend od pt 18:00 do nd 23:59", () => {
    const def = { ...weekend, podatek: 0.12, maks_zdarzen: null, min_pewnosc: null } as unknown as DefinicjaZlecenia;
    // 4 grudnia 2026 to piątek.
    const przed = terminZlecenia(def, null, chwilaPL("2026-12-04", "11:00"));
    expect(przed.do_wykonania).toBe(false);
    const po = terminZlecenia(def, null, chwilaPL("2026-12-04", "12:05"));
    expect(po.do_wykonania).toBe(true);
    expect(po.okno_utc).toEqual({ od: chwilaPL("2026-12-04", "18:00").toISOString(), do: chwilaPL("2026-12-06", "23:59").toISOString() });
    const wykonane = terminZlecenia(def, chwilaPL("2026-12-04", "12:10").toISOString(), chwilaPL("2026-12-04", "13:00"));
    expect(wykonane.do_wykonania).toBe(false);
    expect(terminZlecenia(def, null, chwilaPL("2026-12-05", "13:00")).do_wykonania).toBe(false); // sobota
  });

  it("CRUD w adminie z walidacją, usunięcie zlecenia z kuponami tylko je wyłącza", async () => {
    const z = zaleznosci(chwilaPL("2026-12-04", "12:30").toISOString());
    const r = await wywolaj(z, "POST", "/admin/zlecenia", { kod: ADMIN, body: weekend });
    expect(r.status).toBe(201);
    const id = r.json.id;
    expect((await wywolaj(z, "POST", "/admin/zlecenia", { kod: ADMIN, body: { ...weekend, kurs_do: 4 } })).status).toBe(400);
    expect((await wywolaj(z, "POST", "/admin/zlecenia", { kod: ADMIN, body: { ...weekend, rynki: ["pilka"] } })).status).toBe(400);
    expect((await wywolaj(z, "POST", "/admin/zlecenia", { kod: ADMIN, body: { ...weekend, harmonogram: { dni: [], godz: "12:00" } } })).status).toBe(400);
    const { kod } = await nowyKod(z, "NieAdmin");
    expect((await wywolaj(z, "POST", "/admin/zlecenia", { kod, body: weekend })).status).toBe(403);

    expect((await wywolaj(z, "PUT", `/admin/zlecenia/${id}`, { kod: ADMIN, body: { ...weekend, nazwa: "Weekend zmieniony" } })).status).toBe(200);
    const lista = await wywolaj(z, "GET", "/actions/zlecenia", { naglowki: akcje });
    const zl = lista.json.zlecenia.find((x: any) => x.id === id);
    expect(zl).toMatchObject({ nazwa: "Weekend zmieniony", kurs_od: 5, kurs_do: 10, podatek: 0.12, do_wykonania: true });

    // Kupon apki ze zleceniem: zapis, idempotencja, oznaczenie wykonania.
    const kuponApki = {
      zlecenie_id: id,
      idem: `zl${id}-2026-12-04`,
      kurs: 6.2,
      przedzial: "5–10",
      podatek: 12,
      zdarzenia: [{ mecz_id: "ap1", mecz: "A – B", liga: "polska-1", start_utc: "2026-12-04T18:30:00Z", rynek: "Gole", typ: "powyżej", linia: 2.5, kategoria: "gole", kurs: 6.2, pewnosc: 0.2 }],
    };
    const k1 = await wywolaj(z, "POST", "/actions/kupony-apki", { naglowki: akcje, body: { kupony: [kuponApki] } });
    expect(k1.json).toMatchObject({ zapisane: 1, pominiete: 0 });
    const k2 = await wywolaj(z, "POST", "/actions/kupony-apki", { naglowki: akcje, body: { kupony: [kuponApki] } });
    expect(k2.json).toMatchObject({ zapisane: 0, pominiete: 1 });
    const po = await wywolaj(z, "GET", "/admin/zlecenia", { kod: ADMIN });
    expect(po.json.zlecenia.find((x: any) => x.id === id)).toMatchObject({ do_wykonania: false, kupony: 1 });

    // Każdy kod widzi kupony apki i statystyki zlecenia.
    const widok = await wywolaj(z, "GET", `/kupony?zakres=zlecenie:${id}`, { kod });
    expect(widok.json.kupony[0]).toMatchObject({ kto: "Apka", zagrany: true, stawka_j: 1 });
    const st = await wywolaj(z, "GET", `/statystyki?zakres=zlecenie:${id}`, { kod });
    expect(st.json.kupony.kupony).toBe(1);

    expect((await wywolaj(z, "DELETE", `/admin/zlecenia/${id}`, { kod: ADMIN })).json.wynik).toBe("wylaczone");
    const nowe = await wywolaj(z, "POST", "/admin/zlecenia", { kod: ADMIN, body: weekend });
    expect((await wywolaj(z, "DELETE", `/admin/zlecenia/${nowe.json.id}`, { kod: ADMIN })).json.wynik).toBe("usuniete");
  });

  it("kupony apki przyjmują BetBuilder z kursem orientacyjnym (rodzaj „Dowolny”, od 2026-12-04)", async () => {
    const z = zaleznosci("2026-12-04T10:00:00Z");
    const zd = (n: number) => ({ mecz_id: "bb1", mecz: "A – B", start_utc: "2026-12-04T18:00:00Z", rynek: `r${n}`, typ: `70${n}:pow`, kurs: 1.5, betbuilder: true, kurs_orientacyjny: true });
    const r = await wywolaj(z, "POST", "/actions/kupony-apki", { naglowki: akcje, body: { kupony: [{ kurs: 2.1, zdarzenia: [zd(1), zd(2)], idem: "bb-test" }] } });
    expect(r.status).toBe(201);
    expect(r.json.zapisane).toBe(1);
  });

  it("cron uruchamia workflow kuponów apki raz na termin (gdy skonfigurowany)", async () => {
    const z = zaleznosci(chwilaPL("2026-12-04", "12:30").toISOString(), {
      "https://api.github.com/": () => new Response(null, { status: 204 }),
    });
    const id = (await wywolaj(z, "POST", "/admin/zlecenia", { kod: ADMIN, body: { ...weekend, nazwa: "Cron" } })).json.id;
    expect(await uruchomNalezneZlecenia({ ...env, WORKFLOW_KUPONOW_APKI: "" }, z.fetch, z.teraz())).toContain("wyłączone");
    const env2 = { ...env, WORKFLOW_KUPONOW_APKI: "kupony-apki.yml" };
    const w = await uruchomNalezneZlecenia(env2, z.fetch, z.teraz());
    expect(w).toMatch(/^uruchomiono/);
    const gh = z.wywolania.find((q) => q.url.includes("kupony-apki.yml"))!;
    expect(((await gh.json()) as any).inputs.zlecenia.split(",")).toContain(String(id));
    expect(await uruchomNalezneZlecenia(env2, z.fetch, z.teraz())).toBe("nic do zrobienia");
  });
});

describe("zużycie API i przegląd admina", () => {
  it("Actions zapisuje zużycie, admin je widzi", async () => {
    const z = zaleznosci("2026-12-01T18:00:00Z");
    const r = await wywolaj(z, "POST", "/actions/zuzycie-api", {
      naglowki: akcje,
      body: { wpisy: [{ zrodlo: "apifootball", zapytania: 18, limit_dzienny: 100 }, { zrodlo: "oddspapi", dzien: "2026-12-01", zapytania: 3, miesiac: 3, limit_miesieczny: 250, szczegoly: { status: "zrobiona" } }] },
    });
    expect(r.json.zapisane).toBe(2);
    await wywolaj(z, "POST", "/actions/zuzycie-api", { naglowki: akcje, body: { wpisy: [{ zrodlo: "apifootball", zapytania: 25, limit_dzienny: 100 }] } });
    const a = await wywolaj(z, "GET", "/admin/zuzycie-api", { kod: ADMIN });
    expect(a.json.najnowsze.apifootball).toMatchObject({ zapytania: 25, limit_dzienny: 100, dzien: "2026-12-01" });
    expect(a.json.najnowsze.oddspapi.szczegoly).toEqual({ status: "zrobiona" });
    expect((await wywolaj(z, "POST", "/actions/zuzycie-api", { naglowki: akcje, body: { wpisy: [{ zrodlo: "ZŁE ŹRÓDŁO" }] } })).status).toBe(400);
    const p = await wywolaj(z, "GET", "/admin/przeglad", { kod: ADMIN });
    expect(p.json.sekrety).toEqual({ kod_admina: true, email_admina: true, token_github: true, sekret_actions: true, google_client_id: true });
    expect(p.json.zuzycie_api_dzis.length).toBe(2);
    expect(JSON.stringify(p.json)).not.toContain("gh-token-testowy");
  });
});

describe("test SofaScore z Cloudflare", () => {
  it("tylko admin albo token diagnostyczny; zwraca same statusy", async () => {
    const z = zaleznosci("2026-12-01T18:00:00Z", {
      "https://api.sofascore.com/": () => new Response("forbidden", { status: 403 }),
      "https://www.sofascore.com/": () => Response.json({ events: [{}, {}] }),
    });
    expect((await wywolaj(z, "GET", "/admin/test/sofascore")).status).toBe(401);
    expect((await wywolaj(z, "GET", "/admin/test/sofascore", { naglowki: { "X-Diag-Token": "zly" } })).status).toBe(401);
    const r = await wywolaj(z, "GET", "/admin/test/sofascore", { naglowki: { "X-Diag-Token": "diag-testowy" } });
    expect(r.json.wyniki.map((w: any) => [w.host, w.status, w.mecze])).toEqual([
      ["api.sofascore.com", 403, null],
      ["www.sofascore.com", 200, 2],
    ]);
    expect(r.json.werdykt).toBe("OK");
    expect((await wywolaj(z, "GET", "/admin/test/sofascore", { kod: ADMIN })).status).toBe(200);
  });

  it("405 dla złej metody", async () => {
    const res = await obsluz(new Request("https://b/zdrowie", { method: "DELETE" }), env, zaleznosci());
    expect(res.status).toBe(405);
  });
});

describe("sprzątanie (cron)", () => {
  it("usuwa wygasłe sesje i stary dziennik, zostawia świeże", async () => {
    const { sprzataj } = await import("../src/dziennik");
    await env.DB.batch([
      env.DB.prepare("INSERT INTO sesje VALUES ('stara', 1, '2026-10-01T00:00:00Z', '2026-10-31T00:00:00Z', 'google')"),
      env.DB.prepare("INSERT INTO sesje VALUES ('swieza', 1, '2026-11-30T00:00:00Z', '2026-12-30T00:00:00Z', 'google')"),
      env.DB.prepare("INSERT INTO dziennik (osoba_id, czas, akcja) VALUES (1, '2026-01-01T00:00:00Z', 'kupon'), (1, '2026-11-30T00:00:00Z', 'kupon')"),
    ]);
    await sprzataj(env.DB, new Date("2026-12-01T12:00:00Z"));
    const s = await env.DB.prepare("SELECT token_hash FROM sesje WHERE token_hash IN ('stara', 'swieza')").all();
    expect(s.results.map((r: any) => r.token_hash)).toEqual(["swieza"]);
    const d = await env.DB.prepare("SELECT COUNT(*) AS n FROM dziennik WHERE czas < '2026-06-01'").first<{ n: number }>();
    expect(d!.n).toBe(0);
  });
});
