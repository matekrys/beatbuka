import { describe, expect, it } from "vitest";
import type { KuponWyjscie } from "../src/kupony";
import { policzStatystyki, przedzialKursu } from "../src/statystyki";
import { ACTIONS, ADMIN, nowyKod, wywolaj, zaleznosci } from "./pomoc";

function k(id: number, nad: Partial<KuponWyjscie>): KuponWyjscie {
  return {
    id, osoba_id: 1, kto: "x", zlecenie_id: null, przedzial: null, utworzono: "2026-12-01T10:00:00Z", pierwszy_start: "2026-12-01T18:00:00Z",
    kurs: 3, kurs_wyliczony: 3, kurs_efektywny: 3, stawka_j: 1, podatek: 0.12, zagrany: true, status: "otwarty", rozliczono: null, edytowalny: false,
    model: null, prog: null, szansa: null, status_reczny: null, uwagi: null, zdarzenia: [], ...nad,
  };
}
const ev = (wynik: any, pewnosc: number | null, kategoria = "gole", liga = "polska-1") => ({
  id: 1, klucz: "k", mecz_id: "m", mecz: "A – B", liga, start_utc: "", rynek: "r", typ: "t", linia: null, kategoria, kurs: 1.7, pewnosc, betbuilder: false, wynik, uwagi: null, rozliczyl: null,
});

describe("policzStatystyki", () => {
  const kupony = [
    k(1, { status: "wygrany", rozliczono: "2026-12-01T21:00:00Z", kurs: 3, kurs_efektywny: 3, zdarzenia: [ev("wygrane", 0.75), ev("wygrane", 0.82, "rozne")] }),
    k(2, { status: "przegrany", rozliczono: "2026-12-02T21:00:00Z", kurs: 4, kurs_efektywny: 4, zdarzenia: [ev("wygrane", 0.71), ev("przegrane", 0.65, "kartki", "anglia-1")] }),
    k(3, { status: "przegrany", rozliczono: "2026-12-02T22:00:00Z", kurs: 2.6, kurs_efektywny: 2.6, podatek: 0, zdarzenia: [ev("przegrane", 0.9)] }),
    k(4, { status: "zwrot", rozliczono: "2026-12-03T21:00:00Z", kurs: 6, kurs_efektywny: 1, zdarzenia: [ev("zwrot", 0.8)] }),
    k(5, { status: "otwarty", kurs: 120 }),
    k(6, { status: "reczne", kurs: 7 }),
  ];

  it("liczby jak zagrane", () => {
    const s = policzStatystyki(kupony, "jak");
    expect(s.kupony).toMatchObject({ kupony: 6, rozliczone: 4, wygrane: 1, przegrane: 2, zwroty: 1, otwarte: 1, reczne: 1, skutecznosc: 0.3333, stawki: 4 });
    // 1×0,88×3−1 = 1,64; −1; −1; 0,88−1 = −0,12 → −0,48
    expect(s.kupony.bilans).toBe(-0.48);
    expect(s.kupony.roi).toBe(-0.12);
    expect(s.zdarzenia).toEqual({ zdarzenia: 5, wygrane: 3, przegrane: 2, skutecznosc: 0.6 });
    expect(s.serie).toEqual({ najdluzsza_wygranych: 1, najdluzsza_przegranych: 2 });
    expect(s.bilans_w_czasie).toEqual([
      { dzien: "2026-12-01", bilans_dnia: 1.64, bilans: 1.64 },
      { dzien: "2026-12-02", bilans_dnia: -2, bilans: -0.36 },
      { dzien: "2026-12-03", bilans_dnia: -0.12, bilans: -0.48 },
    ]);
  });

  it("tryby podatku: wszystko 0% i wszystko 12%", () => {
    expect(policzStatystyki(kupony, "0").kupony.bilans).toBe(2 - 1 - 1 + 0);
    expect(policzStatystyki(kupony, "12").kupony.bilans).toBe(-0.48); // kupon 3 i tak przegrany
  });

  it("przedziały, rynki, ligi, kalibracja", () => {
    const s = policzStatystyki(kupony, "jak");
    expect(s.przedzialy.map((p) => p.przedzial)).toEqual(["2,5–3,5", "3,5–5", "5–10", "100+"]);
    expect(s.przedzialy[0]).toMatchObject({ kupony: 2, wygrane: 1, przegrane: 1 });
    expect(s.rynki.find((r) => r.kategoria === "gole")).toMatchObject({ zdarzenia: 3, wygrane: 2, przegrane: 1 });
    expect(s.ligi.find((r) => r.liga === "anglia-1")).toMatchObject({ zdarzenia: 1, przegrane: 1 });
    expect(s.kalibracja).toEqual([
      { od: 0.6, do: 0.7, zdarzenia: 1, deklarowana: 0.65, faktyczna: 0 },
      { od: 0.7, do: 0.8, zdarzenia: 2, deklarowana: 0.73, faktyczna: 1 },
      { od: 0.8, do: 0.9, zdarzenia: 1, deklarowana: 0.82, faktyczna: 1 },
      { od: 0.9, do: 1, zdarzenia: 1, deklarowana: 0.9, faktyczna: 0 },
    ]);
  });

  it("granice przedziałów", () => {
    expect(przedzialKursu(2.5)).toBe("2,5–3,5");
    expect(przedzialKursu(3.49)).toBe("2,5–3,5");
    expect(przedzialKursu(100)).toBe("100+");
    expect(przedzialKursu(1.8)).toBe("poniżej 2,5");
  });

  it("pusto", () => {
    const s = policzStatystyki([], "jak");
    expect(s.kupony.skutecznosc).toBeNull();
    expect(s.kupony.roi).toBeNull();
  });
});

describe("statystyki przez API", () => {
  it("moje, wszyscy zbiorczo i filtr zagrane/zapisane", async () => {
    const z = zaleznosci("2026-12-05T10:00:00Z");
    const a = await nowyKod(z, "StatA");
    const b = await nowyKod(z, "StatB");
    const kup = (kurs: number, zagrany: boolean, mecz: string) => ({
      kurs, podatek: 0, zagrany,
      zdarzenia: [{ mecz_id: mecz, mecz: "A – B", liga: "polska-1", start_utc: "2026-12-05T18:00:00Z", rynek: "1X2", typ: "1", kategoria: "wynik", kurs, pewnosc: 0.5 }],
    });
    await wywolaj(z, "POST", "/kupony", { kod: a.kod, body: kup(3, true, "sa1") });
    await wywolaj(z, "POST", "/kupony", { kod: a.kod, body: kup(4, false, "sa2") });
    await wywolaj(z, "POST", "/kupony", { kod: b.kod, body: kup(5, true, "sb1") });
    z.ustawCzas("2026-12-05T21:00:00Z");
    await wywolaj(z, "POST", "/actions/wyniki", {
      naglowki: { "X-Actions-Sekret": ACTIONS },
      body: { wyniki: [{ klucz: "sa1|1X2|1|", wynik: "wygrane" }, { klucz: "sa2|1X2|1|", wynik: "wygrane" }, { klucz: "sb1|1X2|1|", wynik: "przegrane" }] },
    });
    const moje = await wywolaj(z, "GET", "/statystyki", { kod: a.kod });
    expect(moje.json.kupony).toMatchObject({ kupony: 1, bilans: 2 });
    const zapisane = await wywolaj(z, "GET", "/statystyki?filtr=zapisane", { kod: a.kod });
    expect(zapisane.json.kupony).toMatchObject({ kupony: 1, bilans: 3 });
    const wszyscy = await wywolaj(z, "GET", "/statystyki?zakres=wszyscy", { kod: a.kod });
    expect(wszyscy.json.kupony.kupony).toBeGreaterThanOrEqual(2);
    expect(wszyscy.json.osoby).toBeGreaterThanOrEqual(2);
    expect(JSON.stringify(wszyscy.json)).not.toContain("StatB");
    expect((await wywolaj(z, "GET", `/statystyki?zakres=kod:${b.id}`, { kod: a.kod })).status).toBe(403);
    const admin = await wywolaj(z, "GET", `/statystyki?zakres=kod:${b.id}`, { kod: ADMIN });
    expect(admin.json.kupony).toMatchObject({ kupony: 1, przegrane: 1, bilans: -1 });
    expect((await wywolaj(z, "GET", "/statystyki?podatek=7", { kod: a.kod })).status).toBe(400);
  });
});
