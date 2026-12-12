import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { terminPobrania, uruchomPobieranie } from "../src/pobieranie";
import { zaleznosci } from "./pomoc";

const DANE = "https://raw.githubusercontent.com/matekrys/beatbuka/dane/data/wyjscie/";
const WF = "https://api.github.com/repos/matekrys/beatbuka/actions/workflows/pobierz-dane.yml";

function swiat(teraz: string, daneUtc: string, opcje: { trwa?: boolean; gh?: number } = {}) {
  const z = zaleznosci(teraz, {
    [`${DANE}przebieg.json`]: () => Response.json({ czas_utc: daneUtc }),
    [`${WF}/runs`]: () => Response.json({ workflow_runs: [{ status: opcje.trwa ? "in_progress" : "completed" }] }),
    [`${WF}/dispatches`]: () => new Response(null, { status: opcje.gh ?? 204 }),
  });
  return { z, start: () => z.wywolania.filter((q) => q.url === `${WF}/dispatches`) };
}

describe("termin pobrania danych", () => {
  it.each([
    ["2026-12-12T03:07:00Z", null], // 4:07 zimą
    ["2026-12-12T04:07:00Z", "2026-12-12T04:00:00.000Z"], // 5:07 zimą
    ["2027-07-02T03:07:00Z", "2027-07-02T03:00:00.000Z"], // 5:07 latem
    ["2027-03-28T03:07:00Z", "2027-03-28T03:00:00.000Z"], // dzień zmiany czasu na letni
    ["2026-12-12T06:07:00Z", "2026-12-12T04:00:00.000Z"], // 7:07: jeszcze ponawia
    ["2026-12-12T07:07:00Z", null], // 8:07: już nie
    ["2026-12-12T10:07:00Z", "2026-12-12T10:00:00.000Z"], // 11:07
    ["2026-12-12T15:07:00Z", "2026-12-12T15:00:00.000Z"], // 16:07
    ["2026-12-12T20:07:00Z", null], // 21:07
  ])("%s → %s", (teraz, oczek) => {
    expect(terminPobrania("5,11,16", new Date(teraz))?.toISOString() ?? null).toBe(oczek);
  });

  it("pusta albo brakująca zmienna wyłącza wyzwalacz", () => {
    expect(terminPobrania("", new Date("2026-12-12T04:07:00Z"))).toBeNull();
    expect(terminPobrania(undefined, new Date("2026-12-12T04:07:00Z"))).toBeNull();
  });
});

describe("cron bramki budzi „Pobierz dane”", () => {
  it("5:07, dane z wczoraj: jedno uruchomienie w trybie auto", async () => {
    const { z, start } = swiat("2026-12-12T04:07:00Z", "2026-12-11T19:18:16Z");
    expect(await uruchomPobieranie(env, z)).toBe("uruchomiono");
    expect(start()).toHaveLength(1);
    expect(await start()[0]!.json()).toEqual({ ref: "main", inputs: { migawka: "auto", tryb: "auto" } });
  });

  it("11:07, dane z 5:08: odświeżenie", async () => {
    const { z, start } = swiat("2026-12-12T10:07:00Z", "2026-12-12T04:08:00Z");
    expect(await uruchomPobieranie(env, z)).toBe("uruchomiono");
    expect(start()).toHaveLength(1);
  });

  it("6:07, dane już z dzisiejszego terminu: nic", async () => {
    const { z, start } = swiat("2026-12-12T05:07:00Z", "2026-12-12T04:08:00Z");
    expect(await uruchomPobieranie(env, z)).toBe("dane są już z tego terminu");
    expect(start()).toHaveLength(0);
  });

  it("cron GitHuba ruszył pierwszy: bez drugiego uruchomienia", async () => {
    const { z, start } = swiat("2026-12-12T04:07:00Z", "2026-12-11T19:18:16Z", { trwa: true });
    expect(await uruchomPobieranie(env, z)).toBe("przebieg jest w toku");
    expect(start()).toHaveLength(0);
  });

  it("błąd GitHuba: czytelny powód, ponowienie godzinę później", async () => {
    const { z, start } = swiat("2026-12-12T04:07:00Z", "2026-12-11T19:18:16Z", { gh: 401 });
    expect(await uruchomPobieranie(env, z)).toContain("token GitHuba");
    z.ustawCzas("2026-12-12T05:07:00Z");
    await uruchomPobieranie(env, z);
    expect(start()).toHaveLength(2);
  });

  it("poza terminami nie pyta o nic", async () => {
    const { z } = swiat("2026-12-12T20:07:00Z", "2026-12-11T19:18:16Z");
    expect(await uruchomPobieranie(env, z)).toBe("nie o tej porze");
    expect(z.wywolania).toHaveLength(0);
  });
});
