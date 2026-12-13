// node --experimental-strip-types --test kupony/sprawdzanie.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { Probki, kluczGrupy, oknoCzasu, zlozKupony, zdarzeniaDoBramki, type Filtr, type KursGrupy, type KursyGrup, type WejscieK, type WierszK } from "./kupony.ts";
import { RUNDY, niesprawdzone, zlozSprawdzone, type GrupaBB } from "./sprawdzanie.ts";

const TERAZ = new Date("2026-12-13T10:00:00Z");
const ou = (stat: string) => ({ stat, zakres: "mecz", podmiot: "suma", typ: "ou", grupa: stat });
const RYNKI = { "1": ou("gole"), "2": ou("rozne"), "3": ou("kartki"), "4": ou("strzaly") };
/** Mecze bez symulacji (szansa i kurs orientacyjny = iloczyny), więc liczby w testach są proste. */
function oferta(ile: number): WejscieK {
  const mecze = Array.from({ length: ile }, (_, i) => ({
    id: String(100 + i), liga: "x", start_utc: "2026-12-13T18:00:00Z", gospodarz: `G${i}`, gosc: `A${i}`, symulator: null, betbuilder: true,
  }));
  const zdarzenia = mecze.flatMap((_, m) => [1, 2, 3, 4].map((r): WierszK => [m, r, "pow", 2.5, 1.5 + r / 100, 1, 0.75 - m / 100 - r / 1000, 0, [], `${m}:${r}`]));
  return { format: 1, wygenerowano: null, rynki: RYNKI, symulator: null, mecze, zdarzenia };
}
const filtr: Filtr = { od: 2.5, do: null, cel: 2.5, okno: oknoCzasu("72h", TERAZ), minPewnosc: 0.7, rodzaj: "tylko", maksBB: 0 };

function uruchom(we: WejscieK, odpowiedz: (g: GrupaBB) => KursGrupy | null, f: Filtr = filtr) {
  const pr = new Probki(we);
  const pytania: string[][] = [];
  const kursy = new Map<string, KursGrupy>();
  let liczen = 0;
  const wynik = zlozSprawdzone({
    kursy,
    licz: async (k: KursyGrup, tylkoSprawdzone) => {
      liczen++;
      pr.kursy = new Map(k);
      return zlozKupony(we, f, TERAZ, { tylkoSprawdzone }, pr);
    },
    sprawdz: async (g) => {
      pytania.push(g.map((x) => x.klucz));
      return new Map(g.flatMap((x) => { const o = odpowiedz(x); return o ? [[x.klucz, o] as const] : []; }));
    },
  });
  return wynik.then((w) => ({ w: w!, pytania, kursy, liczen }));
}
const iloczyn = (g: GrupaBB) => g.zdarzenia.reduce((a, z) => a * (1.5 + Number(z[0]) / 100), 1);

test("sprawdzony kurs zastępuje orientacyjny; szansa bez zmian, value z nowego kursu", async () => {
  const we = oferta(3);
  const przed = zlozKupony(we, filtr, TERAZ).kupony;
  assert.ok(przed.length === 3 && przed.every((k) => k.orientacyjny));
  const { w, pytania } = await uruchom(we, (g) => ({ kurs: iloczyn(g) + 0.01 }));
  assert.equal(pytania.length, 1);
  assert.equal(pytania[0]!.length, 3);
  for (const [i, k] of w.kupony.entries()) {
    assert.equal(k.klucz, przed[i]!.klucz);
    assert.equal(k.orientacyjny, false);
    assert.ok(Math.abs(k.kurs - przed[i]!.kurs - 0.01) < 1e-9);
    assert.equal(k.szansa, przed[i]!.szansa);
    assert.ok(Math.abs(k.value - (k.szansa * k.kurs - 1)) < 1e-12);
    assert.ok(zdarzeniaDoBramki(we, k).every((z) => z.betbuilder && !("kurs_orientacyjny" in z)));
  }
});

test("zestaw nie do połączenia odpada i wchodzi następny", async () => {
  const we = oferta(1);
  const najlepszy = niesprawdzone(zlozKupony(we, filtr, TERAZ).kupony, new Map())[0]!.klucz;
  const { w, pytania } = await uruchom(we, (g) => (g.klucz === najlepszy ? { zablokowana: true } : { kurs: 2.6 }));
  assert.equal(pytania.length, 2);
  assert.notEqual(niesprawdzone(w.kupony, new Map())[0]!.klucz, najlepszy);
  assert.equal(w.kupony[0]!.kurs, 2.6);
});

test("kupon ze sprawdzonym kursem poza tolerancją celu odpada", async () => {
  const we = oferta(2);
  const { w } = await uruchom(we, (g) => (g.mecz === "100" ? { kurs: 1.9 } : { kurs: 2.55 }));
  assert.ok(w.kupony.length >= 1 && w.kupony.every((k) => k.mecze.every((m) => m.id === "101") && k.kurs === 2.55));
});

test("sprawdzanie nie działa: jedno pytanie i kupony z kursem orientacyjnym", async () => {
  const we = oferta(3);
  const { w, pytania, liczen } = await uruchom(we, () => null);
  assert.equal(pytania.length, 1);
  assert.equal(liczen, 1);
  assert.ok(w.kupony.length === 3 && w.kupony.every((k) => k.orientacyjny && k.kurs > 2));
  assert.ok(zdarzeniaDoBramki(we, w.kupony[0]!).every((z) => "kurs_orientacyjny" in z));
});

test("wszystko nie do połączenia: najwyżej RUNDY pytań, bez kuponu z zablokowanej grupy", async () => {
  const { w, pytania, kursy } = await uruchom(oferta(4), () => ({ zablokowana: true }));
  assert.equal(pytania.length, RUNDY);
  assert.ok(niesprawdzone(w.kupony, new Map()).every((g) => !kursy.has(g.klucz)));
});

test("kursy stale niższe niż orientacyjne: po RUNDY rundach tylko sprawdzone, jeśli się da", async () => {
  // prawdziwy kurs o tyle niższy, że pary wypadają poniżej celu, a trójki do niego trafiają
  const { w, pytania } = await uruchom(oferta(6), (g) => ({ kurs: g.zdarzenia.length === 2 ? 2.0 : g.zdarzenia.length === 3 ? 2.7 : 4 }));
  assert.ok(pytania.length <= RUNDY);
  for (const k of w.kupony.filter((x) => !x.orientacyjny)) assert.ok(k.kurs >= 2.125 - 1e-9 && k.kurs <= 2.875 + 1e-9);
  const m = w.kupony.flatMap((k) => k.mecze.map((x) => x.id));
  assert.equal(new Set(m).size, m.length, "dopełnione kupony nie powtarzają meczów");
});

test("kursy części meczów nieznane: kuponów nie ubywa, sprawdzone są pierwsze", async () => {
  for (const znane of [["100"], ["102"], ["100", "101"]]) {
    const { w } = await uruchom(oferta(3), (g) => (znane.includes(g.mecz) ? { kurs: iloczyn(g) } : null));
    assert.equal(w.kupony.length, 3, znane.join());
    assert.equal(new Set(w.kupony.flatMap((k) => k.mecze.map((m) => m.id))).size, 3);
    assert.deepEqual(w.kupony.filter((k) => !k.orientacyjny).flatMap((k) => k.mecze.map((m) => m.id)).sort(), znane);
  }
});

test("tylkoSprawdzone: bez sprawdzonych grup nie ma kuponu BetBuilder, pojedyncze zdarzenia zostają", () => {
  const we = oferta(3);
  const pr = new Probki(we);
  assert.equal(zlozKupony(we, filtr, TERAZ, { tylkoSprawdzone: true }, pr).kupony.length, 0);
  const k = zlozKupony(we, { ...filtr, rodzaj: "dowolny" }, TERAZ, { tylkoSprawdzone: true }, pr).kupony;
  assert.ok(k.length >= 1 && k.every((x) => !x.betbuilder && !x.orientacyjny));
});

test("wynik już niepotrzebny (null): bez dalszych pytań; klucz grupy nie zależy od kolejności", async () => {
  let pytan = 0;
  assert.equal(await zlozSprawdzone({ licz: async () => null, sprawdz: async () => (pytan++, new Map()) }), null);
  assert.equal(pytan, 0);
  assert.equal(kluczGrupy("1", ["b", "a"]), kluczGrupy("1", ["a", "b"]));
});
