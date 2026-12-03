import { kurs, procent, value as fmtValue } from '../logika/format';
import { poziomPewnosci } from '../logika/progi';
import { T } from '../teksty';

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

/** Nazwa źródła kursu z kontraktu (`zrodlo_kursu`); Superbet to domyślne źródło i nie jest podpisywany. */
const ZRODLA: Record<string, string> = { superbet: 'Superbet', pinnacle: 'Pinnacle' };
export const nazwaZrodla = (z: string) => ZRODLA[z] ?? z.charAt(0).toUpperCase() + z.slice(1);

/**
 * Kurs zdarzenia z „z pokryć x,xx” pod spodem (kurs uczciwy według średniej pokryć), jak na ekranie Kupony.
 * Gdy kurs nie pochodzi z Superbetu, pod kursem jest podpis źródła.
 */
export function KursZPokryc(p: { k: number; zPokryc?: number | null; uczciwy?: number | null; zrodlo?: string | null; class?: string }) {
  const obce = p.zrodlo && p.zrodlo !== 'superbet' ? nazwaZrodla(p.zrodlo) : null;
  return (
    <span class={`kurs-zp${p.class ? ` ${p.class}` : ''}`} title={p.uczciwy != null ? `${T.typy.kolumny.uczciwy}: ${kurs(p.uczciwy)}` : undefined}>
      <b class="kurs num">{kurs(p.k)}</b>
      {p.zPokryc != null && <small class="z-pokryc num" title={T.kupony.zPokrycOpis}>{T.kupony.zPokryc(kurs(p.zPokryc))}</small>}
      {obce && <small class="zrodlo-kursu" title={T.pokrycia.zrodloOpis}>{T.pokrycia.zrodlo(obce)}</small>}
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
