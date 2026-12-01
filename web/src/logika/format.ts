// Formatowanie liczb, czasu i nazw zdarzeń po polsku. Czyste funkcje, bez DOM.

const MINUS = '−';
export const STREFA = 'Europe/Warsaw';

function staloprzecinkowa(x: number, miejsca: number): string {
  // toFixed ma błąd zaokrąglenia dla 1.005; poprawiamy epsilonem.
  const f = 10 ** miejsca;
  const z = Math.round((Math.abs(x) + Number.EPSILON) * f) / f;
  return z.toFixed(miejsca).replace('.', ',');
}

export function liczba(x: number, miejsca = 0): string {
  const s = staloprzecinkowa(x, miejsca);
  return x < 0 && s.replace(/[0,]/g, '') !== '' ? MINUS + s : s;
}

export const kurs = (x: number): string => staloprzecinkowa(x, 2);

export const procent = (p: number, miejsca = 0): string => `${staloprzecinkowa(p * 100, miejsca)}%`;

export function value(v: number): string {
  const s = staloprzecinkowa(v * 100, 1);
  if (s.replace(/[0,]/g, '') === '') return `${s}%`;
  return `${v > 0 ? '+' : MINUS}${s}%`;
}

export function jednostki(j: number): string {
  const s = staloprzecinkowa(j, 2);
  if (s.replace(/[0,]/g, '') === '') return `${s} j`;
  return `${j > 0 ? '+' : MINUS}${s} j`;
}

/** Linia ze znakiem (handicap): −1,5 / +2,5 / 0. */
export function zeZnakiem(x: number): string {
  if (x === 0) return '0';
  const s = Number.isInteger(x) ? String(Math.abs(x)) : staloprzecinkowa(x, Math.abs(x * 4) % 2 === 0 ? 1 : 2);
  return `${x > 0 ? '+' : MINUS}${s}`;
}

/** Linia bez znaku: 8,5 / 1,25. */
export function linia(x: number): string {
  return Number.isInteger(x) ? String(x) : staloprzecinkowa(x, Math.abs(x * 4) % 2 === 0 ? 1 : 2);
}

// ---------------------------------------------------------------- czas

const fmtGodz = new Intl.DateTimeFormat('pl-PL', { timeZone: STREFA, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const fmtDzien = new Intl.DateTimeFormat('en-CA', { timeZone: STREFA, year: 'numeric', month: '2-digit', day: '2-digit' });
const DNI = ['nd', 'pn', 'wt', 'śr', 'czw', 'pt', 'sob'];

const d = (x: string | Date): Date => (typeof x === 'string' ? new Date(x) : x);

export const godzina = (t: string | Date): string => fmtGodz.format(d(t));

/** Data w Polsce jako YYYY-MM-DD. */
export const dzienPL = (t: string | Date): string => fmtDzien.format(d(t));

function roznicaDni(a: string, b: string): number {
  return Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86_400_000);
}

export function kiedy(t: string | Date, teraz: Date = new Date()): string {
  const dz = dzienPL(t);
  const roz = roznicaDni(dz, dzienPL(teraz));
  const g = godzina(t);
  if (roz === 0) return `dziś ${g}`;
  if (roz === 1) return `jutro ${g}`;
  if (roz === -1) return `wczoraj ${g}`;
  if (roz > 1 && roz < 7) return `${DNI[new Date(`${dz}T12:00:00Z`).getUTCDay()]} ${g}`;
  const [, mm, dd] = dz.split('-');
  return `${dd}.${mm} ${g}`;
}

/** Krótka data meczu z historii: 14.09.25 */
export function dataKrotka(dz: string): string {
  const [rr, mm, dd] = dz.slice(0, 10).split('-');
  return `${dd}.${mm}.${rr.slice(2)}`;
}

export function ileTemu(t: string | Date, teraz: Date = new Date()): string {
  const min = Math.floor((teraz.getTime() - d(t).getTime()) / 60_000);
  if (min < 1) return 'przed chwilą';
  if (min < 60) return `${min} min temu`;
  const h = Math.floor(min / 60);
  if (h < 24) return min % 60 ? `${h} h ${min % 60} min temu` : `${h} h temu`;
  const dni = Math.floor(h / 24);
  return dni === 1 ? '1 dzień temu' : `${dni} dni temu`;
}

// ---------------------------------------------------------------- rynki

export interface Rynek {
  stat: string;
  zakres: string;
  podmiot: string;
  typ: string;
}
export interface Druzyny {
  gospodarz: string;
  gosc: string;
}

export const STATY: Record<string, string> = {
  gole: 'gole',
  rozne: 'rożne',
  kartki: 'kartki',
  strzaly: 'strzały',
  celne: 'strzały celne',
  faule: 'faule',
  spalone: 'spalone',
  czerwone: 'czerwone kartki',
  obrony: 'obrony',
  zolte: 'żółte kartki',
};

const wielka = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

export type Grupa = 'wynik' | 'gole' | 'rozne' | 'kartki' | 'strzaly' | 'inne';
export const GRUPY: { id: Grupa; nazwa: string }[] = [
  { id: 'wynik', nazwa: 'Wynik' },
  { id: 'gole', nazwa: 'Gole' },
  { id: 'rozne', nazwa: 'Rożne' },
  { id: 'kartki', nazwa: 'Kartki' },
  { id: 'strzaly', nazwa: 'Strzały' },
  { id: 'inne', nazwa: 'Inne' },
];

const WYNIKOWE = new Set(['1x2', 'podwojna', 'dnb', 'handicap_azj', 'handicap_eur', 'polowa_mecz', 'dokladny']);

export function grupaRynku(r: Rynek): Grupa {
  if (r.stat === 'gole') return WYNIKOWE.has(r.typ) ? 'wynik' : 'gole';
  if (r.stat === 'rozne') return 'rozne';
  if (r.stat === 'kartki' || r.stat === 'czerwone' || r.stat === 'zolte') return 'kartki';
  if (r.stat === 'strzaly' || r.stat === 'celne') return 'strzaly';
  return 'inne';
}

function druzyna(w: string, m: Druzyny): string {
  return w === '1' ? m.gospodarz : w === '2' ? m.gosc : 'remis';
}

export function nazwaZdarzenia(r: Rynek, wybor: string, l: number | null, m: Druzyny): string {
  const pol = r.zakres === '1p' ? '1. połowa: ' : r.zakres === '2p' ? '2. połowa: ' : '';
  const stat = STATY[r.stat] ?? r.stat;
  const pod = r.podmiot === 'g' ? `${m.gospodarz}: ` : r.podmiot === 'a' ? `${m.gosc}: ` : '';
  const statPrefix = r.stat === 'gole' ? '' : `${wielka(stat)}: `;
  let s: string;
  switch (r.typ) {
    case '1x2': {
      const core = wybor === 'X' ? 'remis' : `wygrana ${druzyna(wybor, m)}`;
      s = `${statPrefix}${core}`;
      if (r.stat !== 'gole') s = `${wielka(stat)}: więcej ${wybor === 'X' ? '— remis' : druzyna(wybor, m)}`;
      break;
    }
    case 'podwojna':
      s = wybor === '12' ? 'bez remisu' : `${druzyna(wybor[0] === 'X' ? wybor[1] : wybor[0], m)} lub remis`;
      break;
    case 'dnb':
      s = `${druzyna(wybor, m)} (bez remisu)`;
      break;
    case 'ou': {
      const kier = wybor === 'pow' ? 'pow.' : 'pon.';
      s = `${pod}${pod ? stat : wielka(stat)} ${kier} ${linia(l ?? 0)}`;
      break;
    }
    case 'btts':
      s = `obie strzelą: ${wybor}`;
      break;
    case 'kazda_pow': {
      const st = r.stat === 'gole' ? 'gola' : stat;
      s = `obie drużyny pow. ${linia(l ?? 0)} ${st}: ${wybor}`;
      break;
    }
    case 'handicap_azj':
      s = `${statPrefix}${druzyna(wybor, m)} (${zeZnakiem(l ?? 0)})`;
      break;
    case 'handicap_eur':
      s = `${statPrefix}handicap 1X2 (${zeZnakiem(l ?? 0)}): ${druzyna(wybor, m)}`;
      break;
    case 'dokladny':
      s = `wynik ${wybor}`;
      break;
    case 'parzyste':
      s = `${pod}${pod ? stat : wielka(stat)}: ${wybor === 'parz' ? 'parzyste' : 'nieparzyste'}`;
      break;
    case 'multi':
      s = `${pod}${pod ? stat : wielka(stat)}: ${wybor.replace('-', '–')}`;
      break;
    case 'polowa_mecz':
      s = `połowa/mecz: ${wybor}`;
      break;
    case 'ktora_polowa': {
      const kto = r.podmiot === 'g' ? ` (${m.gospodarz})` : r.podmiot === 'a' ? ` (${m.gosc})` : '';
      s = wybor === 'X' ? `tyle samo goli w obu połowach${kto}` : `więcej goli w ${wybor === '1p' ? '1.' : '2.'} połowie${kto}`;
      break;
    }
    default:
      s = `${stat} ${wybor}${l != null ? ` ${linia(l)}` : ''}`;
  }
  s = wielka(s);
  return pol ? `${pol}${s.charAt(0).toLowerCase() === s.charAt(0) ? s : lowerFirstUnlessName(s, m)}` : s;
}

// Po „1. połowa: ” pierwszą literę zmniejszamy, chyba że to nazwa drużyny.
function lowerFirstUnlessName(s: string, m: Druzyny): string {
  if (s.startsWith(m.gospodarz) || s.startsWith(m.gosc)) return s;
  return s.charAt(0).toLowerCase() + s.slice(1);
}
