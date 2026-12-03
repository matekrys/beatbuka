import { useState } from 'preact/hooks';
import { WERSJA_TESTOWA } from '../bramka/testowa';
import type { Kupon, MeczKuponu, Model, ZdarzenieKuponu } from '../../../kupony/kupony.ts';
import { Objasnienie, Pewnosc } from '../komponenty/Liczby';
import { PaskiPokryc } from '../komponenty/PaskiPokryc';
import { nazwaLigi } from '../logika/etykieta';
import { kiedy, kurs, procent, value as fmtValue } from '../logika/format';
import { poziomPokryc } from '../logika/progi';
import { T } from '../teksty';
import { jedenNa } from './filtr';

const K = T.kupony;
const P = T.pokrycia;

/** Skrót pokryć w wierszu zwiniętym: Forma 10, D/W 10 i H2H (od 3 meczów, jak w średniej), w kolorach progów. */
function SkrotPokryc({ okna }: { okna: number[] }) {
  const pozycje: [string, number, number][] = [['F10', 1, 1], ['D/W10', 3, 1], ['H2H', 4, 3]];
  const el = pozycje.filter(([, j, min]) => (okna[2 * j + 1] ?? 0) >= min);
  return (
    <span class="skrot-pokryc num">
      {el.map(([n, j], i) => (
        <span key={n}>
          {i > 0 && <span class="sep" aria-hidden="true"> · </span>}
          {n} <b class={poziomPokryc(okna[2 * j]!, okna[2 * j + 1]!) ?? ''}>{okna[2 * j]}/{okna[2 * j + 1]}</b>
        </span>
      ))}
    </span>
  );
}

function Zdarzenie({ z }: { z: ZdarzenieKuponu }) {
  const [otwarte, setOtwarte] = useState(false);
  const okna = z.okna ?? null;
  const id = `pp-${z.i}`;
  return (
    <li class="kupon-zdarzenie">
      <span class="nazwa">{z.etykieta}</span>
      <span class="pew-zd"><Pewnosc p={z.pewnosc} /></span>
      <span class="kurs-zd" title={`${T.typy.kolumny.uczciwy}: ${kurs(1 / z.pewnosc)}`}>
        <b class="kurs num">{kurs(z.kurs)}</b>
        {z.kursZPokryc != null && <small class="z-pokryc num" title={K.zPokrycOpis}>{K.zPokryc(kurs(z.kursZPokryc))}</small>}
      </span>
      {okna && (
        <button type="button" class="pokrycia-przelacznik" aria-expanded={otwarte} aria-controls={id} onClick={() => setOtwarte(!otwarte)}>
          <SkrotPokryc okna={okna} />
          <span class="sr-only">{otwarte ? P.ukryj : P.pokaz}</span>
          <svg class="szewron" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
        </button>
      )}
      {okna && otwarte && (
        <div class="pokrycia-rozwiniete" id={id}>
          <PaskiPokryc okna={okna} srednia={z.sredniaPokryc} kompakt />
        </div>
      )}
    </li>
  );
}

function Mecz({ m, ligi }: { m: MeczKuponu; ligi: Record<string, { nazwa: string }> }) {
  return (
    <li class={`kupon-mecz${m.betbuilder ? ' bb' : ''}`}>
      <div class="kupon-mecz-glowa">
        <a href={`#/mecz/${m.id}`} class="druzyny">{m.gospodarz} – {m.gosc}</a>
        {m.betbuilder && <span class="znacznik bb-znacznik" title={K.betbuilderOpis}>{K.bbZnacznik}</span>}
        <span class="kiedy num">{kiedy(m.start_utc)} · {nazwaLigi(ligi, m.liga)}</span>
      </div>
      <ul class="kupon-zdarzenia">
        {m.zdarzenia.map((z) => <Zdarzenie key={z.i} z={z} />)}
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

export function KartaKuponu(p: {
  kupon: Kupon;
  tytul: string;
  podatek: number;
  ligi: Record<string, { nazwa: string }>;
  model: Model;
  najlepszy?: boolean;
  onZapisz: () => void;
}) {
  const k = p.kupon;
  const wygrana = (1 - p.podatek) * k.kurs;
  const naN = jedenNa(k.szansa);
  const surowa = (k as Kupon & { szansaSurowa?: number }).szansaSurowa ?? null;
  const pokr = p.model === 'pokrycia';
  const szansaTytul = !pokr && surowa != null && Math.abs(surowa - k.szansa) > 1e-9 ? K.szansaKorektaOpis(procent(surowa, surowa < 0.1 ? 1 : 0)) : undefined;
  return (
    <article class={`karta kupon${p.najlepszy ? ' glowny' : ''}`} aria-label={p.tytul}>
      <header class="kupon-glowa">
        <h2>{p.tytul}</h2>
        <span class="mute num">{K.zdarzen(k.zdarzen)} · {K.meczow(k.mecze.length)}</span>
      </header>
      <div class="kupon-liczby">
        <div class="kl kurs-laczny">
          <small>{K.kursLaczny}</small>
          <b class="num">{kurs(k.kurs)}</b>
          {k.betbuilder && <span class="pod">{K.bbZnacznik}: kurs orientacyjny</span>}
        </div>
        <div class="kl szansa" title={szansaTytul}>
          <small>
            {pokr ? K.szansaPokryc : K.szansa}
            {pokr && <Objasnienie tekst={K.szansaPokrycOpis} etykieta={K.szansaPokrycEtykieta} />}
          </small>
          <b class="num">{procent(k.szansa, k.szansa < 0.1 ? 1 : 0)}</b>
          <span class="tor" aria-hidden="true"><i style={{ width: `${Math.max(1, Math.round(k.szansa * 100))}%` }} /></span>
          {naN && <span class="pod num">{K.jedenNa(naN)}</span>}
        </div>
        <div class="kl">
          <small>{K.value}<Objasnienie tekst={K.valueObjasnienie} etykieta={K.valueObjasnienieEtykieta} /></small>
          <b class={`num value${k.value > 0 ? ' plus' : ''}`}>{fmtValue(k.value)}</b>
        </div>
        <div class="kl" title={`${K.wygranaWzor(p.podatek ? '0,88' : '1,00', kurs(k.kurs))} (${K.podatekWzor(p.podatek ? '12%' : '0%')})`}>
          <small>{K.wygrana}</small>
          <b class="num">{kurs(wygrana)} j</b>
        </div>
      </div>
      <ol class="kupon-mecze">
        {k.mecze.map((m) => <Mecz key={m.id} m={m} ligi={p.ligi} />)}
      </ol>
      <footer class="kupon-stopka">
        <button class={`przycisk${p.najlepszy ? ' zloty' : ''}`} onClick={p.onZapisz} disabled={WERSJA_TESTOWA} title={WERSJA_TESTOWA ? T.test.zapisWylaczony : undefined}>{K.zapisz}</button>
      </footer>
    </article>
  );
}
