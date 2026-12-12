// Paski pokryć: wspólny komponent Modelu pokryć (ekrany Kupony, Typy i Mecz).
//
// Użycie:
//   <PaskiPokryc okna={typ.pokrycia_okna} kontekst={...} />
//   <LiniaPokryc ... />: jedna zwarta linia na karcie kuponu (rozwijana ptaszkiem przy pewności).
//   - okna: int[12] z kontraktu Etapu 3 (pole `pokrycia_okna`): [traf, n] × (f5, f10, dw5, dw10, h2h, górna),
//   - kontekst: nazwy drużyn, rynek i część gospodarza w oknach (rozbicie na drużyny w podpowiedzi),
//   - kompakt: mniejsze odstępy (karta kuponu na telefonie, wiersz tabeli).
// Każda kolumna to „x/y” i cienki pasek wypełniony w proporcji x/y, w kolorze progu pokryć z logika/progi.ts
// (≥ 80% --hit, 60–79% --mid, < 60% --miss; logika/progi.ts). Okno bez meczów: „—” i pusty pasek.
// H2H wchodzi do średniej dopiero od 3 meczów (kontrakt), więc przy 1–2 meczach jest przygaszone.
// Średnia pokryć (`srednia_pokryc`) nie ma własnej kolumny (decyzja autora 2026-12-04): zostaje w danych,
// bo z niej liczy się kurs z pokryć i pewność modelu „Same pokrycia”.
// Wartość „x/y” to przycisk z podpowiedzią (najechanie, fokus albo dotknięcie): okno rozbite na drużyny,
// np. „Bournemouth 5/5 (strzelone) · Hull City 5/5 (stracone)” (2026-12-04).
import type { ComponentChildren } from 'preact';
import { createPortal } from 'preact/compat';
import { useEffect, useRef, useState } from 'preact/hooks';
import { oknaGospodarza } from '../../../kupony/kupony.ts';
import { procent } from '../logika/format';
import { poziomPewnosci, poziomPokryc, type Poziom } from '../logika/progi';
import { T } from '../teksty';

const P = T.pokrycia;
const MIN_H2H = 3;
/** Pozycja okna w części gospodarza (oknaGospodarza w kupony.ts: f5, f10, dw5, dw10, górna; H2H bez rozbicia). */
const W_GOSP: Record<string, number> = { f5: 0, f10: 1, dw5: 2, dw10: 3, gorna: 4 };

/** Dane do rozbicia okien na drużyny. */
export interface KontekstPokryc {
  gospodarz: string;
  gosc: string;
  /** Część gospodarza w oknach (int[10], oknaGospodarza); null = starsze dane bez rozbicia. */
  gosp: number[] | null | undefined;
  /** Statystyka i podmiot rynku (`g`, `a`, `suma`…): podpis „strzelone / stracone” w zdarzeniach drużynowych. */
  stat?: string;
  podmiot?: string;
}

/** Kontekst rozbicia dla typu z typy.json (Typy, Mecz): część gospodarza z `pokrycia` i `pokrycia_gosp`. */
export const kontekstTypu = (
  t: { pokrycia?: number[] | null; pokrycia_gosp?: number[] | null },
  m: { gospodarz: string; gosc: string },
  r: { stat?: string; podmiot?: string } | undefined,
): KontekstPokryc => ({ gospodarz: m.gospodarz, gosc: m.gosc, gosp: oknaGospodarza(t.pokrycia, t.pokrycia_gosp), stat: r?.stat, podmiot: r?.podmiot });

export interface KolumnaPaska {
  nazwa: string;
  opis: string;
  traf: number | null;
  n: number | null;
  /** Udział 0–1 (pasek); null = brak danych. */
  udzial: number | null;
  poziom: Poziom | null;
  przygaszona?: boolean;
  /** Rozbicie na drużyny do podpowiedzi; null = brak danych do rozbicia. */
  rozbicie?: string | null;
}

/** Rozbicie okna na drużyny: „Gospodarz 5/5 (strzelone) · Gość 4/5 (stracone)”; H2H: liczba meczów. */
export function rozbicieOkna(id: string, traf: number, n: number, k: KontekstPokryc | undefined): string | null {
  if (id === 'h2h') return P.rozbicieH2h(n);
  const j = W_GOSP[id];
  if (!k || j == null || !Array.isArray(k.gosp) || k.gosp.length < 10) return null;
  const gt = k.gosp[2 * j]!;
  const gn = k.gosp[2 * j + 1]!;
  const at = traf - gt;
  const an = n - gn;
  if (gn < 0 || an < 0 || gt < 0 || at < 0) return null;
  const druzynowe = k.podmiot === 'g' || k.podmiot === 'a';
  const podpis = (gospodarzMowi: boolean) => (druzynowe ? ` (${(k.podmiot === 'g') === gospodarzMowi ? P.wlasne(k.stat) : P.rywala(k.stat)})` : '');
  const gdzie = (dom: boolean) => (id.startsWith('dw') ? ` ${dom ? P.uSiebie : P.naWyjezdzie}` : '');
  const czesc = (nazwa: string, t: number, nn: number, dom: boolean) => `${nazwa}${gdzie(dom)} ${nn ? `${t}/${nn}` : '—'}${nn ? podpis(dom) : ''}`;
  return `${czesc(k.gospodarz, gt, gn, true)} · ${czesc(k.gosc, at, an, false)}`;
}

/** Okna pokryć (int[12]) → kolumny pasków. Osobno od widoku, żeby dało się to przetestować. */
export function kolumnyPokryc(okna: number[] | null | undefined, kontekst?: KontekstPokryc): KolumnaPaska[] {
  return P.okna.map((o, j) => {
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
      rozbicie: jest ? rozbicieOkna(o.id, traf!, n!, kontekst) : null,
    };
  });
}

let licznikDymkow = 0;

/**
 * Wartość z podpowiedzią: najechanie i fokus pokazują, klik (dotknięcie) przypina, klik obok lub Escape zamyka.
 * Dymek idzie przez portal z pozycją fixed, bo karta kuponu ma overflow: hidden, a tabela przewija się w poziomie.
 */
function WartoscZDymkiem({ wartosc, dymek }: { wartosc: string; dymek: ComponentChildren }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [id] = useState(() => `pp-dymek-${++licznikDymkow}`);
  const [poz, setPoz] = useState<{ x: number; y: number; nad: boolean } | null>(null);
  const [przypiety, setPrzypiety] = useState(false);
  const przypietyRef = useRef(false);
  przypietyRef.current = przypiety;
  const pokaz = () => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const pol = Math.min(150, window.innerWidth / 2 - 8);
    const x = Math.min(Math.max(r.left + r.width / 2, pol + 8), window.innerWidth - pol - 8);
    const nad = r.bottom + 120 > window.innerHeight;
    setPoz({ x, y: nad ? r.top - 6 : r.bottom + 6, nad });
  };
  const ukryj = () => {
    setPrzypiety(false);
    setPoz(null);
  };
  useEffect(() => {
    if (!poz) return;
    const zamknij = () => ukryj();
    const obok = (e: Event) => {
      const cel = e.target as Element;
      if (ref.current?.contains(cel)) return;
      // dotknięcie obok przypiętego dymka tylko go zamyka: kliknięcie, które z niego wynika, nie otwiera karty ani linku pod spodem
      // (inna wartość pokryć otwiera się od razu); przy przewijaniu klik nie przychodzi, więc blokada sama wygasa
      if (przypietyRef.current && !cel.closest?.('.pp-wartosc')) {
        const polknij = (k: Event) => {
          k.preventDefault();
          k.stopPropagation();
        };
        document.addEventListener('click', polknij, { capture: true, once: true });
        setTimeout(() => document.removeEventListener('click', polknij, { capture: true }), 600);
      }
      ukryj();
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && ukryj();
    window.addEventListener('scroll', zamknij, true);
    window.addEventListener('resize', zamknij);
    document.addEventListener('pointerdown', obok);
    document.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('scroll', zamknij, true);
      window.removeEventListener('resize', zamknij);
      document.removeEventListener('pointerdown', obok);
      document.removeEventListener('keydown', esc);
    };
  }, [poz != null]);
  return (
    <>
      <button
        ref={ref}
        type="button"
        class="pp-wartosc num"
        aria-expanded={poz != null}
        aria-describedby={poz ? id : undefined}
        onMouseEnter={pokaz}
        onMouseLeave={() => !przypiety && setPoz(null)}
        onFocus={pokaz}
        onBlur={ukryj}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (przypiety) ukryj();
          else {
            setPrzypiety(true);
            pokaz();
          }
        }}
      >
        {wartosc}
      </button>
      {poz &&
        createPortal(
          <span id={id} role="tooltip" class={`pp-dymek${poz.nad ? ' nad' : ''}`} style={{ left: `${poz.x}px`, top: `${poz.y}px` }}>
            {dymek}
          </span>,
          document.body,
        )}
    </>
  );
}

function TrescDymka({ k, wartosc }: { k: KolumnaPaska; wartosc: string }) {
  return (
    <>
      <b>{k.nazwa}: {wartosc}</b>
      {k.n != null && <span class="pp-dymek-rozbicie">{k.rozbicie ?? P.rozbicieBrak}</span>}
      <span class="pp-dymek-opis">{k.opis}{k.przygaszona ? ` ${P.h2hMalo}` : ''}</span>
      <span class="pp-dymek-opis">{P.legenda}</span>
    </>
  );
}

export function PaskiPokryc({ okna, kontekst, kompakt }: { okna: number[] | null | undefined; kontekst?: KontekstPokryc; kompakt?: boolean }) {
  const kol = kolumnyPokryc(okna, kontekst);
  if (kol.every((k) => k.udzial == null)) return <p class="paski-pokryc-brak mute">{P.brak}</p>;
  return (
    <dl class={`paski-pokryc${kompakt ? ' kompakt' : ''}`}>
      {kol.map((k) => {
        const wartosc = k.n == null ? '—' : `${k.traf}/${k.n}`;
        return (
          <div key={k.nazwa} class={`pp-kol ${k.poziom ?? 'brak'}${k.przygaszona ? ' przygaszona' : ''}`}>
            <dt>{k.nazwa}</dt>
            <dd>
              {k.n == null ? <b class="num">{wartosc}</b> : <WartoscZDymkiem wartosc={wartosc} dymek={<TrescDymka k={k} wartosc={wartosc} />} />}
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
  const wartosc = k.n == null ? '—' : `${k.traf}/${k.n}`;
  return (
    <span class={`pp-kol pp-komorka ${k.poziom ?? 'brak'}${k.przygaszona ? ' przygaszona' : ''}`}>
      {k.n == null ? <b class="num">{wartosc}</b> : <WartoscZDymkiem wartosc={wartosc} dymek={<TrescDymka k={k} wartosc={wartosc} />} />}
      <span class="pp-tor" aria-hidden="true">
        <i style={{ width: `${k.udzial == null ? 0 : Math.round(k.udzial * 100)}%` }} />
      </span>
    </span>
  );
}

/**
 * Skrót pokryć w wierszu zwiniętym: Forma 5, D/W 5 i H2H (od 3 meczów, jak w średniej), w kolorach progów
 * (decyzja autora 2026-12-04). Forma 10, D/W 10 i Górna ½ są w rozwinięciu.
 */
export function SkrotPokryc({ okna }: { okna: number[] }) {
  const pozycje: [string, number, number][] = [['Forma 5', 0, 1], ['D/W 5', 2, 1], ['H2H', 4, MIN_H2H]];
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
 * Pokrycia zwinięte: przycisk ze skrótem (Forma 5 · D/W 5 · H2H) i rozwinięcie z pełnymi paskami.
 * Zwraca dwa elementy (przycisk i panel), żeby rodzic mógł je ułożyć w swojej siatce (grid-area pokr i rozw).
 */
export function PokryciaZwijane({ id, okna, kontekst }: { id: string; okna: number[] | null | undefined; kontekst?: KontekstPokryc }) {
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
          <PaskiPokryc okna={okna} kontekst={kontekst} kompakt />
        </div>
      )}
    </>
  );
}

/**
 * Pokrycia w jednej zwartej linii (karta kuponu, 2026-12-04): „F5 8/10 · F10 16/20 · D/W5 10/10 · …”.
 * Wartości w kolorach progów, pod każdą kreska 2 px wypełniona w proporcji x/y; dymek z rozbiciem na drużyny zostaje.
 * Okna bez meczów są pomijane; na telefonie linia zawija się w 2 rzędy.
 */
export function LiniaPokryc({ id, okna, kontekst }: { id: string; okna: number[]; kontekst?: KontekstPokryc }) {
  const kol = kolumnyPokryc(okna, kontekst);
  return (
    <div class="linia-pokryc num" id={id}>
      {kol.map((k, j) => {
        if (k.n == null) return null;
        const wartosc = `${k.traf}/${k.n}`;
        return (
          <span key={k.nazwa} class={`lp-okno pp-kol ${k.poziom ?? 'brak'}${k.przygaszona ? ' przygaszona' : ''}`}>
            <span class="lp-nazwa">{P.okna[j]!.krotka}</span>
            <span class="lp-wartosc">
              <WartoscZDymkiem wartosc={wartosc} dymek={<TrescDymka k={k} wartosc={wartosc} />} />
              <span class="pp-tor" aria-hidden="true"><i style={{ width: `${Math.round(k.udzial! * 100)}%` }} /></span>
            </span>
          </span>
        );
      })}
    </div>
  );
}

/**
 * Pewność zdarzenia („85% ⌄”, liczba w kolorze progu) z ptaszkiem, który rozwija pod zdarzeniem linię pokryć
 * (LiniaPokryc: Forma 5, Forma 10, D/W 5, D/W 10, H2H, Górna ½). Wspólne dla kart w Kuponach i wirtualnego kuponu
 * (decyzja autora 2026-12-11: w kuponie bez „Pokrycie x/10” i paska, tylko pewność rozwijana jak na kartach).
 * Zwraca przycisk (grid-area pew) i panel (grid-area pokr) obok siebie: rodzic układa je w swojej siatce.
 * Bez okien pokryć (np. kupon zapisany w przeglądarce przez starszą stronę) sama liczba bez ptaszka.
 */
export function PewnoscZPokryciami({ id, pewnosc, okna, kontekst }: { id: string; pewnosc: number | null; okna: number[] | null | undefined; kontekst?: KontekstPokryc }) {
  const [otwarte, setOtwarte] = useState(false);
  const pew =
    pewnosc == null ? (
      <b class="pew-liczba num" title={T.zdarzenie.brakPewnosci}>—</b>
    ) : (
      <b class={`pew-liczba num ${poziomPewnosci(pewnosc)}`} title={`${T.zdarzenie.pewnosc(procent(pewnosc))}\n${T.zdarzenie.legendaPewnosci}`}>
        {procent(pewnosc)}
      </b>
    );
  const jestPokryc = Array.isArray(okna) && okna.length >= 12 && kolumnyPokryc(okna).some((k) => k.n != null);
  if (!jestPokryc) return <span class="pew-przelacznik bez">{pew}</span>;
  return (
    <>
      <button
        type="button"
        class="pew-przelacznik"
        aria-expanded={otwarte}
        aria-controls={id}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOtwarte(!otwarte);
        }}
      >
        {pew}
        <span class="sr-only">{otwarte ? P.ukryj : P.pokazPokrycia}</span>
        <svg class="szewron" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
      </button>
      {otwarte && (
        <div class="kupon-pokrycia" onClick={(e) => e.stopPropagation()}>
          <LiniaPokryc id={id} okna={okna!} kontekst={kontekst} />
        </div>
      )}
    </>
  );
}
