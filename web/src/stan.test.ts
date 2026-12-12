import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FILTRY_DOMYSLNE, ileZmienionych } from './logika/filtry';

const pamiec = new Map<string, string>();
/** Otwarcie strony od nowa: świeży moduł stanu na tej samej pamięci przeglądarki. */
async function otworzStrone() {
  vi.resetModules();
  return import('./stan');
}

beforeEach(() => {
  pamiec.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => pamiec.get(k) ?? null,
    setItem: (k: string, v: string) => void pamiec.set(k, v),
    removeItem: (k: string) => void pamiec.delete(k),
  });
  vi.stubGlobal('location', { hash: '' });
  vi.stubGlobal('addEventListener', () => {});
});

describe('filtry Meczów, Pokryć i ekranu meczu po otwarciu strony', () => {
  it('startują z domyślnych, także gdy przeglądarka ma zapis ze starszej wersji strony', async () => {
    const stary = JSON.stringify({ ...FILTRY_DOMYSLNE, okno: 'dzis', ligi: ['polska-1'], minPewnosc: 0.8, sort: 'kurs' });
    for (const k of ['filtry', 'filtry.mecze', 'filtry.mecz']) pamiec.set(`bb.${k}`, stary);
    const s = await otworzStrone();
    for (const f of [s.filtry, s.filtryMeczow, s.filtryMeczu]) expect(f.value).toEqual(FILTRY_DOMYSLNE);
  });

  it('wybór trwa w trakcie wizyty, osobno dla każdego ekranu, i znika po odświeżeniu', async () => {
    const s = await otworzStrone();
    s.filtry.value = { ...s.filtry.value, minPewnosc: 0.8 };
    s.trasa.value = { ekran: 'mecze' };
    s.trasa.value = { ekran: 'typy' };
    expect(ileZmienionych(s.filtry.value)).toBe(1);
    expect(s.filtryMeczow.value).toEqual(FILTRY_DOMYSLNE);
    expect([...pamiec.keys()].filter((k) => k.includes('filtry'))).toEqual([]);
    expect((await otworzStrone()).filtry.value).toEqual(FILTRY_DOMYSLNE);
  });

  it('filtry kuponów, motyw i ustawienia dalej się zapamiętują', async () => {
    const s = await otworzStrone();
    s.filtryKuponow.value = { ...s.filtryKuponow.value, minKurs: 1.4 };
    s.motyw.value = 'jasny';
    s.ustawienia.value = { ...s.ustawienia.value, podatek: 0 };
    const p = await otworzStrone();
    expect(p.filtryKuponow.value.minKurs).toBe(1.4);
    expect(p.motyw.value).toBe('jasny');
    expect(p.ustawienia.value.podatek).toBe(0);
  });
});
