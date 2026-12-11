// Wspólne elementy z design systemu BeatBuka: EmptyState, ResponsibleGaming, stopka.
import type { ComponentChildren } from 'preact';
import { ISTNIEJE_TEST, WERSJA_TESTOWA } from '../bramka/testowa';
import { bramka } from '../bramka';
import { T } from '../teksty';

const BAZA = import.meta.env.BASE_URL as string;

/**
 * Pusty widok (wzorzec EmptyState): ilustracja z motywu logo (paski statystyk + linia bukmachera, tylko tokeny),
 * jedno zdanie, co się stało, jedno, co zrobić, i najwyżej jeden przycisk secondary.
 */
export function PustyStan(p: { tytul: string; opis?: ComponentChildren; children?: ComponentChildren; blad?: boolean; klasa?: string }) {
  return (
    <div class={`bb-card bb-empty${p.klasa ? ` ${p.klasa}` : ''}`} role={p.blad ? 'alert' : 'status'}>
      <svg viewBox="0 0 120 84" aria-hidden="true">
        <rect x="10" y="12" width="88" height="60" rx="10" fill="var(--surface-3)" />
        <rect x="22" y="26" width="40" height="8" rx="4" fill="var(--line-strong)" />
        <rect x="22" y="42" width="58" height="8" rx="4" fill={p.blad ? 'var(--miss)' : 'var(--brand)'} />
        <rect x="70" y="6" width="4" height="72" rx="2" fill="var(--hit)" />
        <rect x="22" y="56" width="30" height="6" rx="3" fill="var(--line-strong)" />
      </svg>
      <div>
        <b class="bb-empty__tytul">{p.tytul}</b>
        {p.opis}
      </div>
      {p.children}
    </div>
  );
}

/** Pasek gry odpowiedzialnej (wzorzec ResponsibleGaming): statystyki opisują przeszłość, nie gwarantują wyniku. */
export function Odpowiedzialnie({ klasa = '' }: { klasa?: string }) {
  return (
    <p class={`bb-rg${klasa ? ` ${klasa}` : ''}`}>
      <b aria-hidden="true">{T.odpowiedzialnie.znak}</b>
      <span>
        <span class="sr-only">{T.odpowiedzialnie.znak}. </span>
        {T.odpowiedzialnie.tekst}
      </span>
    </p>
  );
}

/** Stopka każdego ekranu: pasek 18+, linki, tryb demonstracyjny i wersja testowa. */
export function Stopka() {
  return (
    <footer class="stopka-strony">
      <Odpowiedzialnie />
      <div class="stopka-strony__linki">
        <span>{T.stopka.dane}</span>
        <a href="https://github.com/matekrys/beatbuka#readme" target="_blank" rel="noopener">{T.stopka.instrukcja}</a>
        <a href={`${BAZA}prywatnosc.html`} target="_blank" rel="noopener">{T.stopka.prywatnosc}</a>
        {ISTNIEJE_TEST && !WERSJA_TESTOWA && <a href={`${BAZA}test/${location.hash}`}>{T.test.linkDoTestu(ISTNIEJE_TEST)}</a>}
        {bramka.rodzaj === 'atrapa' && <span title={T.aplikacja.demoOpis}>{T.aplikacja.demo}</span>}
      </div>
    </footer>
  );
}
