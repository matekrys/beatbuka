import { skrotMeczu } from '../logika/ligi';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { PrzyciskKuponu } from '../komponenty/Kupon';
import { pozycjaZTypu } from '../logika/kupon';
import { KursZPokryc, Objasnienie, Pewnosc, Value } from '../komponenty/Liczby';
import { KomorkaPokryc, PokryciaZwijane, kolumnyPokryc, kontekstTypu } from '../komponenty/PaskiPokryc';
import { PasekSwiezosci } from '../komponenty/PasekSwiezosci';
import { PasekFiltrow } from '../komponenty/PasekFiltrow';
import { Blad, Pusty, SzkieletLista } from '../komponenty/Stany';
import { filtrujTypy, kierunekPoczatkowy, wyczyszczoneFiltry, type Sort, type TypZMeczem } from '../logika/filtry';
import { KOLUMNY, OPCJE_SORTOWANIA, poSortowaniu } from '../logika/kolumnyTypow';
import { nazwaLigi } from '../logika/etykieta';
import { kiedy } from '../logika/format';
import { T } from '../teksty';
import { filtry, idz, indeks, modelKuponow, zaladujIndeks } from '../stan';
import type { Indeks } from '../typy';

const NA_STRONE = 50;
const TT = T.typy;

const P = T.pokrycia;
const sortuj = (id: Sort) => (filtry.value = poSortowaniu(filtry.value, id));

/** Sortowanie tam, gdzie zamiast tabeli są karty (poniżej 1024 px): te same kolumny i ten sam stan co nagłówki tabeli. */
function Sortowanie() {
  const { sort, kierunek } = filtry.value;
  const nazwa = TT.sortowanie[sort];
  return (
    <div class="sortowanie">
      <label for="t-sortuj">{TT.sortujEtykieta}</label>
      <select id="t-sortuj" value={sort} onChange={(e) => sortuj((e.target as HTMLSelectElement).value as Sort)}>
        {OPCJE_SORTOWANIA.map((o) => <option key={o.id} value={o.id}>{o.nazwa}</option>)}
      </select>
      <button type="button" class="bb-btn bb-btn--secondary sortowanie__kierunek" aria-label={TT.sortujKierunek(nazwa, kierunek !== 'rosnaco')} title={TT.sortujKierunek(nazwa, kierunek !== 'rosnaco')} onClick={() => sortuj(sort)}>
        <span aria-hidden="true">{kierunek === 'rosnaco' ? '↑' : '↓'}</span>
      </button>
    </div>
  );
}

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
        <div style={{ marginTop: 'var(--space-5)' }}>
          <SzkieletLista ile={7} h={88} />
        </div>
      )}
      {w.stan === 'blad' && (
        <div style={{ marginTop: 'var(--space-5)' }}>
          <Blad opis={w.blad} onPonow={() => void zaladujIndeks(true)} />
        </div>
      )}
      {ind && (
        <>
          <PasekFiltrow id="t" filtry={filtry} szukaj={szukaj} onSzukaj={setSzukaj} ligi={ind} />
          <Sortowanie />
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
                <button class="przycisk" onClick={() => (filtry.value = wyczyszczoneFiltry(f))}>{TT.wyczysc}</button>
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
