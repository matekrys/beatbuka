import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { ACTIONS, ADMIN, nowyKod, wywolaj, zaleznosci } from "./pomoc";

const TERAZ = "2026-12-05T10:00:00.000Z";

export function zdarzenie(n: number, nad: Record<string, unknown> = {}) {
  return {
    mecz_id: `m${n}`,
    mecz: `Gospodarz ${n} – Gość ${n}`,
    liga: "polska-1",
    start_utc: "2026-12-05T18:00:00Z",
    rynek: "Gole powyżej/poniżej",
    typ: "powyżej",
    linia: 2.5,
    kategoria: "gole",
    kurs: 1.5,
    pewnosc: 0.7,
    ...nad,
  };
}

export function kupon(nad: Record<string, unknown> = {}) {
  return { kurs: 2.25, stawka_j: 1, podatek: 12, zagrany: true, przedzial: "2,5–3,5", zdarzenia: [zdarzenie(1), zdarzenie(2)], ...nad };
}

const akcje = { "X-Actions-Sekret": ACTIONS };

describe("zapis kuponu", () => {
  it("zapisuje kurs z chwili zapisu, stawkę, podatek i flagę", async () => {
    const z = zaleznosci(TERAZ);
    const { kod } = await nowyKod(z, "Gracz");
    const r = await wywolaj(z, "POST", "/kupony", { kod, body: kupon({ kurs: "2,30", podatek: 0, zagrany: false, stawka_j: 2 }) });
    expect(r.status).toBe(201);
    expect(r.json.kupon).toMatchObject({ kurs: 2.3, kurs_wyliczony: 2.25, stawka_j: 2, podatek: 0, zagrany: false, status: "otwarty", kto: "Gracz", edytowalny: true });
    expect(r.json.kupon.zdarzenia).toHaveLength(2);
    expect(r.json.kupon.zdarzenia[0].klucz).toBe("m1|Gole powyżej/poniżej|powyżej|2.5");
    expect(r.json.limity.kupon).toEqual({ limit: 500, zuzyte: 1, zostalo: 499 });
  });

  it("walidacja: kurs, puste zdarzenia, podatek, kategoria, duplikat", async () => {
    const z = zaleznosci(TERAZ);
    const { kod } = await nowyKod(z, "Walidacja");
    for (const zly of [
      kupon({ kurs: 1 }),
      kupon({ zdarzenia: [] }),
      kupon({ podatek: 5 }),
      kupon({ zdarzenia: [zdarzenie(1, { kategoria: "pilka" })] }),
      kupon({ zdarzenia: [zdarzenie(1), zdarzenie(1)] }),
      kupon({ zdarzenia: [zdarzenie(1, { kurs: "abc" })] }),
    ]) {
      const r = await wywolaj(z, "POST", "/kupony", { kod, body: zly });
      expect(r.status, JSON.stringify(zly)).toBe(400);
    }
  });

  it("mecz, który już trwa, nie wchodzi (tolerancja 10 min)", async () => {
    const z = zaleznosci("2026-12-05T18:09:00.000Z");
    const { kod } = await nowyKod(z, "Spoznialski");
    expect((await wywolaj(z, "POST", "/kupony", { kod, body: kupon() })).status).toBe(201);
    z.ustawCzas("2026-12-05T18:11:00.000Z");
    const r = await wywolaj(z, "POST", "/kupony", { kod, body: kupon() });
    expect(r.status).toBe(400);
    expect(r.json.blad).toBe("mecz_rozpoczety");
  });

  it("bez dziennego limitu dla ludzi: 40 zapisów w ciągu dnia przechodzi", async () => {
    const z = zaleznosci(TERAZ);
    const { kod } = await nowyKod(z, "Analityk");
    for (let i = 0; i < 40; i++) {
      z.ustawCzas(new Date(new Date(TERAZ).getTime() + i * 5 * 60_000).toISOString());
      expect((await wywolaj(z, "POST", "/kupony", { kod, body: kupon() })).status).toBe(201);
    }
  });

  it("ochrona tempa: najwyżej 15 zapisów na minutę, potem czytelny błąd", async () => {
    const z = zaleznosci(TERAZ);
    const { kod } = await nowyKod(z, "Bot");
    for (let i = 0; i < 15; i++) expect((await wywolaj(z, "POST", "/kupony", { kod, body: kupon() })).status).toBe(201);
    const r = await wywolaj(z, "POST", "/kupony", { kod, body: kupon() });
    expect(r.status).toBe(429);
    expect(r.json.blad).toBe("za_szybko");
    z.ustawCzas(new Date(new Date(TERAZ).getTime() + 61_000).toISOString());
    expect((await wywolaj(z, "POST", "/kupony", { kod, body: kupon() })).status).toBe(201);
  });

  it("techniczny limit dobowy (ustawienie limit_kuponow)", async () => {
    const z = zaleznosci(TERAZ);
    await wywolaj(z, "PUT", "/admin/ustawienia", { kod: ADMIN, body: { limit_kuponow: 2 } });
    const { kod } = await nowyKod(z, "Spamer");
    expect((await wywolaj(z, "POST", "/kupony", { kod, body: kupon() })).status).toBe(201);
    expect((await wywolaj(z, "POST", "/kupony", { kod, body: kupon() })).status).toBe(201);
    const r = await wywolaj(z, "POST", "/kupony", { kod, body: kupon() });
    expect(r.status).toBe(429);
    expect(r.json.blad).toBe("limit_kuponow");
    await wywolaj(z, "PUT", "/admin/ustawienia", { kod: ADMIN, body: { limit_kuponow: 500 } });
  });

  it("poprawka tylko właściciela i tylko przed pierwszym meczem", async () => {
    const z = zaleznosci(TERAZ);
    const a = await nowyKod(z, "Wlasciciel");
    const b = await nowyKod(z, "Obcy");
    const { json } = await wywolaj(z, "POST", "/kupony", { kod: a.kod, body: kupon() });
    const id = json.kupon.id;
    expect((await wywolaj(z, "PATCH", `/kupony/${id}`, { kod: b.kod, body: { kurs: 3 } })).status).toBe(404);
    const ok = await wywolaj(z, "PATCH", `/kupony/${id}`, { kod: a.kod, body: { kurs: 2.4, zagrany: false } });
    expect(ok.json.kupon).toMatchObject({ kurs: 2.4, zagrany: false });
    z.ustawCzas("2026-12-05T18:00:00.000Z");
    const po = await wywolaj(z, "PATCH", `/kupony/${id}`, { kod: a.kod, body: { kurs: 9 } });
    expect(po.status).toBe(409);
  });
});

describe("kto co widzi", () => {
  it("kod widzi swoje i apki, nie widzi cudzych; admin widzi wszystko", async () => {
    const z = zaleznosci(TERAZ);
    const a = await nowyKod(z, "WidziA");
    const b = await nowyKod(z, "WidziB");
    await wywolaj(z, "POST", "/kupony", { kod: a.kod, body: kupon() });
    await wywolaj(z, "POST", "/kupony", { kod: b.kod, body: kupon() });
    const mojeA = await wywolaj(z, "GET", "/kupony", { kod: a.kod });
    expect(mojeA.json.kupony.every((k: any) => k.kto === "WidziA")).toBe(true);
    expect((await wywolaj(z, "GET", `/kupony?zakres=kod:${b.id}`, { kod: a.kod })).status).toBe(403);
    expect((await wywolaj(z, "GET", "/kupony?zakres=wszyscy", { kod: a.kod })).status).toBe(403);
    expect((await wywolaj(z, "GET", "/kupony?zakres=wszystkie", { kod: a.kod })).status).toBe(403);
    expect((await wywolaj(z, "GET", "/kupony?zakres=apka", { kod: a.kod })).status).toBe(200);
    const adm = await wywolaj(z, "GET", `/kupony?zakres=osoba:${b.id}`, { kod: ADMIN });
    expect(adm.json.kupony[0].kto).toBe("WidziB");
    expect(adm.json.kupony[0].edytowalny).toBe(false); // admin nie edytuje cudzych
  });

  it("stronicowanie", async () => {
    const z = zaleznosci(TERAZ);
    const { kod } = await nowyKod(z, "Strony");
    for (let i = 0; i < 3; i++) await wywolaj(z, "POST", "/kupony", { kod, body: kupon() });
    const s1 = await wywolaj(z, "GET", "/kupony?limit=2", { kod });
    expect(s1.json.kupony).toHaveLength(2);
    const s2 = await wywolaj(z, "GET", `/kupony?limit=2&przed=${s1.json.dalej}`, { kod });
    expect(s2.json.kupony).toHaveLength(1);
    expect(s2.json.dalej).toBeNull();
  });
});

describe("rozliczanie", () => {
  async function przygotuj(nazwa: string) {
    const z = zaleznosci(TERAZ);
    const { kod, id } = await nowyKod(z, nazwa);
    const mid = (n: number) => `${nazwa}${n}`;
    const k = (await wywolaj(z, "POST", "/kupony", { kod, body: kupon({ zdarzenia: [zdarzenie(1, { mecz_id: mid(1) }), zdarzenie(2, { mecz_id: mid(2) })] }) })).json.kupon;
    z.ustawCzas("2026-12-05T21:00:00.000Z");
    return { z, kod, id, k, klucz: (n: number) => `${mid(n)}|Gole powyżej/poniżej|powyżej|2.5` };
  }

  it("lista do rozliczenia: tylko zdarzenia po starcie, jeden wpis na klucz", async () => {
    const { z, klucz } = await przygotuj("Lista");
    const r = await wywolaj(z, "GET", "/actions/do-rozliczenia", { naglowki: akcje });
    const klucze = r.json.zdarzenia.map((e: any) => e.klucz);
    expect(klucze).toContain(klucz(1));
    expect(new Set(klucze).size).toBe(klucze.length);
    z.ustawCzas("2026-12-05T12:00:00.000Z");
    const przed = await wywolaj(z, "GET", "/actions/do-rozliczenia", { naglowki: akcje });
    expect(przed.json.zdarzenia.map((e: any) => e.klucz)).not.toContain(klucz(1));
  });

  it("wygrany: wszystkie wygrane, wypłata z podatkiem", async () => {
    const { z, kod, k, klucz } = await przygotuj("Wygrany");
    const r = await wywolaj(z, "POST", "/actions/wyniki", { naglowki: akcje, body: { wyniki: [{ klucz: klucz(1), wynik: "wygrane" }] } });
    expect(r.json).toMatchObject({ zdarzenia: 1, kupony: 1 });
    let lista = await wywolaj(z, "GET", "/kupony", { kod });
    expect(lista.json.kupony.find((c: any) => c.id === k.id).status).toBe("otwarty");
    await wywolaj(z, "POST", "/actions/wyniki", { naglowki: akcje, body: { wyniki: [{ klucz: klucz(2), wynik: "wygrane" }] } });
    lista = await wywolaj(z, "GET", "/kupony", { kod });
    const c = lista.json.kupony.find((x: any) => x.id === k.id);
    expect(c.status).toBe("wygrany");
    expect(c.bilans).toBeCloseTo(1 * 0.88 * 2.25 - 1, 6);
    expect((await wywolaj(z, "GET", "/kupony?podatek=0", { kod })).json.kupony.find((x: any) => x.id === k.id).bilans).toBeCloseTo(1.25, 6);
  });

  it("przegrany od razu po jednym przegranym", async () => {
    const { z, kod, k, klucz } = await przygotuj("Przegrany");
    await wywolaj(z, "POST", "/actions/wyniki", { naglowki: akcje, body: { wyniki: [{ klucz: klucz(1), wynik: "przegrane" }] } });
    const c = (await wywolaj(z, "GET", "/kupony", { kod })).json.kupony.find((x: any) => x.id === k.id);
    expect(c.status).toBe("przegrany");
    expect(c.bilans).toBe(-1);
  });

  it("zwrot jednego zdarzenia = kurs 1,00 dla niego", async () => {
    const { z, kod, k, klucz } = await przygotuj("Zwrot");
    await wywolaj(z, "POST", "/actions/wyniki", { naglowki: akcje, body: { wyniki: [{ klucz: klucz(1), wynik: "zwrot" }, { klucz: klucz(2), wynik: "wygrane" }] } });
    const c = (await wywolaj(z, "GET", "/kupony?podatek=0", { kod })).json.kupony.find((x: any) => x.id === k.id);
    expect(c.status).toBe("wygrany");
    expect(c.kurs_efektywny).toBe(1.5);
    expect(c.bilans).toBeCloseTo(0.5, 6);
  });

  it("cały kupon zwrotem: oddana stawka po podatku", async () => {
    const { z, kod, k, klucz } = await przygotuj("CalyZwrot");
    await wywolaj(z, "POST", "/actions/wyniki", { naglowki: akcje, body: { wyniki: [{ klucz: klucz(1), wynik: "zwrot" }, { klucz: klucz(2), wynik: "zwrot" }] } });
    const c = (await wywolaj(z, "GET", "/kupony", { kod })).json.kupony.find((x: any) => x.id === k.id);
    expect(c.status).toBe("zwrot");
    expect(c.bilans).toBeCloseTo(-0.12, 6);
  });

  it("ręczne rozliczenie: kolejka u admina, admin rozstrzyga, Actions nie nadpisuje admina", async () => {
    const { z, kod, k, klucz } = await przygotuj("Reczne");
    await wywolaj(z, "POST", "/actions/wyniki", {
      naglowki: akcje,
      body: { wyniki: [{ klucz: klucz(1), wynik: "reczne", uwagi: "brak statystyki rożnych" }, { klucz: klucz(2), wynik: "wygrane" }] },
    });
    expect((await wywolaj(z, "GET", "/kupony", { kod })).json.kupony.find((x: any) => x.id === k.id).status).toBe("reczne");
    const stan = await wywolaj(z, "GET", "/stan", { kod: ADMIN });
    expect(stan.json.reczne_zalegle).toBeGreaterThanOrEqual(1);
    const kolejka = await wywolaj(z, "GET", "/admin/reczne", { kod: ADMIN });
    expect(kolejka.json.zdarzenia.find((e: any) => e.klucz === klucz(1)).uwagi).toBe("brak statystyki rożnych");
    expect((await wywolaj(z, "POST", "/admin/reczne", { kod, body: { wyniki: [] } })).status).toBe(403);
    await wywolaj(z, "POST", "/admin/reczne", { kod: ADMIN, body: { wyniki: [{ klucz: klucz(1), wynik: "wygrane" }] } });
    expect((await wywolaj(z, "GET", "/kupony", { kod })).json.kupony.find((x: any) => x.id === k.id).status).toBe("wygrany");
    const nad = await wywolaj(z, "POST", "/actions/wyniki", { naglowki: akcje, body: { wyniki: [{ klucz: klucz(1), wynik: "przegrane" }] } });
    expect(nad.json.zdarzenia).toBe(0);
  });

  it("zły wynik odrzucony", async () => {
    const z = zaleznosci(TERAZ);
    expect((await wywolaj(z, "POST", "/actions/wyniki", { naglowki: akcje, body: { wyniki: [{ klucz: "x", wynik: "remis" }] } })).status).toBe(400);
  });

  it("admin usuwa kupon", async () => {
    const z = zaleznosci(TERAZ);
    const { kod } = await nowyKod(z, "DoUsuniecia");
    const id = (await wywolaj(z, "POST", "/kupony", { kod, body: kupon() })).json.kupon.id;
    expect((await wywolaj(z, "DELETE", `/admin/kupony/${id}`, { kod: ADMIN })).status).toBe(200);
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM zdarzenia WHERE kupon_id = ?").bind(id).first<{ n: number }>();
    expect(n!.n).toBe(0);
  });
});
