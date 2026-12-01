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
  const mecz = (pl: string, nazwa = "Lech – Legia") => ({ id: "1", nazwa, start_utc: T(pl).toISOString() });

  it("nie warto, gdy dane mają mniej niż 30 min", () => {
    const p = podpowiedz(baza({ dane_utc: T("13:45").toISOString() }));
    expect(p.ocena).toBe("nie_warto");
    expect(p.wiek_min).toBe(15);
    expect(p.tekst).toBe("Dane aktualne (15 min). Odświeżenie nie wykorzysta limitu.");
  });

  it("nie warto i w toku, gdy przebieg uruchomiono przed chwilą", () => {
    const p = podpowiedz(baza({ ostatnie_uruchomienie: T("13:55").toISOString() }));
    expect(p.ocena).toBe("nie_warto");
    expect(p.w_toku).toBe(true);
    expect(p.tekst).toContain("Aktualizacja w toku");
  });

  it("warto po ponad 3 h", () => {
    const p = podpowiedz(baza({ dane_utc: T("10:30").toISOString() }));
    expect(p.ocena).toBe("warto");
    expect(p.powody).toEqual(["ostatnia aktualizacja 3 h 30 min temu"]);
    expect(p.tekst).toBe("Zalecane odświeżenie: ostatnia aktualizacja 3 h 30 min temu.");
    expect(p).toMatchObject({ kod: "zalecane", powody_kody: ["ponad_prog_h"] });
  });

  it("warto, gdy mecz z typów startuje w 90 min, a dane mają ponad 60 min", () => {
    expect(podpowiedz(baza({ mecze: [mecz("15:20")] })).ocena).toBe("mozna"); // równo 60 min to jeszcze nie „starsze niż”
    const p = podpowiedz(baza({ dane_utc: T("12:50").toISOString(), mecze: [mecz("15:20")] }));
    expect(p.ocena).toBe("warto");
    expect(p.powody).toEqual(["aktualne kursy przed meczem Lech – Legia (15:20)"]);
  });

  it("mecz za 90 min, ale dane młodsze niż 60 min: nie jest powodem", () => {
    const p = podpowiedz(baza({ dane_utc: T("13:10").toISOString(), mecze: [mecz("15:20")] }));
    expect(p.ocena).toBe("mozna");
    expect(p.warto_po_godzina).toBe("14:10"); // 13:10 + 60 min
    expect(p.tekst).toBe("Odświeżenie możliwe. Zalecane po 14:10 (aktualne kursy przed meczem Lech – Legia).");
  });

  it("mecz, który już się zaczął, nie jest powodem", () => {
    expect(podpowiedz(baza({ mecze: [mecz("13:50")] })).ocena).toBe("mozna");
  });

  it("warto po północy, gdy dane są z poprzedniego dnia", () => {
    const p = podpowiedz(baza({ teraz: chwilaPL("2026-12-02", "00:40"), dane_utc: T("23:50").toISOString(), migawka_dzien: "2026-12-01" }));
    expect(p.ocena).toBe("warto");
    expect(p.powody).toEqual(["dane z poprzedniego dnia"]); // przed 5:00 migawki nie ma się czego spodziewać
  });

  it("warto, gdy po 5:00 brak dzisiejszej migawki", () => {
    const p = podpowiedz(baza({ teraz: chwilaPL("2026-12-02", "07:00"), dane_utc: chwilaPL("2026-12-02", "06:00").toISOString(), migawka_dzien: "2026-12-01" }));
    expect(p.ocena).toBe("warto");
    expect(p.powody).toEqual(["brak dzisiejszych kursów porównawczych"]);
  });

  it("można: najbliższy dobry moment to 90 min przed meczem", () => {
    const p = podpowiedz(baza({ mecze: [mecz("16:15")] }));
    expect(p.ocena).toBe("mozna");
    expect(p.warto_po_godzina).toBe("14:45"); // wcześniej niż 16:00 (3 h od 13:00)
  });

  it("można wieczorem: kolejny moment jutro", () => {
    const p = podpowiedz(baza({ teraz: T("22:00"), dane_utc: T("21:30").toISOString() }));
    expect(p.ocena).toBe("mozna");
    expect(p.warto_po_godzina).toBe("00:00");
    expect(p.tekst).toBe("Odświeżenie możliwe. Zalecane jutro po 00:00 (nowy dzień).");
  });

  it("brak danych = warto", () => {
    expect(podpowiedz(baza({ dane_utc: null, migawka_dzien: null, mecze: null })).ocena).toBe("warto");
  });

  it("progi z ustawień admina", () => {
    expect(podpowiedz(baza({ dane_utc: T("13:15").toISOString(), u: { ...DOMYSLNE, prog_swieze_min: 60 } })).ocena).toBe("nie_warto");
    expect(podpowiedz(baza({ dane_utc: T("13:15").toISOString(), mecze: [mecz("15:20")], u: { ...DOMYSLNE, prog_dane_przed_meczem_min: 30 } })).ocena).toBe("warto");
  });
});

describe("czytanie plików danych", () => {
  it("swiezosc.json", () => {
    const s = czytajSwiezosc({ format: 1, dane_utc: "2026-12-01T17:42:26Z", migawka_dzien: "2026-12-01", mecze: [{ id: 5, nazwa: "A – B", start_utc: "2026-12-01T19:00:00Z", sklady: false }, { zly: 1 }] });
    expect(s).toEqual({ dane_utc: "2026-12-01T17:42:26.000Z", migawka_dzien: "2026-12-01", mecze: [{ id: "5", nazwa: "A – B", start_utc: "2026-12-01T19:00:00.000Z" }], zrodlo: "swiezosc.json" });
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
