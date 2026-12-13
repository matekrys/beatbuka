import { describe, expect, it, vi } from 'vitest';
import { METODY_ZAPISU, METODY_ZAPISU_ADMINA, zablokujZapisy } from './testowa';
import type { Bramka } from './typy';

function atrapa() {
  const wywolane: string[] = [];
  const f = (n: string) => vi.fn(async () => { wywolane.push(n); return n === 'odswiez' ? { uruchomiono: true, zuzytoLimit: true, komunikat: 'ok' } : ([] as never); });
  const b = {
    rodzaj: 'http',
    ja: f('ja'), zalogujGoogle: f('zalogujGoogle'), zalogujKodem: f('zalogujKodem'), wyloguj: f('wyloguj'), stan: f('stan'),
    odswiez: f('odswiez'), kupony: f('kupony'), zapiszKupon: f('zapiszKupon'), poprawKupon: f('poprawKupon'), statystyki: f('statystyki'),
    zmienKsywke: f('zmienKsywke'), kombinacje: f('kombinacje'), laczneKursy: f('laczneKursy'),
    admin: {
      osoby: f('osoby'), ustawienia: f('ustawienia'), zuzycieApi: f('zuzycieApi'), reczne: f('reczne'), zlecenia: f('zlecenia'), dziennik: f('dziennik'),
      rozliczenia: f('rozliczenia'), zablokuj: f('zablokuj'), rozliczZdarzenie: f('rozliczZdarzenie'), rozliczKupon: f('rozliczKupon'),
    },
  } as unknown as Bramka;
  return { b, wywolane };
}

describe('wersja testowa: blokada zapisów w adapterze bramki', () => {
  it('odświeżenie nie dociera do bramki i nie zużywa limitu', async () => {
    const { b, wywolane } = atrapa();
    const w = await zablokujZapisy(b).odswiez();
    expect(w).toMatchObject({ uruchomiono: false, zuzytoLimit: false });
    expect(w.komunikat).toContain('wersji testowej');
    expect(wywolane).toEqual([]);
  });
  it('zapis i poprawka kuponu kończą się błędem, bez wywołania bramki', async () => {
    const { b, wywolane } = atrapa();
    const t = zablokujZapisy(b);
    await expect(t.zapiszKupon({} as never)).rejects.toThrow('wersji testowej');
    await expect(t.poprawKupon('1', {} as never)).rejects.toThrow('wersji testowej');
    await expect(t.zmienKsywke('Nowa')).rejects.toThrow('wersji testowej');
    expect(wywolane).toEqual([]);
  });
  it('akcje panelu administracji (blokada, ręczne rozliczenia) kończą się błędem, bez wywołania bramki', async () => {
    const { b, wywolane } = atrapa();
    const t = zablokujZapisy(b);
    await expect(t.admin.zablokuj('1', true)).rejects.toThrow('wersji testowej');
    await expect(t.admin.rozliczZdarzenie('k', 'wygrane', '')).rejects.toThrow('wersji testowej');
    await expect(t.admin.rozliczKupon('1', 'zwrot', '')).rejects.toThrow('wersji testowej');
    expect(wywolane).toEqual([]);
  });
  it('odczyty i logowanie działają bez zmian', async () => {
    const { b, wywolane } = atrapa();
    const t = zablokujZapisy(b);
    await t.ja(); await t.stan(); await t.kupony('moje'); await t.statystyki('moje', 'jak', 'zagrane'); await t.admin.osoby(); await t.zalogujKodem('X-AAAA');
    await t.kombinacje('jak'); await t.admin.rozliczenia(); await t.admin.reczne(); await t.laczneKursy([]);
    expect(wywolane).toEqual(['ja', 'stan', 'kupony', 'statystyki', 'osoby', 'zalogujKodem', 'kombinacje', 'rozliczenia', 'reczne', 'laczneKursy']);
  });
  it('lista metod zapisu obejmuje wszystkie metody, które zmieniają dane', () => {
    // Nowa metoda zapisu w Bramka musi trafić do METODY_ZAPISU (docs/wersje-testowe.md).
    expect([...METODY_ZAPISU].sort()).toEqual(['odswiez', 'poprawKupon', 'zapiszKupon', 'zmienKsywke']);
    expect([...METODY_ZAPISU_ADMINA].sort()).toEqual(['rozliczKupon', 'rozliczZdarzenie', 'zablokuj']);
  });
});
