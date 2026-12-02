import { kurs, procent, value as fmtValue } from '../logika/format';
import { poziomPewnosci } from '../logika/progi';
import { T } from '../teksty';
import { Ikona } from './Ikona';

export function Pewnosc({ p }: { p: number }) {
  return (
    <span class={`pewnosc ${poziomPewnosci(p)}`} title={`${T.zdarzenie.pewnosc(procent(p))}\n${T.zdarzenie.legendaPewnosci}`}>
      <span class="tor" aria-hidden="true">
        <i style={{ width: `${Math.round(p * 100)}%` }} />
      </span>
      <b>{procent(p)}</b>
    </span>
  );
}

/** Value: złota gwiazdka tylko przy dodatnim, jedyny złoty element w wierszu. */
/** Value bez podatku (porównanie kursu z uczciwym); value po podatku 12% w podpowiedzi. */
export function Value({ v, v12 }: { v: number; v12?: number | null }) {
  const opis = v > 0 ? T.zdarzenie.valuePlus : T.zdarzenie.valueMinus;
  return (
    <span class={`value${v > 0 ? ' plus' : ''}`} title={v12 != null ? `${opis}. ${T.zdarzenie.valuePo12(fmtValue(v12))}` : opis}>
      {fmtValue(v)}
    </span>
  );
}

export const Kurs = ({ k }: { k: number }) => <span class="kurs">{kurs(k)}</span>;

/** Flagi pokazywane w interfejsie (decyzja autora 2026-12-02): tylko te dwie, reszta zostaje w danych. */
export const FLAGI_WIDOCZNE = ['mala_proba', 'brak_rynku'];

/** Ostrzeżenia modelu (flagi), tylko FLAGI_WIDOCZNE. */
export function Flagi({ f, kompakt }: { f: string[]; kompakt?: boolean }) {
  const widoczne = f.filter((x) => FLAGI_WIDOCZNE.includes(x));
  if (!widoczne.length) return null;
  if (kompakt) {
    const opis = widoczne.map((x) => `${T.zdarzenie.flagi[x] ?? x}: ${T.zdarzenie.flagiOpis[x] ?? ''}`).join('\n');
    return (
      <span class="flaga-ikona" title={opis}>
        <Ikona n="uwaga" />
        <span class="sr-only">{widoczne.map((x) => T.zdarzenie.flagi[x] ?? x).join(', ')}</span>
      </span>
    );
  }
  return (
    <span class="flagi">
      {widoczne.map((x) => (
        <span key={x} class="flaga" title={T.zdarzenie.flagiOpis[x] ?? x}>
          <Ikona n="uwaga" />
          {T.zdarzenie.flagi[x] ?? x.replace(/_/g, ' ')}
        </span>
      ))}
    </span>
  );
}

/** Mały przycisk (i) z krótkim objaśnieniem: podpowiedź po najechaniu, dymek po kliknięciu (telefon). */
export function Objasnienie({ tekst, etykieta }: { tekst: string; etykieta: string }) {
  return (
    <span class="objasnienie">
      <button type="button" class="objasnienie-i" aria-label={etykieta} title={tekst}
        onClick={(e) => { const b = e.currentTarget; b.setAttribute('aria-expanded', String(b.getAttribute('aria-expanded') !== 'true')); }}
        onBlur={(e) => e.currentTarget.setAttribute('aria-expanded', 'false')}>
        <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.3" /><path d="M8 7.2v4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" /><circle cx="8" cy="4.9" r=".9" fill="currentColor" /></svg>
      </button>
      <span class="objasnienie-dymek" role="tooltip">{tekst}</span>
    </span>
  );
}
