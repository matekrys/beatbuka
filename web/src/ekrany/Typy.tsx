import { skrotMeczu } from '../logika/ligi';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Ikona } from '../komponenty/Ikona';
import { PrzyciskKuponu } from '../komponenty/Kupon';
import { pozycjaZTypu } from '../logika/kupon';
import { KursZPokryc, Objasnienie, Pewnosc, Value } from '../komponenty/Liczby';
import { KomorkaPokryc, PokryciaZwijane, kolumnyPokryc, kontekstTypu } from '../komponenty/PaskiPokryc';
import { PasekSwiezosci } from '../komponenty/PasekSwiezosci';
import { PoleMinKursu } from '../komponenty/PoleMinKursu';
import { PrzelacznikModelu } from '../komponenty/PrzelacznikModelu';
import { minKursPoprawny } from '../logika/minKurs';
import { Segment } from '../komponenty/Segment';
import { Blad, Pusty, SzkieletLista } from '../komponenty/Stany';
import { filtrujTypy, FILTRY_DOMYSLNE, kierunekPoczatkowy, meczWOknie, type Filtry, type Okno, type Sort, type TypZMeczem } from '../logika/filtry';
import { nazwaLigi } from '../logika/etykieta';
import { GRUPY, kiedy, procent, type Grupa } from '../logika/format';
import { T } from '../teksty';
import { filtry, idz, indeks, modelKuponow, zaladujIndeks } from '../stan';
import type { Indeks } from '../typy';

const NA_STRONE = 50;
const TT = T.typy;
const OKNA: { id: Okno; nazwa: string }[] = (['dzis', '24h', '72h'] as const).map((id) => ({ id, nazwa: TT.okna[id] }));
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
    .sort((a, b) => b.n - a.n || nazwaLigi(ind.ligi, a.l).localeCompare(nazwaLigi(ind.ligi, b.l), 'pl'));
  const wyb = new Set(f.ligi);
  const napis = f.ligi.length === 0 ? TT.wszystkieLigi : f.ligi.length === 1 ? nazwaLigi(ind.ligi, f.ligi[0]) : TT.ligiWybrane(f.ligi.length);

  return (
    <div class="popover" ref={ref}>
      <button class="chip" aria-pressed={f.ligi.length > 0} aria-expanded={otwarte} aria-haspopup="true" onClick={() => setOtwarte(!otwarte)}>
        {napis}
        <Ikona n="dol" />
      </button>
      {otwarte && (
        <div class="panel" role="menu" aria-label={TT.ligi}>
          <button class="opcja" role="menuitemcheckbox" aria-checked={wyb.size === 0} onClick={() => zmien({ ligi: [] })}>
            <span class="pud">{wyb.size === 0 && <Ikona n="check" />}</span>
            {TT.wszystkieLigi}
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
              {nazwaLigi(ind.ligi, l)}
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
        <Segment etykieta={TT.okno} wartosc={f.okno} opcje={OKNA} onZmiana={(okno) => zmien({ okno })} />
        <WyborLig ind={ind} />
        <span class="pole">
          <label class="sr-only" for="minp">{TT.minPewnosc}</label>
          <select id="minp" value={String(f.minPewnosc)} onChange={(e) => zmien({ minPewnosc: Number((e.target as HTMLSelectElement).value) })}>
            {MIN_P.map((p) => (
              <option key={p} value={String(p)}>{p === 0 ? TT.minDowolna : TT.minOd(procent(p))}</option>
            ))}
          </select>
        </span>
        <PoleMinKursu id="t-minkurs" etykieta={TT.minKurs} wartosc={f.minKurs} bladId="t-minkurs-blad" onZmiana={(minKurs) => zmien({ minKurs })} />
        <button class="przelacznik rozpycha" aria-pressed={f.tylkoValue} onClick={() => zmien({ tylkoValue: !f.tylkoValue })}>
          <span class="gw" aria-hidden="true">★</span> {TT.tylkoValue}
        </button>
      </div>
      {!minKursPoprawny(f.minKurs) && <p class="komunikat-bledu" id="t-minkurs-blad">{TT.minKursBlad}</p>}
      <div class="rzad">
        <div class="chipy" role="group" aria-label={TT.rynki}>
          <button class="chip" aria-pressed={grupy.size === 0} onClick={() => zmien({ grupy: [] })}>
            {TT.wszystkieRynki}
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
              <Ikona n="zamknij" /> {TT.wyczysc}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

const KK = TT.kolumny;
const P = T.pokrycia;
interface Kolumna { id: Sort | null; nazwa: string; klasa?: string; opis?: string }
const KOLUMNY: Kolumna[] = [
  { id: 'start', nazwa: KK.mecz },
  { id: 'zdarzenie', nazwa: KK.zdarzenie },
  ...P.okna.map((o): Kolumna => ({ id: o.id as Sort, nazwa: o.nazwa, klasa: 'kol-pp', opis: o.opis })),
  { id: 'pewnosc', nazwa: KK.pewnosc, klasa: 'kol-pew' },
  { id: 'kurs', nazwa: KK.kurs, klasa: 'prawo kol-kurs' },
  { id: 'value', nazwa: KK.value, klasa: 'prawo kol-value' },
  { id: null, nazwa: T.kupon.tytul, klasa: 'kol-kupon' },
];
/** Klik w nagłówek: ta sama kolumna odwraca kierunek, inna zaczyna od swojego kierunku początkowego. */
const sortuj = (id: Sort) => {
  const f = filtry.value;
  zmien(f.sort === id ? { kierunek: f.kierunek === 'rosnaco' ? 'malejaco' : 'rosnaco' } : { sort: id, kierunek: kierunekPoczatkowy(id) });
};

function Tabela({ typy, ind }: { typy: TypZMeczem[]; ind: Indeks }) {
  const f = filtry.value;
  const model = modelKuponow.value;
  return (
    <table class="tabela-typow">
      <caption class="sr-only">{TT.ranking}</caption>
      <thead>
        <tr>
          {KOLUMNY.map((k) => (
            <th key={k.nazwa} class={k.klasa} title={k.id === 'pewnosc' ? P.pewnoscModelu[model] : k.opis} aria-sort={k.id ? (f.sort === k.id ? (f.kierunek === 'rosnaco' ? 'ascending' : 'descending') : 'none') : undefined} scope="col">
              {k.id == null ? <span class="sr-only">{k.nazwa}</span> : k.id ? (
                <button onClick={() => sortuj(k.id!)} aria-label={TT.sortujKierunek(k.nazwa, f.sort === k.id ? f.kierunek !== 'rosnaco' : kierunekPoczatkowy(k.id) === 'rosnaco')}>
                  {k.nazwa}
                  <span class={`strzalka${f.sort === k.id ? ' aktywna' : ''}`} aria-hidden="true">{f.sort === k.id ? (f.kierunek === 'rosnaco' ? '↑' : '↓') : '↕'}</span>
                </button>
              ) : k.nazwa}
              {k.id === 'value' && <Objasnienie tekst={T.kupony.valueObjasnienie} etykieta={T.kupony.valueObjasnienieEtykieta} />}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {typy.map((t) => {
          const href = `#/mecz/${t.mecz}`;
          return (
            <tr key={`${t.mecz}-${t.rynek}-${t.wybor}-${t.linia}`} onClick={(e) => { if (!(e.target as HTMLElement).closest('a, button')) idz(href); }}>
              <td>
                <div class="mecz-kom">
                  <a href={href}>{t.m.gospodarz} – {t.m.gosc}</a>
                  <span class="num">{kiedy(t.m.start_utc)} · {nazwaLigi(ind.ligi, t.m.liga)}</span>
                  {skrotMeczu(t.m.liga, t.m.druzyny) && <span class="skrot-lig">{skrotMeczu(t.m.liga, t.m.druzyny)}</span>}
                </div>
              </td>
              <td class="zdarzenie">{t.nazwa}</td>
              {kolumnyPokryc(t.pokrycia_okna, kontekstTypu(t, t.m, ind.rynki[t.rynek])).map((k) => (
                <td key={k.nazwa} class="kol-pp"><KomorkaPokryc k={k} /></td>
              ))}
              <td><Pewnosc p={t.pm} /></td>
              <td class="prawo"><KursZPokryc k={t.kurs} zPokryc={t.kurs_z_pokryc} uczciwy={1 / t.pm} zrodlo={t.zrodlo_kursu} /></td>
              <td class="prawo"><Value v={t.value} v12={t.v12} /></td>
              <td class="kol-kupon"><PrzyciskKuponu pozycja={pozycjaZTypu(t, t.m, ind.rynki)} klasa="zwarty" /></td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** Wyszukiwarka nad listą: nazwy drużyn, zdarzenie i liga, bez wielkości liter i polskich znaków. */
function Wyszukiwarka({ wartosc, onZmiana }: { wartosc: string; onZmiana: (x: string) => void }) {
  return (
    <div class="wyszukiwarka" role="search">
      <label class="sr-only" for="t-szukaj">{TT.szukaj}</label>
      <Ikona n="szukaj" />
      <input
        id="t-szukaj"
        type="search"
        placeholder={TT.szukaj}
        autocomplete="off"
        spellcheck={false}
        value={wartosc}
        onInput={(e) => onZmiana((e.target as HTMLInputElement).value)}
        onKeyDown={(e) => e.key === 'Escape' && onZmiana('')}
      />
      {wartosc && (
        <button type="button" class="wyczysc-szukaj" aria-label={TT.szukajWyczysc} title={TT.szukajWyczysc} onClick={() => onZmiana('')}>
          <Ikona n="zamknij" />
        </button>
      )}
    </div>
  );
}

function Karty({ typy, ind }: { typy: TypZMeczem[]; ind: Indeks }) {
  return (
    <div class="karty-typow">
      {typy.map((t) => {
        const klucz = `${t.mecz}-${t.rynek}-${t.wybor}-${t.linia}`;
        const href = `#/mecz/${t.mecz}`;
        return (
          <div key={klucz} class="karta karta-typu" onClick={(e) => { if (!(e.target as HTMLElement).closest('a, button, .pokrycia-rozwiniete')) idz(href); }}>
            <div class="mecz">
              <a href={href}>{t.m.gospodarz} – {t.m.gosc}</a>
              <span class="num">{kiedy(t.m.start_utc)}</span>
            </div>
            {skrotMeczu(t.m.liga, t.m.druzyny) && <div class="skrot-lig">{skrotMeczu(t.m.liga, t.m.druzyny)}</div>}
            <div class="srodek">
              <span class="zdarzenie">{t.nazwa}</span>
              <span class="pew-zd"><small class="et-tel">{T.zdarzenie.naglowki.pewnosc}</small><Pewnosc p={t.pm} /></span>
            </div>
            <div class="liczby num">
              <span class="kurs-karta">{TT.kurs} <KursZPokryc k={t.kurs} zPokryc={t.kurs_z_pokryc} uczciwy={1 / t.pm} zrodlo={t.zrodlo_kursu} /></span>
              <Value v={t.value} v12={t.v12} />
              <PrzyciskKuponu pozycja={pozycjaZTypu(t, t.m, ind.rynki)} />
            </div>
            <div class="karta-pokrycia">
              <PokryciaZwijane id={`ppt-${klucz}`} okna={t.pokrycia_okna} kontekst={kontekstTypu(t, t.m, ind.rynki[t.rynek])} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function EkranTypy() {
  const [ile, setIle] = useState(NA_STRONE);
  const [szukaj, setSzukaj] = useState('');
  const w = indeks.value;
  const f = filtry.value;
  const model = modelKuponow.value;
  const ind = w.stan === 'ok' ? w.dane : null;
  // Value zawsze bez podatku (decyzja autora); podatek zmienia tylko możliwą wygraną.
  const typy = useMemo(() => (ind ? filtrujTypy(ind, f, 0, new Date(), model, szukaj) : []), [ind, f, model, szukaj]);
  useEffect(() => setIle(NA_STRONE), [f, model, szukaj]);

  return (
    <>
      <div class="naglowek-ekranu">
        <div>
          <h1>{TT.tytul}</h1>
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
          <PrzelacznikModelu objasnienie odstep />
          <PanelFiltrow ind={ind} />
          <Wyszukiwarka wartosc={szukaj} onZmiana={setSzukaj} />
          <div class="podsumowanie" aria-live="polite">
            <span class="num">{TT.licznik(typy.length, new Set(typy.map((t) => t.mecz)).size)}</span>
            <span class="info-podsum">
              {ind.zrodlo_typow === 'rynek' && (
                <span class="znacznik info" title={TT.zrodloRynekOpis}>{TT.zrodloRynek}</span>
              )}
            </span>
          </div>
          {typy.length === 0 ? (
            ind.mecze.length === 0 ? (
              <Pusty tytul={TT.pustaOferta} opis={TT.pustaOfertaOpis} ikona="pilka" />
            ) : szukaj.trim() ? (
              <Pusty tytul={TT.pustySzukaj(szukaj.trim())} opis={TT.pustySzukajOpis} ikona="filtr">
                <button class="przycisk" onClick={() => setSzukaj('')}>{TT.szukajWyczysc}</button>
              </Pusty>
            ) : (
              <Pusty tytul={TT.pustyFiltr} opis={f.tylkoValue ? TT.pustyValueOpis : TT.pustyFiltrOpis} ikona="filtr">
                <button class="przycisk" onClick={() => (filtry.value = FILTRY_DOMYSLNE)}>{TT.wyczysc}</button>
              </Pusty>
            )
          ) : (
            <>
              <Tabela typy={typy.slice(0, ile)} ind={ind} />
              <Karty typy={typy.slice(0, ile)} ind={ind} />
              {ile < typy.length && (
                <div class="wiecej">
                  <button class="przycisk" onClick={() => setIle(ile + NA_STRONE)}>
                    {TT.pokazWiecej(Math.min(NA_STRONE, typy.length - ile))}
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
