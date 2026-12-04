import { WERSJA_TESTOWA } from '../bramka/testowa';
import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { bramka, type DoRecznego, type Osoba } from '../bramka';
import { Ikona } from '../komponenty/Ikona';
import { Okno } from '../komponenty/Okno';
import { Segment } from '../komponenty/Segment';
import { Blad, Pusty, SzkieletLista } from '../komponenty/Stany';
import { pokaz } from '../komunikat';
import { dataKrotka, dzienPL, ileTemu, jednostki, kiedy, procent } from '../logika/format';
import { daneIndeksu, idz, oknoLogowania, uzytkownik } from '../stan';
import { T } from '../teksty';
import { WidokHistorii } from './Historia';

const A = T.admin;
const ZAKLADKI = ['osoby', 'reczne', 'limity', 'api', 'zlecenia', 'ligi', 'dziennik'];
const demo = () => pokaz(T.aplikacja.demoAkcja);
const klasaBilansu = (b: number | null | undefined) => b == null ? '' : (b > 0 ? 'plusowy' : b < 0 ? 'minusowy' : '');

function useBramka<T>(f: () => Promise<T>, klucz: string) {
  const [s, set] = useState<{ d?: T; b?: string } | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    let w = true;
    set(null);
    f().then((d) => w && set({ d }), (e: Error) => w && set({ b: e.message }));
    return () => {
      w = false;
    };
  }, [klucz, n]);
  return { s, ponow: () => setN(n + 1) };
}

function Widok<X>({ f, klucz, render, pusty }: { f: () => Promise<X[]>; klucz: string; render: (d: X[]) => JSX.Element; pusty: string }) {
  const { s, ponow } = useBramka(f, klucz);
  if (!s) return <SzkieletLista ile={4} h={52} />;
  if (s.b) return <Blad opis={s.b} onPonow={ponow} />;
  if (!s.d!.length) return <Pusty tytul={pusty} />;
  return render(s.d!);
}

const Tabela = ({ children }: { children: JSX.Element | JSX.Element[] }) => (
  <div class="karta tabela-wrap">
    <table class="tabela-adm">{children}</table>
  </div>
);

type SortOsob = 'ksywka' | 'dolaczyl' | 'ostatnio' | 'kupony' | 'bilans' | 'skutecznosc';

/** Potwierdzenie blokady i odblokowanie konta. Blokada wylogowuje ze wszystkich urządzeń (bramka kasuje sesje). */
function useBlokada(onZmiana: () => void) {
  const O = A.osoby;
  const [cel, setCel] = useState<Osoba | null>(null);
  const [czeka, setCzeka] = useState(false);
  async function zmien(o: Osoba, blokada: boolean) {
    setCzeka(true);
    try {
      await bramka.admin.zablokuj(o.id, blokada);
      pokaz(blokada ? O.zablokowano(o.ksywka) : O.odblokowano(o.ksywka));
      onZmiana();
    } catch (e) {
      pokaz((e as Error).message);
    } finally {
      setCzeka(false);
      setCel(null);
    }
  }
  const przycisk = (o: Osoba) =>
    o.rola === 'admin' ? null : (
      <button class={`przycisk maly${o.aktywna ? '' : ' zloty'}`} disabled={czeka || WERSJA_TESTOWA} title={WERSJA_TESTOWA ? T.test.zapisWylaczony : undefined}
        onClick={(e) => { e.stopPropagation(); if (o.aktywna) setCel(o); else void zmien(o, false); }}>
        {o.aktywna ? O.zablokuj : O.odblokuj}
      </button>
    );
  const okno = (
    <Okno
      otwarte={cel != null}
      tytul={O.zablokuj}
      onZamknij={() => setCel(null)}
      stopka={
        <>
          <button class="przycisk duch" onClick={() => setCel(null)}>{T.kupony.zapis.anuluj}</button>
          <button class="przycisk zloty" disabled={czeka} onClick={() => cel && void zmien(cel, true)}>{O.zablokuj}</button>
        </>
      }
    >
      <p>{cel ? O.potwierdzBlokade(cel.ksywka) : ''}</p>
    </Okno>
  );
  return { przycisk, okno };
}

function Osoby() {
  const O = A.osoby;
  const { s, ponow } = useBramka(bramka.admin.osoby, 'osoby');
  const { przycisk, okno } = useBlokada(ponow);
  const [fraza, setFraza] = useState('');
  const [sort, setSort] = useState<{ k: SortOsob; malejaco: boolean }>({ k: 'ostatnio', malejaco: true });
  if (!s) return <SzkieletLista ile={5} h={52} />;
  if (s.b) return <Blad opis={s.b} onPonow={ponow} />;
  if (!s.d!.length) return <Pusty tytul={O.pusta} />;
  const f = fraza.trim().toLowerCase();
  const wartosc = (o: Osoba): string | number =>
    sort.k === 'ksywka' ? o.ksywka.toLowerCase() : sort.k === 'dolaczyl' ? o.dolaczyl ?? '' : sort.k === 'ostatnio' ? o.ostatnio ?? '' : (o[sort.k] ?? -1);
  const lista = s.d!
    .filter((o) => !f || o.ksywka.toLowerCase().includes(f) || o.email.toLowerCase().includes(f))
    .sort((a, b) => {
      const x = wartosc(a), y = wartosc(b);
      const r = x < y ? -1 : x > y ? 1 : 0;
      return sort.malejaco ? -r : r;
    });
  const naglowek = (k: SortOsob, nazwa: string, prawo = false) => (
    <th class={prawo ? 'prawo' : ''} aria-sort={sort.k === k ? (sort.malejaco ? 'descending' : 'ascending') : undefined}>
      <button class="sort-naglowek" aria-pressed={sort.k === k} onClick={() => setSort({ k, malejaco: sort.k === k ? !sort.malejaco : k !== 'ksywka' })}>
        {nazwa}{sort.k === k ? (sort.malejaco ? ' ↓' : ' ↑') : ''}
      </button>
    </th>
  );
  const otworz = (o: Osoba) => idz(`#/admin/osoby/${encodeURIComponent(o.id)}`);
  return (
    <>
      <div class="pasek-listy">
        <div class="pole-szukaj">
          <label class="sr-only" for="adm-szukaj">{O.szukaj}</label>
          <input id="adm-szukaj" type="search" value={fraza} placeholder={O.szukajPrzyklad} onInput={(e) => setFraza((e.target as HTMLInputElement).value)} />
        </div>
        <span class="mute num">{O.liczba(lista.length)}</span>
      </div>
      <p class="mute opis-panelu">{O.opis}</p>
      {!lista.length ? <Pusty tytul={O.brakWynikow} /> : (
        <Tabela>
          <thead>
            <tr>
              {naglowek('ksywka', O.kolumny.ksywka)}
              <th>{O.kolumny.email}</th>
              {naglowek('dolaczyl', O.kolumny.dolaczyl)}
              {naglowek('ostatnio', O.kolumny.ostatnio)}
              {naglowek('kupony', O.kolumny.kupony, true)}
              {naglowek('bilans', O.kolumny.bilans, true)}
              {naglowek('skutecznosc', O.kolumny.skut, true)}
              <th>{O.kolumny.status}</th>
              <th><span class="sr-only">{A.akcje}</span></th>
            </tr>
          </thead>
          <tbody>
            {lista.map((x) => (
              <tr key={x.id} class="wiersz-klik" tabIndex={0} aria-label={O.otworz(x.ksywka)} onClick={() => otworz(x)} onKeyDown={(e) => e.key === 'Enter' && otworz(x)}>
                <td><span class="awatar maly" aria-hidden="true">{x.ksywka.charAt(0)}</span><b>{x.ksywka}</b>{x.rola === 'admin' && <span class="znacznik maly">{T.konto.rola.admin}</span>}</td>
                <td class="mute email">{x.email}</td>
                <td class="mute num">{x.dolaczyl ? dataKrotka(dzienPL(x.dolaczyl)) : T.aplikacja.brakDanych}</td>
                <td class="mute">{x.ostatnio ? ileTemu(x.ostatnio) : O.nigdy}</td>
                <td class="prawo num">{x.kupony}</td>
                <td class={`prawo num ${klasaBilansu(x.bilans)}`}>{x.kupony ? jednostki(x.bilans) : <span class="mute">—</span>}</td>
                <td class="prawo num">{x.skutecznosc == null ? '—' : procent(x.skutecznosc)}</td>
                <td><span class={`status-konta ${x.aktywna ? 'aktywne' : 'zablokowane'}`}>{x.aktywna ? O.aktywny : O.zablokowany}</span></td>
                <td class="prawo">{przycisk(x)}</td>
              </tr>
            ))}
          </tbody>
        </Tabela>
      )}
      {okno}
    </>
  );
}

/** Kupony i statystyki użytkownika w tym samym widoku co Historia, tylko do odczytu, z przełącznikiem podatku. */
function WidokOsoby({ id }: { id: string }) {
  const O = A.osoby;
  const { s, ponow } = useBramka(bramka.admin.osoby, `osoby-${id}`);
  const { przycisk, okno } = useBlokada(ponow);
  const wstecz = <a class="wstecz" href="#/admin/osoby">← {O.wroc}</a>;
  if (!s) return <>{wstecz}<SzkieletLista ile={3} h={88} /></>;
  if (s.b) return <>{wstecz}<Blad opis={s.b} onPonow={ponow} /></>;
  const o = s.d!.find((x) => x.id === id);
  if (!o) return <>{wstecz}<Pusty tytul={O.nieZnaleziono} ikona="osoba" /></>;
  return (
    <>
      {wstecz}
      <section class="karta osoba-glowa" aria-label={o.ksywka}>
        <span class="awatar duzy" aria-hidden="true">{o.ksywka.charAt(0)}</span>
        <div class="osoba-dane">
          <h2>{o.ksywka}{o.rola === 'admin' && <span class="znacznik maly">{T.konto.rola.admin}</span>}</h2>
          <div class="mute osoba-info">
            <span class="email">{o.email}</span>
            {o.dolaczyl && <span>{O.dolaczyl(dataKrotka(dzienPL(o.dolaczyl)))}</span>}
            <span>{O.kolumny.ostatnio}: {o.ostatnio ? ileTemu(o.ostatnio) : O.nigdy}</span>
          </div>
        </div>
        <div class="osoba-akcje">
          <span class={`status-konta ${o.aktywna ? 'aktywne' : 'zablokowane'}`}>{o.aktywna ? O.aktywny : O.zablokowany}</span>
          {przycisk(o)}
        </div>
      </section>
      <p class="mute opis-panelu" style={{ margin: '12px 0' }}>{T.historia.tylkoOdczyt}</p>
      <WidokHistorii key={id} zakres={`osoba:${id}`} />
      {okno}
    </>
  );
}

function Limity() {
  const L = A.limity;
  const { s, ponow } = useBramka(bramka.admin.ustawienia, 'ust');
  if (!s) return <SzkieletLista ile={3} h={52} />;
  if (s.b) return <Blad opis={s.b} onPonow={ponow} />;
  const u = s.d!;
  const wiersze: [string, string, string][] = [
    [L.odswiez, L.odswiezTylkoAdmin, L.odswiezTylkoAdminO],
    [L.zapis, L.zapisW(u.limitZapis), L.zapisO],
    [L.stare, `${u.progi.stareMin / 60} h`, L.stareO],
    [L.sklady, `${u.progi.skladyMin} min`, L.skladyO],
    [L.swieze, `${u.progi.swiezeMin} min`, L.swiezeO],
  ];
  return (
    <Tabela>
      <thead><tr><th>{L.kolumny.ustawienie}</th><th>{L.kolumny.wartosc}</th><th>{L.kolumny.opis}</th><th><span class="sr-only">{A.akcje}</span></th></tr></thead>
      <tbody>
        {wiersze.map(([n, w, p]) => (
          <tr key={n}><td><b>{n}</b></td><td class="num">{w}</td><td class="mute">{p}</td><td class="prawo"><button class="przycisk maly" onClick={demo} disabled={WERSJA_TESTOWA} title={WERSJA_TESTOWA ? T.test.zapisWylaczony : undefined}>{L.zmien}</button></td></tr>
        ))}
      </tbody>
    </Tabela>
  );
}

function Api() {
  const P = A.api;
  return (
    <Widok f={bramka.admin.zuzycieApi} klucz="api" pusty={P.pusta} render={(z) => (
      <Tabela>
        <thead><tr><th>{P.kolumny.zrodlo}</th><th>{P.kolumny.dzis}</th><th>{P.kolumny.miesiac}</th></tr></thead>
        <tbody>
          {z.map((x) => {
            const pas = (v: number, l: number | null) => (
              <div class="zuzycie">
                <span class="num">{v}{l ? ` / ${l}` : ''}</span>
                {l ? <span class="tor" role="img" aria-label={`${Math.round((v / l) * 100)}%`}><i class={v / l > 0.8 ? 'duzo' : ''} style={{ width: `${Math.min(100, (v / l) * 100)}%` }} /></span> : <span class="mute">{P.bezLimitu}</span>}
              </div>
            );
            return <tr key={x.zrodlo}><td><b>{x.zrodlo}</b></td><td>{pas(x.dzis, x.limitDzien)}</td><td>{pas(x.miesiac, x.limitMiesiac)}</td></tr>;
          })}
        </tbody>
      </Tabela>
    )} />
  );
}

type WynikRecznego = 'wygrane' | 'przegrane' | 'zwrot';
const NA_STATUS: Record<WynikRecznego, 'wygrany' | 'przegrany' | 'zwrot'> = { wygrane: 'wygrany', przegrane: 'przegrany', zwrot: 'zwrot' };

/** Lista „Do ręcznego rozliczenia” (oznaczone przez automat i nierozliczone po 72 h) i dziennik ręcznych rozliczeń. */
function Reczne() {
  const R = A.reczne;
  const { s, ponow } = useBramka(bramka.admin.reczne, 'reczne');
  const dz = useBramka(bramka.admin.rozliczenia, 'rozliczenia');
  const [cel, setCel] = useState<DoRecznego | null>(null);
  const [wynik, setWynik] = useState<WynikRecznego>('wygrane');
  const [uwagi, setUwagi] = useState('');
  const [czeka, setCzeka] = useState(false);
  const otworz = (x: DoRecznego, w: WynikRecznego) => {
    setCel(x);
    setWynik(w);
    setUwagi('');
  };
  async function zapisz() {
    if (!cel) return;
    setCzeka(true);
    try {
      await bramka.admin.rozliczZdarzenie(cel.klucz, wynik, uwagi);
      pokaz(R.rozliczono(cel.zdarzenie, T.historia.wynikiZdarzenia[NA_STATUS[wynik]].toLowerCase()));
      setCel(null);
      ponow();
      dz.ponow();
    } catch (e) {
      pokaz((e as Error).message);
    } finally {
      setCzeka(false);
    }
  }
  let lista;
  if (!s) lista = <SzkieletLista ile={3} h={52} />;
  else if (s.b) lista = <Blad opis={s.b} onPonow={ponow} />;
  else if (!s.d!.length) lista = <Pusty tytul={R.pusta} />;
  else
    lista = (
      <Tabela>
        <thead><tr><th>{R.kolumny.mecz}</th><th>{R.kolumny.zdarzenie}</th><th>{R.kolumny.start}</th><th class="prawo">{R.kolumny.kupony}</th><th>{R.kolumny.powod}</th><th><span class="sr-only">{A.akcje}</span></th></tr></thead>
        <tbody>
          {s.d!.map((x) => (
            <tr key={x.klucz}>
              <td><b>{x.mecz}</b></td>
              <td>{x.zdarzenie}</td>
              <td class="mute num">{x.start ? kiedy(x.start) : T.aplikacja.brakDanych}</td>
              <td class="prawo num">{x.kupony}</td>
              <td class="mute powod">{x.stan && <span class={`status-konta ${x.stan === 'zalegle' ? 'zablokowane' : 'aktywne'}`}>{R.stan[x.stan]}</span>} {x.powod}</td>
              <td class="prawo akcje-wiersza">
                {(['wygrane', 'przegrane', 'zwrot'] as const).map((w) => (
                  <button key={w} class="przycisk maly" onClick={() => otworz(x, w)} disabled={WERSJA_TESTOWA} title={WERSJA_TESTOWA ? T.test.zapisWylaczony : undefined}>{R[NA_STATUS[w]]}</button>
                ))}
              </td>
            </tr>
          ))}
        </tbody>
      </Tabela>
    );
  return (
    <>
      <p class="mute opis-panelu">{R.opis}</p>
      {lista}
      <h2 class="sekcja-tytul">{R.dziennik}</h2>
      <p class="mute opis-panelu">{R.dziennikOpis}</p>
      {!dz.s ? <SzkieletLista ile={2} h={44} /> : dz.s.b ? <Blad opis={dz.s.b} onPonow={dz.ponow} /> : !dz.s.d!.length ? <Pusty tytul={R.dziennikPusty} /> : (
        <Tabela>
          <thead><tr><th>{R.dziennikKolumny.kiedy}</th><th>{R.dziennikKolumny.kto}</th><th>{R.dziennikKolumny.obiekt}</th><th>{R.dziennikKolumny.opis}</th><th>{R.dziennikKolumny.zmiana}</th><th>{R.dziennikKolumny.uwagi}</th></tr></thead>
          <tbody>
            {dz.s.d!.map((w, i) => (
              <tr key={i}>
                <td class="mute num">{kiedy(w.czas)}</td>
                <td><b>{w.kto}</b></td>
                <td>{R.obiekt[w.obiekt]}</td>
                <td class="powod">{w.opis}</td>
                <td class="zmiana">{opisWyniku(w.z)} <span class="mute">→</span> <b>{opisWyniku(w.na)}</b></td>
                <td class="mute powod">{w.uwagi ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </Tabela>
      )}
      <Okno
        otwarte={cel != null}
        tytul={T.historia.rozliczTytul}
        onZamknij={() => setCel(null)}
        stopka={
          <>
            <button class="przycisk duch" onClick={() => setCel(null)}>{T.kupony.zapis.anuluj}</button>
            <button class="przycisk zloty" disabled={czeka || WERSJA_TESTOWA} onClick={zapisz}>{czeka ? T.historia.rozliczZapisywanie : T.historia.rozliczZapisz}</button>
          </>
        }
      >
        {cel && (
          <>
            <div>
              <b>{cel.zdarzenie}</b>
              <div class="mute" style={{ fontSize: 13.5 }}>{cel.mecz}{cel.start ? ` · ${kiedy(cel.start)}` : ''} · {R.kolumny.kupony}: {cel.kupony}</div>
            </div>
            <Segment etykieta={T.historia.rozliczZdarzenia} wartosc={wynik} onZmiana={setWynik} opcje={(['wygrane', 'przegrane', 'zwrot'] as const).map((id) => ({ id, nazwa: R[NA_STATUS[id]] }))} />
            <div class="pole-tekst">
              <label for="rr-uwagi">{R.uwagi}</label>
              <input id="rr-uwagi" class="tekst-zwykly" value={uwagi} maxLength={300} placeholder={T.historia.rozliczUwagiPrzyklad} onInput={(e) => setUwagi((e.target as HTMLInputElement).value)} />
            </div>
            <p class="mute" style={{ fontSize: 13 }}>{T.historia.rozliczOpis}</p>
          </>
        )}
      </Okno>
    </>
  );
}

/** „przegrany (automat)” → „Przegrany (automat)”; „automat” → „automat”. */
function opisWyniku(w: string): string {
  const [g, ...r] = w.split(' ');
  const nazwa = g === 'automat' ? A.reczne.automat : T.historia.status[g] ?? g;
  return [nazwa, ...r.map((x) => x.replace('admin', A.reczne.admin))].join(' ');
}

function Zlecenia() {
  const Z = A.zlecenia;
  return (
    <Widok f={bramka.admin.zlecenia} klucz="zlecenia" pusty={Z.pusta} render={(z) => (
      <>
        <Tabela>
          <thead><tr><th>{Z.kolumny.nazwa}</th><th>{Z.kolumny.przedzial}</th><th>{Z.kolumny.mecze}</th><th>{Z.kolumny.kiedy}</th><th class="prawo">{Z.kolumny.kupony}</th><th class="prawo">{Z.kolumny.bilans}</th></tr></thead>
          <tbody>
            {z.map((x) => (
              <tr key={x.id}>
                <td><span class={x.aktywne ? 'zielona-kropka' : 'szara-kropka'} /><b>{x.nazwa}</b></td>
                <td class="num">{x.przedzial}</td><td class="mute">{x.okno}</td><td class="mute">{x.kiedy}</td>
                <td class="prawo num">{x.kupony}</td>
                <td class={`prawo num ${klasaBilansu(x.bilans)}`}>{x.kupony ? jednostki(x.bilans) : <span class="mute">—</span>}</td>
              </tr>
            ))}
          </tbody>
        </Tabela>
        <button class="przycisk" style={{ marginTop: 12 }} onClick={demo} disabled={WERSJA_TESTOWA} title={WERSJA_TESTOWA ? T.test.zapisWylaczony : undefined}><Ikona n="kupony" /> {Z.nowe}</button>
      </>
    )} />
  );
}

function Ligi() {
  const L = A.ligi;
  const ind = daneIndeksu.value;
  if (!ind) return <SzkieletLista ile={4} h={44} />;
  return (
    <>
      <p class="mute" style={{ fontSize: 14, marginBottom: 12 }}>{L.opis}</p>
      <Tabela>
        <thead><tr><th>{L.kolumny.liga}</th><th>{L.kolumny.klucz}</th><th>{L.kolumny.staty}</th><th class="prawo">{L.kolumny.mecze}</th></tr></thead>
        <tbody>
          {Object.entries(ind.ligi).map(([k, l]) => (
            <tr key={k}>
              <td><b>{l.nazwa}</b></td>
              <td class="mute num">{k}</td>
              <td class={l.statystyki ? '' : 'mute'}>{l.statystyki ? L.tak : L.nie}</td>
              <td class="prawo num">{ind.mecze.filter((m) => m.liga === k).length || <span class="mute">{T.aplikacja.brakDanych}</span>}</td>
            </tr>
          ))}
        </tbody>
      </Tabela>
    </>
  );
}

function Dziennik() {
  const D = A.dziennik;
  return (
    <Widok f={bramka.admin.dziennik} klucz="dziennik" pusty={D.pusta} render={(d) => (
      <Tabela>
        <thead><tr><th>{D.kolumny.kiedy}</th><th>{D.kolumny.kto}</th><th>{D.kolumny.akcja}</th><th>{D.kolumny.opis}</th></tr></thead>
        <tbody>
          {d.map((x, i) => (
            <tr key={i}><td class="mute num">{kiedy(x.czas)}</td><td><b>{x.kto}</b></td><td>{D.akcje[x.akcja]}</td><td class="mute">{x.opis}</td></tr>
          ))}
        </tbody>
      </Tabela>
    )} />
  );
}

const WIDOKI: Record<string, () => JSX.Element> = { osoby: Osoby, limity: Limity, api: Api, reczne: Reczne, zlecenia: Zlecenia, ligi: Ligi, dziennik: Dziennik };

export function EkranAdmin({ zakladka, id }: { zakladka: string; id?: string }) {
  const u = uzytkownik.value;
  const naglowek = (
    <div class="naglowek-ekranu">
      <div>
        <h1>{A.tytul}</h1>
        <p>{A.opis}</p>
      </div>
    </div>
  );
  if (!u) {
    return (
      <>
        {naglowek}
        <Pusty tytul={A.tylkoAdmin} opis={A.tylkoAdminOpis} ikona="admin">
          <button class="przycisk zloty" onClick={() => (oknoLogowania.value = true)}>{T.konto.zaloguj}</button>
        </Pusty>
      </>
    );
  }
  if (u.rola !== 'admin') return <>{naglowek}<Pusty tytul={A.brakDostepu} opis={A.brakDostepuOpis} ikona="admin" /></>;
  const akt = WIDOKI[zakladka] ? zakladka : 'osoby';
  const W = WIDOKI[akt];
  return (
    <>
      {naglowek}
      <nav class="zakladki adm-zakladki" aria-label={A.sekcje}>
        {ZAKLADKI.map((z) => (
          <a key={z} href={`#/admin/${z}`} aria-selected={akt === z} aria-current={akt === z ? 'page' : undefined}>{A.zakladki[z]}</a>
        ))}
      </nav>
      <div style={{ marginTop: 18 }}>
        {akt === 'osoby' && id ? <WidokOsoby id={id} /> : <W />}
      </div>
      {bramka.rodzaj === 'atrapa' && <p class="mute" style={{ fontSize: 12.5, marginTop: 14 }}>{A.demo}</p>}
    </>
  );
}
