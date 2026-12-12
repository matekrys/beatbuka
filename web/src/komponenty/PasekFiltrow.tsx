// Wspólny pasek filtrów (decyzja autora 2026-12-12: „filtry z Pokryć takie same w Meczach”): Pokrycia, lista Meczów
// i ekran meczu. Przełącznik modelu, szukajka, okres, ligi, pewność, min. kurs, value, rynki, „Wyczyść filtry”.
// Każdy ekran podaje swój sygnał filtrów (stan.ts). Na każdej szerokości widać model, szukajkę i przycisk
// „Filtry” z liczbą zmienionych, który rozwija resztę (decyzja autora 2026-12-12). „Wyczyść filtry” stoi obok przycisku,
// więc do domyślnych da się wrócić także przy zwiniętym panelu.
import type { Signal } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import { nazwaLigi } from '../logika/etykieta';
import { FILTRY_DOMYSLNE, ileZmienionych, meczWOknie, type Filtry, type Okres } from '../logika/filtry';
import { GRUPY, procent, type Grupa } from '../logika/format';
import { minKursPoprawny } from '../logika/minKurs';
import { T } from '../teksty';
import type { Indeks } from '../typy';
import { Ikona } from './Ikona';
import { PoleMinKursu } from './PoleMinKursu';
import { PrzelacznikModelu } from './PrzelacznikModelu';
import { Segment } from './Segment';

const TT = T.typy;
const MIN_P = [0, 0.5, 0.6, 0.7, 0.8, 0.9];
const OKNA: Okres[] = ['dzis', '24h', '72h'];

function WyborLig({ ind, filtry }: { ind: Indeks; filtry: Signal<Filtry> }) {
  const [otwarte, setOtwarte] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const f = filtry.value;
  useEffect(() => {
    if (!otwarte) return;
    const klik = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOtwarte(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOtwarte(false);
    document.addEventListener('mousedown', klik);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', klik);
      document.removeEventListener('keydown', esc);
    };
  }, [otwarte]);

  const teraz = new Date();
  const ligi = [...new Set(ind.mecze.map((m) => m.liga))]
    .map((l) => ({ l, n: ind.mecze.filter((m) => m.liga === l && meczWOknie(m, f.okno, teraz)).length }))
    .sort((a, b) => b.n - a.n || nazwaLigi(ind.ligi, a.l).localeCompare(nazwaLigi(ind.ligi, b.l), 'pl'));
  const wyb = new Set(f.ligi);
  const ustaw = (l: string[]) => (filtry.value = { ...filtry.value, ligi: l });
  const napis = f.ligi.length === 0 ? TT.wszystkieLigi : f.ligi.length === 1 ? nazwaLigi(ind.ligi, f.ligi[0]!) : TT.ligiWybrane(f.ligi.length);

  return (
    <div class="popover" ref={ref}>
      <button type="button" class="chip" aria-pressed={f.ligi.length > 0} aria-expanded={otwarte} aria-haspopup="true" onClick={() => setOtwarte(!otwarte)}>
        {napis}
        <Ikona n="dol" />
      </button>
      {otwarte && (
        <div class="panel" role="menu" aria-label={TT.ligi}>
          <button type="button" class="opcja" role="menuitemcheckbox" aria-checked={wyb.size === 0} onClick={() => ustaw([])}>
            <span class="pud">{wyb.size === 0 && <Ikona n="check" />}</span>
            {TT.wszystkieLigi}
          </button>
          {ligi.map(({ l, n }) => (
            <button
              key={l}
              type="button"
              class="opcja"
              role="menuitemcheckbox"
              aria-checked={wyb.has(l)}
              onClick={() => ustaw(wyb.has(l) ? f.ligi.filter((x) => x !== l) : [...f.ligi, l])}
            >
              <span class="pud">{wyb.has(l) && <Ikona n="check" />}</span>
              {nazwaLigi(ind.ligi, l)}
              <span class="ile">{n}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Szukajka: nazwy drużyn, zdarzenie i liga, bez wielkości liter i polskich znaków. */
function Wyszukiwarka({ id, wartosc, onZmiana }: { id: string; wartosc: string; onZmiana: (x: string) => void }) {
  return (
    <div class="wyszukiwarka" role="search">
      <label class="sr-only" for={id}>{TT.szukaj}</label>
      <Ikona n="szukaj" />
      <input
        id={id}
        type="search"
        placeholder={TT.szukaj}
        autocomplete="off"
        spellcheck={false}
        value={wartosc}
        onInput={(e) => onZmiana((e.target as HTMLInputElement).value)}
        onKeyDown={(e) => e.key === 'Escape' && onZmiana('')}
      />
      {wartosc && (
        <button type="button" class="wyczysc-szukaj" aria-label={TT.szukajWyczysc} title={TT.szukajWyczysc} onClick={() => onZmiana('')}>
          <Ikona n="zamknij" />
        </button>
      )}
    </div>
  );
}

export interface OpcjePaska {
  /** Przedrostek identyfikatorów pól (na stronie może być tylko jeden pasek o danym id). */
  id: string;
  filtry: Signal<Filtry>;
  szukaj: string;
  onSzukaj: (x: string) => void;
  /** Dane do wyboru lig; bez nich (ekran meczu, widok jednej ligi) nie ma listy lig. */
  ligi?: Indeks | null;
  /** Okresy do wyboru; null = ekran bez okresu (jeden mecz). */
  okna?: Okres[] | null;
  /** Ile zdarzeń ma każda grupa rynków (ekran meczu): liczniki na chipach, grupy bez zdarzeń schowane. */
  wGrupach?: Partial<Record<Grupa, number>>;
}

export function PasekFiltrow({ id, filtry, szukaj, onSzukaj, ligi = null, okna = OKNA, wGrupach }: OpcjePaska) {
  const [rozwiniete, setRozwiniete] = useState(false);
  const przycisk = useRef<HTMLButtonElement>(null);
  const f = filtry.value;
  const zmien = (z: Partial<Filtry>) => (filtry.value = { ...filtry.value, ...z });
  const n = ileZmienionych(f, { okno: !!okna, ligi: !!ligi });
  const inneSortowanie = f.sort !== FILTRY_DOMYSLNE.sort || f.kierunek !== FILTRY_DOMYSLNE.kierunek;
  const wyczysc = () => {
    filtry.value = { ...FILTRY_DOMYSLNE };
    przycisk.current?.focus(); // „Wyczyść filtry” znika po kliknięciu, fokus nie może zginąć razem z nim
  };
  const grupy = wGrupach ? GRUPY.filter((g) => wGrupach[g.id] || f.grupy.includes(g.id)) : GRUPY;
  return (
    <section class="pasek-filtrow" aria-label={TT.filtry}>
      <div class="pasek-filtrow__gora">
        <PrzelacznikModelu objasnienie />
        <div class="pasek-filtrow__szukaj">
          <Wyszukiwarka id={`${id}-szukaj`} wartosc={szukaj} onZmiana={onSzukaj} />
          <button
            ref={przycisk}
            type="button"
            class="bb-btn bb-btn--secondary pasek-filtrow__przycisk"
            aria-expanded={rozwiniete}
            aria-controls={`${id}-panel`}
            onClick={() => setRozwiniete(!rozwiniete)}
          >
            <Ikona n="filtr" klasa="bb-ico" />
            {TT.filtry}
            {n > 0 && <span class="bb-count" aria-label={TT.filtryZmienione(n)}>{n}</span>}
          </button>
          {(n > 0 || inneSortowanie) && (
            <button type="button" class="bb-btn bb-btn--secondary pasek-filtrow__przycisk pasek-filtrow__wyczysc" aria-label={TT.wyczysc} title={TT.wyczysc} onClick={wyczysc}>
              <Ikona n="zamknij" klasa="bb-ico" />
              <span>{TT.wyczysc}</span>
            </button>
          )}
        </div>
      </div>
      <div class={`filtry${rozwiniete ? ' rozwiniete' : ''}`} id={`${id}-panel`}>
        <div class="rzad">
          {okna && <Segment etykieta={TT.okno} wartosc={f.okno} opcje={okna.map((o) => ({ id: o, nazwa: TT.okna[o] }))} onZmiana={(okno) => zmien({ okno })} />}
          {ligi && <WyborLig ind={ligi} filtry={filtry} />}
          <span class="pole">
            <label class="sr-only" for={`${id}-minp`}>{TT.minPewnosc}</label>
            <select id={`${id}-minp`} value={String(f.minPewnosc)} onChange={(e) => zmien({ minPewnosc: Number((e.target as HTMLSelectElement).value) })}>
              {MIN_P.map((p) => (
                <option key={p} value={String(p)}>{p === 0 ? TT.minDowolna : TT.minOd(procent(p))}</option>
              ))}
            </select>
          </span>
          <PoleMinKursu id={`${id}-minkurs`} etykieta={TT.minKurs} wartosc={f.minKurs} bladId={`${id}-minkurs-blad`} onZmiana={(minKurs) => zmien({ minKurs })} />
          <button type="button" class="przelacznik" aria-pressed={f.tylkoValue} onClick={() => zmien({ tylkoValue: !f.tylkoValue })}>
            <span class="gw" aria-hidden="true">★</span> {TT.tylkoValue}
          </button>
        </div>
        {!minKursPoprawny(f.minKurs) && <p class="komunikat-bledu" id={`${id}-minkurs-blad`}>{TT.minKursBlad}</p>}
        <div class="chipy" role="group" aria-label={TT.rynki}>
          <button type="button" class="chip" aria-pressed={f.grupy.length === 0} onClick={() => zmien({ grupy: [] })}>
            {TT.wszystkieRynki}
          </button>
          {grupy.map((g) => (
            <button
              key={g.id}
              type="button"
              class="chip"
              aria-pressed={f.grupy.includes(g.id)}
              onClick={() => zmien({ grupy: f.grupy.includes(g.id) ? f.grupy.filter((x) => x !== g.id) : [...f.grupy, g.id] })}
            >
              {g.nazwa}
              {wGrupach && <span class="chip-n">{wGrupach[g.id] ?? 0}</span>}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
