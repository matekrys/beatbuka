// Ikony liniowe 24×24 (styl Lucide), rysowane ręcznie, bez zależności.
const SCIEZKI: Record<string, string> = {
  typy: 'M3 6h4M3 12h4M3 18h4M11 6h10M11 12h10M11 18h10',
  kupony: 'M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-2a2 2 0 0 0 0-4zM10 5v12',
  historia: 'M3 3v18h18M7 15l4-4 3 3 6-7',
  admin: 'M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6zM9 12l2 2 4-4',
  menu: 'M4 7h16M4 12h16M4 17h16',
  odswiez: 'M20 11a8 8 0 0 0-14.9-3.5M4 4v4h4M4 13a8 8 0 0 0 14.9 3.5M20 20v-4h-4',
  zamknij: 'M6 6l12 12M18 6L6 18',
  szukaj: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  wstecz: 'M15 6l-6 6 6 6',
  dalej: 'M9 6l6 6-6 6',
  dol: 'M6 9l6 6 6-6',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  zegar: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',
  uwaga: 'M12 8v5M12 16.5v.5M10.3 3.9L2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
  pusto: 'M3 12h4l2 3h6l2-3h4M5.5 5.5L3 12v6a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-6l-2.5-6.5A2 2 0 0 0 16.6 4H7.4a2 2 0 0 0-1.9 1.5z',
  wyloguj: 'M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h11',
  klucz: 'M15 7a4 4 0 1 1-3.9 4.9L4 19v2h3v-2h2v-2h2l1.1-1.1A4 4 0 0 1 15 7zM16 10h.01',
  osoba: 'M20 21a8 8 0 0 0-16 0M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10z',
  pilka: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7l4 3-1.5 4.5h-5L8 10zM12 3v4M16 10l4.5-1.5M14.5 14.5l2.5 4M9.5 14.5L7 18.5M8 10L3.5 8.5',
  filtr: 'M4 5h16l-6 8v6l-4-2v-4z',
  sygnal: 'M3 12h4l3-8 4 16 3-8h4',
  ksiazka: 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 21V5M8 7h7',
};

export function Ikona({ n, klasa }: { n: keyof typeof SCIEZKI | string; klasa?: string }) {
  return (
    <svg class={klasa} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d={SCIEZKI[n] ?? ''} />
    </svg>
  );
}

export function IkonaGoogle() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.6-.4-3.9z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2c-2 1.5-4.5 2.4-7.2 2.4-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z" />
    </svg>
  );
}

export function Logo() {
  // Znak z design/beatbuka/logo/beatbuka-mark-dark-bg.svg: litera B z dwóch pasków statystyk i linia bukmachera.
  return (
    <a class="logo" href="#/" aria-label="BeatBuka, strona główna">
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <rect x="45" y="3" width="4" height="58" rx="2" style={{ fill: 'var(--hit)' }} />
        <path
          fill-rule="evenodd"
          d="M15 10H31a9 9 0 0 1 0 18H22v4H42a11 11 0 0 1 0 22H15a3 3 0 0 1-3-3V13a3 3 0 0 1 3-3ZM22 16.5h8.5a2.5 2.5 0 0 1 0 5H22ZM22 38.5h19.5a2.5 2.5 0 0 1 0 5H22Z"
          style={{ fill: 'var(--brand)' }}
        />
      </svg>
      <b>BeatBuka</b>
    </a>
  );
}
