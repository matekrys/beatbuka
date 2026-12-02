// Pomiar czasu algorytmu na pełnym typy.json: node --experimental-strip-types kupony/pomiar.ts <typy.json> [teraz ISO]
import { readFileSync } from "node:fs";
import { PRZEDZIALY, Probki, oknoCzasu, wejscieZTypow, zlozKupony } from "./kupony.ts";

const typy = JSON.parse(readFileSync(process.argv[2]!, "utf8"));
const teraz = new Date(process.argv[3] ?? typy.wygenerowano);
let t0 = performance.now();
const we = wejscieZTypow(typy);
console.log(`wejście: ${we.mecze.length} meczów, ${we.zdarzenia.length} zdarzeń z ${typy.mecze.reduce((a: number, m: any) => a + m.typy.length, 0)} (${(performance.now() - t0).toFixed(0)} ms), JSON ${(JSON.stringify(we).length / 1e6).toFixed(2)} MB`);
for (const okno of ["dzis", "72h"] as const) {
  const probki = new Probki(we);
  for (const bb of [true, false]) {
    for (const p of PRZEDZIALY) {
      const w = zlozKupony(we, { od: p.od, do: p.do, okno: oknoCzasu(okno, teraz), betbuilder: bb }, teraz, {}, probki);
      const k = w.kupony[0];
      console.log(`${okno} bb=${bb ? 1 : 0} ${p.nazwa.padEnd(8)} ${String(w.czas_ms).padStart(5)} ms  zdarzeń ${w.zdarzen} kand ${w.kandydatow} sym ${w.symulacji}  ` +
        (k ? `kurs ${k.kurs.toFixed(2)} szansa ${(k.szansa * 100).toFixed(1)}% value ${(k.value * 100).toFixed(1)}% zdarzeń ${k.zdarzen} bb ${k.betbuilder} alt ${w.kupony.length - 1}` : "brak"));
    }
  }
}
