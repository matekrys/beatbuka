import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Ikona } from '../komponenty/Ikona';
import { Kurs, Pewnosc, Value } from '../komponenty/Liczby';
import { PasekSwiezosci } from '../komponenty/PasekSwiezosci';
import { Pokrycia } from '../komponenty/Pokrycia';
import { Segment } from '../komponenty/Segment';
import { Blad, Pusty, SzkieletLista } from '../komponenty/Stany';
import { filtrujTypy, FILTRY_DOMYSLNE, meczWOknie, type Filtry, type Okno, type Sort, type TypZMeczem } from '../logika/filtry';
import { GRUPY, kiedy, kurs, nazwaZdarzenia, procent, type Grupa } from '../logika/format';
import { filtry, idz, indeks, ustawienia, zaladujIndeks } from '../stan';
import type { Indeks } from '../typy';

const NA_STRONE = 50;
const OKNA: { id: Okno; nazwa: string }[] = [
  { id: 'dzis', nazwa: 'Dziś' },
  { id: '24h', nazwa: '24 h' },
  { id: '72h', nazwa: '72 h' },
];
const MIN_P = [0, 0.5, 0.6, 0.7, 0.8, 0.9];

const zmien = (z: Partial<Filtry>) => (filtry.value = { ...filtry.value, ...z });

function WyborLig({ ind }: { ind: Indeks }) {
  const [otwarte, setOtwarte] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const f = filtry.value;
  useEffect(() => {
    if (!otwarte) return;
    const klik = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOtwarte(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOtwarte(false);
    document.addEventListener('mousedown', klik);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', klik);
      document.removeEventListener('keydown', esc);
    };
  }, [otwarte]);

  const teraz = new Date();
  const ligi = [...new Set(ind.mecze.map((m) => m.liga))]
    .map((l) => ({ l, n: ind.mecze.filter((m) => m.liga === l && meczWOknie(m, f.okno, teraz)).length }))
    .sort((a, b) => b.n - a.n || (ind.ligi[a.l] ?? a.l).localeCompare(ind.ligi[b.l] ?? b.l, 'pl'));
  const wyb = new Set(f.ligi);
  const etykieta = f.ligi.length === 0 ? 'Wszystkie ligi' : f.ligi.length === 1 ? (ind.ligi[f.ligi[0]] ?? f.ligi[0]) : `Ligi: ${f.ligi.length}`;

  return (
    <div class="popover" ref={ref}>
      <button class="chip" aria-pressed={f.ligi.length > 0} aria-expanded={otwarte} aria-haspopup="true" onClick={() => setOtwarte(!otwarte)}>
        {etykieta}
        <Ikona n="dol" />
      </button>
      {otwarte && (
        <div class="panel" role="menu" aria-label="Ligi">
          <button class="opcja" role="menuitemcheckbox" aria-checked={wyb.size === 0} onClick={() => zmien({ ligi: [] })}>
            <span class="pud">{wyb.size === 0 && <Ikona n="check" />}</span>
            Wszystkie ligi
          </button>
          {ligi.map(({ l, n }) => (
            <button
              key={l}
              class="opcja"
              role="menuitemcheckbox"
              aria-checked={wyb.has(l)}
              onClick={() => {
                const s = new Set(wyb);
                if (s.has(l)) s.delete(l);
                else s.add(l);
                zmien({ ligi: [...s] });
              }}
            >
              <span class="pud">{wyb.has(l) && <Ikona n="check" />}</span>
              {ind.ligi[l] ?? l}
              <span class="ile">{n}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function PanelFiltrow({ ind }: { ind: Indeks }) {
  const f = filtry.value;
  const grupy = new Set(f.grupy);
  const zmienione = JSON.stringify(f) !== JSON.stringify(FILTRY_DOMYSLNE);
  return (
    <div class="filtry">
      <div class="rzad">
        <Segment etykieta="Okno czasu" wartosc={f.okno} opcje={OKNA} onZmiana={(okno) => zmien({ okno })} />
        <WyborLig ind={ind} />
        <span class="pole">
          <label class="sr-only" for="minp">Minimalna pewność</label>
          <select id="minp" value={String(f.minPewnosc)} onChange={(e) => zmien({ minPewnosc: Number((e.target as HTMLSelectElement).value) })}>
            {MIN_P.map((p) => (
              <option key={p} value={String(p)}>{p === 0 ? 'Min. pewność: dowolna' : `Min. ${procent(p)}`}</option>
            ))}
          </select>
        </span>
        <button class="przelacznik rozpycha" aria-pressed={f.tylkoValue} onClick={() => zmien({ tylkoValue: !f.tylkoValue })}>
          <span class="gw" aria-hidden="true">★</span> Tylko value
        </button>
      </div>
      <div class="rzad">
        <div class="chipy" role="group" aria-label="Rynki">
          <button class="chip" aria-pressed={grupy.size === 0} onClick={() => zmien({ grupy: [] })}>
            Wszystkie rynki
          </button>
          {GRUPY.map((g) => (
            <button
              key={g.id}
              class="chip"
              aria-pressed={grupy.has(g.id)}
              onClick={() => {
                const s = new Set<Grupa>(grupy);
                if (s.has(g.id)) s.delete(g.id);
                else s.add(g.id);
                zmien({ grupy: [...s] });
              }}
            >
              {g.nazwa}
            </button>
          ))}
          {zmienione && (
            <button class="chip" onClick={() => (filtry.value = FILTRY_DOMYSLNE)} style={{ borderStyle: 'dashed' }}>
              <Ikona n="zamknij" /> Wyczyść
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

const KOLUMNY: { id: Sort | null; nazwa: string; prawo?: boolean }[] = [
  { id: 'start', nazwa: 'Mecz' },
  { id: null, nazwa: 'Zdarzenie' },
  { id: 'pewnosc', nazwa: 'Pewność' },
  { id: 'kurs', nazwa: 'Kurs', prawo: true },
  { id: null, nazwa: 'Uczciwy', prawo: true },
  { id: 'value', nazwa: 'Value', prawo: true },
  { id: null, nazwa: 'Pokrycia' },
];

function Tabela({ typy, ind }: { typy: TypZMeczem[]; ind: Indeks }) {
  const f = filtry.value;
  return (
    <table class="tabela-typow">
      <caption class="sr-only">Ranking typów</caption>
      <thead>
        <tr>
          {KOLUMNY.map((k) => (
            <th key={k.nazwa} class={k.prawo ? 'prawo' : undefined} aria-sort={k.id && f.sort === k.id ? (k.id === 'start' ? 'ascending' : 'descending') : undefined} scope="col">
              {k.id ? <button onClick={() => zmien({ sort: k.id! })}>{k.nazwa}{f.sort === k.id && <span aria-hidden="true">{k.id === 'start' ? ' ↑' : ' ↓'}</span>}</button> : k.nazwa}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {typy.map((t) => {
          const href = `#/mecz/${t.mecz}`;
          return (
            <tr key={`${t.mecz}-${t.rynek}-${t.wybor}-${t.linia}`} onClick={(e) => { if (!(e.target as HTMLElement).closest('a')) idz(href); }}>
              <td style={{ maxWidth: 260 }}>
                <div class="mecz-kom">
                  <a href={href}>{t.m.gospodarz} – {t.m.gosc}</a>
                  <span class="num">{kiedy(t.m.start_utc)} · {ind.ligi[t.m.liga] ?? t.m.liga}</span>
                </div>
              </td>
              <td class="zdarzenie">{nazwaZdarzenia(ind.rynki[t.rynek], t.wybor, t.linia, t.m)}</td>
              <td><Pewnosc p={t.pewnosc!} /></td>
              <td class="prawo"><Kurs k={t.kurs} /></td>
              <td class="prawo num mute">{kurs(1 / t.pewnosc!)}</td>
              <td class="prawo"><Value v={t.value} /></td>
              <td><Pokrycia p={t.pokrycia} krotko /></td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Karty({ typy, ind }: { typy: TypZMeczem[]; ind: Indeks }) {
  return (
    <div class="karty-typow">
      {typy.map((t) => (
        <a key={`${t.mecz}-${t.rynek}-${t.wybor}-${t.linia}`} class="karta karta-typu" href={`#/mecz/${t.mecz}`}>
          <div class="mecz">
            <b>{t.m.gospodarz} – {t.m.gosc}</b>
            <span class="num">{kiedy(t.m.start_utc)}</span>
          </div>
          <div class="srodek">
            <span class="zdarzenie">{nazwaZdarzenia(ind.rynki[t.rynek], t.wybor, t.linia, t.m)}</span>
            <Pewnosc p={t.pewnosc!} />
          </div>
          <div class="liczby num">
            <span>kurs <Kurs k={t.kurs} /></span>
            <span>uczciwy {kurs(1 / t.pewnosc!)}</span>
            <Value v={t.value} />
          </div>
          <Pokrycia p={t.pokrycia} krotko />
        </a>
      ))}
    </div>
  );
}

export function EkranTypy() {
  const [ile, setIle] = useState(NA_STRONE);
  const w = indeks.value;
  const f = filtry.value;
  const podatek = ustawienia.value.podatek;
  const ind = w.stan === 'ok' ? w.dane : null;
  const typy = useMemo(() => (ind ? filtrujTypy(ind, f, podatek) : []), [ind, f, podatek]);
  useEffect(() => setIle(NA_STRONE), [f]);

  return (
    <>
      <div class="naglowek-ekranu">
        <div>
          <h1>Typy</h1>
          <p>Najbardziej prawdopodobne zdarzenia z oferty Superbetu, z pokryciem w historii.</p>
        </div>
      </div>
      <PasekSwiezosci />
      {w.stan === 'ladowanie' && (
        <div style={{ marginTop: 20 }}>
          <SzkieletLista ile={7} h={88} />
        </div>
      )}
      {w.stan === 'blad' && (
        <div style={{ marginTop: 20 }}>
          <Blad opis={w.blad} onPonow={() => void zaladujIndeks(true)} />
        </div>
      )}
      {ind && (
        <>
          <PanelFiltrow ind={ind} />
          <div class="podsumowanie" aria-live="polite">
            <span>
              <b>{typy.length.toLocaleString('pl-PL')}</b> {typy.length === 1 ? 'typ' : typy.length % 10 >= 2 && typy.length % 10 <= 4 && (typy.length % 100 < 10 || typy.length % 100 >= 20) ? 'typy' : 'typów'} w{' '}
              <b>{new Set(typy.map((t) => t.mecz)).size}</b> meczach
            </span>
            <span class="info-podsum">
              {ind.zrodlo_typow === 'rynek' && (
                <span class="znacznik info" title="Dopóki model (Etap 3) nie publikuje typów, pewność to kurs Superbetu bez marży. Pokrycia są liczone z historii.">
                  pewność z rynku · model w drodze
                </span>
              )}
              <span>podatek {podatek === 0.12 ? '12%' : '0%'}</span>
            </span>
          </div>
          {typy.length === 0 ? (
            ind.mecze.length === 0 ? (
              <Pusty tytul="Brak meczów w ofercie" opis="Superbet nie ma teraz meczów z ligi z listy. Następny przebieg pobierania jest o 5:00 albo z przycisku Odśwież." ikona="pilka" />
            ) : (
              <Pusty
                tytul="Nic nie pasuje do filtrów"
                opis={f.tylkoValue && podatek > 0 ? 'Z podatkiem 12% value ma niewiele typów. Wyłącz „Tylko value” albo poluzuj filtry.' : 'Poszerz okno czasu, wybierz więcej lig albo obniż minimalną pewność.'}
                ikona="filtr"
              >
                <button class="przycisk" onClick={() => (filtry.value = FILTRY_DOMYSLNE)}>Wyczyść filtry</button>
              </Pusty>
            )
          ) : (
            <>
              <Tabela typy={typy.slice(0, ile)} ind={ind} />
              <Karty typy={typy.slice(0, ile)} ind={ind} />
              {ile < typy.length && (
                <div class="wiecej">
                  <button class="przycisk" onClick={() => setIle(ile + NA_STRONE)}>
                    Pokaż więcej <span class="mute num">({Math.min(NA_STRONE, typy.length - ile)} z {typy.length - ile})</span>
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}
    </>
  );
}
