// Prawdziwa bramka: Cloudflare Worker z gateway/ (Etap 6). Adres w VITE_BRAMKA_URL.
// Sesja: token z /auth/google albo kod, w nagłówku Authorization: Bearer.
import { BladBramki, type Bramka, type Uzytkownik, type WynikLogowania } from './typy';

const KLUCZ_TOKENU = 'bb.token';

function token(): string | null {
  try {
    return localStorage.getItem(KLUCZ_TOKENU);
  } catch {
    return null;
  }
}
function ustawToken(t: string | null): void {
  try {
    if (t) localStorage.setItem(KLUCZ_TOKENU, t);
    else localStorage.removeItem(KLUCZ_TOKENU);
  } catch {
    /* brak storage: sesja tylko do zamknięcia karty */
  }
}

// ---------------------------------------------------------------- Google Identity Services

interface Gis {
  accounts: {
    id: {
      initialize(o: { client_id: string; callback: (r: { credential: string }) => void; ux_mode?: string; use_fedcm_for_prompt?: boolean }): void;
      prompt(cb?: (n: { isNotDisplayed(): boolean; isSkippedMoment(): boolean }) => void): void;
    };
  };
}
declare global {
  interface Window {
    google?: Gis;
  }
}

function zaladujGis(): Promise<Gis> {
  if (window.google) return Promise.resolve(window.google);
  return new Promise((ok, zle) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => (window.google ? ok(window.google) : zle(new Error('GIS')));
    s.onerror = () => zle(new Error('Nie udało się wczytać logowania Google.'));
    document.head.appendChild(s);
  });
}

async function tokenGoogle(clientId: string): Promise<string> {
  const g = await zaladujGis();
  return new Promise((ok, zle) => {
    g.accounts.id.initialize({ client_id: clientId, callback: (r) => ok(r.credential), use_fedcm_for_prompt: true });
    g.accounts.id.prompt((n) => {
      if (n.isNotDisplayed() || n.isSkippedMoment()) zle(new Error('Okno Google się nie pokazało. Odblokuj wyskakujące okna albo zaloguj się kodem.'));
    });
  });
}

// ---------------------------------------------------------------- klient

export function utworzHttp(adres: string, googleClientId: string | undefined): Bramka {
  const baza = adres.replace(/\/$/, '');

  async function api<T>(metoda: string, sciezka: string, cialo?: unknown): Promise<T> {
    const t = token();
    let r: Response;
    try {
      r = await fetch(`${baza}${sciezka}`, {
        method: metoda,
        headers: { ...(t ? { Authorization: `Bearer ${t}` } : {}), ...(cialo ? { 'Content-Type': 'application/json' } : {}) },
        body: cialo ? JSON.stringify(cialo) : undefined,
      });
    } catch {
      throw new BladBramki('Bramka nie odpowiada. Sprawdź internet i spróbuj za chwilę.');
    }
    const json = (await r.json().catch(() => ({}))) as { blad?: string } & T;
    if (!r.ok) throw new BladBramki(json.blad ?? `Błąd bramki (${r.status}).`, r.status);
    return json;
  }

  const zalogowano = (j: { token?: string; uzytkownik?: Uzytkownik; prosba?: boolean; komunikat?: string }): WynikLogowania => {
    if (j.prosba) return { status: 'prosba', komunikat: j.komunikat ?? 'Wysłano prośbę o dostęp. Admin musi ją zatwierdzić.' };
    if (j.token && j.uzytkownik) {
      ustawToken(j.token);
      return { status: 'ok', uzytkownik: j.uzytkownik };
    }
    return { status: 'blad', komunikat: j.komunikat ?? 'Nie udało się zalogować.' };
  };

  return {
    rodzaj: 'http',
    async ja() {
      if (!token()) return null;
      try {
        return (await api<{ uzytkownik: Uzytkownik }>('GET', '/ja')).uzytkownik;
      } catch (e) {
        if (e instanceof BladBramki && e.status === 401) ustawToken(null);
        return null;
      }
    },
    async zalogujGoogle() {
      if (!googleClientId) return { status: 'blad', komunikat: 'Logowanie Google nie jest jeszcze skonfigurowane. Użyj kodu.' };
      try {
        const credential = await tokenGoogle(googleClientId);
        return zalogowano(await api('POST', '/auth/google', { credential }));
      } catch (e) {
        return { status: 'blad', komunikat: (e as Error).message };
      }
    },
    async zalogujKodem(kod) {
      try {
        return zalogowano(await api('POST', '/auth/kod', { kod: kod.trim() }));
      } catch (e) {
        return { status: 'blad', komunikat: (e as Error).message };
      }
    },
    async wyloguj() {
      await api('POST', '/auth/wyloguj').catch(() => undefined);
      ustawToken(null);
    },
    stan: () => api('GET', '/stan'),
    odswiez: () => api('POST', '/odswiez'),
    kupony: (zakres) => api('GET', `/kupony?zakres=${zakres}`),
    statystyki: (zakres, podatek, filtr) => api('GET', `/statystyki?zakres=${zakres}&podatek=${podatek}&filtr=${filtr}`),
    admin: {
      osoby: () => api('GET', '/admin/osoby'),
      prosby: () => api('GET', '/admin/prosby'),
      ustawienia: () => api('GET', '/admin/ustawienia'),
      zuzycieApi: () => api('GET', '/admin/zuzycie-api'),
      reczne: () => api('GET', '/admin/reczne'),
      zlecenia: () => api('GET', '/admin/zlecenia'),
      dziennik: () => api('GET', '/admin/dziennik'),
    },
  };
}
