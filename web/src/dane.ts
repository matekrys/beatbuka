// Odczyt plików danych publikowanych razem ze stroną (web/public/dane/ → /beatbuka/dane/).
import type { Indeks, PlikMeczu, Swiezosc } from './typy';

const BAZA = `${import.meta.env.BASE_URL}dane/`;

async function pobierz<T>(plik: string, swiezo = false): Promise<T> {
  const url = `${BAZA}${plik}${swiezo ? `?t=${Date.now()}` : ''}`;
  let r: Response;
  try {
    r = await fetch(url, { cache: swiezo ? 'no-store' : 'default' });
  } catch {
    throw new Error('Brak połączenia. Sprawdź internet i spróbuj ponownie.');
  }
  if (r.status === 404) throw new Error('Brak pliku z danymi. Przebieg „Pobierz dane” jeszcze nie opublikował wyników.');
  if (!r.ok) throw new Error(`Serwer odpowiedział błędem ${r.status}.`);
  return (await r.json()) as T;
}

export const wczytajIndeks = (swiezo = false) => pobierz<Indeks>('indeks.json', swiezo);

const mecze = new Map<string, Promise<PlikMeczu>>();
export function wczytajMecz(id: string, swiezo = false): Promise<PlikMeczu> {
  if (swiezo || !mecze.has(id)) {
    const p = pobierz<PlikMeczu>(`mecz/${encodeURIComponent(id)}.json`, swiezo);
    p.catch(() => mecze.delete(id));
    mecze.set(id, p);
  }
  return mecze.get(id)!;
}
export const wyczyscMecze = () => mecze.clear();

let sw: Promise<Swiezosc | null> | null = null;
export function wczytajSwiezosc(swiezo = false): Promise<Swiezosc | null> {
  if (swiezo || !sw) sw = pobierz<Swiezosc>('swiezosc.json', swiezo).catch(() => null);
  return sw;
}
