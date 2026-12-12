// Wykres słupkowy statystyki jednej drużyny: jeden słupek = jeden mecz (od najstarszego), pozioma linia = średnia.
// Wzór: segmenty pokrycia z design systemu (wzorce/Coverage): zielony = średnia pokryta, czerwony = nie. Kolor nie jest
// jedynym nośnikiem: obok licznik „7/10”, wartość nad słupkiem i linia. Brak danych = przerywana ramka z kreską, zero = „0”.
import { useState } from 'preact/hooks';
import { dataKrotka, liczba } from '../logika/format';
import { pokrycieSredniej, pokrywa, type Slupek, type Srednia } from '../logika/srednie';
import { T } from '../teksty';

const S = T.mecz.statystyki;

export function WykresSlupkowy({ druzyna, stat, slupki, srednia, nazwaSredniej, opisSredniej }: { druzyna: string; stat: string; slupki: Slupek[]; srednia: Srednia | null; nazwaSredniej: string; opisSredniej?: string }) {
  const [akt, setAkt] = useState<number | null>(null);
  const [fokus, setFokus] = useState(slupki.length - 1);
  const licznik = pokrycieSredniej(slupki, srednia);
  const max = Math.max(1, srednia?.wartosc ?? 0, ...slupki.map((x) => x.wartosc ?? 0));
  const proc = (v: number) => `${(v / max) * 100}%`;
  const wartosc = (x: Slupek) => (x.wartosc == null ? S.brakDanych : liczba(x.wartosc, Number.isInteger(x.wartosc) ? 0 : 1));
  const opis = (x: Slupek) => `${dataKrotka(x.data)}, ${x.rywal}, ${x.dom ? T.mecz.forma.domOpis : T.mecz.forma.wyjazdOpis}: ${wartosc(x)}`;
  const strzalki = (e: KeyboardEvent) => {
    const n = e.key === 'ArrowRight' ? fokus + 1 : e.key === 'ArrowLeft' ? fokus - 1 : null;
    if (e.key === 'Escape') setAkt(null);
    if (n == null || !slupki[n]) return;
    e.preventDefault();
    setFokus(n);
    (e.currentTarget as HTMLElement).querySelectorAll('button')[n]?.focus();
  };
  const a = akt != null ? slupki[akt] : undefined;
  const poz = akt != null ? ((akt + 0.5) / slupki.length) * 100 : 0;
  return (
    <div class="slupki">
      <div class="slupki__glowa">
        <b class="slupki__druzyna">{druzyna}</b>
        <span class="slupki__srednia" title={opisSredniej}>{srednia ? nazwaSredniej : slupki.some((x) => x.wartosc != null) && S.brakSredniej}</span>
        {licznik && <b class="slupki__licznik num" aria-label={S.pokryte(licznik.trafione, licznik.mecze)}>{licznik.trafione}/{licznik.mecze}</b>}
      </div>
      {slupki.length === 0 ? (
        <p class="slupki__pusto">{T.mecz.forma.pusta}</p>
      ) : slupki.every((x) => x.wartosc == null) ? (
        <p class="slupki__pusto">{S.brakDanych}</p>
      ) : (
        <>
          <div class="slupki__pole" role="group" aria-label={`${stat}, ${druzyna}`} onKeyDown={strzalki} onMouseLeave={() => setAkt(null)}>
            <div class="slupki__siatka">
              {slupki.map((x, i) => {
                const p = pokrywa(x.wartosc, srednia);
                return (
                  <button
                    key={i}
                    type="button"
                    class={`slupek${x.wartosc == null ? ' brak' : p == null ? '' : p ? ' pokryty' : ' niepokryty'}`}
                    tabIndex={i === fokus ? 0 : -1}
                    aria-label={opis(x)}
                    onMouseEnter={() => setAkt(i)}
                    onFocus={() => { setAkt(i); setFokus(i); }}
                    onBlur={() => setAkt(null)}
                    onClick={() => setAkt(i)}
                  >
                    <span class="slupek__tor" aria-hidden="true">
                      <i style={{ height: x.wartosc == null ? undefined : proc(x.wartosc) }}>
                        <b>{x.wartosc == null ? '–' : wartosc(x)}</b>
                      </i>
                    </span>
                  </button>
                );
              })}
            </div>
            {srednia && (
              <span class="slupki__linia" aria-hidden="true"><span style={{ bottom: proc(srednia.wartosc) }}><b class="num">{liczba(srednia.wartosc, 2)}</b></span></span>
            )}
            {a && (
              <span class="dymek slupki__dymek" role="status" style={{ left: `${poz}%`, transform: `translateX(-${poz}%)` }}>
                {dataKrotka(a.data)} · {a.rywal} · {a.dom ? T.mecz.forma.domOpis : T.mecz.forma.wyjazdOpis} · <b>{wartosc(a)}</b>
              </span>
            )}
          </div>
          <div class="slupki__daty num" aria-hidden="true">
            <span>{dataKrotka(slupki[0]!.data)}</span>
            <span>{dataKrotka(slupki[slupki.length - 1]!.data)}</span>
          </div>
        </>
      )}
    </div>
  );
}
