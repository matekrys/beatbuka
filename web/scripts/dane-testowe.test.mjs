import { describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { wybierzDane, zlozDane } from './dane-testowe.mjs';

function srodowisko(galaz) {
  const k = mkdtempSync(join(tmpdir(), 'bbt-'));
  mkdirSync(join(k, 'wyjscie', 'mecze'), { recursive: true });
  writeFileSync(join(k, 'wyjscie', 'typy.json'), '"glowne"');
  writeFileSync(join(k, 'wyjscie', 'oferta.json'), '"oferta"');
  writeFileSync(join(k, 'wyjscie', 'mecze', '1.json'), '"stary"');
  if (galaz) {
    mkdirSync(join(k, 'wyjscie-test', 'mecze'), { recursive: true });
    writeFileSync(join(k, 'wyjscie-test', 'galaz.json'), JSON.stringify(galaz));
    writeFileSync(join(k, 'wyjscie-test', 'typy.json'), '"testowe"');
    writeFileSync(join(k, 'wyjscie-test', 'mecze', '2.json'), '"nowy"');
  }
  return k;
}

describe('dane wersji testowej', () => {
  it('bez wyjścia testowego: dane główne', () => {
    expect(wybierzDane({ dane: srodowisko(null), galaz: 'test/a', commit: 'abc' }).rodzaj).toBe('glowne');
  });
  it('wyjście innej gałęzi albo innego commita: dane główne', () => {
    expect(wybierzDane({ dane: srodowisko({ galaz: 'test/b', commit: 'abc' }), galaz: 'test/a', commit: 'abc' }).rodzaj).toBe('glowne');
    expect(wybierzDane({ dane: srodowisko({ galaz: 'test/a', commit: 'def' }), galaz: 'test/a', commit: 'abc' }).rodzaj).toBe('glowne');
  });
  it('pasująca gałąź i commit (także skrócony): dane testowe nałożone na główne', () => {
    const k = srodowisko({ galaz: 'test/a', commit: 'abc1234def' });
    expect(wybierzDane({ dane: k, galaz: 'test/a', commit: 'abc1234' }).rodzaj).toBe('testowe');
    const wy = join(k, 'zlozone');
    zlozDane({ dane: k, galaz: 'test/a', commit: 'abc1234def', wyjscie: wy });
    expect(readFileSync(join(wy, 'typy.json'), 'utf8')).toBe('"testowe"');
    expect(readFileSync(join(wy, 'oferta.json'), 'utf8')).toBe('"oferta"');
    expect(existsSync(join(wy, 'mecze', '1.json'))).toBe(false);
    expect(existsSync(join(wy, 'mecze', '2.json'))).toBe(true);
  });
});
