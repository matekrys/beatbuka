// Prawdziwa bramka: Cloudflare Worker z gateway/ (Etap 6), adres w VITE_BRAMKA_URL
// (https://beatbuka-bramka.matekrys.workers.dev). Adapter tłumaczy odpowiedzi Workera
// (gateway/README.md) na interfejs strony z bramka/typy.ts.
// Tożsamość: token sesji Google (bb_s_…) albo kod dostępu, zawsze w nagłówku Authorization: Bearer.
import { T } from '../teksty';
import {
  BladBramki, type Bramka, type FiltrKombinacji, type KuponZapisany, type KursZestawu, type Limit, type StatusKuponu, type Statystyki, type Uzytkownik,
  type WierszKombinacji, type WynikLogowania,
} from './typy';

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
    /* brak dostępu do pamięci przeglądarki: sesja do zamknięcia karty */
  }
}

// ---------------------------------------------------------------- Google Identity Services

interface Gis {
  accounts: {
    id: {
      initialize(o: { client_id: string; callback: (r: { credential?: string }) => void; ux_mode?: 'popup'; auto_select?: boolean }): void;
      renderButton(el: HTMLElement, o: Record<string, string | number>): void;
    };
  };
}
declare global {
  interface Window {
    google?: Gis;
  }
}

let gis: Promise<Gis> | null = null;
function zaladujGis(): Promise<Gis> {
  if (window.google?.accounts?.id) return Promise.resolve(window.google);
  gis ??= new Promise<Gis>((ok, zle) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => (window.google?.accounts?.id ? ok(window.google) : zle(new Error(T.konto.googleBlad)));
    s.onerror = () => zle(new Error(T.konto.googleBlad));
    document.head.appendChild(s);
  }).catch((e) => {
    gis = null; // następna próba wczyta skrypt od nowa
    throw e;
  });
  return gis;
}

// Oficjalny przycisk „Zaloguj się przez Google”: kliknięcie otwiera okno Google (popup),
// credential (JWT) trafia do callbacku. One Tap / FedCM nie jest używany: przeglądarki często go pomijają.
async function przyciskGis(kontener: HTMLElement, clientId: string, szerokosc: number, credential: (c: string) => void): Promise<void> {
  const g = await zaladujGis();
  g.accounts.id.initialize({
    client_id: clientId,
    ux_mode: 'popup',
    auto_select: false,
    callback: (r) => {
      if (r.credential) credential(r.credential);
    },
  });
  kontener.replaceChildren();
  g.accounts.id.renderButton(kontener, {
    type: 'standard',
    theme: 'filled_black',
    size: 'large',
    text: 'signin_with',
    shape: 'rectangular',
    logo_alignment: 'center',
    locale: 'pl',
    width: Math.round(Math.max(200, Math.min(400, szerokosc))), // GIS przyjmuje 200–400 px
  });
}

// ---------------------------------------------------------------- tłumaczenie odpowiedzi

// Odpowiedzi Workera są opisane w gateway/README.md; tu czytamy je luźno i bronimy się przed brakami.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;

const limit = (l: J): Limit => ({ uzyte: l?.zuzyte ?? 0, limit: l?.limit ?? null });

function uzytkownikZ(j: J, metoda: Uzytkownik['metoda']): Uzytkownik {
  const o = j.osoba ?? {};
  return {
    ksywka: o.nazwa ?? o.ksywka ?? j.nazwa ?? '',
    rola: (o.rola ?? j.rola) === 'admin' ? 'admin' : 'uzytkownik',
    metoda,
    limity: { odswiez: limit(j.limity?.odswiezenie), zapis: limit(j.limity?.kupon) },
  };
}

const STATUS: Record<string, StatusKuponu> = { otwarty: 'otwarty', wygrany: 'wygrany', przegrany: 'przegrany', zwrot: 'zwrot', reczne: 'reczny' };
const WYNIK: Record<string, StatusKuponu> = { otwarte: 'otwarty', wygrane: 'wygrany', przegrane: 'przegrany', zwrot: 'zwrot', reczne: 'reczny' };

function kuponZ(k: J): KuponZapisany {
  const status = STATUS[k.status] ?? 'otwarty';
  const stawka = k.stawka_j ?? 1;
  const pod = k.podatek ?? 0.12;
  return {
    id: String(k.id),
    utworzono: k.utworzono,
    kto: k.kto ?? '',
    przedzial: k.przedzial ?? '',
    kurs: k.kurs,
    stawka,
    podatek: pod,
    zagrany: Boolean(k.zagrany),
    status,
    wyplata: status === 'wygrany' ? stawka * (1 - pod) * (k.kurs_efektywny ?? k.kurs) : status === 'zwrot' ? stawka : status === 'przegrany' ? 0 : null,
    zdarzenia: (k.zdarzenia ?? []).map((z: J) => ({
      mecz: z.mecz, nazwa: z.rynek, kurs: z.kurs, pewnosc: z.pewnosc ?? 0, status: WYNIK[z.wynik] ?? 'otwarty', start: z.start_utc, betbuilder: Boolean(z.betbuilder),
      klucz: z.klucz, rozliczyl: z.rozliczyl === 'admin' ? 'admin' : z.rozliczyl === 'actions' ? 'automat' : null, uwagi: z.uwagi ?? null,
    })),
    kursWyliczony: k.kurs_wyliczony ?? null,
    edytowalny: Boolean(k.edytowalny),
    model: k.model === 'stat' || k.model === 'pokrycia' ? k.model : null,
    prog: k.prog ?? null,
    szansa: k.szansa ?? null,
    wariantBb: k.wariant_bb === 'dowolny' || k.wariant_bb === 'tylko' || k.wariant_bb === 'bez' ? k.wariant_bb : null,
    miejsce: k.miejsce ?? null,
    statusReczny: k.status_reczny ?? null,
    uwagi: k.uwagi ?? null,
  };
}

/** Parametry filtra kombinacji w adresie (/kupony, /statystyki). */
export function parametryKombinacji(f?: FiltrKombinacji): string {
  if (!f) return '';
  const q: string[] = [];
  if (f.przedzial) q.push(`przedzial=${encodeURIComponent(f.przedzial)}`);
  if (f.model) q.push(`model=${f.model}`);
  if (f.prog != null) q.push(`prog=${Math.round(f.prog * 100)}`);
  if (f.wariant) q.push(`wariant=${f.wariant}`);
  if (f.miejsce != null) q.push(`miejsce=${f.miejsce}`);
  return q.length ? `&${q.join('&')}` : '';
}

function kombinacjaZ(w: J): WierszKombinacji {
  return {
    przedzial: w.przedzial, model: w.model, prog: w.prog, wariant: w.wariant_bb ?? null, kupony: w.kupony ?? 0, rozliczone: w.rozliczone ?? 0, wygrane: w.wygrane ?? 0,
    przegrane: w.przegrane ?? 0, otwarte: w.otwarte ?? 0, braki: w.braki ?? 0, skutecznosc: w.skutecznosc ?? null, bilans: w.bilans ?? 0,
    roi: w.roi ?? null, sredniKurs: w.sredni_kurs ?? null, szansaZapowiedziana: w.szansa_zapowiedziana ?? null, szansaFaktyczna: w.szansa_faktyczna ?? null,
  };
}

function statystykiZ(s: J): Statystyki {
  const k = s.kupony ?? {};
  return {
    kupony: k.kupony ?? 0,
    rozliczone: k.rozliczone ?? 0,
    wygrane: k.wygrane ?? 0,
    zdarzenia: { trafione: s.zdarzenia?.wygrane ?? 0, rozliczone: (s.zdarzenia?.wygrane ?? 0) + (s.zdarzenia?.przegrane ?? 0) },
    stawki: k.stawki ?? 0,
    bilans: k.bilans ?? 0,
    roi: k.roi ?? 0,
    serie: { wygranych: s.serie?.najdluzsza_wygranych ?? 0, przegranych: s.serie?.najdluzsza_przegranych ?? 0 },
    bilansWCzasie: (s.bilans_w_czasie ?? []).map((b: J) => ({ dzien: b.dzien, bilans: b.bilans })),
    przedzialy: (s.przedzialy ?? []).map((p: J) => ({ nazwa: p.przedzial, kupony: p.kupony, skutecznosc: p.skutecznosc ?? 0, bilans: p.bilans, roi: p.roi ?? 0 })),
    rynki: (s.rynki ?? []).map((r: J) => ({ nazwa: r.kategoria, zdarzenia: r.zdarzenia, skutecznosc: r.skutecznosc ?? 0 })),
    kalibracja: (s.kalibracja ?? []).map((c: J) => ({ pewnosc: c.deklarowana, skutecznosc: c.faktyczna, n: c.zdarzenia })),
    ...(typeof s.braki === 'number' ? { braki: s.braki } : {}),
  };
}

const akcjaDziennika = (a: string): 'logowanie' | 'odswiezenie' | 'zapis' | 'konto' | 'admin' =>
  a.includes('logow') ? 'logowanie' : a.includes('odswiez') ? 'odswiezenie' : a.includes('kupon') ? 'zapis' : a === 'konto' ? 'konto' : 'admin';
const WYNIK_ADMINA: Record<string, string> = { automat: 'otwarte' };
const ZAPIS_WYNIKU: Record<string, string> = { otwarte: 'otwarty', wygrane: 'wygrany', przegrane: 'przegrany', zwrot: 'zwrot', reczne: 'reczny', otwarty: 'otwarty', wygrany: 'wygrany', przegrany: 'przegrany', automat: 'automat' };
/** „przegrane (automat)” → „przegrany (automat)”: dziennik rozliczeń w jednej formie. */
const wynikDziennika = (w: string | null): string => {
  if (!w) return '';
  const [glowny, ...reszta] = w.split(' ');
  return [ZAPIS_WYNIKU[glowny] ?? glowny, ...reszta].join(' ');
};

// ---------------------------------------------------------------- klient

export function utworzHttp(adres: string, googleClientId: string | undefined): Bramka {
  const baza = adres.replace(/\/$/, '');
  let metoda: Uzytkownik['metoda'] = token()?.startsWith('bb_s_') ? 'google' : 'kod';

  async function api(m: string, sciezka: string, cialo?: unknown, tokenWymuszony?: string): Promise<J> {
    const t = tokenWymuszony ?? token();
    let r: Response;
    try {
      r = await fetch(`${baza}${sciezka}`, {
        method: m,
        headers: { ...(t ? { Authorization: `Bearer ${t}` } : {}), ...(cialo ? { 'Content-Type': 'application/json' } : {}) },
        body: cialo ? JSON.stringify(cialo) : undefined,
      });
    } catch {
      throw new BladBramki(T.bledy.bramka);
    }
    const json: J = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new BladBramki(json.komunikat ?? T.bledy.bramkaKod(r.status), r.status), { dane: json });
    return json;
  }

  return {
    rodzaj: 'http',
    async ja() {
      if (!token()) return null;
      try {
        return uzytkownikZ(await api('GET', '/auth/ja'), metoda);
      } catch (e) {
        if (e instanceof BladBramki && (e.status === 401 || e.status === 403)) ustawToken(null);
        return null;
      }
    },
    async przyciskGoogle(kontener, szerokosc, credential) {
      if (!googleClientId) throw new Error(T.konto.googleBrakKonfiguracji);
      await przyciskGis(kontener, googleClientId, szerokosc, credential);
    },
    async zalogujGoogle(credential?: string): Promise<WynikLogowania> {
      if (!googleClientId) return { status: 'blad', komunikat: T.konto.googleBrakKonfiguracji };
      if (!credential) return { status: 'blad', komunikat: T.konto.googleBlad };
      try {
        const j = await api('POST', '/auth/google', { credential });
        ustawToken(j.token);
        metoda = 'google';
        return { status: 'ok', uzytkownik: uzytkownikZ(j, 'google') };
      } catch (e) {
        return { status: 'blad', komunikat: (e as Error).message };
      }
    },
    async zalogujKodem(kod) {
      const k = kod.trim().toUpperCase();
      try {
        const j = await api('POST', '/kod/sprawdz', undefined, k);
        ustawToken(k);
        metoda = 'kod';
        return { status: 'ok', uzytkownik: uzytkownikZ(j, 'kod') };
      } catch (e) {
        return { status: 'blad', komunikat: (e as BladBramki).status === 401 ? T.konto.kodNieznany : (e as Error).message };
      }
    },
    async zmienKsywke(ksywka) {
      return uzytkownikZ(await api('PUT', '/auth/ja', { ksywka }), metoda);
    },
    async wyloguj() {
      if (token()?.startsWith('bb_s_')) await api('POST', '/auth/wyloguj').catch(() => undefined);
      ustawToken(null);
    },
    async stan() {
      const s = await api('GET', '/stan');
      const p = s.podpowiedz ?? {};
      const ost = s.ostatnie_odswiezenie;
      return {
        ostatnie: ost ? { czas_utc: ost.czas, kto: ost.kto === 'automat' ? null : ost.kto } : null,
        dane_utc: s.dane?.utc ?? ost?.czas ?? new Date(0).toISOString(),
        w_toku: Boolean(p.w_toku),
        podpowiedz: {
          werdykt: p.ocena === 'warto' || p.ocena === 'nie_warto' ? p.ocena : 'mozna',
          powody: p.powody?.length ? p.powody : p.tekst ? [p.tekst] : [],
          ...(p.warto_po_godzina ? { kiedy: { godzina: p.warto_po_godzina, powod: p.tekst ?? '' } } : {}),
          zuzyjeLimit: p.ocena !== 'nie_warto',
        },
      };
    },
    async odswiez() {
      const w = await api('POST', '/odswiez');
      return { uruchomiono: w.wynik === 'uruchomiono', zuzytoLimit: w.wynik === 'uruchomiono', komunikat: w.komunikat ?? '' };
    },
    async laczneKursy(zestawy) {
      const j = await api('POST', '/kursy/laczne', { grupy: zestawy });
      return zestawy.map((_, i): KursZestawu => {
        const k = j.kursy?.[i];
        if (k?.stan === 'dostepny' && typeof k.kurs === 'number' && k.kurs > 1) return { stan: 'dostepny', kurs: k.kurs };
        return { stan: k?.stan === 'niedostepny' ? 'niedostepny' : 'nieznany' };
      });
    },
    async kupony(zakres, kombinacja) {
      const z = zakres === 'wszyscy' ? 'wszystkie' : zakres;
      const j = await api('GET', `/kupony?zakres=${encodeURIComponent(z)}&filtr=wszystkie&limit=200${parametryKombinacji(kombinacja)}`);
      return (j.kupony ?? []).map(kuponZ);
    },
    async zapiszKupon(k) {
      return kuponZ((await api('POST', '/kupony', k)).kupon);
    },
    async poprawKupon(id, z) {
      return kuponZ((await api('PATCH', `/kupony/${encodeURIComponent(id)}`, z)).kupon);
    },
    async statystyki(zakres, podatek, filtr, kombinacja) {
      return statystykiZ(await api('GET', `/statystyki?zakres=${encodeURIComponent(zakres)}&podatek=${podatek}&filtr=${filtr}${parametryKombinacji(kombinacja)}`));
    },
    async kombinacje(podatek, miejsce) {
      return ((await api('GET', `/statystyki/kombinacje?podatek=${podatek}${miejsce != null ? `&miejsce=${miejsce}` : ''}`)).kombinacje ?? []).map(kombinacjaZ);
    },
    admin: {
      async osoby() {
        const [j, u] = await Promise.all([api('GET', '/admin/osoby'), api('GET', '/admin/ustawienia')]);
        const ust = u.ustawienia ?? {};
        return (j.osoby ?? [])
          .filter((o: J) => o.rola !== 'apka')
          .map((o: J) => ({
            id: String(o.id),
            ksywka: o.ksywka,
            email: o.email ?? (o.kod ? `kod ${o.kod}` : T.aplikacja.brakDanych),
            rola: o.rola === 'admin' ? 'admin' : 'uzytkownik',
            metoda: o.email ? 'google' : 'kod',
            aktywna: Boolean(o.aktywny),
            limity: { odswiez: o.limit_odswiezen ?? ust.limit_odswiezen ?? 3, zapis: o.limit_kuponow ?? ust.limit_kuponow ?? 500 },
            dolaczyl: o.utworzono ?? null,
            ostatnio: o.ostatnio_aktywny ?? null,
            kupony: o.kupony ?? 0,
            bilans: o.bilans ?? 0,
            skutecznosc: o.skutecznosc ?? null,
          }));
      },
      async zablokuj(id, blokada) {
        await api('POST', `/admin/osoby/${encodeURIComponent(id)}/${blokada ? 'zablokuj' : 'odblokuj'}`);
      },
      async rozliczZdarzenie(klucz, wynik, uwagi) {
        await api('POST', '/admin/reczne', { wyniki: [{ klucz, wynik: WYNIK_ADMINA[wynik] ?? wynik, uwagi: uwagi.trim() || undefined }] });
      },
      async rozliczKupon(id, wynik, uwagi) {
        const j = await api('POST', `/admin/kupony/${encodeURIComponent(id)}/rozlicz`, { wynik: wynik === 'automat' ? 'auto' : wynik, uwagi: uwagi.trim() || undefined });
        return kuponZ(j.kupon);
      },
      async rozliczenia() {
        const j = await api('GET', '/admin/rozliczenia?limit=100');
        return (j.wpisy ?? []).map((w: J) => ({
          czas: w.czas, kto: w.kto ?? T.aplikacja.brakDanych, obiekt: w.obiekt === 'kupon' ? 'kupon' : 'zdarzenie', opis: String(w.opis ?? '').replace(/(\d)\.(\d)/g, '$1,$2'),
          z: wynikDziennika(w.z_wyniku), na: wynikDziennika(w.na_wynik), uwagi: w.uwagi ?? null,
        }));
      },
      async ustawienia() {
        const u = (await api('GET', '/admin/ustawienia')).ustawienia ?? {};
        return {
          limitOdswiez: u.limit_odswiezen,
          limitZapis: u.limit_kuponow,
          progi: { stareMin: (u.prog_warto_h ?? 3) * 60, skladyMin: u.prog_mecz_min ?? 90, swiezeMin: u.prog_swieze_min ?? 30 },
        };
      },
      async zuzycieApi() {
        const j = await api('GET', '/admin/zuzycie-api?dni=31');
        const lista: J[] = Array.isArray(j.najnowsze) ? j.najnowsze : Object.values(j.najnowsze ?? {});
        return lista.map((w) => ({ zrodlo: w.zrodlo, dzis: w.zapytania ?? 0, limitDzien: w.limit_dzienny ?? null, miesiac: w.miesiac ?? 0, limitMiesiac: w.limit_miesieczny ?? null }));
      },
      async reczne() {
        const j = await api('GET', '/admin/reczne');
        return (j.zdarzenia ?? []).map((z: J) => ({
          klucz: z.klucz, mecz: z.mecz, zdarzenie: z.rynek, kupony: z.kupony, powod: z.uwagi ?? '', start: z.start_utc, stan: z.stan === 'zalegle' ? 'zalegle' : 'reczne',
        }));
      },
      async zlecenia() {
        const j = await api('GET', '/admin/zlecenia');
        return (j.zlecenia ?? []).map((z: J) => ({
          id: String(z.id),
          nazwa: z.nazwa,
          przedzial: z.definicja?.przedzial ?? z.przedzial ?? '',
          okno: z.definicja?.okno ?? z.okno ?? '',
          kiedy: z.definicja?.kiedy ?? z.kiedy ?? '',
          aktywne: Boolean(z.aktywne),
          kupony: z.kupony ?? 0,
          bilans: z.bilans ?? 0,
        }));
      },
      async dziennik() {
        const j = await api('GET', '/admin/dziennik?limit=100');
        return (j.wpisy ?? []).map((w: J) => ({ czas: w.czas, kto: w.ksywka ?? T.aplikacja.brakDanych, akcja: akcjaDziennika(String(w.akcja)), opis: w.szczegol ?? '' }));
      },
    },
  };
}
