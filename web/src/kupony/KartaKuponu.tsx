import type { Kupon, MeczKuponu } from '../../../kupony/kupony.ts';
import { Flagi, Pewnosc } from '../komponenty/Liczby';
import { Pokrycia } from '../komponenty/Pokrycia';
import { nazwaLigi } from '../logika/etykieta';
import { kiedy, kurs, procent, value as fmtValue } from '../logika/format';
import { T } from '../teksty';
import { jedenNa } from './filtr';

const K = T.kupony;

export interface PokrycieZdarzenia {
  pokrycia: number[] | null;
  opis: string;
}
export const kluczPokrycia = (mecz: string, rynek: number, wybor: string, linia: number | null) => `${mecz}|${rynek}|${wybor}|${linia ?? ''}`;

function Mecz({ m, ligi, pokrycia, kompakt }: { m: MeczKuponu; ligi: Record<string, { nazwa: string }>; pokrycia: Map<string, PokrycieZdarzenia>; kompakt: boolean }) {
  return (
    <li class={`kupon-mecz${m.betbuilder ? ' bb' : ''}`}>
      <div class="kupon-mecz-glowa">
        <a href={`#/mecz/${m.id}`} class="druzyny">{m.gospodarz} – {m.gosc}</a>
        <span class="kiedy num">{kiedy(m.start_utc)}{!kompakt && <> · {nazwaLigi(ligi, m.liga)}</>}</span>
        {m.betbuilder && <span class="znacznik bb-znacznik">{K.bbZnacznik}</span>}
      </div>
      <ul class="kupon-zdarzenia">
        {m.zdarzenia.map((z) => {
          const p = pokrycia.get(kluczPokrycia(z.mecz, z.rynek, z.wybor, z.linia));
          return (
            <li key={z.i} class="kupon-zdarzenie">
              <div class="opis">
                <span class="nazwa">{z.etykieta}</span>
                {!kompakt && <Flagi f={z.flagi.filter((f) => f !== 'brak_rynku')} />}
                {z.flagi.includes('brak_rynku') && (
                  <span class="flaga bez-kontroli" title={T.zdarzenie.flagiOpis.brak_rynku ?? K.kontrolaOpis}>{K.bezKontroli}</span>
                )}
              </div>
              <Pewnosc p={z.pewnosc} />
              <span class="kurs-zd">
                <span class="kurs">{kurs(z.kurs)}</span>
                {z.value > 0 && <span class="value plus">{fmtValue(z.value)}</span>}
              </span>
              {!kompakt && <div class="pokr">{p ? <Pokrycia p={p.pokrycia} opis={p.opis} /> : <span class="pokrycia mute">&nbsp;</span>}</div>}
            </li>
          );
        })}
      </ul>
      {m.betbuilder && (
        <div class="bb-stopka">
          <span class="bb-kurs" title={K.bbOpis(kurs(m.iloczyn), m.wspolczynnik.toLocaleString('pl-PL', { maximumFractionDigits: 2 }))}>
            {K.bbKurs}: <b class="num">{kurs(m.kurs)}</b>
          </span>
          <span class="num mute">{K.bbSzansa}: {procent(m.szansa, 1)}</span>
        </div>
      )}
    </li>
  );
}

/** Czy kupon ma zdarzenia bez kontroli rynkiem (wtedy karta pokazuje informację). */
export const maBezKontroli = (k: Kupon) => k.mecze.some((m) => m.zdarzenia.some((z) => z.flagi.includes('brak_rynku')));

export function KartaKuponu(p: {
  kupon: Kupon;
  tytul: string;
  podatek: number;
  ligi: Record<string, { nazwa: string }>;
  pokrycia: Map<string, PokrycieZdarzenia>;
  kompakt?: boolean;
  onZapisz: () => void;
}) {
  const k = p.kupon;
  const kompakt = Boolean(p.kompakt);
  const wygrana = (1 - p.podatek) * k.kurs;
  const naN = jedenNa(k.szansa);
  const surowa = (k as Kupon & { szansaSurowa?: number }).szansaSurowa ?? null;
  return (
    <article class={`karta kupon${kompakt ? ' kompakt' : ' glowny'}`} aria-label={p.tytul}>
      <header class="kupon-glowa">
        <h2>{p.tytul}</h2>
        <span class="mute num">
          {K.zdarzen(k.zdarzen)} · {K.meczow(k.mecze.length)}
        </span>
      </header>
      <div class="kupon-liczby">
        <div class="kl kurs-laczny">
          <small>{K.kursLaczny}</small>
          <b class="num">{kurs(k.kurs)}</b>
          {k.betbuilder && <span class="pod bb-pod">{K.bbZnacznik}: kurs orientacyjny</span>}
        </div>
        <div class="kl szansa" title={surowa != null && Math.abs(surowa - k.szansa) > 1e-9 ? K.szansaKorektaOpis(procent(surowa, surowa < 0.1 ? 1 : 0)) : undefined}>
          <small>{K.szansa}</small>
          <b class="num">{procent(k.szansa, k.szansa < 0.1 ? 1 : 0)}</b>
          <span class="tor" aria-hidden="true"><i style={{ width: `${Math.max(1, Math.round(k.szansa * 100))}%` }} /></span>
          {naN && <span class="pod num">{K.jedenNa(naN)}</span>}
          {surowa != null && Math.abs(surowa - k.szansa) > 1e-9 && <span class="pod num">{K.szansaPrzedKorekta(procent(surowa, surowa < 0.1 ? 1 : 0))}</span>}
        </div>
        <div class="kl" title={K.valueOpis}>
          <small>{K.value}</small>
          <b class={`num value${k.value > 0 ? ' plus' : ''}`}>{fmtValue(k.value)}</b>
        </div>
        <div class="kl">
          <small>{K.wygrana}</small>
          <b class="num">{kurs(wygrana)} j</b>
          <span class="pod num">{K.wygranaWzor(p.podatek ? '0,88' : '1,00', kurs(k.kurs))}</span>
        </div>
      </div>
      {maBezKontroli(k) && (
        <p class="uwaga-kontrola" role="note">{K.bezKontroliKupon}</p>
      )}
      <ol class="kupon-mecze">
        {k.mecze.map((m) => (
          <Mecz key={m.id} m={m} ligi={p.ligi} pokrycia={p.pokrycia} kompakt={kompakt} />
        ))}
      </ol>
      <footer class="kupon-stopka">
        <button class={`przycisk${kompakt ? '' : ' zloty'}`} onClick={p.onZapisz}>{K.zapisz}</button>
      </footer>
    </article>
  );
}
