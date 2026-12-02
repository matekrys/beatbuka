import { WERSJA_TESTOWA } from '../bramka/testowa';
import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { bramka } from '../bramka';
import { Ikona } from '../komponenty/Ikona';
import { Blad, Pusty, SzkieletLista } from '../komponenty/Stany';
import { pokaz } from '../komunikat';
import { ileTemu, jednostki, kiedy } from '../logika/format';
import { daneIndeksu, oknoLogowania, uzytkownik } from '../stan';
import { T } from '../teksty';

const A = T.admin;
const ZAKLADKI = ['osoby', 'prosby', 'limity', 'api', 'reczne', 'zlecenia', 'ligi', 'dziennik'];
const demo = () => pokaz(T.aplikacja.demoAkcja);
const klasaBilansu = (b: number) => (b > 0 ? 'plusowy' : b < 0 ? 'minusowy' : '');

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

function Osoby() {
  const O = A.osoby;
  return (
    <Widok f={bramka.admin.osoby} klucz="osoby" pusty={O.pusta} render={(o) => (
      <Tabela>
        <thead><tr><th>{O.kolumny.ksywka}</th><th>{O.kolumny.logowanie}</th><th>{O.kolumny.rola}</th><th class="prawo">{O.kolumny.limity}</th><th>{O.kolumny.ostatnio}</th><th class="prawo">{O.kolumny.kupony}</th><th class="prawo">{O.kolumny.bilans}</th><th><span class="sr-only">{A.akcje}</span></th></tr></thead>
        <tbody>
          {o.map((x) => (
            <tr key={x.id}>
              <td><span class={x.aktywna ? 'zielona-kropka' : 'szara-kropka'} title={x.aktywna ? O.aktywny : O.zablokowany} /><b>{x.ksywka}</b></td>
              <td class="mute">{x.email}</td>
              <td>{x.rola === 'admin' ? <span class="znacznik">{T.konto.rola.admin}</span> : T.konto.rola.uzytkownik}</td>
              <td class="prawo num">{x.rola === 'admin' ? O.bezLimitu : `${x.limity.odswiez} / ${x.limity.zapis}`}</td>
              <td class="mute">{x.ostatnio ? ileTemu(x.ostatnio) : O.nigdy}</td>
              <td class="prawo num">{x.kupony}</td>
              <td class={`prawo num ${klasaBilansu(x.bilans)}`}>{jednostki(x.bilans)}</td>
              <td class="prawo"><button class="przycisk maly" onClick={demo} disabled={WERSJA_TESTOWA} title={WERSJA_TESTOWA ? T.test.zapisWylaczony : undefined}>{x.aktywna ? O.zablokuj : O.odblokuj}</button></td>
            </tr>
          ))}
        </tbody>
      </Tabela>
    )} />
  );
}

function Prosby() {
  const P = A.prosby;
  return (
    <Widok f={bramka.admin.prosby} klucz="prosby" pusty={P.pusta} render={(p) => (
      <Tabela>
        <thead><tr><th>{P.kolumny.adres}</th><th>{P.kolumny.kiedy}</th><th><span class="sr-only">{A.akcje}</span></th></tr></thead>
        <tbody>
          {p.map((x) => (
            <tr key={x.id}>
              <td>{x.email}</td>
              <td class="mute">{ileTemu(x.kiedy)}</td>
              <td class="prawo akcje-wiersza">
                <button class="przycisk zloty maly" onClick={demo} disabled={WERSJA_TESTOWA} title={WERSJA_TESTOWA ? T.test.zapisWylaczony : undefined}>{P.akceptuj}</button>
                <button class="przycisk maly" onClick={demo} disabled={WERSJA_TESTOWA} title={WERSJA_TESTOWA ? T.test.zapisWylaczony : undefined}>{P.odrzuc}</button>
              </td>
            </tr>
          ))}
        </tbody>
      </Tabela>
    )} />
  );
}

function Limity() {
  const L = A.limity;
  const { s, ponow } = useBramka(bramka.admin.ustawienia, 'ust');
  if (!s) return <SzkieletLista ile={3} h={52} />;
  if (s.b) return <Blad opis={s.b} onPonow={ponow} />;
  const u = s.d!;
  const wiersze: [string, string, string][] = [
    [L.odswiez, L.odswiezW(u.limitOdswiez), L.odswiezO],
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

function Reczne() {
  const R = A.reczne;
  return (
    <Widok f={bramka.admin.reczne} klucz="reczne" pusty={R.pusta} render={(r) => (
      <Tabela>
        <thead><tr><th>{R.kolumny.mecz}</th><th>{R.kolumny.zdarzenie}</th><th class="prawo">{R.kolumny.kupony}</th><th>{R.kolumny.powod}</th><th><span class="sr-only">{A.akcje}</span></th></tr></thead>
        <tbody>
          {r.map((x) => (
            <tr key={x.klucz}>
              <td><b>{x.mecz}</b></td><td>{x.zdarzenie}</td><td class="prawo num">{x.kupony}</td><td class="mute">{x.powod}</td>
              <td class="prawo akcje-wiersza">
                <button class="przycisk maly" onClick={demo} disabled={WERSJA_TESTOWA} title={WERSJA_TESTOWA ? T.test.zapisWylaczony : undefined}>{R.wygrany}</button>
                <button class="przycisk maly" onClick={demo} disabled={WERSJA_TESTOWA} title={WERSJA_TESTOWA ? T.test.zapisWylaczony : undefined}>{R.przegrany}</button>
                <button class="przycisk maly" onClick={demo} disabled={WERSJA_TESTOWA} title={WERSJA_TESTOWA ? T.test.zapisWylaczony : undefined}>{R.zwrot}</button>
              </td>
            </tr>
          ))}
        </tbody>
      </Tabela>
    )} />
  );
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
                <td class={`prawo num ${klasaBilansu(x.bilans)}`}>{jednostki(x.bilans)}</td>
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

const WIDOKI: Record<string, () => JSX.Element> = { osoby: Osoby, prosby: Prosby, limity: Limity, api: Api, reczne: Reczne, zlecenia: Zlecenia, ligi: Ligi, dziennik: Dziennik };

export function EkranAdmin({ zakladka }: { zakladka: string }) {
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
        <W />
      </div>
      {bramka.rodzaj === 'atrapa' && <p class="mute" style={{ fontSize: 12.5, marginTop: 14 }}>{A.demo}</p>}
    </>
  );
}
