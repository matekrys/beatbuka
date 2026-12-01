// Test zgodności z Pythonem: node --experimental-strip-types --test symulator/symulator.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cdfPodzialu, cdfSumy, phi, rozlicz, symuluj, szansaLaczna, type Zdarzenie } from "./symulator.ts";

const wz = JSON.parse(readFileSync(new URL("./wzorzec.json", import.meta.url), "utf8"));
const N = 60000;

test("dystrybuanty i Φ", () => {
  assert.ok(Math.abs(phi(1.96) - 0.975) < 1e-4);
  assert.ok(Math.abs(phi(-1) - 0.158655) < 1e-5);
  const c = cdfSumy(2.5, null);
  assert.ok(Math.abs(c[0] - Math.exp(-2.5)) < 1e-12 && c[c.length - 1] === 1);
  const nb = cdfSumy(10, 5);
  assert.ok(Math.abs(nb[0] - Math.pow(5 / 15, 5)) < 1e-12);
  const bb = cdfPodzialu(4, 0.5, 2);
  // beta-dwumianowy(4, 1, 1) = jednostajny na 0..4
  assert.ok(Math.abs(bb[0] - 0.2) < 1e-9 && Math.abs(bb[2] - 0.6) < 1e-9);
});

test("rozliczenie: linie azjatyckie i połowy", () => {
  const st = { gole_g: 2, gole_a: 1, gole_g_1p: 0, gole_a_1p: 1 };
  const z = (typ: string, wybor: string, linia: number | null = null, zakres: Zdarzenie["zakres"] = "mecz"): Zdarzenie =>
    ({ statystyka: "gole", zakres, podmiot: "suma", typ, wybor, linia });
  assert.equal(rozlicz(z("handicap_azj", "1", -1), st), "Z");
  assert.equal(rozlicz(z("handicap_azj", "1", -1.25), st), "PP");
  assert.equal(rozlicz(z("handicap_azj", "1", -0.75), st), "PW");
  assert.equal(rozlicz(z("ou", "pow", 2.75), st), "PW");
  assert.equal(rozlicz(z("polowa_mecz", "2/1"), st), "W");
  assert.equal(rozlicz(z("ktora_polowa", "2p"), st), "W");
  assert.equal(rozlicz(z("1x2", "1", null, "2p"), st), "W");
  assert.equal(rozlicz(z("multi", "3+"), st), "W");
  assert.equal(rozlicz({ ...z("ou", "pow", 0.5), statystyka: "rozne" }, st), "RECZNIE");
});

test("marginesy symulacji = dokładne szanse z Pythona", () => {
  const probka = symuluj(wz.mecz, wz.wspolne, N, 7);
  for (const { zdarzenie, p } of wz.pojedyncze) {
    // pewność wg kontraktu: wygrana / (wygrana + przegrana), połówki po pół
    let wy = 0, pr = 0;
    for (const st of probka) {
      const r = rozlicz(zdarzenie, st);
      if (r === "W") wy += 1; else if (r === "PW") wy += 0.5; else if (r === "P") pr += 1; else if (r === "PP") pr += 0.5;
    }
    const pew = wy / (wy + pr);
    assert.ok(Math.abs(pew - p) < 0.012, `${JSON.stringify(zdarzenie)}: TS ${pew.toFixed(4)} vs Python ${p.toFixed(4)}`);
  }
});

test("łączna szansa = Python (zależności z kopuły)", () => {
  for (const l of wz.laczne) {
    const zd = l.zdarzenia.map((z: Zdarzenie, i: number) => ({ zdarzenie: z, pewnosc: l.p_kazde[i] }));
    const w = szansaLaczna(zd, wz.mecz, wz.wspolne, { losowania: N, ziarno: 3 });
    assert.ok(Math.abs(w.pSymRazem - l.p_razem) < 0.012, `razem TS ${w.pSymRazem} vs Python ${l.p_razem}`);
    // przy pewnościach równych symulacji wynik = P_sym(razem)
    assert.ok(Math.abs(w.szansa - w.pSymRazem) < 0.012);
  }
});

test("różne mecze / brak zależności: współczynnik ≈ 1, wynik obcięty do minimum", () => {
  const wsp = { ...wz.wspolne, korelacje: wz.wspolne.korelacje.map((r: number[], i: number) => r.map((_x, j) => (i === j ? 1 : 0))) };
  const a: Zdarzenie = { statystyka: "kartki", zakres: "mecz", podmiot: "suma", typ: "ou", wybor: "pow", linia: 3.5 };
  const b: Zdarzenie = { statystyka: "celne", zakres: "mecz", podmiot: "suma", typ: "ou", wybor: "pow", linia: 8.5 };
  const w = szansaLaczna([{ zdarzenie: a, pewnosc: 0.5 }, { zdarzenie: b, pewnosc: 0.6 }], wz.mecz, wsp, { losowania: N });
  assert.ok(Math.abs(w.wspolczynnik - 1) < 0.04, String(w.wspolczynnik));
  const c: Zdarzenie = { statystyka: "gole", zakres: "mecz", podmiot: "suma", typ: "ou", wybor: "pow", linia: 1.5 };
  const d: Zdarzenie = { ...c, linia: 0.5 };
  const w2 = szansaLaczna([{ zdarzenie: c, pewnosc: 0.7 }, { zdarzenie: d, pewnosc: 0.9 }], wz.mecz, wz.wspolne, { losowania: 20000 });
  assert.ok(w2.szansa <= 0.7 + 1e-12);
});
