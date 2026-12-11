import { useState } from 'preact/hooks';
import { WERSJA_TESTOWA } from '../bramka/testowa';
import type { Kupon, MeczKuponu, Model, ZdarzenieKuponu } from '../../../kupony/kupony.ts';
import { KursZPokryc, Objasnienie } from '../komponenty/Liczby';
import { LiniaPokryc } from '../komponenty/PaskiPokryc';
import { nazwaLigi } from '../logika/etykieta';
import { kiedy, kurs, kwota, procent, value as fmtValue } from '../logika/format';
import { poziomPewnosci } from '../logika/progi';
import { uzytkownik } from '../stan';
import { T } from '../teksty';
import { jedenNa } from './filtr';

const K = T.kupony;

/**
 * Wiersz zdarzenia: nazwa | pewność (sama liczba w kolorze progu) z ptaszkiem pokryć | kurs. Bez dopisków małym drukiem
 * (decyzja autora 2026-12-09): kurs uczciwy w podpowiedzi kursu.
 * Ptaszek rozwija pod zdarzeniem jedną linię pokryć (LiniaPokryc).
 */
function Zdarzenie({ z, m }: { z: ZdarzenieKuponu; m: MeczKuponu }) {
  const [otwarte, setOtwarte] = useState(false);
  const id = `lp-${m.id}-${z.i}`;
  const pew = (
    <b class={`pew-liczba num ${poziomPewnosci(z.pewnosc)}`} title={`${T.zdarzenie.pewnosc(procent(z.pewnosc))}\n${T.zdarzenie.legendaPewnosci}`}>
      {procent(z.pewnosc)}
    </b>
  );
  return (
    <li class="kupon-zdarzenie">
      <span class="nazwa">{z.etykieta}</span>
      {z.okna ? (
        <button
          type="button"
          class="pew-przelacznik"
          aria-expanded={otwarte}
          aria-controls={id}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setOtwarte(!otwarte);
          }}
        >
          {pew}
          <span class="sr-only">{otwarte ? T.pokrycia.ukryj : T.pokrycia.pokazPokrycia}</span>
          <svg class="szewron" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
        </button>
      ) : (
        <span class="pew-przelacznik bez">{pew}</span>
      )}
      <KursZPokryc class="kurs-zd" k={z.kurs} uczciwy={1 / z.pewnosc} />
      {otwarte && z.okna && (
        <div class="kupon-pokrycia" onClick={(e) => e.stopPropagation()}>
          <LiniaPokryc id={id} okna={z.okna} kontekst={{ gospodarz: m.gospodarz, gosc: m.gosc, gosp: z.oknaGosp, stat: z.stat, podmiot: z.podmiot }} />
        </div>
      )}
    </li>
  );
}

function Mecz({ m, ligi }: { m: MeczKuponu; ligi: Record<string, { nazwa: string }> }) {
  const opisBb = K.bbOpis(kurs(m.iloczyn), m.wspolczynnik.toLocaleString('pl-PL', { maximumFractionDigits: 2 }));
  return (
    <li class={`kupon-mecz${m.betbuilder ? ' bb' : ''}`}>
      <div class="kupon-mecz-glowa">
        <a href={`#/mecz/${m.id}`} class="druzyny">{m.gospodarz} – {m.gosc}</a>
        {m.betbuilder && <span class="bb-znacznik" title={K.betbuilderOpis}>{K.bbZnacznik}</span>}
      </div>
      <div class="kiedy num">{kiedy(m.start_utc)} · {nazwaLigi(ligi, m.liga)}</div>
      <ul class="kupon-zdarzenia">
        {m.zdarzenia.map((z) => <Zdarzenie key={z.i} z={z} m={m} />)}
        {/* BetBuilder: łączna szansa i kurs orientacyjny pod kursami zdarzeń, pogrubione (decyzja autora 2026-12-09) */}
        {m.betbuilder && (
          <li class="kupon-zdarzenie bb-razem">
            <span class="nazwa">
              {K.bbRazem}
              <Objasnienie tekst={K.bbLiniaOpis(opisBb, !!m.bezKorekty)} etykieta={K.bbLiniaEtykieta} />
            </span>
            <span class="pew-przelacznik bez" title={m.bezKorekty ? K.bbSzansaBezKorekty : K.bbSzansa}>
              {/* bez kolorów progu: łączna szansa kilku zdarzeń jest z natury niższa od pewności pojedynczego */}
              <b class="pew-liczba num">{procent(m.szansa)}</b>
            </span>
            <span class="kurs-zp kurs-zd" title={K.bbKurs}>
              <b class="kurs num">{kurs(m.kurs)}</b>
            </span>
          </li>
        )}
      </ul>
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
  /** Pewność „Automatyczna”: karta pokazuje próg, przy którym kupon powstał. */
  pewnoscAuto?: boolean;
  onZapisz: () => void;
}) {
  const k = p.kupon;
  const wygrana = (1 - p.podatek) * k.kurs;
  const naN = jedenNa(k.szansa);
  const surowa = (k as Kupon & { szansaSurowa?: number }).szansaSurowa ?? null;
  const pokr = p.model === 'pokrycia';
  const szansaTytul = [
    K.szansa,
    naN ? K.jedenNa(naN) : null,
    !pokr && surowa != null && Math.abs(surowa - k.szansa) > 1e-9 ? K.szansaKorektaOpis(procent(surowa, surowa < 0.1 ? 1 : 0)) : null,
  ].filter(Boolean).join('. ');
  return (
    <article class={`karta kupon${p.najlepszy ? ' glowny' : ''}`} aria-label={p.tytul}>
      <header class="kupon-glowa">
        <h2>{p.tytul}</h2>
        <span class="mute num">
          {K.zdarzen(k.zdarzen)} · {K.meczow(k.mecze.length)}
          {p.pewnoscAuto && k.prog != null && <> · <span class="prog-kuponu" title={K.pewnoscKuponuOpis}>{K.pewnoscKuponu(procent(k.prog))}</span></>}
          {k.szerzej && <> · <span class="poza-celem" title={K.pozaCelemOpis}>{K.pozaCelem}</span></>}
        </span>
      </header>
      <dl class="kupon-liczby">
        <div class="kl kurs-laczny">
          <dt>{K.kursLaczny}{k.betbuilder && <Objasnienie tekst={K.kursBbOpis} etykieta={K.kursBbEtykieta} />}</dt>
          <dd class="num">{kurs(k.kurs)}</dd>
        </div>
        <div class="kl" title={szansaTytul}>
          <dt>
            {pokr ? K.szansaPokryc : K.szansaKrotko}
            {pokr && <Objasnienie tekst={K.szansaPokrycOpis} etykieta={K.szansaPokrycEtykieta} />}
          </dt>
          <dd class="num">{procent(k.szansa, k.szansa < 0.1 ? 1 : 0)}</dd>
        </div>
        <div class="kl">
          <dt>{K.valueKrotko}<Objasnienie tekst={K.valueObjasnienie} etykieta={K.valueObjasnienieEtykieta} /></dt>
          <dd class={`num value${k.value > 0 ? ' plus' : ''}`}>{fmtValue(k.value)}</dd>
        </div>
        <div class="kl" title={`${K.wygrana}: ${K.wygranaWzor(p.podatek ? '0,88' : '1,00', kurs(k.kurs))} (${K.podatekWzor(p.podatek ? '12%' : '0%')})`}>
          <dt>{K.wygranaKrotko}</dt>
          <dd class="num">{kwota(wygrana)} j</dd>
        </div>
      </dl>
      <ol class="kupon-mecze">
        {k.mecze.map((m) => <Mecz key={m.id} m={m} ligi={p.ligi} />)}
      </ol>
      <footer class="kupon-stopka">
        {/* Niezalogowany zawsze może kliknąć: zamiast zapisu dostaje okno logowania (także w wersji testowej). */}
        <button class={`przycisk${p.najlepszy ? ' zloty' : ''}`} onClick={p.onZapisz} disabled={WERSJA_TESTOWA && uzytkownik.value != null} title={WERSJA_TESTOWA && uzytkownik.value ? T.test.zapisWylaczony : undefined}>{K.zapisz}</button>
      </footer>
    </article>
  );
}
