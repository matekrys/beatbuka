import { liczba } from '../logika/format';
import type { Pokrycia as P, Pokrycie } from '../typy';

const ul = (x: Pokrycie) => (x ? `${x[0]}/${x[1]}` : null);

/** „8/10 gosp. · 7/10 gość · 4/5 u siebie · 3/5 na wyjeździe · H2H 3/3 · śr. 10,8” */
export function Pokrycia({ p, krotko }: { p: P | null; krotko?: boolean }) {
  if (!p) return <span class="pokrycia">brak historii do porównania</span>;
  const el: [string, string | null][] = [
    ['gosp.', ul(p.g)],
    ['gość', ul(p.a)],
    [krotko ? 'dom' : 'u siebie', ul(p.g_dom)],
    [krotko ? 'wyj.' : 'na wyjeździe', ul(p.a_wyj)],
    ['H2H', ul(p.h2h)],
  ];
  return (
    <span class="pokrycia">
      {el
        .filter(([, v]) => v)
        .map(([n, v]) =>
          n === 'H2H' ? (
            <span key={n}>
              H2H <b>{v}</b>
            </span>
          ) : (
            <span key={n}>
              <b>{v}</b> {n}
            </span>
          ),
        )}
      {p.srednia != null && (
        <span>
          śr. <b>{liczba(p.srednia, 1)}</b>
        </span>
      )}
    </span>
  );
}
