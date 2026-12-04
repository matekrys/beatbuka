import { BladHttp } from "./http";

/** Progi i limity edytowalne przez admina. Wartości wyjściowe z dokumentu projektu. */
export const DOMYSLNE = {
  limit_odswiezen: 3, // na kod dziennie
  limit_kuponow: 500, // techniczna ochrona przed botami: zapisów na osobę na dobę (od 2026-12-04 bez limitu dla ludzi)
  prog_swieze_min: 30, // dane młodsze = „nie warto”, przycisk nie zużywa limitu
  prog_warto_h: 3, // ponad tyle godzin od odświeżenia = „warto”
  prog_mecz_min: 90, // mecz z listy typów startuje w tym czasie…
  prog_dane_przed_meczem_min: 60, // …a dane są starsze niż tyle minut = „warto”
  w_toku_min: 20, // tak długo po uruchomieniu przebieg uznajemy za trwający
} as const;

export type Ustawienia = { -readonly [K in keyof typeof DOMYSLNE]: number };

const ZAKRESY: Record<keyof Ustawienia, [number, number]> = {
  limit_odswiezen: [0, 50],
  limit_kuponow: [0, 5000],
  prog_swieze_min: [1, 600],
  prog_warto_h: [1, 48],
  prog_mecz_min: [10, 360],
  prog_dane_przed_meczem_min: [10, 360],
  w_toku_min: [5, 120],
};

export async function czytajUstawienia(db: D1Database): Promise<Ustawienia> {
  const wynik: Ustawienia = { ...DOMYSLNE };
  const { results } = await db.prepare("SELECT klucz, wartosc FROM ustawienia").all<{ klucz: string; wartosc: string }>();
  for (const r of results) {
    if (r.klucz in wynik) {
      const n = Number(r.wartosc);
      if (Number.isFinite(n)) wynik[r.klucz as keyof Ustawienia] = n;
    }
  }
  return wynik;
}

export async function zapiszUstawienia(db: D1Database, zmiany: Record<string, unknown>): Promise<Ustawienia> {
  const wpisy: [keyof Ustawienia, number][] = [];
  for (const [k, v] of Object.entries(zmiany)) {
    if (!(k in ZAKRESY)) throw new BladHttp(400, "nieznane_ustawienie", `Nieznane ustawienie: ${k}.`);
    const [od, do_] = ZAKRESY[k as keyof Ustawienia];
    if (typeof v !== "number" || !Number.isInteger(v) || v < od || v > do_) {
      throw new BladHttp(400, "zla_wartosc", `${k}: liczba całkowita od ${od} do ${do_}.`);
    }
    wpisy.push([k as keyof Ustawienia, v]);
  }
  if (wpisy.length) {
    await db.batch(
      wpisy.map(([k, v]) =>
        db.prepare("INSERT INTO ustawienia (klucz, wartosc) VALUES (?, ?) ON CONFLICT (klucz) DO UPDATE SET wartosc = excluded.wartosc").bind(k, String(v)),
      ),
    );
  }
  return czytajUstawienia(db);
}
