import { describe, expect, it } from "vitest";
import { chwilaPL, dzienPL, godzinaPL, polnocPL } from "../src/czas";
import { czytajPrzebieg, czytajSwiezosc, podpowiedz, type WejsciePodpowiedzi } from "../src/swiezosc";
import { DOMYSLNE } from "../src/ustawienia";

// 1 grudnia: czas zimowy, Polska = UTC+1.
const T = (pl: string) => chwilaPL("2026-12-01", pl);
const baza = (z: Partial<WejsciePodpowiedzi>): WejsciePodpowiedzi => ({
  teraz: T("14:00"),
  dane_utc: T("13:00").toISOString(),
  ostatnie_uruchomienie: null,
  migawka_dzien: "2026-12-01",
  mecze: [],
  u: { ...DOMYSLNE },
  ...z,
});

describe("czas polski", () => {
  it("dzień i godzina w Polsce zimą i latem", () => {
    expect(godzinaPL(new Date("2026-12-01T23:30:00Z"))).toBe("00:30");
    expect(dzienPL(new Date("2026-12-01T23:30:00Z"))).toBe("2026-12-02");
    expect(godzinaPL(new Date("2026-07-01T12:00:00Z"))).toBe("14:00");
    expect(chwilaPL("2026-07-01", "14:00").toISOString()).toBe("2026-07-01T12:00:00.000Z");
    expect(polnocPL(new Date("2026-12-01T20:00:00Z")).toISOString()).toBe("2026-12-01T23:00:00.000Z");
  });
});

describe("podpowiedź czy warto", () => {
  it("nie warto, gdy dane mają mniej niż 30 min", () => {
    const p = podpowiedz(baza({ dane_utc: T("13:45").toISOString() }));
    expect(p.ocena).toBe("nie_warto");
    expect(p.wiek_min).toBe(15);
    expect(p.tekst).toContain("bez zużycia limitu");
  });

  it("nie warto i w toku, gdy przebieg uruchomiono przed chwilą", () => {
    const p = podpowiedz(baza({ ostatnie_uruchomienie: T("13:55").toISOString() }));
    expect(p.ocena).toBe("nie_warto");
    expect(p.w_toku).toBe(true);
  });

  it("warto po ponad 3 h", () => {
    const p = podpowiedz(baza({ dane_utc: T("10:30").toISOString() }));
    expect(p.ocena).toBe("warto");
    expect(p.powody[0]).toContain("3 h 30 min");
  });

  it("warto, gdy mecz startuje w 90 min, a składów nie ma", () => {
    const p = podpowiedz(baza({ mecze: [{ id: "1", nazwa: "Lech – Legia", start_utc: T("15:20").toISOString(), sklady: false }] }));
    expect(p.ocena).toBe("warto");
    expect(p.tekst).toContain("składy na Lech – Legia");
  });

  it("składy już pobrane nie są powodem", () => {
    const p = podpowiedz(baza({ mecze: [{ id: "1", nazwa: "Lech – Legia", start_utc: T("15:20").toISOString(), sklady: true }] }));
    expect(p.ocena).toBe("mozna");
  });

  it("warto po północy, gdy dane są z poprzedniego dnia", () => {
    const p = podpowiedz(baza({ teraz: chwilaPL("2026-12-02", "00:40"), dane_utc: T("23:50").toISOString(), migawka_dzien: "2026-12-01" }));
    expect(p.ocena).toBe("warto");
    expect(p.powody).toContain("dane są z poprzedniego dnia");
    expect(p.powody.join()).not.toContain("migawki"); // przed 5:00 migawki nie ma się czego spodziewać
  });

  it("warto, gdy po 5:00 brak dzisiejszej migawki", () => {
    const p = podpowiedz(baza({ teraz: chwilaPL("2026-12-02", "07:00"), dane_utc: chwilaPL("2026-12-02", "06:00").toISOString(), migawka_dzien: "2026-12-01" }));
    expect(p.ocena).toBe("warto");
    expect(p.powody).toEqual(["nie ma jeszcze dzisiejszej porannej migawki kursów"]);
  });

  it("można, z najbliższym dobrym momentem (składy)", () => {
    const p = podpowiedz(baza({ mecze: [{ id: "1", nazwa: "Lech – Legia", start_utc: T("20:30").toISOString(), sklady: false }] }));
    expect(p.ocena).toBe("mozna");
    expect(p.warto_po_godzina).toBe("16:00"); // 13:00 + 3 h wcześniej niż 19:30
    const p2 = podpowiedz(baza({ dane_utc: T("13:00").toISOString(), mecze: [{ id: "1", nazwa: "Lech – Legia", start_utc: T("15:45").toISOString(), sklady: false }] }));
    expect(p2.ocena).toBe("mozna");
    expect(p2.tekst).toBe("Można, ale warto po 14:45 (składy na Lech – Legia).");
  });

  it("można wieczorem: kolejny moment jutro", () => {
    const p = podpowiedz(baza({ teraz: T("22:00"), dane_utc: T("21:30").toISOString() }));
    expect(p.ocena).toBe("mozna");
    expect(p.warto_po_godzina).toBe("00:00");
    expect(p.tekst).toContain("jutro");
  });

  it("brak danych = warto", () => {
    const p = podpowiedz(baza({ dane_utc: null, migawka_dzien: null, mecze: null }));
    expect(p.ocena).toBe("warto");
  });

  it("progi z ustawień admina", () => {
    const p = podpowiedz(baza({ dane_utc: T("13:15").toISOString(), u: { ...DOMYSLNE, prog_swieze_min: 60 } }));
    expect(p.ocena).toBe("nie_warto");
  });
});

describe("czytanie plików danych", () => {
  it("swiezosc.json", () => {
    const s = czytajSwiezosc({ format: 1, dane_utc: "2026-12-01T17:42:26Z", migawka_dzien: "2026-12-01", mecze: [{ id: 5, nazwa: "A – B", start_utc: "2026-12-01T19:00:00Z", sklady: false }, { zly: 1 }] });
    expect(s).toEqual({ dane_utc: "2026-12-01T17:42:26.000Z", migawka_dzien: "2026-12-01", mecze: [{ id: "5", nazwa: "A – B", start_utc: "2026-12-01T19:00:00.000Z", sklady: false }], zrodlo: "swiezosc.json" });
    expect(czytajSwiezosc({ dane_utc: "nie data" })).toBeNull();
  });

  it("przebieg.json jako zapas", () => {
    expect(czytajPrzebieg({ czas_utc: "2026-12-01T17:42:26+00:00", oddspapi: { status: "zrobiona" } })).toEqual({
      dane_utc: "2026-12-01T17:42:26.000Z",
      migawka_dzien: "2026-12-01",
      mecze: null,
      zrodlo: "przebieg.json",
    });
    expect(czytajPrzebieg({ czas_utc: "2026-12-01T17:42:26+00:00", oddspapi: { status: "pominieta" } })!.migawka_dzien).toBeNull();
  });
});
