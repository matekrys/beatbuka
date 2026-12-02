// node --experimental-strip-types --test kupony/kupony.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  Probki,
  grupaMeczu,
  koniecDniaPL,
  oknoCzasu,
  rodzina,
  rozneOdSiebie,
  wejscieZTypow,
  zlozKupony,
  type Filtr,
  type WejscieK,
  type WierszK,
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
});
// [mecz, rynek, wybór, linia, kurs, combinable, pewność, value, flagi, etykieta]
const w = (m: number, r: number, wy: string, l: number | null, k: number, p: number, c: 0 | 1 = 1, flagi: string[] = []): WierszK =>
  [m, r, wy, l, k, c, p, Math.round((p * k - 1) * 1000) / 1000, flagi, `${r}:${wy}${l ?? ""}`];

function dane(zdarzenia: WierszK[], mecze = [mecz("1", 2), mecz("2", 3), mecz("3", 4), mecz("4", 5)]): WejscieK {
  return { format: 1, wygenerowano: TERAZ.toISOString(), rynki: RYNKI, symulator: WSPOLNE, mecze, zdarzenia };
}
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

test("alternatywy różnią się od najlepszego i od siebie co najmniej 2 zdarzeniami", () => {
  const z: WierszK[] = [];
  for (let m = 0; m < 4; m++) z.push(w(m, 547, "1", null, 1.3 + m * 0.05, 0.74 - m * 0.02, 0), w(m, 704, "pow", 8.5, 1.4, 0.7, 0));
  const r = zlozKupony(dane(z), filtr(2.5, 3.5), TERAZ);
  assert.equal(r.kupony.length, 3);
  const idx = r.kupony.map((k) => k.mecze.flatMap((m) => m.zdarzenia.map((x) => x.i)));
  assert.ok(rozneOdSiebie(idx[0]!, idx[1]!));
  assert.ok(rozneOdSiebie(idx[0]!, idx[2]!));
  assert.ok(rozneOdSiebie(idx[1]!, idx[2]!));
  assert.ok(r.kupony[0]!.szansa >= r.kupony[1]!.szansa && r.kupony[1]!.szansa >= r.kupony[2]!.szansa);
});

test("rozneOdSiebie: zamiana jednego zdarzenia to za mało", () => {
  assert.equal(rozneOdSiebie([1, 2, 3], [1, 2, 4]), false);
  assert.equal(rozneOdSiebie([1, 2, 3], [1, 4, 5]), true);
  assert.equal(rozneOdSiebie([1, 2], [1, 2, 3, 4]), true);
  assert.equal(rozneOdSiebie([1], [2]), true);
});

test("bez tagu combinable najwyżej jedno zdarzenie z meczu", () => {
  const we = dane([w(0, 547, "1", null, 1.7, 0.7, 0), w(0, 526, "pow", 1.5, 1.6, 0.75, 0)], [mecz("1", 2)]);
  const r = zlozKupony(we, filtr(2.5, 3.5), TERAZ);
  assert.equal(r.kupony.length, 0);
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
  assert.deepEqual(ids({}), ["1", "4"]);
  assert.deepEqual(ids({ bezBrakuRynku: true }), ["4"]);
  assert.deepEqual(ids({ minPewnosc: 0.65 }), ["1"]);
  assert.deepEqual(ids({ tylkoValue: true }), ["1", "4"].filter((id) => (id === "1" ? 0.66 * 1.6 > 1 : 0.61 * 1.65 > 1)));
  assert.deepEqual(ids({ okno: { od: TERAZ.toISOString(), do: new Date(TERAZ.getTime() + 2.5 * 3_600_000).toISOString() } }), ["1"]);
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
