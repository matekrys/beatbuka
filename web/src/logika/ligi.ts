// Skróty lig do dopisku w rankingu przy meczach pucharowych i europejskich („2. BL vs BL”).
import type { Druzyny } from '../typy';

const SKROTY: Record<string, string> = {
  'anglia-1': 'PL', 'anglia-2': 'Championship', 'anglia-3': 'League One',
  'hiszpania-1': 'LaLiga', 'hiszpania-2': 'LaLiga 2',
  'niemcy-1': 'BL', 'niemcy-2': '2. BL',
  'wlochy-1': 'Serie A', 'wlochy-2': 'Serie B',
  'francja-1': 'Ligue 1', 'francja-2': 'Ligue 2',
  'polska-1': 'Ekstraklasa', 'polska-2': '1. liga PL',
  'holandia-1': 'Eredivisie', 'portugalia-1': 'Primeira Liga', 'belgia-1': 'Pro League',
  'turcja-1': 'Süper Lig', 'szkocja-1': 'Premiership', 'grecja-1': 'Super League GR',
  'austria-1': 'BL AT', 'szwajcaria-1': 'Super League CH', 'dania-1': 'Superliga', 'czechy-1': '1. liga CZ',
};

const pucharowa = (id: string) => id.startsWith('puchar-') || id.startsWith('uefa');

export function skrotLigi(id: string): string {
  if (pucharowa(id)) return 'spoza lig';
  return SKROTY[id] ?? id;
}

/** Dopisek pod meczem w rankingu: tylko puchary krajowe i europejskie. */
export function skrotMeczu(liga: string, d: Druzyny | null | undefined): string | null {
  if (!d || !pucharowa(liga)) return null;
  const s = (x: Druzyny['g']) => (x.w_historii ? skrotLigi(x.grupa.id) : 'brak historii');
  return `${s(d.g)} vs ${s(d.a)}`;
}
