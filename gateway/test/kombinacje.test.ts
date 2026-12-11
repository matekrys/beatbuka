import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { ACTIONS, ADMIN, nowyKod, wywolaj, zaleznosci } from "./pomoc";

const akcje = { "X-Actions-Sekret": ACTIONS };
const TERAZ = "2026-12-04T04:30:00.000Z"; // 5:30 w Polsce

const zd = (mecz: string, nad: Record<string, unknown> = {}) => ({
  mecz_id: mecz, mecz: `${mecz} – Rywal`, liga: "polska-1", start_utc: "2026-12-04T18:00:00Z",
  rynek: "Gole: powyżej 2,5", typ: "701:pow", linia: 2.5, kategoria: "gole", kurs: 1.8, pewnosc: 0.75, betbuilder: false, ...nad,
});

function kuponApki(przedzial: string, model: string, prog: number, nad: Record<string, unknown> = {}) {
  return {
    kurs: 3, podatek: 12, przedzial, model, prog, szansa: 0.4,
    zdarzenia: [zd(`m-${przedzial}-${model}-${prog}`), zd(`n-${przedzial}-${model}-${prog}`, { rynek: "Rożne: powyżej 8,5", typ: "704:pow", linia: 8.5 })],
    idem: `dzien:2026-12-04:${przedzial}:${model}:${Math.round(prog * 100)}`, ...nad,
  };
}

beforeEach(async () => {
  await env.DB.exec("DELETE FROM zdarzenia; DELETE FROM kupony; DELETE FROM apka_braki; DELETE FROM rozliczenia_reczne;");
});

describe("kombinacje kuponów apki", () => {
  it("zapis z kombinacją, „brak kuponu” i idempotencja", async () => {
    const z = zaleznosci(TERAZ);
    const body = {
      kupony: [kuponApki("2,5–3,5", "stat", 0.7), kuponApki("2,5–3,5", "pokrycia", 0.9)],
      braki: [{ idem: "dzien:2026-12-04:100+:stat:90", dzien: "2026-12-04", przedzial: "100+", model: "stat", prog: 0.9, zdarzen: 3 }],
    };
    const r = await wywolaj(z, "POST", "/actions/kupony-apki", { naglowki: akcje, body });
    expect(r.status).toBe(201);
    expect(r.json).toMatchObject({ zapisane: 2, braki: 1, pominiete: 0 });
    // Drugi przebieg tego samego dnia niczego nie dubluje.
    const r2 = await wywolaj(z, "POST", "/actions/kupony-apki", { naglowki: akcje, body });
    expect(r2.json).toMatchObject({ zapisane: 0, braki: 0, pominiete: 3 });
    // Kupon dla kombinacji, która rano dała „brak kuponu”, nie wchodzi (pierwszy zapis dnia wygrywa) i odwrotnie.
    const r3 = await wywolaj(z, "POST", "/actions/kupony-apki", {
      naglowki: akcje,
      body: { kupony: [kuponApki("100+", "stat", 0.9)], braki: [{ idem: "dzien:2026-12-04:2,5–3,5:stat:70", przedzial: "2,5–3,5", model: "stat", prog: 0.7 }] },
    });
    expect(r3.json).toMatchObject({ zapisane: 0, braki: 0, pominiete: 2 });
    const dnia = await wywolaj(z, "GET", "/actions/kupony-dnia?dzien=2026-12-04", { naglowki: akcje });
    expect(dnia.json.idem).toEqual(["dzien:2026-12-04:100+:stat:90", "dzien:2026-12-04:2,5–3,5:pokrycia:90", "dzien:2026-12-04:2,5–3,5:stat:70"]);
  });

  it("walidacja kombinacji: zły model albo próg odrzuca całą partię", async () => {
    const z = zaleznosci(TERAZ);
    for (const zle of [{ kupony: [kuponApki("2,5–3,5", "inny", 0.7)] }, { kupony: [kuponApki("2,5–3,5", "stat", 0.65)] }, { braki: [{ idem: "x", przedzial: "5–10" }] },
      { kupony: [kuponApki("~2,5", "stat", 0.75, { wariant_bb: "inny" })] }, { kupony: [kuponApki("~2,5", "stat", 0.75, { miejsce: 3 })] }]) {
      expect((await wywolaj(z, "POST", "/actions/kupony-apki", { naglowki: akcje, body: zle })).status).toBe(400);
    }
    expect((await wywolaj(z, "GET", "/kupony?zakres=apka", { kod: ADMIN })).json.kupony).toHaveLength(0);
  });

  it("zestawienie: 90 kombinacji od 2026-12-11 i stare kombinacje z kuponami, filtry Historii i statystyk", async () => {
    const z = zaleznosci(TERAZ);
    await wywolaj(z, "POST", "/actions/kupony-apki", {
      naglowki: akcje,
      body: {
        kupony: [kuponApki("2,5–3,5", "stat", 0.7), kuponApki("2,5–3,5", "stat", 0.8, { kurs: 3.4, szansa: 0.3 }), kuponApki("5–10", "pokrycia", 0.9, { kurs: 6 })],
        braki: [{ idem: "dzien:2026-12-04:100+:stat:70", przedzial: "100+", model: "stat", prog: 0.7 }],
      },
    });
    // Rozliczenie: kupon 2,5–3,5/stat/70 wygrany, 2,5–3,5/stat/80 przegrany.
    z.ustawCzas("2026-12-04T21:00:00.000Z");
    const otwarte = (await wywolaj(z, "GET", "/actions/do-rozliczenia", { naglowki: akcje })).json.zdarzenia as { klucz: string }[];
    const wyniki = otwarte.map((e) => ({ klucz: e.klucz, wynik: e.klucz.includes("stat-0.8") && e.klucz.startsWith("m-") ? "przegrane" : e.klucz.includes("5–10") ? "otwarte" : "wygrane" })).filter((w) => w.wynik !== "otwarte");
    await wywolaj(z, "POST", "/actions/wyniki", { naglowki: akcje, body: { wyniki } });

    const { kod } = await nowyKod(z, "Ciekawski");
    const k = await wywolaj(z, "GET", "/statystyki/kombinacje?podatek=0", { kod });
    expect(k.status).toBe(200);
    // 90 nowych (cel × model × próg × wariant) + 4 stare kombinacje z kuponami albo „brakiem kuponu”
    expect(k.json.kombinacje).toHaveLength(94);
    const w = (p: string, m: string, g: number) => k.json.kombinacje.find((x: any) => x.przedzial === p && x.model === m && x.prog === g);
    expect(w("2,5–3,5", "stat", 0.7)).toMatchObject({ kupony: 1, wygrane: 1, bilans: 2, roi: 2, sredni_kurs: 3, szansa_zapowiedziana: 0.4, szansa_faktyczna: 1 });
    expect(w("2,5–3,5", "stat", 0.8)).toMatchObject({ kupony: 1, przegrane: 1, bilans: -1, sredni_kurs: 3.4, szansa_zapowiedziana: 0.3, szansa_faktyczna: 0 });
    expect(w("5–10", "pokrycia", 0.9)).toMatchObject({ kupony: 1, otwarte: 1, rozliczone: 0, szansa_zapowiedziana: null });
    expect(w("100+", "stat", 0.7)).toMatchObject({ kupony: 0, braki: 1 });
    expect(w("~3,5", "pokrycia", 0.85)).toMatchObject({ kupony: 0, braki: 0, skutecznosc: null, wariant_bb: "dowolny" });
    expect(w("3,5–5", "pokrycia", 0.8)).toBeUndefined();

    const lista = await wywolaj(z, "GET", "/kupony?zakres=apka&model=stat&prog=80", { kod });
    expect(lista.json.kupony).toHaveLength(1);
    expect(lista.json.kupony[0]).toMatchObject({ przedzial: "2,5–3,5", model: "stat", prog: 0.8, szansa: 0.3 });
    const st = await wywolaj(z, "GET", "/statystyki?zakres=apka&przedzial=2,5–3,5&model=stat", { kod });
    expect(st.json.kupony).toMatchObject({ kupony: 2, wygrane: 1, przegrane: 1 });
    expect(st.json.braki).toBe(0);
    expect((await wywolaj(z, "GET", "/statystyki?zakres=apka&przedzial=100%2B", { kod })).json.braki).toBe(1);
    expect((await wywolaj(z, "GET", "/kupony?zakres=apka&prog=65", { kod })).status).toBe(400);
    expect((await wywolaj(z, "GET", "/kupony?zakres=apka&wariant=x", { kod })).status).toBe(400);
  });
});

describe("kupony apki od 2026-12-11: cel kursu, progi co 5, wariant BetBuildera, najlepszy i alternatywy", () => {
  const nowy = (wariant: string, miejsce: number, nad: Record<string, unknown> = {}) =>
    kuponApki("~2,5", "stat", 0.85, { wariant_bb: wariant, miejsce, idem: `dzien:2026-12-04:2.5:stat:85:${wariant}:${miejsce}`, zdarzenia: [zd(`m-${wariant}-${miejsce}`), zd(`n-${wariant}-${miejsce}`, { rynek: "Rożne: powyżej 8,5", typ: "704:pow", linia: 8.5 })], ...nad });

  it("zapis z wariantem i miejscem, „brak kuponu” wariantu, zestawienie i filtry", async () => {
    const z = zaleznosci(TERAZ);
    const r = await wywolaj(z, "POST", "/actions/kupony-apki", {
      naglowki: akcje,
      body: {
        kupony: [nowy("dowolny", 0), nowy("dowolny", 1, { kurs: 2.6 }), nowy("dowolny", 2, { kurs: 2.7 }), nowy("bez", 0)],
        braki: [{ idem: "dzien:2026-12-04:2.5:stat:85:tylko:0", przedzial: "~2,5", model: "stat", prog: 0.85, wariant_bb: "tylko", zdarzen: 12 }],
      },
    });
    expect(r.json).toMatchObject({ zapisane: 4, braki: 1, pominiete: 0 });
    const { kod } = await nowyKod(z, "Analityk");
    const k = await wywolaj(z, "GET", "/statystyki/kombinacje", { kod });
    expect(k.json.kombinacje).toHaveLength(90);
    const w = (wariant: string) => k.json.kombinacje.find((x: any) => x.przedzial === "~2,5" && x.model === "stat" && x.prog === 0.85 && x.wariant_bb === wariant);
    expect(w("dowolny")).toMatchObject({ kupony: 3, otwarte: 3, sredni_kurs: 2.77 });
    expect(w("bez")).toMatchObject({ kupony: 1 });
    expect(w("tylko")).toMatchObject({ kupony: 0, braki: 1 });
    // tylko najlepsze kupony; tylko alternatywa 1
    const najl = await wywolaj(z, "GET", "/statystyki/kombinacje?miejsce=0", { kod });
    expect(najl.json.kombinacje.find((x: any) => x.przedzial === "~2,5" && x.prog === 0.85 && x.wariant_bb === "dowolny" && x.model === "stat")).toMatchObject({ kupony: 1 });
    const alt = await wywolaj(z, "GET", "/statystyki/kombinacje?miejsce=1", { kod });
    expect(alt.json.kombinacje.find((x: any) => x.przedzial === "~2,5" && x.prog === 0.85 && x.wariant_bb === "tylko" && x.model === "stat")).toMatchObject({ kupony: 0, braki: 0 });
    const lista = await wywolaj(z, "GET", "/kupony?zakres=apka&wariant=dowolny&miejsce=2", { kod });
    expect(lista.json.kupony).toHaveLength(1);
    expect(lista.json.kupony[0]).toMatchObject({ przedzial: "~2,5", prog: 0.85, wariant_bb: "dowolny", miejsce: 2, kurs: 2.7 });
    const st = await wywolaj(z, "GET", "/statystyki?zakres=apka&przedzial=~2,5&wariant=tylko", { kod });
    expect(st.json).toMatchObject({ braki: 1 });
    expect(st.json.kupony.kupony).toBe(0);
    const dnia = await wywolaj(z, "GET", "/actions/kupony-dnia?dzien=2026-12-04", { naglowki: akcje });
    expect(dnia.json.idem).toContain("dzien:2026-12-04:2.5:stat:85:tylko:0");
    expect(dnia.json.idem).toContain("dzien:2026-12-04:2.5:stat:85:dowolny:2");
  });

  it("dużo kuponów naraz: 270 kuponów w paczkach, lista i statystyki jednym zapytaniem o zdarzenia", async () => {
    const z = zaleznosci(TERAZ);
    const kupony = [] as Record<string, unknown>[];
    for (const wariant of ["dowolny", "tylko", "bez"])
      for (let i = 0; i < 90; i++) kupony.push(kuponApki("~3,5", "pokrycia", 0.7, { wariant_bb: wariant, miejsce: i % 3, idem: `masa:${wariant}:${i}`, zdarzenia: [zd(`a${wariant}${i}`), zd(`b${wariant}${i}`, { rynek: "Rożne: powyżej 8,5", typ: "704:pow", linia: 8.5 })] }));
    let zapisane = 0;
    for (let i = 0; i < kupony.length; i += 10) zapisane += (await wywolaj(z, "POST", "/actions/kupony-apki", { naglowki: akcje, body: { kupony: kupony.slice(i, i + 10) } })).json.zapisane;
    expect(zapisane).toBe(270);
    const { kod } = await nowyKod(z, "Masowy");
    const l = await wywolaj(z, "GET", "/kupony?zakres=apka&limit=200", { kod });
    expect(l.json.kupony).toHaveLength(200);
    expect(l.json.kupony.every((k: any) => k.zdarzenia.length === 2)).toBe(true);
    const st = await wywolaj(z, "GET", "/statystyki?zakres=apka", { kod });
    expect(st.json.kupony.kupony).toBe(270);
  });
});

describe("ręczne rozliczanie przez admina", () => {
  async function kuponGracza(z: ReturnType<typeof zaleznosci>) {
    const { kod } = await nowyKod(z, `Gracz${Math.random().toString(36).slice(2, 7)}`);
    const r = await wywolaj(z, "POST", "/kupony", {
      kod,
      body: { kurs: 3, podatek: 0, zagrany: true, przedzial: "2,5–3,5", zdarzenia: [zd("r1"), zd("r2", { rynek: "Kartki: powyżej 3,5", typ: "706:pow", linia: 3.5 })] },
    });
    return { kod, kupon: r.json.kupon };
  }

  it("poprawka wyniku automatu: pierwszeństwo, przeliczenie od razu, dziennik z czego na co", async () => {
    const z = zaleznosci(TERAZ);
    const { kupon } = await kuponGracza(z);
    const [a, b] = kupon.zdarzenia;
    z.ustawCzas("2026-12-04T21:00:00.000Z");
    await wywolaj(z, "POST", "/actions/wyniki", { naglowki: akcje, body: { wyniki: [{ klucz: a.klucz, wynik: "wygrane" }, { klucz: b.klucz, wynik: "przegrane" }] } });
    expect((await wywolaj(z, "GET", "/kupony?zakres=wszystkie", { kod: ADMIN })).json.kupony.find((k: any) => k.id === kupon.id).status).toBe("przegrany");

    // Admin poprawia: zdarzenie b to zwrot (mecz przerwany).
    const r = await wywolaj(z, "POST", "/admin/reczne", { kod: ADMIN, body: { wyniki: [{ klucz: b.klucz, wynik: "zwrot", uwagi: "Mecz przerwany" }] } });
    expect(r.json).toMatchObject({ zdarzenia: 1, kupony: 1 });
    const k1 = (await wywolaj(z, "GET", "/kupony?zakres=wszystkie", { kod: ADMIN })).json.kupony.find((k: any) => k.id === kupon.id);
    expect(k1).toMatchObject({ status: "wygrany", kurs_efektywny: 1.6667 }) // 3 / 1,8 (zwrot liczy się jako 1,00);
    expect(k1.zdarzenia.find((e: any) => e.klucz === b.klucz)).toMatchObject({ wynik: "zwrot", uwagi: "Mecz przerwany", rozliczyl: "admin" });

    // Automat nie nadpisuje rozstrzygnięcia admina.
    await wywolaj(z, "POST", "/actions/wyniki", { naglowki: akcje, body: { wyniki: [{ klucz: b.klucz, wynik: "przegrane" }] } });
    expect((await wywolaj(z, "GET", "/kupony?zakres=wszystkie", { kod: ADMIN })).json.kupony.find((k: any) => k.id === kupon.id).status).toBe("wygrany");

    const d = (await wywolaj(z, "GET", "/admin/rozliczenia", { kod: ADMIN })).json.wpisy;
    expect(d[0]).toMatchObject({ obiekt: "zdarzenie", klucz: b.klucz, z_wyniku: "przegrane (automat)", na_wynik: "zwrot", uwagi: "Mecz przerwany", kto: "Admin" });
    expect(d[0].opis).toContain("Kartki: powyżej 3,5");

    // Cofnięcie: zdarzenie wraca do automatu, który rozlicza je przy następnym przebiegu.
    await wywolaj(z, "POST", "/admin/reczne", { kod: ADMIN, body: { wyniki: [{ klucz: b.klucz, wynik: "otwarte" }] } });
    await wywolaj(z, "POST", "/actions/wyniki", { naglowki: akcje, body: { wyniki: [{ klucz: b.klucz, wynik: "przegrane" }] } });
    expect((await wywolaj(z, "GET", "/kupony?zakres=wszystkie", { kod: ADMIN })).json.kupony.find((k: any) => k.id === kupon.id).status).toBe("przegrany");
    expect((await wywolaj(z, "GET", "/admin/rozliczenia", { kod: ADMIN })).json.wpisy[0]).toMatchObject({ z_wyniku: "zwrot (admin)", na_wynik: "automat" });
  });

  it("ręczny wynik całego kuponu ma pierwszeństwo przed zdarzeniami; auto cofa", async () => {
    const z = zaleznosci(TERAZ);
    const { kod, kupon } = await kuponGracza(z);
    const r = await wywolaj(z, "POST", `/admin/kupony/${kupon.id}/rozlicz`, { kod: ADMIN, body: { wynik: "zwrot", uwagi: "Superbet unieważnił kupon" } });
    expect(r.status).toBe(200);
    expect(r.json.kupon).toMatchObject({ status: "zwrot", status_reczny: "zwrot", uwagi: "Superbet unieważnił kupon" });
    // Gracz widzi wynik w swojej Historii; poprawka wyników zdarzeń przez automat go nie zmienia.
    z.ustawCzas("2026-12-04T21:00:00.000Z");
    await wywolaj(z, "POST", "/actions/wyniki", { naglowki: akcje, body: { wyniki: kupon.zdarzenia.map((e: any) => ({ klucz: e.klucz, wynik: "przegrane" })) } });
    expect((await wywolaj(z, "GET", "/kupony", { kod })).json.kupony[0].status).toBe("zwrot");
    await wywolaj(z, "POST", `/admin/kupony/${kupon.id}/rozlicz`, { kod: ADMIN, body: { wynik: "auto" } });
    expect((await wywolaj(z, "GET", "/kupony", { kod })).json.kupony[0]).toMatchObject({ status: "przegrany", status_reczny: null });
    const d = (await wywolaj(z, "GET", "/admin/rozliczenia", { kod: ADMIN })).json.wpisy;
    expect(d.map((x: any) => [x.obiekt, x.z_wyniku, x.na_wynik])).toEqual([["kupon", "zwrot (admin)", "automat"], ["kupon", "otwarty", "zwrot"]]);
    expect((await wywolaj(z, "POST", `/admin/kupony/${kupon.id}/rozlicz`, { kod: ADMIN, body: { wynik: "remis" } })).status).toBe(400);
    expect((await wywolaj(z, "POST", `/admin/kupony/${kupon.id}/rozlicz`, { kod, body: { wynik: "wygrany" } })).status).toBe(403);
  });

  it("lista „Do ręcznego rozliczenia”: oznaczone przez automat i nierozliczone po 72 h", async () => {
    const z = zaleznosci(TERAZ);
    const { kupon } = await kuponGracza(z);
    const [a] = kupon.zdarzenia;
    z.ustawCzas("2026-12-05T10:00:00.000Z");
    await wywolaj(z, "POST", "/actions/wyniki", { naglowki: akcje, body: { wyniki: [{ klucz: a.klucz, wynik: "reczne", uwagi: "Połowa wygranej" }] } });
    let r = (await wywolaj(z, "GET", "/admin/reczne", { kod: ADMIN })).json.zdarzenia;
    expect(r.map((x: any) => x.stan)).toEqual(["reczne"]);
    z.ustawCzas("2026-12-07T18:30:00.000Z"); // 72,5 h po starcie
    r = (await wywolaj(z, "GET", "/admin/reczne", { kod: ADMIN })).json.zdarzenia;
    expect(r.map((x: any) => x.stan).sort()).toEqual(["reczne", "zalegle"]);
    expect(r.find((x: any) => x.stan === "zalegle").uwagi).toContain("72 h");
    expect((await wywolaj(z, "GET", "/admin/przeglad", { kod: ADMIN })).json.reczne_zalegle.zdarzenia).toBe(2);
  });
});
