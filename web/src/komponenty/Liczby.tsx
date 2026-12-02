import { kurs, procent, value as fmtValue } from '../logika/format';
import { T } from '../teksty';
import { Ikona } from './Ikona';

export function Pewnosc({ p }: { p: number }) {
  return (
    <span class="pewnosc" title={T.zdarzenie.pewnosc(procent(p))}>
      <span class="tor" aria-hidden="true">
        <i style={{ width: `${Math.round(p * 100)}%` }} />
      </span>
      <b>{procent(p)}</b>
    </span>
  );
}

/** Value: złota gwiazdka tylko przy dodatnim, jedyny złoty element w wierszu. */
export function Value({ v }: { v: number }) {
  return (
    <span class={`value${v > 0 ? ' plus' : ''}`} title={v > 0 ? T.zdarzenie.valuePlus : T.zdarzenie.valueMinus}>
      {fmtValue(v)}
    </span>
  );
}

export const Kurs = ({ k }: { k: number }) => <span class="kurs">{kurs(k)}</span>;

/** Ostrzeżenia modelu (flagi). „bez_modelu” pokazuje pasek nad listą, więc tu pomijamy. */
export function Flagi({ f, kompakt }: { f: string[]; kompakt?: boolean }) {
  const widoczne = f.filter((x) => x !== 'bez_modelu');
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
