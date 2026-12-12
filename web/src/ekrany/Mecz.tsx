import { useEffect, useMemo, useState } from 'preact/hooks';
import type { AlignedData, Options } from 'uplot';
import { Ikona } from '../komponenty/Ikona';
import { PrzyciskKuponu } from '../komponenty/Kupon';
import { pozycjaZTypu } from '../logika/kupon';
import { KursZPokryc, Pewnosc, Value } from '../komponenty/Liczby';
import { KomorkaPokryc, PokryciaZwijane, kolumnyPokryc, kontekstTypu } from '../komponenty/PaskiPokryc';
import { PrzelacznikModelu } from '../komponenty/PrzelacznikModelu';
import { Segment } from '../komponenty/Segment';
import { Blad, Pusty, Szkielet, SzkieletLista } from '../komponenty/Stany';
import { osie, Wykres } from '../komponenty/Wykres';
import { wczytajMecz } from '../dane';
import { nazwaLigi } from '../logika/etykieta';
import { kierunekPoczatkowy, type Sort } from '../logika/filtry';
import { LISTA_DOMYSLNA, listaMeczu, POKAZ_MECZU, type UstawieniaListy } from '../logika/zdarzeniaMeczu';
import { dataKrotka, GRUPY, kiedy, kurs, liczba, procent, STATY, type Grupa } from '../logika/format';
import { daneIndeksu, modelKuponow, type Trasa } from '../stan';
import { T } from '../teksty';
import type { MeczH2H, Para, PlikMeczu, Szczegoly, WierszFormy } from '../typy';
import { token, zAlfa } from '../styl/kolory';

const M = T.mecz;
type Zakladka = 'typy' | 'forma' | 'statystyki' | 'h2h';
const ZAKLADKI: Zakladka[] = ['typy', 'forma', 'statystyki', 'h2h'];
const ligi = () => daneIndeksu.value?.ligi ?? {};
const para = (x: unknown): Para | null => (Array.isArray(x) && x.length === 2 ? (x as Para) : null);
const wielka = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const nazwaStat = (s: string) => wielka(STATY[s] ?? s);

// ---------------------------------------------------------------- nagłówek

function ZrodlaStatystyk({ d }: { d: PlikMeczu }) {
  const z = d.mecz.druzyny;
  if (!z) return null;
  const Z = M.zrodla;
  // Tylko rozgrywki, które dają statystyki meczowe; puchary bez statystyk to szum.
  const wiersz = (nazwa: string, x: typeof z.g) => {
    const zr = x.w_historii ? x.zrodla.filter((s) => s.mecze_ze_statystykami > 0) : [];
    return (
      <div class="zrodla-wiersz">
        <b>{nazwa}</b>
        {zr.length === 0 ? (
          <span class="mute">{Z.brakDanych}</span>
        ) : (
          <span>
            {zr.map((s, i) => (
              <span key={s.id}>
                {i > 0 && ' · '}
                {s.nazwa} <span class="mute num">({Z.mecze(s.mecze_ze_statystykami)})</span>
              </span>
            ))}
          </span>
        )}
      </div>
    );
  };
  return (
    <section class="karta zrodla" aria-label={Z.tytul}>
      <h2>{Z.tytul}</h2>
      {wiersz(d.mecz.gospodarz, z.g)}
      {wiersz(d.mecz.gosc, z.a)}
    </section>
  );
}

function Naglowek({ d }: { d: PlikMeczu }) {
  const m = d.mecz;
  return (
    <section class="karta glowa-meczu" aria-label={`${m.gospodarz} – ${m.gosc}`}>
      <div class="meta">
        <span>{nazwaLigi(ligi(), m.liga)}</span>
        <span aria-hidden="true">·</span>
        <span class="num">{kiedy(m.start_utc)}</span>
      </div>
      <h1 class="druzyny">
        <span class="druzyna">{m.gospodarz}</span>
        <span class="vs" aria-hidden="true">VS</span>
        <span class="sr-only"> – </span>
        <span class="druzyna">{m.gosc}</span>
      </h1>
      <div class="kursy-1x2">
        {(['1', 'X', '2'] as const).map((w, i) => (
          <div key={w} title={M.kursyOpis[w]}>
            <small>{M.kursy[w]}</small>
            <b>{m.kursy_1x2[i] != null ? kurs(m.kursy_1x2[i]!) : T.aplikacja.brakDanych}</b>
            <span>{m.pewnosci_1x2[i] != null ? procent(m.pewnosci_1x2[i]!) : ' '}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- Typy meczu

// Jedna lista wszystkich zdarzeń meczu (decyzja autora 2026-12-11, bez tabel per grupa rynków): domyślnie po pewności
// malejąco, sortowanie po kolumnach jak na Pokryciach, filtr rynków chipami, jedno „Pokaż wszystkie”. Logika i testy:
// logika/zdarzeniaMeczu.ts. Ustawienia listy wracają do domyślnych przy przejściu na inny mecz (key w EkranMecz).
const PK = T.pokrycia;
const KOL_MECZU: { id: Sort; nazwa: string; opis?: string; klasa?: string }[] = [
  ...PK.okna.map((o) => ({ id: o.id as Sort, nazwa: o.nazwa, opis: o.opis, klasa: 'kol-pp' })),
  { id: 'pewnosc', nazwa: T.zdarzenie.naglowki.pewnosc },
  { id: 'kurs', nazwa: T.zdarzenie.naglowki.kurs, klasa: 'prawo' },
  { id: 'value', nazwa: T.zdarzenie.naglowki.value, klasa: 'prawo' },
];

function NaglowekSort({ id, nazwa, u, onSort }: { id: Sort; nazwa: string; u: UstawieniaListy; onSort: (s: Sort) => void }) {
  const aktywny = u.sort === id;
  const rosnaco = aktywny ? u.kierunek === 'rosnaco' : false;
  return (
    <button
      type="button"
      class="sort-naglowek"
      aria-pressed={aktywny}
      aria-label={T.typy.sortujKierunek(nazwa, aktywny ? u.kierunek !== 'rosnaco' : kierunekPoczatkowy(id) === 'rosnaco')}
      onClick={() => onSort(id)}
    >
      {nazwa}
      {aktywny && <span aria-hidden="true"> {rosnaco ? '↑' : '↓'}</span>}
    </button>
  );
}

function ZakladkaTypy({ d }: { d: PlikMeczu }) {
  const model = modelKuponow.value;
  const [u, setU] = useState<UstawieniaListy>(LISTA_DOMYSLNA);
  const [caly, setCaly] = useState(false);
  const { typy, niskich, wGrupach } = useMemo(() => listaMeczu(d, model, u), [d, model, u]);
  const zmien = (z: Partial<UstawieniaListy>) => setU({ ...u, ...z });
  const sortuj = (id: Sort) => zmien(u.sort === id ? { kierunek: u.kierunek === 'rosnaco' ? 'malejaco' : 'rosnaco' } : { sort: id, kierunek: kierunekPoczatkowy(id) });
  const grupy = new Set(u.grupy);
  const widoczneGrupy = GRUPY.filter((g) => wGrupach[g.id] || grupy.has(g.id));
  const lista = caly ? typy : typy.slice(0, POKAZ_MECZU);

  return (
    <>
      <PrzelacznikModelu objasnienie odstep />
      <div class="lista-meczu-filtry">
        <div class="bb-chips" role="group" aria-label={T.typy.rynki}>
          <button type="button" class="bb-chip" aria-pressed={grupy.size === 0} onClick={() => zmien({ grupy: [] })}>
            {T.typy.wszystkieRynki}
          </button>
          {widoczneGrupy.map((g) => (
            <button
              key={g.id}
              type="button"
              class="bb-chip"
              aria-pressed={grupy.has(g.id)}
              onClick={() => {
                const s = new Set<Grupa>(grupy);
                if (s.has(g.id)) s.delete(g.id);
                else s.add(g.id);
                zmien({ grupy: GRUPY.map((x) => x.id).filter((x) => s.has(x)) });
              }}
            >
              {g.nazwa}
              <span class="bb-chip__n">{wGrupach[g.id] ?? 0}</span>
            </button>
          ))}
        </div>
        {(niskich > 0 || u.niskie) && (
          <button class="przelacznik" aria-pressed={u.niskie} onClick={() => zmien({ niskie: !u.niskie })}>
            {M.niskieKursy(niskich)}
          </button>
        )}
      </div>
      {!typy.length ? (
        <Pusty tytul={M.brakTypow} opis={M.brakTypowOpis} />
      ) : (
        <section class="lista-meczu" aria-label={M.zakladki.typy}>
          <div class="karta lista">
            <div class="naglowek-zdarzen mecz-kol">
              <span><NaglowekSort id="zdarzenie" nazwa={T.zdarzenie.naglowki.zdarzenie} u={u} onSort={sortuj} /></span>
              {KOL_MECZU.map((k) => (
                <span key={k.id} class={k.klasa} title={k.id === 'pewnosc' ? PK.pewnoscModelu[model] : k.opis}>
                  <NaglowekSort id={k.id} nazwa={k.nazwa} u={u} onSort={sortuj} />
                </span>
              ))}
              <span class="kupon-kol"><span class="sr-only">{T.kupon.tytul}</span></span>
            </div>
            {lista.map((t) => {
              const klucz = `${t.rynek}-${t.wybor}-${t.linia}`;
              return (
                <div class="wiersz-typu" key={klucz}>
                  <span class="nazwa">{t.nazwa}</span>
                  {kolumnyPokryc(t.pokrycia_okna, kontekstTypu(t, d.mecz, d.rynki[t.rynek])).map((k) => (
                    <span key={k.nazwa} class="kol-pp"><KomorkaPokryc k={k} /></span>
                  ))}
                  <PokryciaZwijane id={`ppm-${klucz}`} okna={t.pokrycia_okna} kontekst={kontekstTypu(t, d.mecz, d.rynki[t.rynek])} />
                  <span class="pew-zd"><small class="et-tel">{T.zdarzenie.naglowki.pewnosc}</small><Pewnosc p={t.pm} /></span>
                  <KursZPokryc class="kurs-kol" k={t.kurs} zPokryc={t.kurs_z_pokryc} uczciwy={1 / t.pm} zrodlo={t.zrodlo_kursu} />
                  <span class="value-kol">
                    <small class="et-tel">{T.zdarzenie.naglowki.value}</small>
                    <Value v={t.value} v12={t.v12} />
                  </span>
                  <span class="kupon-kol"><PrzyciskKuponu pozycja={pozycjaZTypu(t, d.mecz, d.rynki)} klasa="zwarty" /></span>
                </div>
              );
            })}
          </div>
          {typy.length > POKAZ_MECZU && (
            <button class="przycisk duch maly rozwin" aria-expanded={caly} onClick={() => setCaly(!caly)}>
              {caly ? M.zwin : M.pokazWszystkie(typy.length)}
            </button>
          )}
        </section>
      )}
    </>
  );
}

// ---------------------------------------------------------------- Forma

const KLASA = { W: 'wygrana', P: 'przegrana', R: 'remis' } as const;
const F = M.forma;

function PanelFormy({ nazwa, wiersze, strona }: { nazwa: string; wiersze: WierszFormy[]; strona: 'g' | 'a' }) {
  const [tylko, setTylko] = useState<'wszystkie' | 'miejsce'>('wszystkie');
  const lista = (tylko === 'miejsce' ? wiersze.filter((w) => w.dom === (strona === 'g')) : wiersze).slice(0, 10);
  const b = { W: 0, R: 0, P: 0 };
  lista.forEach((w) => b[w.wynik]++);
  return (
    <section class="karta panel" aria-label={`${M.zakladki.forma}: ${nazwa}`}>
      <header>
        <h3>{nazwa}</h3>
        <Segment etykieta={F.zakres} wartosc={tylko} onZmiana={setTylko} opcje={[{ id: 'wszystkie', nazwa: F.ostatnie }, { id: 'miejsce', nazwa: strona === 'g' ? F.uSiebie : F.naWyjezdzie }]} />
      </header>
      {lista.length === 0 ? (
        <Pusty tytul={F.pusta} opis={F.pustaOpis} />
      ) : (
        <>
          <div class="seria" role="img" aria-label={F.bilans(b.W, b.R, b.P)}>
            {[...lista].reverse().map((w, i) => (
              <i key={i} class={KLASA[w.wynik]} title={`${dataKrotka(w.data)} ${w.rywal} ${w.gole[0]}:${w.gole[1]}`}>
                {F.litery[w.wynik]}
              </i>
            ))}
          </div>
          <div class="przewijana">
            <table class="tabela tabela-formy">
              <thead>
                <tr>
                  <th scope="col">{F.kolumny.data}</th>
                  <th scope="col">{F.kolumny.rywal}</th>
                  <th scope="col" class="prawo">{F.kolumny.wynik}</th>
                  {(['rozne', 'kartki', 'celne'] as const).map((s) => (
                    <th key={s} scope="col" class="prawo" title={F.kolumnaOpis}>{F.kolumny[s]}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {lista.map((w, i) => (
                  <tr key={i}>
                    <td class="num mute" title={nazwaLigi(ligi(), w.liga)}>{dataKrotka(w.data)}</td>
                    <td class="rywal">
                      <span class="miejsce" title={w.dom ? F.domOpis : F.wyjazdOpis}>{w.dom ? F.dom : F.wyjazd}</span>
                      {w.rywal}
                    </td>
                    <td class="prawo">
                      <span class={`wynik ${KLASA[w.wynik]}`}>{w.gole[0]}:{w.gole[1]}</span>
                    </td>
                    {(['rozne', 'kartki', 'celne'] as const).map((s) => {
                      const p = para(w[s]);
                      return <td key={s} class="prawo num">{p ? `${p[0]}–${p[1]}` : <span class="mute">{T.aplikacja.brakDanych}</span>}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

function ZakladkaForma({ d, sz }: { d: PlikMeczu; sz: Szczegoly }) {
  return (
    <div class="dwie-kolumny">
      <PanelFormy nazwa={d.mecz.gospodarz} wiersze={sz.forma?.g ?? []} strona="g" />
      <PanelFormy nazwa={d.mecz.gosc} wiersze={sz.forma?.a ?? []} strona="a" />
    </div>
  );
}

// ---------------------------------------------------------------- Statystyki

const STATY_POKAZ = ['gole', 'rozne', 'kartki', 'strzaly', 'celne', 'faule', 'spalone', 'obrony'];
const S = M.statystyki;
/** Średnia ligi z mniejszej próby (np. puchar) to szum: nie pokazujemy jej. */
const MIN_LIGA = 20;

function ZakladkaStatystyki({ d, sz }: { d: PlikMeczu; sz: Szczegoly }) {
  const dostepne = STATY_POKAZ.filter((s) => sz.statystyki[s]?.g || sz.statystyki[s]?.a);
  const [stat, setStat] = useState(dostepne.includes('rozne') ? 'rozne' : dostepne[0]);

  const wykres = useMemo(() => {
    if (!stat) return null;
    const g = (sz.forma?.g ?? []).slice(0, 10).reverse();
    const a = (sz.forma?.a ?? []).slice(0, 10).reverse();
    const n = Math.max(g.length, a.length);
    if (!n) return null;
    const x = Array.from({ length: n }, (_, i) => i + 1);
    const wart = (l: WierszFormy[]) =>
      Array.from({ length: n }, (_, i) => {
        const p = para(l[i - (n - l.length)]?.[stat]);
        return p ? p[0] + p[1] : null;
      });
    const l0 = sz.statystyki[stat]?.liga;
    const lg = l0 && l0.n >= MIN_LIGA ? l0 : null;
    const dane: AlignedData = [x, wart(g), wart(a), x.map(() => (lg ? lg.gospodarz + lg.gosc : null))];
    const opcje: Omit<Options, 'width' | 'height'> = {
      scales: { x: { time: false } },
      axes: osie({ values: (_u, t) => t.map((v) => (Number.isInteger(v) ? `${v}` : '')) }, { values: (_u, t) => t.map((v) => liczba(v, 0)) }),
      cursor: { points: { size: 8 }, y: false, drag: { x: false, y: false } },
      legend: { show: false },
      series: [
        {},
        { label: d.mecz.gospodarz, stroke: token('--color-series'), width: 2.5, points: { size: 7, fill: token('--color-series'), stroke: token('--color-series') }, spanGaps: true },
        { label: d.mecz.gosc, stroke: zAlfa('--color-series', 0.6), width: 2, dash: [6, 5], points: { size: 6, fill: token('--bg'), stroke: zAlfa('--color-series', 0.85) }, spanGaps: true },
        { label: S.sredniaLigiMecz, stroke: token('--ink-muted'), width: 1.25, dash: [2, 4], points: { show: false } },
      ],
    };
    return { dane, opcje };
  }, [sz, stat]);

  if (!dostepne.length) {
    return <Pusty tytul={S.pusta} opis={(d.mecz.dane && M.statystykiLigi[d.mecz.dane.statystyki]) || undefined} ikona="historia" />;
  }
  return (
    <>
      <section class="karta panel" style={{ marginTop: 18 }} aria-label={S.srednie}>
        <header>
          <h3>{S.srednie}</h3>
        </header>
        <div class="legenda">
          <span><i style={{ background: 'var(--color-series)' }} /> {S.za}</span>
          <span><i style={{ background: 'color-mix(in srgb, var(--color-series) 38%, transparent)' }} /> {S.przeciw}</span>
          <span><i style={{ background: 'var(--ink)', width: 2, height: 12 }} /> {S.liga}</span>
        </div>
        <div class="porownanie">
          <div class="rz naglowki" aria-hidden="true">
            <b>{d.mecz.gospodarz}</b>
            <span class="nazwa-st" />
            <b>{d.mecz.gosc}</b>
          </div>
          {dostepne.map((s) => {
            const st = sz.statystyki[s]!;
            const lg = st.liga && st.liga.n >= MIN_LIGA ? st.liga : null;
            const max = Math.max(st.g?.za ?? 0, st.g?.przeciw ?? 0, st.a?.za ?? 0, st.a?.przeciw ?? 0, lg?.gospodarz ?? 0, lg?.gosc ?? 0) * 1.1 || 1;
            const belka = (v: number | null | undefined, przeciw: boolean, lewa: boolean, ligaV: number | undefined) => (
              <span class={`belka${przeciw ? ' przeciw' : ''}`}>
                <i style={{ width: `${((v ?? 0) / max) * 100}%` }} />
                {ligaV != null && <span class="liga" style={{ [lewa ? 'right' : 'left']: `${(ligaV / max) * 100}%` }} />}
              </span>
            );
            const fm = (v: number | null | undefined) => (v != null ? liczba(v, 1) : T.aplikacja.brakDanych);
            const k = st.koncowe;
            return (
              <div class="rz" key={s}>
                <div class="kol">
                  <span class="strona lewa">{belka(st.g?.za, false, true, lg?.gospodarz)}<b>{fm(st.g?.za)}</b></span>
                  <span class="strona lewa">{belka(st.g?.przeciw, true, true, lg?.gosc)}<b class="mute">{fm(st.g?.przeciw)}</b></span>
                </div>
                <span class="nazwa-st">
                  {nazwaStat(s)}
                  {k && <small class="prognoza" title={S.prognozaOpis}>{S.prognoza} {liczba(k[0], 1)}:{liczba(k[1], 1)}</small>}
                </span>
                <div class="kol">
                  <span class="strona">{belka(st.a?.za, false, false, lg?.gosc)}<b>{fm(st.a?.za)}</b></span>
                  <span class="strona">{belka(st.a?.przeciw, true, false, lg?.gospodarz)}<b class="mute">{fm(st.a?.przeciw)}</b></span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {wykres && (
        <section class="karta panel" style={{ marginTop: 16 }} aria-label={S.wykres(nazwaStat(stat))}>
          <header>
            <h3>{S.wykres(nazwaStat(stat))}</h3>
            <span class="pole">
              <label class="sr-only" for="stat-wyk">{S.statystyka}</label>
              <select id="stat-wyk" value={stat} onChange={(e) => setStat((e.target as HTMLSelectElement).value)}>
                {dostepne.map((s) => <option key={s} value={s}>{nazwaStat(s)}</option>)}
              </select>
            </span>
          </header>
          <div class="legenda">
            <span><i style={{ background: 'var(--color-series)' }} /> {d.mecz.gospodarz}</span>
            <span><i style={{ background: 'repeating-linear-gradient(90deg, color-mix(in srgb, var(--color-series) 85%, transparent) 0 5px, transparent 5px 8px)' }} /> {d.mecz.gosc}</span>
            {(sz.statystyki[stat]?.liga?.n ?? 0) >= MIN_LIGA && <span><i style={{ background: 'repeating-linear-gradient(90deg, var(--ink-muted) 0 2px, transparent 2px 5px)' }} /> {S.sredniaLigiMecz}</span>}
          </div>
          <Wykres dane={wykres.dane} opcje={wykres.opcje} wysokosc={220} opis={S.wykres(nazwaStat(stat))} />
        </section>
      )}
    </>
  );
}

// ---------------------------------------------------------------- H2H

const H = M.h2h;

function ZakladkaH2H({ d, sz }: { d: PlikMeczu; sz: Szczegoly }) {
  const lista: MeczH2H[] = sz.h2h ?? [];
  if (!lista.length) return <Pusty tytul={H.pusta} opis={H.pustaOpis} ikona="pilka" />;
  // Kto jest „naszym” gospodarzem w meczu z historii: nazwa z historii (Etap 3) albo z Superbetu.
  const naszG = sz.historia?.g ?? d.mecz.gospodarz;
  let g = 0, r = 0, a = 0, gole = 0, rozne = 0, nRozne = 0;
  for (const m of lista) {
    const [x, y] = m.gospodarz === naszG ? m.gole : [m.gole[1], m.gole[0]];
    if (x > y) g++;
    else if (x < y) a++;
    else r++;
    gole += m.gole[0] + m.gole[1];
    const pr = para(m.rozne);
    if (pr) {
      rozne += pr[0] + pr[1];
      nRozne++;
    }
  }
  return (
    <>
      <section class="karta panel" style={{ marginTop: 18 }}>
        <header>
          <h3>{H.bilans(lista.length)}</h3>
          <span class="mute num" style={{ fontSize: 14 }}>
            {H.srGoli} {liczba(gole / lista.length, 1)}
            {nRozne ? ` · ${H.srRoznych} ${liczba(rozne / nRozne, 1)}` : ''}
          </span>
        </header>
        <div class="h2h-sum">
          <div><b>{g}</b><small>{d.mecz.gospodarz}</small></div>
          <div><b>{r}</b><small>{H.remisy}</small></div>
          <div><b>{a}</b><small>{d.mecz.gosc}</small></div>
        </div>
      </section>
      <section class="karta panel" style={{ marginTop: 16 }}>
        <div class="przewijana">
          <table class="tabela">
            <thead>
              <tr>
                <th scope="col">{H.kolumny.data}</th>
                <th scope="col">{H.kolumny.mecz}</th>
                <th scope="col" class="prawo">{H.kolumny.wynik}</th>
                <th scope="col" class="prawo">{H.kolumny.polowa}</th>
                <th scope="col" class="prawo">{H.kolumny.rozne}</th>
                <th scope="col" class="prawo">{H.kolumny.kartki}</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((m, i) => {
                const pr = (k: string) => {
                  const p = para(m[k]);
                  return p ? `${p[0]}–${p[1]}` : <span class="mute">{T.aplikacja.brakDanych}</span>;
                };
                return (
                  <tr key={i}>
                    <td class="num mute" title={nazwaLigi(ligi(), m.liga)}>{dataKrotka(m.data)}</td>
                    <td class="rywal">{m.gospodarz} – {m.gosc}</td>
                    <td class="prawo"><span class="wynik neutralny">{m.gole[0]}:{m.gole[1]}</span></td>
                    <td class="prawo num">{m.gole_1p ? `${m.gole_1p[0]}:${m.gole_1p[1]}` : <span class="mute">{T.aplikacja.brakDanych}</span>}</td>
                    <td class="prawo num">{pr('rozne')}</td>
                    <td class="prawo num">{pr('kartki')}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

// ---------------------------------------------------------------- ekran

export function EkranMecz({ t }: { t: Extract<Trasa, { ekran: 'mecz' }> }) {
  const [stan, setStan] = useState<{ id: string; d?: PlikMeczu; blad?: string } | null>(null);
  const laduj = (swiezo = false) => {
    setStan({ id: t.id });
    wczytajMecz(t.id, swiezo).then(
      (d) => setStan({ id: t.id, d }),
      (e: Error) => setStan({ id: t.id, blad: e.message === T.bledy.brakPliku ? T.bledy.brakMeczu : e.message }),
    );
  };
  useEffect(() => laduj(), [t.id]);
  useEffect(() => {
    document.title = stan?.d ? `${stan.d.mecz.gospodarz} – ${stan.d.mecz.gosc} · BeatBuka` : `${T.nawigacja.mecze} · BeatBuka`;
  }, [stan?.d]);

  const d = stan?.id === t.id ? stan.d : undefined;
  const sz = d?.szczegoly ?? null;
  const ile: Partial<Record<Zakladka, number>> = d ? { typy: d.typy.filter((x) => x.pewnosc != null).length, ...(sz ? { h2h: sz.h2h.length } : {}) } : {};
  const idzDo = (z: Zakladka) => location.replace(`#/mecz/${t.id}/${z}`);

  return (
    <>
      <a class="wstecz" href="#/">
        <Ikona n="wstecz" /> {M.wroc}
      </a>
      {stan?.blad && <Blad opis={stan.blad} onPonow={() => laduj(true)} />}
      {!d && !stan?.blad && (
        <div aria-busy="true" aria-label={T.aplikacja.wczytywanie}>
          <Szkielet h={210} r={12} />
          <div style={{ height: 66 }} />
          <SzkieletLista ile={5} h={58} />
        </div>
      )}
      {d && (
        <>
          <Naglowek d={d} />
          <ZrodlaStatystyk d={d} />
          <div
            class="zakladki"
            role="tablist"
            aria-label={M.zakladkiEtykieta}
            onKeyDown={(e) => {
              const i = ZAKLADKI.indexOf(t.zakladka);
              const n = e.key === 'ArrowRight' ? ZAKLADKI[(i + 1) % 4] : e.key === 'ArrowLeft' ? ZAKLADKI[(i + 3) % 4] : e.key === 'Home' ? ZAKLADKI[0] : e.key === 'End' ? ZAKLADKI[3] : null;
              if (!n) return;
              e.preventDefault();
              idzDo(n);
              requestAnimationFrame(() => document.getElementById(`zak-${n}`)?.focus());
            }}
          >
            {ZAKLADKI.map((z) => (
              <a
                key={z}
                id={`zak-${z}`}
                role="tab"
                href={`#/mecz/${t.id}/${z}`}
                aria-selected={t.zakladka === z}
                aria-controls="panel-meczu"
                tabIndex={t.zakladka === z ? 0 : -1}
                onClick={(e) => {
                  e.preventDefault();
                  idzDo(z);
                }}
              >
                {M.zakladki[z]}
                {ile[z] != null && <span class="ile">{ile[z]}</span>}
              </a>
            ))}
          </div>
          <div id="panel-meczu" role="tabpanel" aria-labelledby={`zak-${t.zakladka}`}>
            {t.zakladka === 'typy' && <ZakladkaTypy key={d.mecz.id} d={d} />}
            {t.zakladka !== 'typy' && !sz && (
              <div style={{ marginTop: 18 }}>
                <Pusty tytul={M.brakSzczegolow} opis={M.brakSzczegolowOpis} ikona="historia" />
              </div>
            )}
            {sz && t.zakladka === 'forma' && <ZakladkaForma d={d} sz={sz} />}
            {sz && t.zakladka === 'statystyki' && <ZakladkaStatystyki d={d} sz={sz} />}
            {sz && t.zakladka === 'h2h' && <ZakladkaH2H d={d} sz={sz} />}
          </div>
        </>
      )}
    </>
  );
}
