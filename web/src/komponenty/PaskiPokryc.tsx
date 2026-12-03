// Paski pokryć: wspólny komponent Modelu pokryć (ekrany Kupony, Typy i Mecz).
//
// Użycie:
//   <PaskiPokryc okna={typ.pokrycia_okna} srednia={typ.srednia_pokryc} />
//   - okna: int[12] z kontraktu Etapu 3 (pole `pokrycia_okna`): [traf, n] × (f5, f10, dw5, dw10, h2h, górna),
//   - srednia: `srednia_pokryc` (0–1); null = kolumna „Średnia” pokazuje „—”,
//   - kompakt: mniejsze odstępy (karta kuponu na telefonie, wiersz tabeli).
// Każda kolumna to „x/y” i cienki pasek wypełniony w proporcji x/y, w kolorze progu pokryć z logika/progi.ts
// (≥ 80% zielony, 60–79% pomarańczowy, < 60% czerwony). Okno bez meczów: „—” i pusty pasek.
// H2H wchodzi do średniej dopiero od 3 meczów (kontrakt), więc przy 1–2 meczach jest przygaszone.
import { useState } from 'preact/hooks';
import { poziomPokryc, type Poziom } from '../logika/progi';
import { procent } from '../logika/format';
import { T } from '../teksty';

const P = T.pokrycia;
const MIN_H2H = 3;

export interface KolumnaPaska {
  nazwa: string;
  opis: string;
  traf: number | null;
  n: number | null;
  /** Udział 0–1 (pasek); null = brak danych. */
  udzial: number | null;
  poziom: Poziom | null;
  przygaszona?: boolean;
  /** Napis zamiast „x/y” (kolumna Średnia). */
  napis?: string;
}

/** Okna pokryć (int[12]) i średnia → kolumny pasków. Osobno od widoku, żeby dało się to przetestować. */
export function kolumnyPokryc(okna: number[] | null | undefined, srednia: number | null | undefined): KolumnaPaska[] {
  const kol: KolumnaPaska[] = P.okna.map((o, j) => {
    const traf = okna && okna.length >= 12 ? okna[2 * j]! : null;
    const n = okna && okna.length >= 12 ? okna[2 * j + 1]! : null;
    const jest = n != null && n > 0 && traf != null;
    return {
      nazwa: o.nazwa,
      opis: o.opis,
      traf: jest ? traf : null,
      n: jest ? n : null,
      udzial: jest ? traf! / n! : null,
      poziom: jest ? poziomPokryc(traf!, n!) : null,
      przygaszona: o.id === 'h2h' && jest && n! < MIN_H2H,
    };
  });
  const s = srednia ?? null;
  kol.push({
    nazwa: P.srednia,
    opis: P.sredniaOpis,
    traf: null,
    n: null,
    udzial: s,
    poziom: s == null ? null : poziomPokryc(s * 1000, 1000),
    napis: s == null ? '—' : procent(s),
  });
  return kol;
}

export function PaskiPokryc({ okna, srednia, kompakt }: { okna: number[] | null | undefined; srednia: number | null | undefined; kompakt?: boolean }) {
  const kol = kolumnyPokryc(okna, srednia);
  if (kol.every((k) => k.udzial == null)) return <p class="paski-pokryc-brak mute">{P.brak}</p>;
  return (
    <dl class={`paski-pokryc${kompakt ? ' kompakt' : ''}`} title={P.legenda}>
      {kol.map((k) => {
        const wartosc = k.napis ?? (k.n == null ? '—' : `${k.traf}/${k.n}`);
        return (
          <div key={k.nazwa} class={`pp-kol ${k.poziom ?? 'brak'}${k.przygaszona ? ' przygaszona' : ''}${k.napis ? ' srednia' : ''}`} title={`${k.opis}${k.przygaszona ? `\n${P.h2hMalo}` : ''}`}>
            <dt>{k.nazwa}</dt>
            <dd>
              <b class="num">{wartosc}</b>
              <span class="pp-tor" aria-hidden="true">
                <i style={{ width: `${k.udzial == null ? 0 : Math.round(k.udzial * 100)}%` }} />
              </span>
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

/** Jedna kolumna pasków jako komórka tabeli (Typy na komputerze, wiersz zdarzenia meczu). */
export function KomorkaPokryc({ k }: { k: KolumnaPaska }) {
  const wartosc = k.napis ?? (k.n == null ? '—' : `${k.traf}/${k.n}`);
  return (
    <span class={`pp-kol pp-komorka ${k.poziom ?? 'brak'}${k.przygaszona ? ' przygaszona' : ''}${k.napis ? ' srednia' : ''}`} title={`${k.nazwa}: ${k.opis}${k.przygaszona ? `\n${P.h2hMalo}` : ''}\n${P.legenda}`}>
      <b class="num">{wartosc}</b>
      <span class="pp-tor" aria-hidden="true">
        <i style={{ width: `${k.udzial == null ? 0 : Math.round(k.udzial * 100)}%` }} />
      </span>
    </span>
  );
}

/** Skrót pokryć w wierszu zwiniętym: Forma 10, D/W 10 i H2H (od 3 meczów, jak w średniej), w kolorach progów. */
export function SkrotPokryc({ okna }: { okna: number[] }) {
  const pozycje: [string, number, number][] = [['F10', 1, 1], ['D/W10', 3, 1], ['H2H', 4, MIN_H2H]];
  const el = pozycje.filter(([, j, min]) => (okna[2 * j + 1] ?? 0) >= min);
  return (
    <span class="skrot-pokryc num">
      {el.map(([n, j], i) => (
        <span key={n}>
          {i > 0 && <span class="sep" aria-hidden="true"> · </span>}
          {n} <b class={poziomPokryc(okna[2 * j]!, okna[2 * j + 1]!) ?? ''}>{okna[2 * j]}/{okna[2 * j + 1]}</b>
        </span>
      ))}
    </span>
  );
}

/**
 * Pokrycia zwinięte: przycisk ze skrótem (F10 · D/W10 · H2H) i rozwinięcie z pełnymi paskami.
 * Zwraca dwa elementy (przycisk i panel), żeby rodzic mógł je ułożyć w swojej siatce (grid-area pokr i rozw).
 */
export function PokryciaZwijane({ id, okna, srednia }: { id: string; okna: number[] | null | undefined; srednia: number | null | undefined }) {
  const [otwarte, setOtwarte] = useState(false);
  if (!okna) return null;
  return (
    <>
      <button
        type="button"
        class="pokrycia-przelacznik"
        aria-expanded={otwarte}
        aria-controls={id}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOtwarte(!otwarte);
        }}
      >
        <SkrotPokryc okna={okna} />
        <span class="sr-only">{otwarte ? P.ukryj : P.pokaz}</span>
        <svg class="szewron" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
      </button>
      {otwarte && (
        <div class="pokrycia-rozwiniete" id={id} onClick={(e) => e.stopPropagation()}>
          <PaskiPokryc okna={okna} srednia={srednia} kompakt />
        </div>
      )}
    </>
  );
}
