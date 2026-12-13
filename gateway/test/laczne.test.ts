import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { sprzataj } from "../src/app";
import { TEMPO_IP_NA_MINUTE, TEMPO_NA_MINUTE } from "../src/laczne";
import { wywolaj, zaleznosci } from "./pomoc";

const BUK = "https://production-superbet-bmb.freetls.fastly.net/";
const DANE = "https://raw.githubusercontent.com/matekrys/beatbuka/dane/data/wyjscie/laczone/";
const A = "704|pow|8.5";
const B = "547|1|";
const C = "526|pon|3.5";
const lista = () => Response.json({ format: 1, zdarzenia: { [A]: "uuid-a", [B]: "uuid-b", [C]: "uuid-c" } });
const aktywny = (price: number) => () => Response.json({ status: "ACTIVE", statusReason: "UNSPECIFIED", price });
const zap = (zdarzenia: string[], mecz = "123") => ({ mecz, zdarzenia });
const pytania = (z: ReturnType<typeof zaleznosci>) => z.wywolania.filter((r) => r.url.startsWith(BUK));
let nr = 0;
/** Każdy test ma własną minutę i mecz, żeby liczniki i pamięć podręczna się nie mieszały. */
const start = (buk: (r: Request) => Response | Promise<Response>, dane: (r: Request) => Response = lista) =>
  zaleznosci(new Date(Date.UTC(2026, 11, 14, 10, 30 * ++nr)).toISOString(), { [BUK]: buk, [DANE]: dane });
const post = (z: ReturnType<typeof zaleznosci>, grupy: unknown, ip?: string) => wywolaj(z, "POST", "/kursy/laczne", { body: { grupy }, ip });

describe("POST /kursy/laczne", () => {
  it("prawdziwy kurs bez logowania; drugie zapytanie (inna kolejność) z pamięci, po 10 min od nowa", async () => {
    const z = start(aktywny(3.75));
    const r = await post(z, [zap([A, B])]);
    expect(r.status).toBe(200);
    expect(r.json.kursy).toEqual([{ mecz: "123", zdarzenia: [A, B], stan: "dostepny", kurs: 3.75 }]);
    const u = new URL(pytania(z)[0]!.url);
    expect(Object.fromEntries(u.searchParams)).toEqual({ match_id: "123", selected_odds_uuids: "uuid-a,uuid-b", lang: "pl-PL", target: "SB_PL" });
    expect((await post(z, [zap([B, A])])).json.kursy[0].kurs).toBe(3.75);
    expect(pytania(z)).toHaveLength(1);
    z.ustawCzas(new Date(z.teraz().getTime() + 11 * 60_000).toISOString());
    await post(z, [zap([A, B])]);
    expect(pytania(z)).toHaveLength(2);
  });

  it("odpowiedź nie zdradza nazwy bukmachera ani identyfikatorów", async () => {
    const r = await post(start(aktywny(2)), [zap([A, B], "77")]);
    expect(JSON.stringify(r.json)).not.toMatch(/superbe|uuid/i);
  });

  it("zablokowany zestaw: niedostępny, bez kursu (price: 1 i price: 900 to nie kurs)", async () => {
    for (const price of [1, 900]) {
      const r = await post(start(() => Response.json({ status: "BLOCKED", statusReason: "CONFLICTING_LEGS", price })), [zap([A, B], `20${price}`)]);
      expect(r.json.kursy[0]).toMatchObject({ stan: "niedostepny", kurs: null });
    }
  });

  it("zdarzenie spoza listy meczu: niedostępny bez pytania bukmachera; zniknęło z listy (404) też", async () => {
    const z = start(aktywny(2));
    expect((await post(z, [zap([A, "999|tak|"], "31"), zap([A, "constructor"], "31")])).status).toBe(400);
    expect((await post(z, [zap([A, "999|tak|"], "31")])).json.kursy[0].stan).toBe("niedostepny");
    expect(pytania(z)).toHaveLength(0);
    const z2 = start(() => Response.json({ errorCode: "ODD_NOT_FOUND" }, { status: 404 }));
    expect((await post(z2, [zap([A, B], "32")])).json.kursy[0].stan).toBe("niedostepny");
  });

  it("awaria, odmowa, zły format, ACTIVE bez sensownego kursu i brak pliku meczu: nieznany, niezapamiętany", async () => {
    const zle: ((r: Request) => Response)[] = [
      () => new Response("x", { status: 503 }), () => Response.json({}, { status: 403 }), () => new Response("<html>"),
      () => Response.json({ status: "ACTIVE", price: 1 }), () => Response.json({ status: "ACTIVE" }), () => { throw new Error("sieć"); },
    ];
    for (const [i, f] of zle.entries()) {
      const r = await post(start(f), [zap([A, B], `40${i}`)]);
      expect(r.status).toBe(200);
      expect(r.json.kursy[0]).toMatchObject({ stan: "nieznany", kurs: null });
      expect((await post(start(aktywny(2.2)), [zap([A, B], `40${i}`)])).json.kursy[0].kurs).toBe(2.2);
    }
    const z = start(aktywny(2), () => new Response("nie ma", { status: 404 }));
    expect((await post(z, [zap([A, B], "50")])).json.kursy[0].stan).toBe("nieznany");
    expect(pytania(z)).toHaveLength(0);
  });

  it("po 2 błędach z rzędu minuta przerwy w pytaniach", async () => {
    const z = start(() => new Response("x", { status: 500 }));
    const r = await post(z, [zap([A, B], "61"), zap([A, C], "61"), zap([B, C], "61")]);
    expect(r.json.kursy.map((k: any) => k.stan)).toEqual(["nieznany", "nieznany", "nieznany"]);
    expect(pytania(z)).toHaveLength(2);
    await post(z, [zap([A, B], "61")]);
    expect(pytania(z)).toHaveLength(2);
  });

  it("limit z jednego adresu i limit łączny na minutę: reszta zestawów nieznana, bez błędu", async () => {
    const z = start(aktywny(2));
    let m = 7000;
    const seria = async (ip: string, ile: number) => {
      const stany: string[] = [];
      for (let i = 0; i < ile; i += 10) stany.push(...(await post(z, Array.from({ length: 10 }, () => zap([A, B], String(++m))), ip)).json.kursy.map((k: any) => k.stan));
      return stany.filter((s) => s === "dostepny").length;
    };
    expect(await seria("9.9.9.1", 50)).toBe(TEMPO_IP_NA_MINUTE);
    expect(await seria("9.9.9.2", 30)).toBe(TEMPO_NA_MINUTE - TEMPO_IP_NA_MINUTE);
    expect(pytania(z)).toHaveLength(TEMPO_NA_MINUTE);
  });

  it("złe zapytania: 400", async () => {
    const z = start(aktywny(2));
    for (const g of [undefined, [], [zap([A])], [zap([A, A])], [zap([A, B], "../x")], [zap([A, "a b"])], [zap([A, 5 as never])], [null], Array(16).fill(zap([A, B]))]) {
      const r = await post(z, g);
      expect(r.status).toBe(400);
      expect(r.json.blad).toBe("zle_zestawy");
    }
    expect(z.wywolania).toHaveLength(0);
  });

  it("sprzątanie usuwa stare wpisy", async () => {
    const z = start(aktywny(2));
    await post(z, [zap([A, B], "81")]);
    await sprzataj(env.DB, new Date(z.teraz().getTime() + 3 * 86_400_000));
    const n = await env.DB.prepare("SELECT (SELECT COUNT(*) FROM laczne_kursy) + (SELECT COUNT(*) FROM laczne_tempo) AS n").first<{ n: number }>();
    expect(n!.n).toBe(0);
  });
});
