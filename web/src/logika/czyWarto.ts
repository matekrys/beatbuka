// Podpowiedź „czy warto odświeżyć” (spec: Kody, limity, historia, rozliczanie).
// Ta sama reguła żyje w bramce (Etap 6); tu działa atrapa i zapas, gdy bramka milczy.
import { dzienPL, godzina } from './format';

export interface Progi {
  /** po ilu minutach dane są „stare” (domyślnie 3 h) */
  stareMin: number;
  /** okno przed meczem, w którym brak składów to powód do odświeżenia */
  skladyMin: number;
  /** dane młodsze niż tyle minut: nie warto */
  swiezeMin: number;
}
export const PROGI_DOMYSLNE: Progi = { stareMin: 180, skladyMin: 90, swiezeMin: 30 };
/** Składy publikowane ok. 60 min przed meczem. */
const SKLADY_PRZED_MIN = 60;

export interface MeczSwiezosci {
  nazwa: string;
  start_utc: string;
  sklady: boolean;
}
export interface WejscieWarto {
  teraz: Date;
  ostatnie: string;
  migawkaDzien: string | null;
  mecze: MeczSwiezosci[];
  progi: Progi;
}
export type Werdykt = 'warto' | 'nie_warto' | 'mozna';
export interface Podpowiedz {
  werdykt: Werdykt;
  powody: string[];
  kiedy?: { godzina: string; powod: string };
  zuzyjeLimit: boolean;
}

const MIN = 60_000;

function czasTrwania(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return min % 60 ? `${h} h ${min % 60} min` : `${h} h`;
}

export function czyWarto(we: WejscieWarto): Podpowiedz {
  const teraz = we.teraz.getTime();
  const ost = Date.parse(we.ostatnie);
  const wiekMin = Math.max(0, Math.floor((teraz - ost) / MIN));
  const { progi } = we;

  if (wiekMin < progi.swiezeMin) {
    return {
      werdykt: 'nie_warto',
      powody: [`dane mają ${czasTrwania(wiekMin)}, przycisk wczyta je bez zużycia limitu`],
      zuzyjeLimit: false,
    };
  }

  const powody: string[] = [];
  if (wiekMin > progi.stareMin) powody.push(`od odświeżenia minęło ${czasTrwania(wiekMin)} (próg ${czasTrwania(progi.stareMin)})`);
  if (dzienPL(new Date(ost)) < dzienPL(we.teraz)) powody.push('dane są z wczoraj');
  if (we.migawkaDzien !== dzienPL(we.teraz)) powody.push('dzisiejsza migawka kursów Pinnacle jeszcze nie powstała');

  const przyszle = we.mecze
    .filter((m) => !m.sklady && Date.parse(m.start_utc) > teraz)
    .sort((a, b) => a.start_utc.localeCompare(b.start_utc));
  const bliskie = przyszle.filter((m) => Date.parse(m.start_utc) - teraz <= progi.skladyMin * MIN);
  if (bliskie.length) {
    const nazwy = bliskie.slice(0, 2).map((m) => m.nazwa).join(', ');
    const reszta = bliskie.length > 2 ? ` i ${bliskie.length - 2} inne` : '';
    powody.push(`w ciągu ${czasTrwania(progi.skladyMin)} startuje ${nazwy}${reszta}, a składów jeszcze nie ma`);
  }

  if (powody.length) return { werdykt: 'warto', powody, zuzyjeLimit: true };

  // Najbliższy dobry moment: składy następnego meczu albo upływ progu „stare”.
  const kandydaci: { t: number; powod: string }[] = [
    { t: ost + progi.stareMin * MIN, powod: `dane będą miały ${czasTrwania(progi.stareMin)}` },
  ];
  const nast = przyszle[0];
  if (nast) kandydaci.push({ t: Date.parse(nast.start_utc) - SKLADY_PRZED_MIN * MIN, powod: `składy na ${nast.nazwa}` });
  const najlepszy = kandydaci.filter((k) => k.t > teraz).sort((a, b) => a.t - b.t)[0];
  return {
    werdykt: 'mozna',
    powody: [`dane mają ${czasTrwania(wiekMin)}, nic pilnego się nie zmieniło`],
    ...(najlepszy ? { kiedy: { godzina: godzina(new Date(najlepszy.t)), powod: najlepszy.powod } } : {}),
    zuzyjeLimit: true,
  };
}
