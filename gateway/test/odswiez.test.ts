import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { ADMIN, nowyKod, wywolaj, zaleznosci } from "./pomoc";

const DANE = "https://raw.githubusercontent.com/matekrys/beatbuka/dane/data/wyjscie/";
const GH = "https://api.github.com/repos/matekrys/beatbuka/actions/workflows/pobierz-dane.yml/dispatches";

function swiat(teraz: string, daneUtc: string | null, gh: () => Response = () => new Response(null, { status: 204 })) {
  return zaleznosci(teraz, {
    [`${DANE}swiezosc.json`]: () => (daneUtc ? Response.json({ format: 1, dane_utc: daneUtc, migawka_dzien: "2026-12-01", mecze: [] }) : new Response("", { status: 404 })),
    [`${DANE}przebieg.json`]: () => new Response("", { status: 404 }),
    [GH]: gh,
  });
}

beforeEach(async () => {
  await env.DB.exec("DELETE FROM odswiezenia; DELETE FROM zuzycie;");
});

describe("stan i odświeżanie", () => {
  it("stan bez kodu: podpowiedź, bez nazwy kodu i limitów", async () => {
    const z = swiat("2026-12-01T12:00:00Z", "2026-12-01T07:00:00Z");
    const r = await wywolaj(z, "GET", "/stan");
    expect(r.status).toBe(200);
    expect(r.json.podpowiedz.ocena).toBe("warto");
    expect(r.json.ostatnie_odswiezenie).toMatchObject({ kto: "automat", godzina: "08:00", minut_temu: 300 });
    expect(r.json.limity).toBeUndefined();
  });

  it("dane świeże: przycisk nie zużywa limitu i nie woła GitHuba", async () => {
    const z = swiat("2026-12-01T12:00:00Z", "2026-12-01T11:50:00Z");
    const { kod } = await nowyKod(z, "Swiezy");
    const r = await wywolaj(z, "POST", "/odswiez", { kod });
    expect(r.json).toMatchObject({ wynik: "swieze", zuzyto_limit: false });
    expect(z.wywolania.some((q) => q.url.startsWith("https://api.github.com"))).toBe(false);
    expect(r.json.stan.limity.odswiezenie.zuzyte).toBe(0);
  });

  it("dane stare: uruchamia workflow z tokenem i zużywa limit", async () => {
    const z = swiat("2026-12-01T12:00:00Z", "2026-12-01T07:00:00Z");
    const { kod } = await nowyKod(z, "Stary");
    const r = await wywolaj(z, "POST", "/odswiez", { kod });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ wynik: "uruchomiono", zuzyto_limit: true });
    const gh = z.wywolania.find((q) => q.url === GH)!;
    expect(gh.method).toBe("POST");
    expect(gh.headers.get("Authorization")).toBe("Bearer gh-token-testowy");
    expect(await gh.json()).toEqual({ ref: "main", inputs: { migawka: "auto" } });
    expect(r.json.stan.limity.odswiezenie).toEqual({ limit: 3, zuzyte: 1, zostalo: 2 });
    expect(r.json.stan.podpowiedz).toMatchObject({ ocena: "nie_warto", w_toku: true });
    // Widać, który kod odświeżył (nazwa, nie kod).
    const s = await wywolaj(z, "GET", "/stan", { kod });
    expect(s.json.ostatnie_odswiezenie).toMatchObject({ kto: "Stary", minut_temu: 0 });
    expect((await wywolaj(z, "GET", "/stan")).json.ostatnie_odswiezenie.kto).toBe("użytkownik");
  });

  it("drugi kod tuż po pierwszym nie odpala drugiego przebiegu", async () => {
    const z = swiat("2026-12-01T12:00:00Z", "2026-12-01T07:00:00Z");
    const a = await nowyKod(z, "PierwszyA");
    const b = await nowyKod(z, "DrugiB");
    await wywolaj(z, "POST", "/odswiez", { kod: a.kod });
    z.ustawCzas("2026-12-01T12:05:00Z");
    const r = await wywolaj(z, "POST", "/odswiez", { kod: b.kod });
    expect(r.json).toMatchObject({ wynik: "w_toku", zuzyto_limit: false });
    expect(z.wywolania.filter((q) => q.url === GH)).toHaveLength(1);
  });

  it("dwa kliknięcia jednocześnie: jeden przebieg", async () => {
    const z = swiat("2026-12-01T12:00:00Z", "2026-12-01T07:00:00Z");
    const a = await nowyKod(z, "Rownolegly");
    const [r1, r2] = await Promise.all([wywolaj(z, "POST", "/odswiez", { kod: a.kod }), wywolaj(z, "POST", "/odswiez", { kod: a.kod })]);
    expect([r1.json.wynik, r2.json.wynik].sort()).toEqual(["uruchomiono", "w_toku"]);
    expect(z.wywolania.filter((q) => q.url === GH)).toHaveLength(1);
  });

  it("limit 3 dziennie, reset o północy czasu polskiego", async () => {
    const z = swiat("2026-12-01T08:00:00Z", "2026-12-01T03:00:00Z");
    const { kod } = await nowyKod(z, "Limitowy");
    for (const t of ["08:00", "09:00", "10:00"]) {
      z.ustawCzas(`2026-12-01T${t}:00Z`);
      expect((await wywolaj(z, "POST", "/odswiez", { kod })).json.wynik).toBe("uruchomiono");
    }
    z.ustawCzas("2026-12-01T11:00:00Z");
    const r = await wywolaj(z, "POST", "/odswiez", { kod });
    expect(r.status).toBe(429);
    expect(r.json.blad).toBe("limit_odswiezen");
    expect(r.json.komunikat).toBe("Dzienny limit odświeżeń został wykorzystany. Kolejne odświeżenie będzie dostępne jutro.");
    // Odrzucone przez limit nie blokuje innych na 30 min.
    const inny = await nowyKod(z, "Inny");
    expect((await wywolaj(z, "POST", "/odswiez", { kod: inny.kod })).json.wynik).toBe("uruchomiono");
    z.ustawCzas("2026-12-01T23:30:00Z"); // 00:30 w Polsce, nowy dzień
    expect((await wywolaj(z, "POST", "/odswiez", { kod })).json.wynik).toBe("uruchomiono");
  });

  it("błąd GitHuba nie zjada limitu i zostaje w logu admina", async () => {
    const z = swiat("2026-12-01T12:00:00Z", "2026-12-01T07:00:00Z", () => new Response("Bad credentials", { status: 401 }));
    const { kod } = await nowyKod(z, "Pech");
    const r = await wywolaj(z, "POST", "/odswiez", { kod });
    expect(r.status).toBe(502);
    expect(r.json.komunikat).toBe("Nie udało się uruchomić aktualizacji danych. Limit nie został wykorzystany. Spróbuj ponownie później.");
    const s = await wywolaj(z, "GET", "/stan", { kod });
    expect(s.json.limity.odswiezenie.zuzyte).toBe(0);
    const p = await wywolaj(z, "GET", "/admin/przeglad", { kod: ADMIN });
    expect(p.json.ostatni_blad_github.szczegol).toContain("token GitHuba");
  });

  it("admin bez limitu", async () => {
    const z = swiat("2026-12-01T08:00:00Z", "2026-12-01T03:00:00Z");
    for (let i = 0; i < 5; i++) {
      z.ustawCzas(`2026-12-01T${String(8 + i).padStart(2, "0")}:00:00Z`);
      expect((await wywolaj(z, "POST", "/odswiez", { kod: ADMIN })).json.wynik).toBe("uruchomiono");
    }
  });

  it("zapas: przebieg.json, gdy nie ma swiezosc.json", async () => {
    const z = zaleznosci("2026-12-01T18:00:00Z", {
      [`${DANE}przebieg.json`]: () => Response.json({ czas_utc: "2026-12-01T17:42:26+00:00", oddspapi: { status: "zrobiona" } }),
    });
    const r = await wywolaj(z, "GET", "/stan");
    expect(r.json.dane).toEqual({ utc: "2026-12-01T17:42:26.000Z", zrodlo: "przebieg.json" });
    expect(r.json.podpowiedz.ocena).toBe("nie_warto");
  });

  it("brak plików danych: stan i tak działa", async () => {
    const r = await wywolaj(zaleznosci(), "GET", "/stan");
    expect(r.status).toBe(200);
    expect(r.json.dane.zrodlo).toBe("brak");
    expect(r.json.podpowiedz.ocena).toBe("warto");
  });
});

describe("kilka źródeł danych", () => {
  it("wygrywa najświeższy swiezosc.json (Pages albo gałąź dane)", async () => {
    const { stanDanych } = await import("../src/swiezosc");
    const z = zaleznosci("2026-12-01T18:00:00Z", {
      "https://pages.test/swiezosc.json": () => Response.json({ dane_utc: "2026-12-01T17:00:00Z" }),
      "https://raw.test/swiezosc.json": () => Response.json({ dane_utc: "2026-12-01T17:30:00Z", mecze: [] }),
    });
    const s = await stanDanych(z.fetch, "https://pages.test/, https://raw.test", z.pamiec, z.teraz());
    expect(s.dane_utc).toBe("2026-12-01T17:30:00.000Z");
    // Drugie wywołanie w ciągu 60 s idzie z pamięci.
    const n = z.wywolania.length;
    await stanDanych(z.fetch, "https://pages.test/, https://raw.test", z.pamiec, z.teraz());
    expect(z.wywolania.length).toBe(n);
  });
});

describe("przebieg w toku na GitHubie i budżet API-Football", () => {
  it("trwający przebieg (np. ręczny w Actions) = w toku, bez limitu i bez drugiego uruchomienia", async () => {
    await env.DB.exec("DELETE FROM odswiezenia; DELETE FROM zuzycie;");
    const z = zaleznosci("2026-12-01T12:00:00Z", {
      [`${DANE}swiezosc.json`]: () => Response.json({ dane_utc: "2026-12-01T07:00:00Z" }),
      "https://api.github.com/repos/matekrys/beatbuka/actions/workflows/pobierz-dane.yml/runs": () =>
        Response.json({ workflow_runs: [{ status: "in_progress" }, { status: "completed" }] }),
      [GH]: () => new Response(null, { status: 204 }),
    });
    const { kod } = await nowyKod(z, "Czekajacy");
    const r = await wywolaj(z, "POST", "/odswiez", { kod });
    expect(r.json).toMatchObject({ wynik: "w_toku", kod: "aktualizacja_w_toku", zuzyto_limit: false });
    expect(z.wywolania.some((q) => q.url === GH)).toBe(false);
  });

  it("pusty budżet API-Football: komunikat mówi wprost, że bez nowych statystyk", async () => {
    await env.DB.exec("DELETE FROM odswiezenia; DELETE FROM zuzycie;");
    const z = zaleznosci("2026-12-01T12:00:00Z", {
      [`${DANE}swiezosc.json`]: () => Response.json({ dane_utc: "2026-12-01T07:00:00Z" }),
      [`${DANE}przebieg.json`]: () => Response.json({ czas_utc: "2026-12-01T07:00:00+00:00", apif: { limit_dzienny: 100, limit_po: 92 } }),
      [GH]: () => new Response(null, { status: 204 }),
    });
    const { kod } = await nowyKod(z, "Budzet");
    const s = await wywolaj(z, "GET", "/stan", { kod });
    expect(s.json.api_football).toEqual({ zuzyte: 92, limit: 100, rezerwa: 10, dostepne: 0 });
    const r = await wywolaj(z, "POST", "/odswiez", { kod });
    expect(r.json.kod).toBe("aktualizacja_bez_statystyk");
    expect(r.json.komunikat).toContain("bez nowych statystyk");
  });

  it("nowa doba UTC zeruje licznik API-Football", async () => {
    const { budzetApiFootball } = await import("../src/swiezosc");
    const b = budzetApiFootball({ czas_utc: "2026-11-30T21:00:00Z", apif: { limit_dzienny: 100, limit_po: 95 } }, new Date("2026-12-01T06:00:00Z"));
    expect(b).toMatchObject({ zuzyte: 0, dostepne: 90 });
  });
});
