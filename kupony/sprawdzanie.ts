// Kupony z prawdziwym łącznym kursem BetBuildera. Generator liczy na kursach orientacyjnych, a tu sprawdzamy tylko grupy
// z gotowych kuponów (najlepszy i alternatywy): wynik sprawdzenia wraca do generatora i kupony liczą się od nowa, więc
// zestaw, którego nie da się połączyć, odpada, a przy innym kursie w tolerancji celu może wygrać kolejny kupon.
// Bez sieci i bez DOM: skąd biorą się kursy, decyduje wywołujący (`sprawdz`).
import { bezWspolnychMeczow, kluczGrupy, kluczZdarzenia, type KursGrupy, type KursyGrup, type Kupon, type MeczKuponu, type WynikK } from "./kupony.ts";

/** Grupa BetBuilder do sprawdzenia: mecz i zdarzenia jako `rynek|wybór|linia`. */
export interface GrupaBB {
  klucz: string;
  mecz: string;
  zdarzenia: string[];
}

export function grupaBB(mecz: string, z: readonly { rynek: number; wybor: string; linia: number | null }[]): GrupaBB {
  const zdarzenia = z.map((x) => kluczZdarzenia(x.rynek, x.wybor, x.linia));
  return { klucz: kluczGrupy(mecz, zdarzenia), mecz, zdarzenia };
}

/** Grupy BetBuilder z kuponów, których kursu jeszcze nie znamy (bez powtórzeń, najlepszy kupon pierwszy). */
export function niesprawdzone(kupony: readonly { mecze: Pick<MeczKuponu, "id" | "betbuilder" | "zdarzenia">[] }[], kursy: KursyGrup): GrupaBB[] {
  const out = new Map<string, GrupaBB>();
  for (const k of kupony) for (const m of k.mecze) {
    if (!m.betbuilder) continue;
    const g = grupaBB(m.id, m.zdarzenia);
    if (!kursy.has(g.klucz)) out.set(g.klucz, g);
  }
  return [...out.values()];
}

/** Ile razy najwyżej sprawdzamy kupony i liczymy od nowa, zanim zostaną tylko grupy już sprawdzone. */
export const RUNDY = 3;

const mecze = (k: Kupon) => new Set(k.mecze.map((m) => m.id));

/**
 * `licz(kursy, tylkoSprawdzone)` składa kupony (null = wynik już niepotrzebny), `sprawdz` zwraca to, co udało się
 * sprawdzić (pusta mapa albo brak grupy = nie udało się). `kursy` zbiera wyniki i można ją podać następnym razem.
 *
 * Prawdziwe kursy są zwykle niższe od orientacyjnych, a generator po każdej rundzie sięga po kolejny niesprawdzony
 * (zawyżony) zestaw, więc po RUNDY rundach liczymy ostatni raz wyłącznie z grup sprawdzonych. Miejsca, których tak nie
 * da się obsadzić, dostają kupony z kursem orientacyjnym (`orientacyjny` na kuponie), także z wcześniejszych rund:
 * gdy kursy części meczów są nieznane, kuponów nie ubywa.
 */
export async function zlozSprawdzone(p: {
  licz: (kursy: KursyGrup, tylkoSprawdzone: boolean) => Promise<WynikK | null>;
  sprawdz: (grupy: GrupaBB[]) => Promise<KursyGrup>;
  kursy?: Map<string, KursGrupy>;
  rundy?: number;
}): Promise<WynikK | null> {
  const kursy = p.kursy ?? new Map<string, KursGrupy>();
  let w = await p.licz(kursy, false);
  const wszystkie: Kupon[] = [];
  let ile = 0;
  for (let r = 0; r < (p.rundy ?? RUNDY); r++) {
    if (!w) return null;
    const brak = niesprawdzone(w.kupony, kursy);
    if (!brak.length) return w;
    wszystkie.unshift(...w.kupony);
    ile = Math.max(ile, w.kupony.length);
    const nowe = await p.sprawdz(brak);
    if (!nowe.size) return w; // sprawdzanie nie działa: zostają kursy orientacyjne
    for (const [k, v] of nowe) kursy.set(k, v);
    w = await p.licz(kursy, false);
  }
  if (!w || !niesprawdzone(w.kupony, kursy).length) return w;
  const pewne = await p.licz(kursy, true);
  if (!pewne) return null;
  if (!pewne.kupony.length) return w;
  const kupony = [...pewne.kupony];
  ile = Math.max(ile, w.kupony.length);
  // kupon z wcześniejszej rundy tylko wtedy, gdy żadnej jego grupy nie udało się sprawdzić (inaczej ma nieaktualny kurs)
  const starsze = wszystkie.filter((k) => k.mecze.every((m) => !m.betbuilder || !kursy.has(grupaBB(m.id, m.zdarzenia).klucz)));
  for (const k of [...w.kupony, ...starsze]) {
    if (kupony.length >= ile) break;
    if (kupony.every((x) => bezWspolnychMeczow(mecze(k), mecze(x)))) kupony.push(k);
  }
  return { ...pewne, kupony };
}
