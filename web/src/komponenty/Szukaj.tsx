// Wyszukiwarka meczów pod lupą w pasku górnym (web) i w nagłówku (telefon): drużyna albo liga → mecz.
import { signal } from '@preact/signals';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { nazwaLigi } from '../logika/etykieta';
import { kiedyDS } from '../logika/format';
import { szukajMeczow } from '../logika/mecze';
import { daneIndeksu, idz } from '../stan';
import { T } from '../teksty';
import { Ikona } from './Ikona';

const S = T.szukaj;
export const szukajOtwarte = signal(false);

export function PrzyciskSzukaj() {
  return (
    <button
      type="button"
      class="bb-iconbtn"
      aria-label={S.otworz}
      title={S.otworz}
      aria-expanded={szukajOtwarte.value}
      aria-controls="panel-szukaj"
      onClick={() => (szukajOtwarte.value = !szukajOtwarte.value)}
    >
      <Ikona n="szukajDS" klasa="bb-ico" />
    </button>
  );
}

export function PanelSzukaj() {
  const [wpis, setWpis] = useState('');
  const [akt, setAkt] = useState(0);
  const pole = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const otwarte = szukajOtwarte.value;
  const ind = daneIndeksu.value;
  const wyniki = useMemo(() => (ind ? szukajMeczow(ind, wpis) : []), [ind, wpis]);

  useEffect(() => {
    if (!otwarte) return;
    pole.current?.focus();
    const klik = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (!panel.current?.contains(t) && !t.closest('[aria-controls="panel-szukaj"]')) szukajOtwarte.value = false;
    };
    document.addEventListener('mousedown', klik);
    return () => document.removeEventListener('mousedown', klik);
  }, [otwarte]);
  useEffect(() => setAkt(0), [wpis]);

  if (!otwarte) return null;
  const zamknij = () => {
    szukajOtwarte.value = false;
    setWpis('');
  };
  const otworz = (id: string) => {
    zamknij();
    idz(`#/mecz/${id}`);
  };

  return (
    <div class="szukaj-panel bb-card" id="panel-szukaj" ref={panel} role="search">
      <div class="szukaj-panel__pole bb-input">
        <Ikona n="szukajDS" klasa="bb-ico" />
        <label class="sr-only" for="szukaj-mecz">{S.pole}</label>
        <input
          ref={pole}
          id="szukaj-mecz"
          type="search"
          placeholder={S.pole}
          autocomplete="off"
          spellcheck={false}
          role="combobox"
          aria-expanded={wyniki.length > 0}
          aria-controls="szukaj-wyniki"
          aria-activedescendant={wyniki[akt] ? `szukaj-w-${wyniki[akt]!.id}` : undefined}
          value={wpis}
          onInput={(e) => setWpis((e.target as HTMLInputElement).value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              zamknij();
            } else if (e.key === 'ArrowDown') {
              e.preventDefault();
              setAkt((a) => Math.min(a + 1, wyniki.length - 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setAkt((a) => Math.max(a - 1, 0));
            } else if (e.key === 'Enter' && wyniki[akt]) {
              e.preventDefault();
              otworz(wyniki[akt]!.id);
            }
          }}
        />
        <button type="button" class="bb-leg__x" aria-label={S.zamknij} title={S.zamknij} onClick={zamknij}>
          <Ikona n="zamknij" klasa="bb-ico" />
        </button>
      </div>
      {wpis.trim() === '' ? (
        <p class="bb-help szukaj-panel__info">{S.podpowiedz}</p>
      ) : wyniki.length === 0 ? (
        <p class="bb-help szukaj-panel__info" role="status">{S.brak(wpis.trim())}</p>
      ) : (
        <ul class="szukaj-panel__lista" id="szukaj-wyniki" role="listbox" aria-label={S.wyniki(wyniki.length)}>
          {wyniki.map((m, i) => (
            <li key={m.id} id={`szukaj-w-${m.id}`} role="option" aria-selected={i === akt}>
              <a href={`#/mecz/${m.id}`} onClick={(e) => { e.preventDefault(); otworz(m.id); }} onMouseEnter={() => setAkt(i)}>
                <b>{m.gospodarz} – {m.gosc}</b>
                <span class="bb-meta">{kiedyDS(m.start_utc)} · {nazwaLigi(ind?.ligi ?? {}, m.liga)}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
