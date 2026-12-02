// Zgodność: skrypt Actions (CLI w osobnym procesie Node) i przeglądarka (zlozKupony na kupony.json po JSON)
// dają ten sam wynik na tym samym pliku. Próbka: 8 meczów z oferty 2026-12-02 (kupony/test/typy-probka.json).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { uruchom, wczytajKorekte, type Zadanie } from "./cli.ts";
import { PRZEDZIALY, oknoCzasu, wejscieZTypow, zlozKupony, type WejscieK } from "./kupony.ts";

const PLIK = new URL("./test/typy-probka.json", import.meta.url).pathname;
const TERAZ = new Date("2026-12-02T07:00:00Z");
const zadania: Zadanie[] = PRZEDZIALY.flatMap((p) => [
  { id: `${p.id}`, przedzial: p.nazwa, filtr: { od: p.od, do: p.do, okno: oknoCzasu("dzis", TERAZ) } },
  { id: `${p.id}-apka`, przedzial: p.nazwa, filtr: { od: p.od, do: p.do, okno: oknoCzasu("dzis", TERAZ), bezBrakuRynku: true, betbuilder: false } },
]);
const bezCzasu = (w: any) => ({ ...w, wyniki: w.wyniki.map(({ czas_ms: _, ...r }: any) => r) });

test("CLI (Node, osobny proces) = funkcja przeglądarki na kupony.json", () => {
  const kat = mkdtempSync(join(tmpdir(), "kupony-"));
  writeFileSync(join(kat, "zadania.json"), JSON.stringify(zadania));
  const cli = JSON.parse(
    execFileSync(process.execPath, ["--experimental-strip-types", "--no-warnings", new URL("./cli.ts", import.meta.url).pathname, "--typy", PLIK, "--zadania", join(kat, "zadania.json"), "--teraz", TERAZ.toISOString()], { encoding: "utf8" }),
  );
  // przeglądarka dostaje odchudzony plik po serializacji (web/public/dane/kupony.json)
  const weStrony: WejscieK = JSON.parse(JSON.stringify(wejscieZTypow(JSON.parse(readFileSync(PLIK, "utf8")))));
  // strona dostaje korektę w kupony.json (ten sam plik kupony/korekta.json)
  const strona = uruchom(weStrony, zadania, TERAZ, JSON.parse(JSON.stringify(wczytajKorekte())));
  assert.deepEqual(bezCzasu(cli), bezCzasu(strona));
  // i to są prawdziwe kupony
  const ile = cli.wyniki.filter((w: any) => w.kupony.length).length;
  assert.ok(ile >= 6, `kupony w ${ile} z ${zadania.length} zadań`);
  for (const w of cli.wyniki) {
    const z = zadania.find((x) => x.id === w.id)!;
    for (const k of w.kupony) {
      assert.ok(k.kurs >= z.filtr.od - 0.005 && (z.filtr.do == null || k.kurs <= z.filtr.do + 0.005));
      if (w.id.endsWith("apka")) assert.equal(k.betbuilder, false);
    }
  }
});

test("pojedyncze wywołanie strony = wynik z kompletu zadań (wspólne próbki nie zmieniają wyniku)", () => {
  const we = wejscieZTypow(JSON.parse(readFileSync(PLIK, "utf8")));
  const komplet = uruchom(we, zadania, TERAZ);
  for (const z of zadania) {
    const sam = zlozKupony(we, z.filtr, TERAZ);
    assert.deepEqual(sam.kupony.map((k) => k.klucz), komplet.wyniki.find((w) => w.id === z.id)!.kupony.map((k: any) => k.klucz));
  }
});
