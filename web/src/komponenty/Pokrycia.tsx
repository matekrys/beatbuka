import { T } from '../teksty';

const H = T.zdarzenie.historia;

/** Pokrycia z kontraktu (int[14]): gospodarz 10 i u siebie 5, gość 10 i na wyjeździe 5, H2H. */
export function Pokrycia({ p, opis }: { p: number[] | null; opis?: string }) {
  if (!p) return <span class="pokrycia">{H.brak}</span>;
  const ul = (i: number) => (p[i + 1] > 0 ? `${p[i]}/${p[i + 1]}` : null);
  const el: [string, string | null][] = [
    [H.gosp, ul(2)],
    [H.dom, ul(4)],
    [H.gosc, ul(8)],
    [H.wyj, ul(10)],
  ];
  const h2h = ul(12);
  const sr = opis?.match(/(?:śr\.|średnio)\s*([\d,]+)/)?.[1];
  return (
    <span class="pokrycia" title={opis || H.opis}>
      {el
        .filter(([, v]) => v)
        .map(([n, v]) => (
          <span key={n}>
            <b>{v}</b> {n}
          </span>
        ))}
      {h2h && (
        <span>
          {H.h2h} <b>{h2h}</b>
        </span>
      )}
      {sr && (
        <span>
          śr. <b>{sr}</b>
        </span>
      )}
    </span>
  );
}
