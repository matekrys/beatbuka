import type { Kratka, Sekwencje } from '../logika/sekwencja';
import { poziomPokryc } from '../logika/progi';
import { T } from '../teksty';

const H = T.zdarzenie.historia;

/** Kwadraciki z liczników (bez kolejności meczów): najpierw trafione, potem nietrafione. */
function zLicznikow(traf: number, n: number): Kratka[] {
  return Array.from({ length: n }, (_, i) => ({ traf: i < traf }));
}

function Rzad({ kto, kratki, rola, wiersz }: { kto: string; kratki: Kratka[]; rola: string; wiersz: string }) {
  const traf = kratki.filter((k) => k.traf).length;
  return (
    <div class={`pk-rzad ${poziomPokryc(traf, kratki.length) ?? ''}`} title={wiersz}>
      <span class="pk-kto">{kto}</span>
      <span class="pk-kratki" aria-hidden="true">
        {kratki.map((k, i) => (
          <i key={i} class={`${k.traf ? 'tak' : 'nie'}${k.rola ? ' rola' : ''}`} title={k.opis ? `${k.opis} · ${k.traf ? H.weszlo : H.nieWeszlo}${k.rola ? ` · ${rola}` : ''}` : undefined} />
        ))}
      </span>
      <b class="pk-wynik num">{traf}/{kratki.length}</b>
    </div>
  );
}

/**
 * Pokrycia jako grafika: gospodarz i gość po rzędzie kwadracików z ostatnich 10 meczów (wypełniony = zdarzenie by
 * weszło), H2H krótszym rzędem. Z sekwencją z pliku meczu: kolejność od najstarszego, kropka = mecz w tej samej roli
 * co dziś (gospodarz u siebie, gość na wyjeździe). Bez niej: liczniki z kontraktu Etapu 3.
 */
export function Pokrycia({ p, opis, gosp, gosc, sek }: { p: number[] | null; opis?: string; gosp?: string; gosc?: string; sek?: Sekwencje | null }) {
  if (!p) return <span class="pokrycia mute">{H.brak}</span>;
  const g = sek?.g ?? zLicznikow(p[2], p[3]);
  const a = sek?.a ?? zLicznikow(p[8], p[9]);
  const h = sek?.h2h ?? zLicznikow(p[12], p[13]);
  const sr = opis?.match(/(?:śr\.|średnio)\s*([\d,]+)/)?.[1];
  const nG = gosp ?? H.gospodarz;
  const nA = gosc ?? H.goscPelny;
  const opisAria = [
    H.ariaDruzyna(nG, p[2], p[3], p[4], p[5], H.uSiebie),
    H.ariaDruzyna(nA, p[8], p[9], p[10], p[11], H.naWyjezdzie),
    p[13] > 0 ? H.ariaH2h(p[12], p[13]) : null,
    sr ? H.ariaSrednia(sr) : null,
  ].filter(Boolean).join(' ');
  const podpowiedz = [H.opisGrafiki, H.legenda, sek ? H.opisKolejnosci : H.opisBezKolejnosci, sr ? H.ariaSrednia(sr) : null, opis].filter(Boolean).join('\n');
  return (
    <div class="pokrycia-graf" role="img" aria-label={opisAria} title={podpowiedz}>
      {p[3] > 0 && <Rzad kto={nG} kratki={g} rola={H.uSiebie} wiersz={H.ariaDruzyna(nG, p[2], p[3], p[4], p[5], H.uSiebie)} />}
      {p[9] > 0 && <Rzad kto={nA} kratki={a} rola={H.naWyjezdzie} wiersz={H.ariaDruzyna(nA, p[8], p[9], p[10], p[11], H.naWyjezdzie)} />}
      {p[13] > 0 && <Rzad kto={H.h2h} kratki={h} rola="" wiersz={H.ariaH2h(p[12], p[13])} />}
    </div>
  );
}

/** Pokrycia w wersji kompaktowej (alternatywy kuponu): wyniki gospodarza i gościa z ostatnich 10 w kolorach progów. */
export function PokryciaKompakt({ p, gosp, gosc }: { p: number[] | null; gosp?: string; gosc?: string }) {
  if (!p || !(p[3] > 0 || p[9] > 0)) return null;
  const nG = gosp ?? H.gospodarz;
  const nA = gosc ?? H.goscPelny;
  const opis = [H.ariaDruzyna(nG, p[2], p[3], p[4], p[5], H.uSiebie), H.ariaDruzyna(nA, p[8], p[9], p[10], p[11], H.naWyjezdzie), H.legenda].join(' ');
  return (
    <span class="pokrycia-kompakt num" title={opis} aria-label={opis} role="img">
      {p[3] > 0 && <b class={poziomPokryc(p[2], p[3]) ?? ''}>{p[2]}/{p[3]}</b>}
      {p[3] > 0 && p[9] > 0 && <span aria-hidden="true"> · </span>}
      {p[9] > 0 && <b class={poziomPokryc(p[8], p[9]) ?? ''}>{p[8]}/{p[9]}</b>}
    </span>
  );
}
