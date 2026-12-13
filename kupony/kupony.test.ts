// node --experimental-strip-types --test kupony/kupony.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  Probki,
  grupaMeczu,
  koniecDniaPL,
  oknaCelu,
  oknoCzasu,
  statystykaRynku,
  rodzina,
  rozneOdSiebie,
  warianty,
  wejscieZTypow,
  zlozKupony,
  type Filtr,
  type Kupon,
  type WejscieK,
  type WierszK,
  BB_DOWOLNIE,
  MAKS_ZDARZEN,
  maksBB,
  rozmiaryBB,
} from "./kupony.ts";

const TERAZ = new Date("2026-12-05T10:00:00Z");
const WSPOLNE = { wersja: 1, losowania: 4096, zmienne: ["gole_suma", "gole_udzial"], korelacje: [[1, 0], [0, 1]] };
const RYNKI = {
  "547": { stat: "gole", zakres: "mecz", podmiot: "suma", typ: "1x2", grupa: "wynik" },
  "531": { stat: "gole", zakres: "mecz", podmiot: "suma", typ: "podwojna", grupa: "wynik" },
  "526": { stat: "gole", zakres: "mecz", podmiot: "suma", typ: "ou", grupa: "gole" },
  "540": { stat: "gole", zakres: "mecz", podmiot: "suma", typ: "btts", grupa: "gole" },
  "704": { stat: "rozne", zakres: "mecz", podmiot: "suma", typ: "ou", grupa: "rozne" },
};
const mecz = (id: string, godz: number, liga = "anglia-1") => ({
  id,
  liga,
  start_utc: new Date(TERAZ.getTime() + godz * 3_600_000).toISOString(),
  gospodarz: `G${id}`,
  gosc: `A${id}`,
  symulator: { gole: { g: 1.7, a: 1.0, k: null, phi: null, p1: 0.45, rho: -0.05 } },
  betbuilder: true as boolean | null,
});
// [mecz, rynek, wybór, linia, kurs, combinable, pewność, value, flagi, etykieta]
const w = (m: number, r: number, wy: string, l: number | null, k: number, p: number, c: 0 | 1 = 1, flagi: string[] = []): WierszK =>
  [m, r, wy, l, k, c, p, Math.round((p * k - 1) * 1000) / 1000, flagi, `${r}:${wy}${l ?? ""}`];

function dane(zdarzenia: WierszK[], mecze = [mecz("1", 2), mecz("2", 3), mecz("3", 4), mecz("4", 5)]): WejscieK {
  return { format: 1, wygenerowano: TERAZ.toISOString(), rynki: RYNKI, symulator: WSPOLNE, mecze, zdarzenia };
}
/** Fixture'y sprzed 2026-12-09 mają mało zdarzeń z kontrolą rynkiem: testy innych reguł dopuszczają wszystkie statystyki bez rynku. */
const WSZYSTKIE_BEZ_RYNKU = ["gole", "rozne", "kartki", "kartki_sb", "strzaly", "celne", "faule", "spalone", "obrony"];
/** Fixture'y sprzed 2026-12-12 nie znają list BetBuildera: testy innych reguł zakładają, że wszystko jest na liście. */
const naLiscie = (we: WejscieK): WejscieK => ({
  ...we,
  mecze: we.mecze.map((m) => ({ ...m, betbuilder: true })),
  zdarzenia: we.zdarzenia.map((z) => [...z.slice(0, 5), 1, ...z.slice(6)] as WierszK),
});
const filtr = (od: number, do_: number | null, reszta: Partial<Filtr> = {}): Filtr => ({ od, do: do_, okno: oknoCzasu("72h", TERAZ), ...reszta });

test("zdarzenia z różnych meczów: kurs i szansa to iloczyny, kurs w przedziale", () => {
  const we = dane([w(0, 547, "1", null, 1.6, 0.66, 0), w(1, 547, "1", null, 1.7, 0.62, 0), w(2, 547, "2", null, 1.8, 0.58, 0)]);
  const r = zlozKupony(we, filtr(2.5, 3.5), TERAZ);
  const k = r.kupony[0]!;
  assert.ok(k.kurs >= 2.5 && k.kurs <= 3.5);
  assert.equal(k.zdarzen, 2);
  assert.ok(Math.abs(k.kurs - 1.6 * 1.7) < 1e-9);
  assert.ok(Math.abs(k.szansa - 0.66 * 0.62) < 1e-9);
  assert.ok(Math.abs(k.value - (k.szansa * k.kurs - 1)) < 1e-12);
});

test("najlepszy kupon ma najwyższą szansę; remis szansy rozstrzyga value", () => {
  // 1,6×1,7=2,72 (0,40) ; 1,5×1,9=2,85 (0,7×0,55=0,385) ; 1,25×2,2=2,75 (0,8×0,5=0,40, value wyższe)
  const we = dane([
    w(0, 547, "1", null, 1.6, 0.625, 0),
    w(1, 547, "1", null, 1.7, 0.64, 0),
    w(2, 547, "1", null, 1.25, 0.8, 0),
    w(3, 547, "2", null, 2.2, 0.5, 0),
  ]);
  const r = zlozKupony(we, filtr(2.5, 3.5, { maksZdarzen: 2 }), TERAZ);
  const k = r.kupony[0]!;
  assert.deepEqual(k.mecze.map((m) => m.id), ["3", "4"]); // 0,8×0,5 = 0,40 = 0,625×0,64; value 1,10 > 1,088
});

test("alternatywy różnią się od najlepszego i od siebie co najmniej 2 zdarzeniami i nie mają wspólnych meczów", () => {
  const z: WierszK[] = [];
  for (let m = 0; m < 6; m++) z.push(w(m, 547, "1", null, 1.3 + m * 0.05, 0.74 - m * 0.02), w(m, 704, "pow", 8.5, 1.4, 0.7));
  const r = zlozKupony(dane(z, [1, 2, 3, 4, 5, 6].map((m) => mecz(String(m), m + 1))), filtr(2.5, 3.5), TERAZ);
  assert.equal(r.kupony.length, 3);
  const idx = r.kupony.map((k) => k.mecze.flatMap((m) => m.zdarzenia.map((x) => x.i)));
  assert.ok(rozneOdSiebie(idx[0]!, idx[1]!));
  assert.ok(rozneOdSiebie(idx[0]!, idx[2]!));
  assert.ok(rozneOdSiebie(idx[1]!, idx[2]!));
  const mecze = r.kupony.flatMap((k) => k.mecze.map((m) => m.id));
  assert.equal(new Set(mecze).size, mecze.length, "każdy mecz najwyżej w jednym kuponie");
  assert.ok(r.kupony[0]!.szansa >= r.kupony[1]!.szansa && r.kupony[1]!.szansa >= r.kupony[2]!.szansa);
});

test("bez wspólnego meczu nie da się złożyć alternatywy: zostaje sam najlepszy kupon (jak dotąd)", () => {
  // 2 mecze, kurs 2,5–3,5 wymaga obu: alternatywa musiałaby powtórzyć mecz
  const z: WierszK[] = [];
  for (let m = 0; m < 2; m++) z.push(w(m, 547, "1", null, 1.6 + m * 0.05, 0.7 - m * 0.02, 0), w(m, 704, "pow", 8.5, 1.7, 0.66, 0));
  const r = zlozKupony(dane(z), filtr(2.5, 3.5), TERAZ);
  assert.equal(r.kupony.length, 1);
});

test("rozneOdSiebie: zamiana jednego zdarzenia to za mało", () => {
  assert.equal(rozneOdSiebie([1, 2, 3], [1, 2, 4]), false);
  assert.equal(rozneOdSiebie([1, 2, 3], [1, 4, 5]), true);
  assert.equal(rozneOdSiebie([1, 2], [1, 2, 3, 4]), true);
  assert.equal(rozneOdSiebie([1], [2]), true);
});

test("BetBuilder tylko ze zdarzeń z listy meczu (decyzja 2026-12-12); zdarzenie spoza listy gra pojedynczo", () => {
  const para = (c1: 0 | 1, c2: 0 | 1, betbuilder: boolean | null | undefined) =>
    dane([w(0, 547, "1", null, 1.7, 0.7, c1), w(0, 526, "pow", 1.5, 1.6, 0.75, c2)], [{ ...mecz("1", 2), betbuilder } as ReturnType<typeof mecz>]);
  const ile = (we: WejscieK, f: Partial<Filtr> = {}) => zlozKupony(we, filtr(2.0, 3.5, f), TERAZ).kupony.length;
  assert.equal(ile(para(1, 1, true)), 1, "oba na liście");
  assert.equal(ile(para(1, 0, true)), 0, "drugie spoza listy");
  assert.equal(ile(para(0, 1, true)), 0, "pierwsze spoza listy");
  for (const bb of [false, null, undefined]) {
    assert.equal(ile(para(1, 1, bb)), 0, `betbuilder ${bb}: bez grupy`);
    assert.equal(ile(para(1, 1, bb), { rodzaj: "tylko" }), 0);
    // pojedynczo każde zdarzenie dalej może grać
    assert.equal(zlozKupony(para(1, 1, bb), filtr(1.5, 1.8), TERAZ).kupony[0]!.zdarzen, 1);
  }
  // trzecie zdarzenie spoza listy nie wchodzi do grupy, ale z innego meczu tak
  const we = dane([w(0, 547, "1", null, 1.7, 0.7), w(0, 526, "pow", 1.5, 1.6, 0.75), w(1, 547, "1", null, 1.5, 0.75, 0), w(1, 526, "pow", 1.5, 1.5, 0.75)]);
  for (const k of zlozKupony(we, filtr(2.0, 8, { maksBB: BB_DOWOLNIE }), TERAZ).kupony) {
    assert.ok(k.mecze.every((m) => m.zdarzenia.length === 1 || m.zdarzenia.every((z) => z.combinable)));
  }
});

test("wejscieZTypow przenosi pole betbuilder meczu; stare pliki bez pola = null", () => {
  const kol = ["rynek", "wybor", "linia", "kurs", "combinable", "pewnosc", "value", "zwrot", "flagi", "pokrycia", "etykieta"];
  const pk = [3, 5, 6, 10, 3, 5, 4, 5, 7, 10, 3, 5, 1, 2];
  const t = { kolumny_typu: kol, rynki: RYNKI, mecze: [true, false, null, undefined].map((betbuilder, i) => ({ ...mecz(String(i), 2), betbuilder, typy: [[547, "1", null, 1.7, 1, 0.6, 0.02, 0, [], pk, "x"]] })) };
  assert.deepEqual(wejscieZTypow(t).mecze.map((m) => m.betbuilder), [true, false, null, null]);
});

test("betbuilder: łączna szansa z symulacji, nie iloczyn; kurs orientacyjny = iloczyn × Πp / szansa", () => {
  // 1 i powyżej 1,5 gola wspierają się (współczynnik > 1)
  const we = dane([w(0, 547, "1", null, 1.7, 0.6), w(0, 526, "pow", 1.5, 1.45, 0.72)], [mecz("1", 2)]);
  const r = zlozKupony(we, filtr(2.0, 3.0), TERAZ);
  const k = r.kupony[0]!;
  assert.equal(k.betbuilder, true);
  const m = k.mecze[0]!;
  assert.ok(m.wspolczynnik > 1.01, `współczynnik ${m.wspolczynnik}`);
  assert.ok(m.szansa > 0.6 * 0.72);
  assert.ok(m.szansa <= 0.6 + 1e-12);
  assert.ok(Math.abs(m.iloczyn - 1.7 * 1.45) < 1e-9);
  assert.ok(Math.abs(m.kurs - (m.iloczyn * 0.6 * 0.72) / m.szansa) < 1e-9);
  assert.ok(m.kurs < m.iloczyn);
  assert.equal(r.symulacji, 1);
  // bez betbuildera nie ma kuponu
  assert.equal(zlozKupony(we, filtr(2.0, 3.0, { betbuilder: false }), TERAZ).kupony.length, 0);
});

test("wykluczenia w meczu: jedna linia na rodzinę rynku (1 i 1X, powyżej 1,5 i 2,5)", () => {
  const we = dane(
    [w(0, 547, "1", null, 1.7, 0.6), w(0, 531, "1X", null, 1.25, 0.8), w(0, 526, "pow", 1.5, 1.3, 0.78), w(0, 526, "pow", 2.5, 1.9, 0.55)],
    [mecz("1", 2)],
  );
  const r = zlozKupony(we, filtr(1.5, 50), TERAZ);
  for (const k of r.kupony) {
    const kody = k.mecze[0]!.zdarzenia.map((z) => z.rynek);
    assert.ok(!(kody.includes(547) && kody.includes(531)), "1 i 1X razem");
    assert.ok(kody.filter((x) => x === 526).length <= 1, "dwie linie goli");
  }
  assert.equal(rodzina(RYNKI["547"]), rodzina(RYNKI["531"]));
  assert.notEqual(rodzina(RYNKI["526"]), rodzina(RYNKI["547"]));
});

test("pokrywające się zdarzenia (jedno wynika z drugiego) nie tworzą betbuildera", () => {
  // poniżej 4,5 gola prawie zawsze, gdy obie strzelą nie... użyjmy: powyżej 1,5 (526) i BTTS tak (540): BTTS ⇒ ≥2 gole
  const we = dane([w(0, 526, "pow", 1.5, 1.3, 0.75), w(0, 540, "tak", null, 1.9, 0.5)], [mecz("1", 2)]);
  const g = grupaMeczu(we, new Probki(we), [0, 1]);
  assert.equal(g, null);
});

test("filtry: flagi, value, min. pewność, okno, ligi", () => {
  const zd = [
    w(0, 547, "1", null, 1.6, 0.66, 0, ["brak_rynku"]),
    w(1, 547, "1", null, 1.7, 0.62, 0, ["podejrzane"]),
    w(2, 547, "1", null, 1.8, 0.5, 0), // value −10%
    w(3, 547, "1", null, 1.65, 0.61, 0),
  ];
  const we = dane(zd);
  const ids = (f: Partial<Filtr>) => zlozKupony(we, filtr(1.5, 2, f), TERAZ).kupony.map((k) => k.mecze[0]!.id).sort();
  // bez kontroli rynkiem (mecz 1): poza kuponami zawsze (2026-12-09), wraca tylko ze statystyką z listy bez-rynku.json
  assert.deepEqual(ids({}), ["4"]);
  assert.deepEqual(ids({ bezBrakuRynku: true }), ["4"]);
  assert.deepEqual(ids({ bezRynku: ["gole"] }), ["1", "4"]);
  assert.deepEqual(ids({ minPewnosc: 0.65, bezRynku: ["gole"] }), ["1"]);
  assert.deepEqual(ids({ tylkoValue: true, bezRynku: ["gole"] }), ["1", "4"].filter((id) => (id === "1" ? 0.66 * 1.6 > 1 : 0.61 * 1.65 > 1)));
  assert.deepEqual(ids({ okno: { od: TERAZ.toISOString(), do: new Date(TERAZ.getTime() + 2.5 * 3_600_000).toISOString() }, bezRynku: ["gole"] }), ["1"]);
  assert.deepEqual(ids({ ligi: ["polska-1"] }), []);
});

test("górna granica kursu jest twarda, 100+ bez górnej granicy", () => {
  const z: WierszK[] = [];
  for (let m = 0; m < 4; m++) z.push(w(m, 547, "2", null, 3.6 + m * 0.2, 0.3, 0));
  const we = dane(z);
  for (const k of zlozKupony(we, filtr(5, 10), TERAZ).kupony) assert.ok(k.kurs <= 10);
  const r = zlozKupony(we, filtr(100, null), TERAZ);
  assert.ok(r.kupony[0]!.kurs >= 100);
  assert.equal(r.kupony[0]!.zdarzen, 4);
});

test("maks. liczba zdarzeń", () => {
  const z: WierszK[] = [];
  for (let m = 0; m < 4; m++) z.push(w(m, 547, "1", null, 1.3, 0.79, 0));
  const we = dane(z);
  assert.equal(zlozKupony(we, filtr(2.5, 3.5), TERAZ).kupony[0]!.zdarzen, 4);
  assert.equal(zlozKupony(we, filtr(2.5, 3.5, { maksZdarzen: 3 }), TERAZ).kupony.length, 0);
});

test("deterministyczny: ten sam wynik przy ponownym liczeniu i na świeżych próbkach", () => {
  const we = dane([w(0, 547, "1", null, 1.7, 0.55), w(0, 526, "pow", 1.5, 1.45, 0.72), w(1, 547, "1", null, 1.5, 0.68), w(2, 526, "pon", 3.5, 1.4, 0.72)]);
  const a = zlozKupony(we, filtr(2.5, 5), TERAZ);
  const b = zlozKupony(we, filtr(2.5, 5), TERAZ, {}, new Probki(we));
  assert.deepEqual(a.kupony, b.kupony);
});

test("wejscieZTypow: odrzuca brak pewności, zwrot, podejrzane, brak_statystyk, mala_proba i brak historii", () => {
  const PK = [3, 5, 6, 10, 3, 5, 4, 5, 7, 10, 3, 5, 1, 2];
  const PK_MALO = [2, 3, 3, 4, 1, 2, 4, 5, 7, 10, 3, 5, 0, 0];
  const kol = ["rynek", "wybor", "linia", "kurs", "combinable", "pewnosc", "uczciwy", "value", "value_12", "p_model", "p_rynek", "zwrot", "flagi", "pokrycia", "etykieta", "opis"];
  const t = {
    wygenerowano: "x",
    kolumny_typu: kol,
    rynki: RYNKI,
    symulator: WSPOLNE,
    mecze: [
      {
        ...mecz("9", 2),
        typy: [
          [547, "1", null, 1.7, 1, 0.6, 1.67, 0.02, -0.1, 0.6, null, 0, [], PK, "G9: wygrana", ""],
          [547, "2", null, 4.5, 1, 0.25, 4, 0.12, 0, 0.25, null, 0, ["mala_proba"], PK, "A9: wygrana", ""],
          [526, "pon", 3.5, 1.4, 1, 0.75, 1.33, 0.05, 0, 0.75, null, 0, [], PK_MALO, "Gole: poniżej 3,5", ""],
          [526, "pon", 4.5, 1.2, 1, 0.86, 1.16, 0.03, 0, 0.86, null, 0, [], null, "Gole: poniżej 4,5", ""],
          [547, "X", null, 3.5, 1, null, null, null, null, null, null, 0, ["brak_statystyk"], null, "", ""],
          [526, "pow", 2.0, 1.9, 1, 0.55, 1.8, 0.04, -0.1, 0.5, null, 0.2, [], null, "", ""],
          [526, "pow", 2.5, 2.1, 1, 0.5, 2, 0.05, -0.1, 0.5, null, 0, ["podejrzane"], null, "", ""],
          [704, "pow", 9.5, 1.8, 0, 0.6, 1.7, 0.08, -0.05, 0.6, null, 0, ["brak_rynku"], PK, "Rożne: powyżej 9,5", ""],
        ],
      },
      { ...mecz("10", 3), typy: [[547, "1", null, 1.7, 1, null, null, null, null, null, null, 0, [], null, "", ""]] },
    ],
  };
  const we = wejscieZTypow(t);
  assert.equal(we.mecze.length, 1);
  assert.deepEqual(we.zdarzenia.map((x) => x[9]), ["G9: wygrana", "Rożne: powyżej 9,5"]);
  assert.deepEqual(Object.keys(we.rynki).sort(), ["547", "704"]);
});

test("okno „dziś” kończy się o 23:59:59 czasu polskiego", () => {
  assert.equal(koniecDniaPL(new Date("2026-12-05T10:00:00Z")).toISOString(), "2026-12-05T22:59:59.000Z");
  assert.equal(koniecDniaPL(new Date("2026-07-05T10:00:00Z")).toISOString(), "2026-07-05T21:59:59.000Z");
});

test("korekta szansy kuponu: przedział, interpolacja 10–100, skraje, value po korekcie", async () => {
  const { wspolczynnikKorekty, zKorekta } = await import("./kupony.ts");
  const kor = { wersja: 1, data: "2026-12-02", przedzialy: [
    { od: 2.5, do: 3.5, wspolczynnik: 0.8 }, { od: 3.5, do: 5, wspolczynnik: 0.9 }, { od: 5, do: 10, wspolczynnik: 0.95 }, { od: 100, do: null, wspolczynnik: 0.75 }] };
  assert.equal(wspolczynnikKorekty(3, kor), 0.8);
  assert.equal(wspolczynnikKorekty(1.8, kor), 0.8);
  assert.equal(wspolczynnikKorekty(250, kor), 0.75);
  assert.ok(Math.abs(wspolczynnikKorekty(Math.sqrt(1000), kor) - 0.85) < 1e-9); // połowa drogi 10→100 w log
  assert.equal(wspolczynnikKorekty(3, null), 1);
  const k = zKorekta({ kurs: 3, szansa: 0.4, value: 0.2, zdarzen: 1, betbuilder: false, mecze: [], klucz: "1" }, kor);
  assert.ok(Math.abs(k.szansa - 0.32) < 1e-12 && k.szansaSurowa === 0.4 && Math.abs(k.value - (0.32 * 3 - 1)) < 1e-12);
});

// ------------------------------------------------------------------ Model pokryć, SuperBets bez rynku, minimalny kurs (test/pokrycia)

import { readFileSync } from "node:fs";
import { DOP_POKRYCIA, DOP_SB_BEZ_RYNKU, DOP_STAT, MAKS_PEWNOSC_POKRYC, filtrujZdarzenia, oknaPowyzej, wejscieModelu } from "./kupony.ts";

// okna pokryć: [traf, n] × (f5, f10, dw5, dw10, h2h, górna)
const OKNA_DOBRE = [9, 10, 18, 20, 9, 10, 17, 20, 2, 2, 15, 20];
/** Wiersz z polami Modelu pokryć (10–14). */
const wp = (m: number, r: number, wy: string, l: number | null, k: number, p: number, pp: number | null, dop: number, flagi: string[] = [], c: 0 | 1 = 1, okna = OKNA_DOBRE): WierszK =>
  [...w(m, r, wy, l, k, p, c, flagi), pp, pp == null ? null : Math.round((pp * k - 1) * 1000) / 1000, pp ? Math.round(100 / pp) / 100 : null, okna, dop] as WierszK;

test("Model pokryć: zdarzenia z flagą „podejrzane” wykluczone jak w modelu statystycznym", () => {
  const we = dane([
    wp(0, 547, "1", null, 1.6, 0.66, 0.95, DOP_STAT | DOP_POKRYCIA, ["podejrzane"], 0),
    wp(1, 547, "1", null, 1.7, 0.62, 0.8, DOP_STAT | DOP_POKRYCIA, [], 0),
    wp(2, 547, "2", null, 1.8, 0.7, 0.9, DOP_STAT | DOP_POKRYCIA, [], 0),
  ]);
  for (const model of ["stat", "pokrycia"] as const) {
    const ids = filtrujZdarzenia(we, filtr(2.5, 3.5, { model }), TERAZ);
    assert.ok(!ids.includes(0), `${model}: podejrzane poza pulą`);
    assert.deepEqual(ids, [1, 2]);
  }
});

test("oknaPowyzej: wszystkie dostępne okna ≥ 70%, H2H liczy się od 3 meczów, puste okna pomijane", () => {
  assert.equal(oknaPowyzej(OKNA_DOBRE), true); // H2H 2/2: za mało meczów, pominięte
  assert.equal(oknaPowyzej([9, 10, 18, 20, 9, 10, 17, 20, 1, 3, 15, 20]), false); // H2H 1/3 < 70%
  assert.equal(oknaPowyzej([9, 10, 18, 20, 9, 10, 17, 20, 0, 0, 0, 0]), true); // brak H2H i górnej połowy
  assert.equal(oknaPowyzej([7, 10, 13, 20, 7, 10, 14, 20, 5, 5, 14, 20]), false); // f10 13/20 = 65%
  assert.equal(oknaPowyzej(null), false);
  assert.equal(oknaPowyzej([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), false);
});

test("Model pokryć: pewność i value z pól 10–11, tylko wiersze z DOP_POKRYCIA, pewność obcięta do 99%", () => {
  const we = dane([
    wp(0, 547, "1", null, 1.6, 0.66, 0.8, DOP_STAT | DOP_POKRYCIA, [], 0),
    wp(1, 547, "1", null, 1.7, 0.62, 1.0, DOP_STAT | DOP_POKRYCIA, [], 0),
    wp(2, 547, "2", null, 1.8, 0.0, 0.9, DOP_POKRYCIA, [], 0), // tylko Model pokryć
    wp(3, 547, "2", null, 1.9, 0.75, null, DOP_STAT, [], 0), // tylko statystyczny
  ]);
  const wm = wejscieModelu(we, "pokrycia");
  assert.equal(wm.zdarzenia[1]![6], MAKS_PEWNOSC_POKRYC);
  const r = zlozKupony(we, filtr(2.5, 3.5, { model: "pokrycia" }), TERAZ);
  const mecze = r.kupony.flatMap((k) => k.mecze.map((m) => m.id));
  assert.ok(!mecze.includes("4"), "wiersz bez pewności pokryć nie wchodzi do Modelu pokryć");
  const k = r.kupony[0]!;
  assert.deepEqual(k.mecze.map((m) => m.id), ["2", "3"]); // 0,99 × 0,9 przy 1,7 × 1,8 = 3,06
  assert.ok(Math.abs(k.szansa - 0.99 * 0.9) < 1e-9);
  // model statystyczny nie widzi wiersza tylko z pokryć
  const s = zlozKupony(we, filtr(2.5, 3.5), TERAZ);
  assert.ok(s.kupony.every((x) => x.mecze.every((m) => m.id !== "3")));
});

test("minimalny kurs zdarzenia: zdarzenia poniżej progu nie wchodzą do kuponu", () => {
  const z: WierszK[] = [];
  const mecze6 = [0, 1, 2, 3, 4, 5].map((m) => mecz(String(m + 1), m + 2));
  for (let m = 0; m < 6; m++) z.push(w(m, 547, "1", null, 1.08, 0.99, 0), w(m, 704, "pow", 8.5, 1.45, 0.72, 0));
  const bez = zlozKupony(dane(z, mecze6), filtr(2.5, 3.5), TERAZ);
  assert.ok(bez.kupony[0]!.mecze.some((m) => m.zdarzenia.some((x) => x.kurs < 1.1)));
  const z110 = zlozKupony(dane(z, mecze6), filtr(2.5, 3.5, { minKurs: 1.1 }), TERAZ);
  assert.ok(z110.kupony.length > 0);
  for (const k of z110.kupony) for (const m of k.mecze) for (const x of m.zdarzenia) assert.ok(x.kurs >= 1.1);
});

test("bez kontroli rynkiem: poza kuponami w obu modelach, także w BetBuilderze (decyzja 2026-12-09)", () => {
  const z: WierszK[] = [
    wp(0, 547, "1", null, 1.5, 0.72, 0.7, DOP_STAT | DOP_POKRYCIA),
    wp(0, 526, "pon", 4.5, 1.6, 0.9, 0.9, DOP_STAT | DOP_POKRYCIA | DOP_SB_BEZ_RYNKU, ["brak_rynku"]),
    wp(1, 526, "pon", 4.5, 1.7, 0.92, 0.9, DOP_STAT | DOP_POKRYCIA | DOP_SB_BEZ_RYNKU, ["brak_rynku"]),
    wp(2, 547, "1", null, 1.55, 0.7, 0.7, DOP_STAT | DOP_POKRYCIA),
    wp(3, 547, "1", null, 1.6, 0.7, 0.7, DOP_STAT | DOP_POKRYCIA),
  ];
  const bezRynku = (k: Kupon) => k.mecze.some((m) => m.zdarzenia.some((e) => e.flagi.includes("brak_rynku")));
  for (const model of ["stat", "pokrycia"] as const) {
    for (const rodzaj of ["dowolny", "tylko", "bez"] as const) {
      // dawny wyjątek (sbBezRynku, okna pokryć ≥ 70%) już nie działa
      const f = filtr(2.0, 6, { bezBrakuRynku: model === "stat", betbuilder: true, sbBezRynku: true, model, rodzaj });
      const r = zlozKupony(dane(z), f, TERAZ);
      assert.ok(r.kupony.every((k) => !bezRynku(k)), `${model} ${rodzaj}: zdarzenie bez rynku w kuponie`);
    }
  }
  // statystyka z listy bez-rynku.json wraca jak zwykłe zdarzenie (wyższa pewność wygrywa)
  const r = zlozKupony(dane(z), filtr(2.0, 6, { bezBrakuRynku: true, bezRynku: ["gole"] }), TERAZ);
  assert.ok(r.kupony.some(bezRynku));
});

test("SuperBets na ofercie z 2026-12-03: bez sprzecznych i nakładających się zdarzeń w grupie meczu", () => {
  const t = JSON.parse(readFileSync(new URL("./test/oferta-sb-2026-12-03.json", import.meta.url), "utf8"));
  const we = naLiscie(wejscieZTypow(t));
  assert.ok(we.zdarzenia.some((x) => (x[14] ?? 0) & DOP_SB_BEZ_RYNKU), "fixture ma zdarzenia SuperBets bez rynku");
  const teraz = new Date("2026-12-03T05:30:00Z");
  const pr = new Probki(we);
  const nur = we.mecze.findIndex((m) => m.gospodarz === "Nurnberg");
  const idx = (etykieta: string) => we.zdarzenia.findIndex((x) => x[0] === nur && x[9] === etykieta);
  // przykłady z oferty: nakładające się (dwie linie rożnych: powyżej 7,5 wynika z powyżej 6,5 prawie zawsze odwrotnie,
  // poniżej 14,5 i powyżej 6,5 to jedna rodzina), powiązane, ale dozwolone (wygrana gospodarza + rożne)
  const n1 = idx("Nurnberg: wygrana");
  const r65 = idx("Rożne: powyżej 6,5");
  const r75 = idx("Rożne: powyżej 7,5");
  const r145 = idx("Rożne: poniżej 14,5");
  assert.ok([n1, r65, r75, r145].every((i) => i >= 0));
  const fam = (i: number) => rodzina(we.rynki[String(we.zdarzenia[i]![1])]!);
  assert.equal(fam(r65), fam(r145)); // jedna linia na rodzinę rynku w meczu
  assert.equal(grupaMeczu(we, pr, [r65, r75]), null); // powyżej 7,5 ⇒ powyżej 6,5: odrzucone w symulacji
  assert.ok(grupaMeczu(we, pr, [n1, r65]) !== null);
  // pełne przeszukiwanie na wielu przedziałach: każda grupa meczu przechodzi wszystkie reguły
  for (const [od, do_] of [[1.5, 2.5], [2.5, 3.5], [3.5, 5], [5, 10], [10, 30]] as const) {
    for (const model of ["stat", "pokrycia"] as const) {
      const f: Filtr = { od, do: do_, okno: oknoCzasu("72h", teraz), bezBrakuRynku: true, betbuilder: true, sbBezRynku: true, model, minKurs: 1.1, maksZdarzen: 6 };
      for (const k of zlozKupony(we, f, teraz, {}, pr).kupony) {
        for (const m of k.mecze) {
          const ids = m.zdarzenia.map((x) => x.i);
          const rodziny = ids.map(fam);
          assert.equal(new Set(rodziny).size, rodziny.length, `${od}–${do_} ${model}: dwie linie jednej rodziny w meczu ${m.id}`);
          if (ids.length < 2) {
            if (model === "stat") assert.ok(!m.zdarzenia[0]!.flagi.includes("brak_rynku"), "zdarzenie bez rynku samo w meczu");
            continue;
          }
          for (let a = 0; a < ids.length; a++) for (let b = a + 1; b < ids.length; b++) {
            const ma = pr.maska(ids[a]!)!;
            const mb = pr.maska(ids[b]!)!;
            let ab = 0, pa = 0, pb = 0;
            for (let s = 0; s < pr.n; s++) {
              const A = (ma[s >>> 5]! >>> (s & 31)) & 1;
              const B = (mb[s >>> 5]! >>> (s & 31)) & 1;
              pa += A; pb += B; ab += A & B;
            }
            assert.ok(ab >= 10, "wykluczające się zdarzenia w SuperBets");
            assert.ok(ab < 0.99 * Math.min(pa, pb), "nakładające się zdarzenia w SuperBets");
          }
        }
      }
    }
  }
});

test("Rodzaj kuponu: „Tylko BetBuilder” składa wyłącznie grupy ≥ 2 zdarzeń z meczu, „Bez BetBuildera” po jednym", () => {
  const t = JSON.parse(readFileSync(new URL("./test/oferta-sb-2026-12-03.json", import.meta.url), "utf8"));
  const we = naLiscie(wejscieZTypow(t));
  const teraz = new Date("2026-12-03T05:30:00Z");
  const pr = new Probki(we);
  const sprzeczne = (k: { mecze: { zdarzenia: { i: number }[] }[] }) =>
    k.mecze.some((m) => m.zdarzenia.length > 1 && grupaMeczu(we, pr, m.zdarzenia.map((z) => z.i)) === null);
  for (const model of ["stat", "pokrycia"] as const) {
    const baza: Filtr = { od: 1.5, do: 5, okno: oknoCzasu("72h", teraz), minPewnosc: 0, bezBrakuRynku: model === "stat", sbBezRynku: true, model, minKurs: 1.1, bezRynku: WSZYSTKIE_BEZ_RYNKU };
    const tylko = zlozKupony(we, { ...baza, rodzaj: "tylko" }, teraz, {}, pr);
    if (model === "stat") assert.ok(tylko.kupony.length > 0, "fixture daje kupon Tylko BetBuilder");
    for (const k of tylko.kupony) {
      assert.ok(k.mecze.every((m) => m.zdarzenia.length >= 2 && m.betbuilder), `${model}: każdy mecz ma ≥ 2 zdarzenia`);
      assert.ok(!sprzeczne(k), `${model}: bez sprzecznych zdarzeń`);
      assert.ok(k.kurs >= 1.5 - 1e-9 && k.kurs <= 5 + 1e-9);
    }
    const bez = zlozKupony(we, { ...baza, rodzaj: "bez" }, teraz, {}, pr);
    if (model === "stat") assert.ok(bez.kupony.length > 0);
    for (const k of bez.kupony) assert.ok(k.mecze.every((m) => m.zdarzenia.length === 1) && !k.betbuilder, `${model}: bez BetBuildera`);
  }
});

test("BetBuilder, przypadek autora (oferta 2026-12-03): CD Nacional – Benfica, gole poniżej 5,5 + każda drużyna powyżej 5,5 strzałów", () => {
  const we = naLiscie(JSON.parse(readFileSync(new URL("./test/nacional-benfica-2026-12-03.json", import.meta.url), "utf8")) as WejscieK);
  const teraz = new Date("2026-12-03T19:40:00Z");
  // strzały bez kontroli rynkiem: do 2026-12-09 dopuszczone w BetBuilderze (okna pokryć ≥ 70%),
  // od tej decyzji poza kuponami; para wraca, gdy strzały trafią na listę bez-rynku.json
  const pr = new Probki(we);
  const g = grupaMeczu(we, pr, [0, 1]);
  assert.ok(g && !g.bezKorekty, "para z symulacji meczu");
  const f: Filtr = { od: 1.3, do: 1.5, okno: oknoCzasu("72h", teraz), minPewnosc: 0.7, bezBrakuRynku: true, betbuilder: true, sbBezRynku: true, model: "stat", minKurs: 1.1, rodzaj: "tylko", bezRynku: ["strzaly"] };
  assert.equal(zlozKupony(we, { ...f, bezRynku: undefined }, teraz, {}, pr).kupony.length, 0, "bez listy: strzały bez rynku poza kuponem");
  const r = zlozKupony(we, f, teraz, {}, pr);
  const k = r.kupony[0]!;
  assert.ok(k, "kupon Tylko BetBuilder");
  assert.deepEqual(k.mecze[0]!.zdarzenia.map((z) => z.etykieta).sort(), ["Gole: poniżej 5,5", "Każda drużyna powyżej 5,5 strzałów: tak"]);
  assert.ok(k.betbuilder && Math.abs(k.mecze[0]!.iloczyn - 1.15 * 1.22) < 1e-9);
  // bez BetBuildera samo zdarzenie bez kontroli rynkiem nie wchodzi
  const bez = zlozKupony(we, { ...f, od: 1.1, do: 1.5, rodzaj: "bez" }, teraz, {}, pr);
  assert.ok(bez.kupony.every((x) => x.mecze[0]!.zdarzenia[0]!.etykieta === "Gole: poniżej 5,5"));
});

test("BetBuilder bez wspólnej próbki symulatora: tylko różne statystyki, szansa = iloczyn, „bez korekty zależności”", () => {
  const bezSym = (id: string) => ({ ...mecz(id, 2), symulator: null });
  const we = dane([w(0, 547, "1", null, 1.7, 0.7, 0), w(0, 526, "pow", 1.5, 1.6, 0.75, 0)], [bezSym("1")]);
  we.zdarzenia.push(w(0, 704, "pow", 7.5, 1.5, 0.75, 0));
  const pr = new Probki(we);
  assert.equal(grupaMeczu(we, pr, [0, 1]), null, "1 i gole powyżej 1,5: ta sama statystyka, sprzeczności nie da się sprawdzić");
  const g = grupaMeczu(we, pr, [0, 2])!;
  assert.equal(g.bezKorekty, true);
  assert.ok(Math.abs(g.szansa - 0.7 * 0.75) < 1e-12 && Math.abs(g.kurs - 1.7 * 1.5) < 1e-12);
});

test("Alternatywy bez wspólnych meczów (decyzja 2026-12-04; oferta 2026-12-03: BetBuilder Pisa – Sampdoria był w każdym kuponie)", () => {
  const we = naLiscie(JSON.parse(readFileSync(new URL("./test/alternatywy-2026-12-03.json", import.meta.url), "utf8")) as WejscieK);
  const teraz = new Date("2026-12-03T19:40:00Z");
  const pr = new Probki(we);
  const mecze = (k: { mecze: { id: string }[] }) => new Set(k.mecze.map((m) => m.id));
  const rozlaczne = (a: Set<string>, b: Set<string>) => [...a].every((m) => !b.has(m));
  for (const rodzaj of ["dowolny", "tylko"] as const) {
    for (const [od, do_] of [[2.5, 3.5], [3.5, 5], [5, 10]] as const) {
      // grupy do 4 zdarzeń: przy domyślnych 2 (od 2026-12-09) w 5–10 starcza rozłącznych meczów tylko na jedną alternatywę
      const f: Filtr = { od, do: do_, okno: oknoCzasu("72h", teraz), minPewnosc: 0.7, bezBrakuRynku: true, betbuilder: true, sbBezRynku: true, model: "stat", minKurs: 1.1, rodzaj, maksBB: 4, bezRynku: WSZYSTKIE_BEZ_RYNKU };
      const k = zlozKupony(we, f, teraz, {}, pr).kupony;
      assert.equal(k.length, 3, `${rodzaj} ${od}: najlepszy i 2 alternatywy`);
      const [n, a1, a2] = k.map(mecze);
      assert.ok(rozlaczne(a1!, n!) && rozlaczne(a2!, n!), `${rodzaj} ${od}: alternatywa nie ma meczu najlepszego kuponu`);
      assert.ok(rozlaczne(a1!, a2!), `${rodzaj} ${od}: alternatywy nie mają wspólnego meczu`);
    }
  }
});

// ------------------------------------------------------------------ monotoniczność (2026-12-09)

/** Szansa najlepszego kuponu (0 = brak kuponu). */
// wąski beam (10 zamiast 200): gwarancja nie zależy od szerokości, a wąski łatwiej gubi kupony, więc test jest ostrzejszy
// Przy celu kursu kupon z okna [cel, cel +15%] jest lepszy niż każdy z okna ±15% (szerzej): ocena = szansa + 1 albo szansa.
const najlepsza = (we: WejscieK, f: Filtr, teraz: Date, pr: Probki) => {
  const k = zlozKupony(we, f, teraz, { szerokosc: 10, alternatyw: 0 }, pr).kupony[0];
  return k ? k.szansa + (k.szerzej ? 0 : 1) : 0;
};
/** Tolerancja: remis szansy do 0,05 pp. rozstrzyga value (tak wybiera algorytm), więc „najlepszy” może mieć szansę niższą o tyle. */
const TOL = 0.0005;

/** Przedział [od, do] albo cel kursu (liczba), min. kurs 1,15. */
function sprawdzMonotonicznosc(we: WejscieK, teraz: Date, opis: string, przedzialy: ([number, number | null] | number)[], model: "stat" | "pokrycia" = "stat") {
  const pr = new Probki(we);
  for (const x of przedzialy) {
    const [od, do_] = typeof x === "number" ? [x, x] : x;
    const baza: Filtr = { od, do: do_, ...(typeof x === "number" ? { cel: x } : {}), okno: oknoCzasu("72h", teraz), minPewnosc: 0.7, bezBrakuRynku: model === "stat", betbuilder: true, sbBezRynku: true, model, minKurs: 1.15, rodzaj: "dowolny" };
    const progi = [0.7, 0.75, 0.8, 0.85, 0.9].map((p) => najlepsza(we, { ...baza, minPewnosc: p }, teraz, pr));
    for (let j = 0; j + 1 < progi.length; j++) {
      assert.ok(progi[j]! >= progi[j + 1]! - TOL, `${opis} ${od}: od ${70 + 5 * j}% ${progi[j]} < od ${75 + 5 * j}% ${progi[j + 1]}`);
    }
    const dowolny = progi[0]!;
    for (const r of ["bez", "tylko"] as const) {
      const x = najlepsza(we, { ...baza, rodzaj: r, ...(r === "bez" ? { betbuilder: false } : {}) }, teraz, pr);
      assert.ok(dowolny >= x - TOL, `${opis} ${od}: Dowolny ${dowolny} < ${r} ${x}`);
    }
    const bb = [2, 3, 4, BB_DOWOLNIE].map((n) => najlepsza(we, { ...baza, maksBB: n }, teraz, pr));
    assert.ok(bb[2]! >= bb[1]! - TOL && bb[1]! >= bb[0]! - TOL, `${opis} ${od}: BetBuilder 2/3/4 ${bb}`);
    assert.ok(bb[3]! >= bb[2]! - TOL, `${opis} ${od}: BetBuilder dowolnie ${bb[3]} < do 4 ${bb[2]}`);
  }
}

test("warianty: ostrzejsze progi, mniejsze grupy BetBuilder i rodzaje kuponu w filtrze Dowolny", () => {
  const v = warianty(filtr(2.5, 3.5, { minPewnosc: 0.8, maksBB: 3, rodzaj: "dowolny" }));
  // progi 80, 85, 90 × (Dowolny 3 i 2, Tylko 3 i 2, Bez)
  assert.equal(v.length, 3 * 5);
  assert.deepEqual(v[0], { ...filtr(2.5, 3.5), minPewnosc: 0.8, maksBB: 3, rodzaj: "dowolny" }, "pierwszy przebieg = filtr użytkownika");
  assert.ok(v.every((x) => x.minPewnosc! >= 0.8 && x.maksBB! <= 3));
  assert.equal(warianty(filtr(2.5, 3.5, { minPewnosc: 0.9, betbuilder: false })).length, 1);
});

test("BetBuilder „Dowolnie” (0): limit = limit zdarzeń kuponu, przebiegi bez limitu oraz do 4, 3 i 2", () => {
  assert.equal(maksBB(filtr(2.5, 3.5, { maksBB: BB_DOWOLNIE })), MAKS_ZDARZEN);
  assert.equal(maksBB(filtr(2.5, 3.5, { maksBB: BB_DOWOLNIE, maksZdarzen: 5 })), 5);
  assert.equal(maksBB(filtr(2.5, 3.5)), 2, "brak pola = jak dotąd do 2 (kupony apki, zlecenia)");
  assert.equal(maksBB(filtr(2.5, 3.5, { maksBB: 9 })), 4);
  assert.deepEqual(rozmiaryBB(filtr(2.5, 3.5, { maksBB: BB_DOWOLNIE })), [BB_DOWOLNIE, 4, 3, 2]);
  assert.deepEqual(rozmiaryBB(filtr(2.5, 3.5, { maksBB: BB_DOWOLNIE, maksZdarzen: 3 })), [BB_DOWOLNIE, 2]);
  assert.deepEqual(rozmiaryBB(filtr(2.5, 3.5, { maksBB: 3 })), [3, 2]);
  const v = warianty(filtr(2.5, 3.5, { minPewnosc: 0.9, maksBB: BB_DOWOLNIE, rodzaj: "dowolny" }));
  // próg 90 × (Dowolny 0/4/3/2, Bez, Tylko 0/4/3/2)
  assert.equal(v.length, 9);
  assert.equal(v[0]!.maksBB, BB_DOWOLNIE, "pierwszy przebieg = filtr użytkownika");
});

test("monotoniczność na losowych ofertach: luźniejszy filtr nie daje gorszego najlepszego kuponu", () => {
  let ziarno = 12345;
  const los = () => ((ziarno = (Math.imul(ziarno, 1103515245) + 12345) >>> 0) / 2 ** 32);
  const rynki: [number, string, number | null][] = [
    [547, "1", null], [547, "2", null], [531, "1X", null], [531, "X2", null], [526, "pow", 1.5], [526, "pow", 2.5],
    [526, "pon", 3.5], [540, "tak", null], [540, "nie", null], [704, "pow", 7.5], [704, "pon", 11.5],
  ];
  for (let oferta = 0; oferta < 12; oferta++) {
    const meczow = 5 + Math.floor(los() * 5);
    const mecze = Array.from({ length: meczow }, (_, m) => mecz(String(m + 1), 2 + m));
    const z: WierszK[] = [];
    for (let m = 0; m < meczow; m++) {
      for (const [r, wy, l] of rynki) {
        if (los() < 0.45) continue;
        const k = Math.round((1.2 + los() * 0.7) * 100) / 100;
        const p = Math.min(0.96, Math.round((1 / k) * (0.97 + los() * 0.2) * 1000) / 1000);
        z.push(w(m, r, wy, l, k, p));
      }
    }
    sprawdzMonotonicznosc(dane(z, mecze), TERAZ, `oferta ${oferta}`, [[2.5, 3.5], [3.5, 5], [5, 10], 2.5, 3.5, 5]);
  }
});

test("monotoniczność na prawdziwej ofercie (2026-12-03), oba modele", () => {
  const we = naLiscie(JSON.parse(readFileSync(new URL("./test/alternatywy-2026-12-03.json", import.meta.url), "utf8")) as WejscieK);
  const teraz = new Date("2026-12-03T19:40:00Z");
  for (const model of ["stat", "pokrycia"] as const) sprawdzMonotonicznosc(we, teraz, `2026-12-03 ${model}`, [[2.5, 3.5], [3.5, 5], [5, 10], 2.5, 3.5, 5], model);
});

// ------------------------------------------------------------------ cel kursu, pewność automatyczna, limit statystyki (2026-12-11)

const STATY: Record<string, string> = { "547": "wynik", "531": "wynik", "526": "gole", "540": "gole", "704": "rozne" };
const grupyKuponu = (k: Kupon) => k.mecze.flatMap((m) => m.zdarzenia.map((x) => STATY[String(x.rynek)]!));
const ileNaStat = (k: Kupon) => grupyKuponu(k).reduce<Record<string, number>>((a, g) => ((a[g] = (a[g] ?? 0) + 1), a), {});

test("bez limitu statystyki (decyzja 2026-12-11 wieczorem): najlepsze pewności, także same rożne", () => {
  // rożne są najtańsze w szansie: kupon składa się z samych rożnych, a stare pole maksNaStatystyke nic nie zmienia
  const z: WierszK[] = [];
  for (let m = 0; m < 6; m++) z.push(w(m, 704, "pow", 7.5, 1.3, 0.82), w(m, 526, "pow", 1.5, 1.25, 0.78), w(m, 547, "1", null, 1.4, 0.7));
  const we = dane(z, [0, 1, 2, 3, 4, 5].map((m) => mecz(String(m + 1), m + 2)));
  const k = zlozKupony(we, filtr(3.5, 5, { maksBB: 3 }), TERAZ).kupony[0]!;
  assert.ok((ileNaStat(k).rozne ?? 0) > 2, "same rożne");
  const zPolem = zlozKupony(we, filtr(3.5, 5, { maksBB: 3, maksNaStatystyke: 1 }), TERAZ).kupony[0]!;
  assert.equal(zPolem.klucz, k.klucz, "maksNaStatystyke nie działa");
});

test("cel kursu: kupon w [cel, cel +15%], bez kuponu tam okno ±15% (szerzej)", () => {
  assert.deepEqual(oknaCelu(2.5), [{ od: 2.5, do: 2.875, szerzej: false }, { od: 2.125, do: 2.875, szerzej: true }]);
  const z: WierszK[] = [];
  for (let m = 0; m < 6; m++) z.push(w(m, 547, "1", null, 1.3 + m * 0.03, 0.74 - m * 0.01), w(m, 704, "pow", 8.5, 1.22, 0.8));
  const we = dane(z, [0, 1, 2, 3, 4, 5].map((m) => mecz(String(m + 1), m + 2)));
  for (const cel of [2.5, 3.5, 5]) {
    const r = zlozKupony(we, filtr(0, 0, { cel }), TERAZ);
    assert.ok(r.kupony.length > 0, `~${cel}`);
    for (const k of r.kupony) {
      assert.ok(k.kurs >= cel - 1e-9 && k.kurs <= cel * 1.15 + 1e-9, `~${cel}: ${k.kurs}`);
      assert.ok(!k.szerzej);
    }
  }
  // jedno zdarzenie 2,30: w [2,5; 2,875] nic, w ±15% jest
  const sam = zlozKupony(dane([w(0, 547, "2", null, 2.3, 0.45)]), filtr(0, 0, { cel: 2.5 }), TERAZ).kupony;
  assert.equal(sam.length, 1);
  assert.equal(sam[0]!.szerzej, true);
  assert.equal(zlozKupony(dane([w(0, 547, "2", null, 2.0, 0.5)]), filtr(0, 0, { cel: 2.5 }), TERAZ).kupony.length, 0, "poza ±15%");
});

test("pewność automatyczna: najwyższy próg z kuponem w tolerancji, alternatywy z niższych progów, próg na kuponie", () => {
  // mecze 1–2: zdarzenia 91% (para ~2,6); mecze 3–6: 76–79%
  const z: WierszK[] = [
    w(0, 547, "1", null, 1.6, 0.91), w(1, 547, "1", null, 1.62, 0.91),
    w(2, 547, "1", null, 1.6, 0.79), w(3, 547, "1", null, 1.62, 0.78), w(4, 547, "1", null, 1.6, 0.77), w(5, 547, "1", null, 1.63, 0.76),
  ];
  const we = dane(z, [0, 1, 2, 3, 4, 5].map((m) => mecz(String(m + 1), m + 2)));
  const r = zlozKupony(we, filtr(0, 0, { cel: 2.5, pewnoscAuto: true, minPewnosc: 0.7 }), TERAZ);
  assert.equal(r.kupony.length, 3);
  assert.equal(r.kupony[0]!.prog, 0.9);
  assert.deepEqual(r.kupony[0]!.mecze.map((m) => m.id), ["1", "2"]);
  assert.equal(r.kupony[1]!.prog, 0.75);
  assert.equal(r.kupony[2]!.prog, 0.75);
  const mecze = r.kupony.map((k) => new Set(k.mecze.map((m) => m.id)));
  for (let a = 0; a < 3; a++) for (let b = a + 1; b < 3; b++) assert.ok([...mecze[a]!].every((m) => !mecze[b]!.has(m)));
  // bez zdarzeń ≥ 70%: brak kuponu
  assert.equal(zlozKupony(dane([w(0, 547, "1", null, 1.6, 0.6), w(1, 547, "1", null, 1.6, 0.6)]), filtr(0, 0, { cel: 2.5, pewnoscAuto: true }), TERAZ).kupony.length, 0);
});

test("prawdziwa oferta (2026-12-03): kupony w tolerancji celu, oba modele (bez limitu statystyki)", () => {
  const we = naLiscie(JSON.parse(readFileSync(new URL("./test/alternatywy-2026-12-03.json", import.meta.url), "utf8")) as WejscieK);
  const teraz = new Date("2026-12-03T19:40:00Z");
  const pr = new Probki(we);
  for (const model of ["stat", "pokrycia"] as const) {
    for (const cel of [2.5, 3.5, 5]) {
      const f: Filtr = { od: 0, do: null, cel, pewnoscAuto: true, okno: oknoCzasu("72h", teraz), bezBrakuRynku: model === "stat", betbuilder: true, rodzaj: "dowolny", model, minKurs: 1.15 };
      const kupony = zlozKupony(we, f, teraz, {}, pr).kupony;
      assert.ok(kupony.length > 0, `${model} ~${cel}`);
      for (const k of kupony) {
        for (const m of k.mecze) for (const x of m.zdarzenia) assert.ok(statystykaRynku(we.rynki[String(x.rynek)]) !== "?");
        assert.ok(k.kurs >= cel * 0.85 - 1e-9 && k.kurs <= cel * 1.15 + 1e-9);
      }
    }
  }
});
