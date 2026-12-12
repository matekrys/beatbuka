// Kupony z wiersza poleceń (skrypty GitHub Actions, backtest). Ten sam kod co w przeglądarce.
//
//   node --experimental-strip-types kupony/cli.ts --typy data/wyjscie/typy.json --zadania zadania.json [--teraz ISO] [--bez-korekty] [--bez-historii]
//
// Szansa i value kuponów są po korekcie z kupony/korekta.json (szansa_surowa obok); --bez-korekty: surowe (backtest).
//
// zadania.json: [{"id": "...", "filtr": {Filtr}, "przedzial": "2,5–3,5"}]  (albo {"zadania": [...]})
// Wejście może być też odchudzonym plikiem strony: --wejscie web/public/dane/kupony.json.
// Wynik na stdout: {"wersja", "teraz", "wyniki": [{"id", "przedzial", "zdarzen", "kandydatow", "czas_ms",
//                   "kupony": [{"kurs", "szansa", "value", "betbuilder", "prog", "szerzej"?, "zdarzenia": [format POST /kupony]}]}]}
// Filtr może mieć cel kursu (`cel`, okna [cel, cel +15%], potem ±15%) zamiast `od`/`do`.
import { readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { Probki, WERSJA, wejscieZTypow, zKorekta, zdarzeniaDoBramki, zlozKupony, type Filtr, type Korekta, type WejscieK } from "./kupony.ts";

/** Korekta szansy kuponu (kupony/korekta.json); brak pliku = bez korekty. */
export function wczytajKorekte(): Korekta | null {
  try {
    return JSON.parse(readFileSync(new URL("./korekta.json", import.meta.url), "utf8"));
  } catch {
    return null;
  }
}

export interface Zadanie {
  id: string;
  filtr: Filtr;
  przedzial?: string;
}

export function uruchom(we: WejscieK, zadania: Zadanie[], teraz: Date, korekta: Korekta | null = null) {
  const probki = new Probki(we);
  return {
    wersja: WERSJA,
    teraz: teraz.toISOString(),
    wyniki: zadania.map((z) => {
      const w = zlozKupony(we, z.filtr, teraz, {}, probki);
      return {
        id: z.id,
        przedzial: z.przedzial ?? null,
        zdarzen: w.zdarzen,
        kandydatow: w.kandydatow,
        czas_ms: w.czas_ms,
        kupony: w.kupony.map((x) => zKorekta(x, korekta)).map((k) => ({
          kurs: Math.round(k.kurs * 100) / 100,
          szansa: Math.round(k.szansa * 10000) / 10000,
          szansa_surowa: Math.round(k.szansaSurowa * 10000) / 10000,
          value: Math.round(k.value * 1000) / 1000,
          betbuilder: k.betbuilder,
          klucz: k.klucz,
          prog: k.prog ?? null,
          ...(k.szerzej ? { szerzej: true } : {}),
          zdarzenia: zdarzeniaDoBramki(we, k),
        })),
      };
    }),
  };
}

const glowny = (() => {
  try {
    return realpathSync(process.argv[1] ?? "") === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();
if (glowny) {
  const { values } = parseArgs({ options: { typy: { type: "string" }, wejscie: { type: "string" }, zadania: { type: "string" }, teraz: { type: "string" }, "bez-korekty": { type: "boolean" }, "bez-historii": { type: "boolean" } } });
  if ((!values.typy && !values.wejscie) || !values.zadania) {
    console.error("Użycie: cli.ts --typy typy.json | --wejscie kupony.json --zadania zadania.json [--teraz ISO]");
    process.exit(2);
  }
  const we: WejscieK = values.typy ? wejscieZTypow(JSON.parse(readFileSync(values.typy, "utf8")), { wymagajHistorii: !values["bez-historii"] }) : JSON.parse(readFileSync(values.wejscie!, "utf8"));
  const z = JSON.parse(readFileSync(values.zadania, "utf8"));
  const bezKorekty = process.argv.includes("--bez-korekty");
  const wynik = uruchom(we, Array.isArray(z) ? z : z.zadania, values.teraz ? new Date(values.teraz) : new Date(), bezKorekty ? null : wczytajKorekte());
  process.stdout.write(JSON.stringify(wynik) + "\n");
}
