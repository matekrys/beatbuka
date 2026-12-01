import { kurs, procent, value as fmtValue } from '../logika/format';

export function Pewnosc({ p }: { p: number }) {
  return (
    <span class="pewnosc" title={`Pewność ${procent(p)}`}>
      <span class="tor" aria-hidden="true">
        <i style={{ width: `${Math.round(p * 100)}%` }} />
      </span>
      <b>{procent(p)}</b>
    </span>
  );
}

/** Value: złota gwiazdka tylko przy dodatnim — jedyny złoty element w wierszu. */
export function Value({ v }: { v: number }) {
  return (
    <span class={`value${v > 0 ? ' plus' : ''}`} title={v > 0 ? 'Value: kurs powyżej uczciwej ceny' : 'Kurs poniżej uczciwej ceny'}>
      {fmtValue(v)}
    </span>
  );
}

export const Kurs = ({ k }: { k: number }) => <span class="kurs">{kurs(k)}</span>;
