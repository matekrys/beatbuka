import { useEffect, useState } from 'preact/hooks';
import { bramka } from '../bramka';
import { Ikona } from '../komponenty/Ikona';
import { Blad, Pusty, SzkieletLista } from '../komponenty/Stany';
import { ileTemu, jednostki, kiedy } from '../logika/format';
import { pokaz } from '../komunikat';
import { daneIndeksu, oknoLogowania, uzytkownik } from '../stan';

const ZAKLADKI = [
  { id: 'osoby', nazwa: 'Osoby' },
  { id: 'prosby', nazwa: 'Prośby' },
  { id: 'limity', nazwa: 'Limity i progi' },
  { id: 'api', nazwa: 'Zużycie API' },
  { id: 'reczne', nazwa: 'Do ręcznego' },
  { id: 'zlecenia', nazwa: 'Kupony apki' },
  { id: 'ligi', nazwa: 'Ligi' },
  { id: 'dziennik', nazwa: 'Dziennik' },
];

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

function Widok<T>({ f, klucz, render, pusty }: { f: () => Promise<T[]>; klucz: string; render: (d: T[]) => preact.JSX.Element; pusty: string }) {
  const { s, ponow } = useBramka(f, klucz);
  if (!s) return <SzkieletLista ile={4} h={52} />;
  if (s.b) return <Blad opis={s.b} onPonow={ponow} />;
  if (!s.d!.length) return <Pusty tytul={pusty} />;
  return render(s.d!);
}

const wkrotce = () => pokaz('Atrapa: ta akcja zadziała po podłączeniu bramki (Etap 6).');

function Osoby() {
  return (
    <Widok f={bramka.admin.osoby} klucz="osoby" pusty="Brak osób" render={(o) => (
      <div class="karta tabela-wrap">
        <table class="tabela-adm">
          <thead><tr><th>Ksywka</th><th>Logowanie</th><th>Rola</th><th class="prawo">Limity (odśw./zapis)</th><th>Ostatnio</th><th class="prawo">Kupony</th><th class="prawo">Bilans</th><th /></tr></thead>
          <tbody>
            {o.map((x) => (
              <tr key={x.id}>
                <td><span class={x.aktywna ? 'zielona-kropka' : 'szara-kropka'} title={x.aktywna ? 'aktywna' : 'zablokowana'} /><b>{x.ksywka}</b></td>
                <td class="mute">{x.email}</td>
                <td>{x.rola === 'admin' ? <span class="znacznik">admin</span> : 'użytkownik'}</td>
                <td class="prawo num">{x.rola === 'admin' ? 'bez limitu' : `${x.limity.odswiez} / ${x.limity.zapis}`}</td>
                <td class="mute">{x.ostatnio ? ileTemu(x.ostatnio) : 'nigdy'}</td>
                <td class="prawo num">{x.kupony}</td>
                <td class={`prawo num ${x.bilans > 0 ? 'plusowy' : x.bilans < 0 ? 'minusowy' : ''}`}>{jednostki(x.bilans)}</td>
                <td class="prawo"><button class="przycisk maly" onClick={wkrotce}>{x.aktywna ? 'Zablokuj' : 'Odblokuj'}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )} />
  );
}

function Prosby() {
  return (
    <Widok f={bramka.admin.prosby} klucz="prosby" pusty="Nikt nie prosi o dostęp" render={(p) => (
      <div class="karta tabela-wrap">
        <table class="tabela-adm">
          <thead><tr><th>Adres</th><th>Kiedy</th><th /></tr></thead>
          <tbody>
            {p.map((x) => (
              <tr key={x.id}>
                <td>{x.email}</td>
                <td class="mute">{ileTemu(x.kiedy)}</td>
                <td class="prawo" style={{ whiteSpace: 'nowrap' }}>
                  <button class="przycisk zloty maly" onClick={wkrotce}>Dodaj</button>{' '}
                  <button class="przycisk maly" onClick={wkrotce}>Odrzuć</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )} />
  );
}

function Limity() {
  const { s, ponow } = useBramka(bramka.admin.ustawienia, 'ust');
  if (!s) return <SzkieletLista ile={3} h={52} />;
  if (s.b) return <Blad opis={s.b} onPonow={ponow} />;
  const u = s.d!;
  const wiersze: [string, string, string][] = [
    ['Odświeżenia z przycisku', `${u.limitOdswiez} dziennie na osobę`, 'jeśli ktoś odświeżył w ostatnich 30 min, reszta dostaje dane bez limitu'],
    ['Zapis kuponu', `${u.limitZapis} dziennie na osobę`, 'chroni bazę przed zaśmieceniem'],
    ['„Warto”: dane starsze niż', `${u.progi.stareMin / 60} h`, 'podpowiedź przy przycisku Odśwież'],
    ['„Warto”: mecz bez składów w ciągu', `${u.progi.skladyMin} min`, 'składy pojawiają się ok. 60 min przed meczem'],
    ['„Nie warto”: dane młodsze niż', `${u.progi.swiezeMin} min`, 'wtedy przycisk wczytuje dane bez limitu'],
  ];
  return (
    <div class="karta">
      <table class="tabela-adm">
        <thead><tr><th>Ustawienie</th><th>Wartość</th><th>Po co</th><th /></tr></thead>
        <tbody>
          {wiersze.map(([n, w, p]) => (
            <tr key={n}><td><b>{n}</b></td><td class="num">{w}</td><td class="mute">{p}</td><td class="prawo"><button class="przycisk maly" onClick={wkrotce}>Zmień</button></td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Api() {
  return (
    <Widok f={bramka.admin.zuzycieApi} klucz="api" pusty="Brak danych o zużyciu" render={(z) => (
      <div class="karta tabela-wrap">
        <table class="tabela-adm">
          <thead><tr><th>Źródło</th><th>Dziś</th><th>Miesiąc</th></tr></thead>
          <tbody>
            {z.map((x) => {
              const pas = (v: number, l: number | null) => (
                <div class="zuzycie">
                  <span class="num" style={{ minWidth: 64 }}>{v}{l ? ` / ${l}` : ''}</span>
                  {l ? <span class="tor"><i class={v / l > 0.8 ? 'duzo' : ''} style={{ width: `${Math.min(100, (v / l) * 100)}%` }} /></span> : <span class="mute" style={{ fontSize: 13 }}>bez limitu</span>}
                </div>
              );
              return <tr key={x.zrodlo}><td><b>{x.zrodlo}</b></td><td>{pas(x.dzis, x.limitDzien)}</td><td>{pas(x.miesiac, x.limitMiesiac)}</td></tr>;
            })}
          </tbody>
        </table>
      </div>
    )} />
  );
}

function Reczne() {
  return (
    <Widok f={bramka.admin.reczne} klucz="reczne" pusty="Nic nie czeka na ręczne rozliczenie" render={(r) => (
      <div class="karta tabela-wrap">
        <table class="tabela-adm">
          <thead><tr><th>Mecz</th><th>Zdarzenie</th><th class="prawo">Kupony</th><th>Powód</th><th /></tr></thead>
          <tbody>
            {r.map((x) => (
              <tr key={x.klucz}>
                <td><b>{x.mecz}</b></td><td>{x.zdarzenie}</td><td class="prawo num">{x.kupony}</td><td class="mute">{x.powod}</td>
                <td class="prawo" style={{ whiteSpace: 'nowrap' }}>
                  <button class="przycisk maly" onClick={wkrotce} aria-label="Wygrane">W</button>{' '}
                  <button class="przycisk maly" onClick={wkrotce} aria-label="Przegrane">P</button>{' '}
                  <button class="przycisk maly" onClick={wkrotce} aria-label="Zwrot">Z</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )} />
  );
}

function Zlecenia() {
  return (
    <Widok f={bramka.admin.zlecenia} klucz="zlecenia" pusty="Brak zleceń kuponów apki" render={(z) => (
      <>
        <div class="karta tabela-wrap">
          <table class="tabela-adm">
            <thead><tr><th>Zlecenie</th><th>Przedział</th><th>Mecze</th><th>Kiedy</th><th class="prawo">Kupony</th><th class="prawo">Bilans</th></tr></thead>
            <tbody>
              {z.map((x) => (
                <tr key={x.id}>
                  <td><span class={x.aktywne ? 'zielona-kropka' : 'szara-kropka'} /><b>{x.nazwa}</b></td>
                  <td class="num">{x.przedzial}</td><td class="mute">{x.okno}</td><td class="mute">{x.kiedy}</td>
                  <td class="prawo num">{x.kupony}</td>
                  <td class={`prawo num ${x.bilans > 0 ? 'plusowy' : x.bilans < 0 ? 'minusowy' : ''}`}>{jednostki(x.bilans)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button class="przycisk" style={{ marginTop: 12 }} onClick={wkrotce}><Ikona n="kupony" /> Nowe zlecenie</button>
      </>
    )} />
  );
}

function Ligi() {
  const ind = daneIndeksu.value;
  if (!ind) return <SzkieletLista ile={4} h={44} />;
  const ligi = Object.entries(ind.ligi);
  return (
    <>
      <p class="mute" style={{ fontSize: 14, marginBottom: 12 }}>
        Lista lig żyje w pliku <code>config/ligi.toml</code> w repo. Dopisz albo usuń blok <code>[[liga]]</code> i wypchnij zmianę; następny przebieg ją weźmie.
      </p>
      <div class="karta tabela-wrap">
        <table class="tabela-adm">
          <thead><tr><th>Liga</th><th>Klucz</th><th class="prawo">Mecze w ofercie</th></tr></thead>
          <tbody>
            {ligi.map(([k, n]) => (
              <tr key={k}><td><b>{n}</b></td><td class="mute num">{k}</td><td class="prawo num">{ind.mecze.filter((m) => m.liga === k).length || <span class="mute">—</span>}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

const AKCJA = { logowanie: 'Logowanie', odswiezenie: 'Odświeżenie', zapis: 'Zapis kuponu', admin: 'Admin' } as const;
function Dziennik() {
  return (
    <Widok f={bramka.admin.dziennik} klucz="dziennik" pusty="Dziennik jest pusty" render={(d) => (
      <div class="karta tabela-wrap">
        <table class="tabela-adm">
          <thead><tr><th>Kiedy</th><th>Kto</th><th>Akcja</th><th>Szczegóły</th></tr></thead>
          <tbody>
            {d.map((x, i) => (
              <tr key={i}><td class="mute num">{kiedy(x.czas)}</td><td><b>{x.kto}</b></td><td>{AKCJA[x.akcja]}</td><td class="mute">{x.opis}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    )} />
  );
}

const WIDOKI: Record<string, () => preact.JSX.Element> = { osoby: Osoby, prosby: Prosby, limity: Limity, api: Api, reczne: Reczne, zlecenia: Zlecenia, ligi: Ligi, dziennik: Dziennik };

export function EkranAdmin({ zakladka }: { zakladka: string }) {
  const u = uzytkownik.value;
  const naglowek = (
    <div class="naglowek-ekranu">
      <div>
        <h1>Admin</h1>
        <p>Osoby i dostęp, limity, zużycie darmowych API, rozliczenia i kupony apki.</p>
      </div>
    </div>
  );
  if (!u) {
    return (
      <>
        {naglowek}
        <Pusty tytul="Panel tylko dla admina" opis="Zaloguj się kontem admina." ikona="admin">
          <button class="przycisk zloty" onClick={() => (oknoLogowania.value = true)}>Zaloguj się</button>
        </Pusty>
      </>
    );
  }
  if (u.rola !== 'admin') return <>{naglowek}<Pusty tytul="Brak dostępu" opis="To konto nie ma roli admina." ikona="admin" /></>;
  const W = WIDOKI[zakladka] ?? Osoby;
  return (
    <>
      {naglowek}
      <nav class="zakladki adm-zakladki" aria-label="Sekcje panelu admina">
        {ZAKLADKI.map((z) => (
          <a key={z.id} href={`#/admin/${z.id}`} aria-selected={(WIDOKI[zakladka] ? zakladka : 'osoby') === z.id} aria-current={zakladka === z.id ? 'page' : undefined}>{z.nazwa}</a>
        ))}
      </nav>
      <div style={{ marginTop: 18 }}>
        <W />
      </div>
      {bramka.rodzaj === 'atrapa' && <p class="mute" style={{ fontSize: 12.5, marginTop: 14 }}>Dane przykładowe z atrapy bramki. Akcje (blokada, limity, rozliczenia) zadziałają po wdrożeniu Etapu 6.</p>}
    </>
  );
}
