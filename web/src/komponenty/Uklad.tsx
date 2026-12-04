import { GALAZ_TESTOWA, ISTNIEJE_TEST, WERSJA_TESTOWA } from '../bramka/testowa';
import { nowaWersja } from '../wersja';
import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { bramka } from '../bramka';
import { komunikat, pokaz } from '../komunikat';
import { oknoLogowania, odswiezStanBramki, trasa, uzytkownik } from '../stan';
import { signal } from '@preact/signals';
import { Ikona, Logo } from './Ikona';
import { Logowanie } from './Logowanie';
import { Okno } from './Okno';
import { T } from '../teksty';

const N = T.nawigacja;
const K = T.konto;

type Pozycja = { id: string; href: string; nazwa: string; ikona: string };

function aktywny(id: string): boolean {
  const e = trasa.value.ekran;
  return e === id || (id === 'typy' && e === 'mecz');
}

async function wyloguj() {
  await bramka.wyloguj();
  uzytkownik.value = null;
  void odswiezStanBramki();
  pokaz(K.wylogowano);
}

/** Okno „Konto”: zmiana własnej ksywki. */
const oknoKonta = signal(false);

function OknoKonta() {
  const u = uzytkownik.value;
  const [ksywka, setKsywka] = useState('');
  const [blad, setBlad] = useState<string | null>(null);
  const [czeka, setCzeka] = useState(false);
  useEffect(() => {
    if (oknoKonta.value) {
      setKsywka(u?.ksywka ?? '');
      setBlad(null);
    }
  }, [oknoKonta.value]);
  if (!u) return null;
  const poprawna = ksywka.trim().length >= 1 && ksywka.trim().length <= 40;
  async function zapisz(e: Event) {
    e.preventDefault();
    if (!poprawna) {
      setBlad(K.ksywkaBlad);
      return;
    }
    setCzeka(true);
    setBlad(null);
    try {
      uzytkownik.value = await bramka.zmienKsywke(ksywka.trim());
      oknoKonta.value = false;
      pokaz(K.ksywkaZapisana(ksywka.trim()));
    } catch (er) {
      setBlad((er as Error).message);
    } finally {
      setCzeka(false);
    }
  }
  return (
    <Okno
      otwarte={oknoKonta.value}
      tytul={K.tytulKonta}
      onZamknij={() => (oknoKonta.value = false)}
      stopka={
        <>
          <button class="przycisk duch" onClick={() => (oknoKonta.value = false)}>{T.kupony.zapis.anuluj}</button>
          <button class="przycisk zloty" type="submit" form="form-konta" disabled={czeka || WERSJA_TESTOWA || ksywka.trim() === u.ksywka} title={WERSJA_TESTOWA ? T.test.zapisWylaczony : undefined}>
            {czeka ? K.ksywkaZapisywanie : K.ksywkaZapisz}
          </button>
        </>
      }
    >
      <form id="form-konta" class="pole-tekst" onSubmit={zapisz}>
        <label for="ksywka">{K.ksywka}</label>
        <input id="ksywka" class="tekst-zwykly" value={ksywka} maxLength={40} autocomplete="nickname" spellcheck={false} aria-invalid={blad != null} aria-describedby="ksywka-opis"
          onInput={(e) => setKsywka((e.target as HTMLInputElement).value)} />
        <small id="ksywka-opis" class="mute">{K.ksywkaOpis}</small>
      </form>
      {blad && <p class="blad-tekst" role="alert"><Ikona n="uwaga" />{blad}</p>}
      <p class="mute" style={{ fontSize: 12.5 }}>
        {K.usunKonto} <a href={`${BAZA}prywatnosc.html`} target="_blank" rel="noopener">{K.prywatnosc}</a>
      </p>
    </Okno>
  );
}

function KartaUzytkownika() {
  const u = uzytkownik.value;
  if (!u) {
    return (
      <button class="przycisk" onClick={() => (oknoLogowania.value = true)}>
        <Ikona n="osoba" /> {K.zaloguj}
      </button>
    );
  }
  return (
    <div class="uzytk">
      <button class="uzytk-konto" onClick={() => (oknoKonta.value = true)} aria-label={K.otworzKonto(u.ksywka)} title={K.otworzKonto(u.ksywka)}>
        <span class="awatar" aria-hidden="true">{u.ksywka.charAt(0)}</span>
        <span class="kto">
          <b>{u.ksywka}</b>
          <span>{u.rola === 'admin' ? K.rola.admin : K.metoda[u.metoda]}</span>
        </span>
      </button>
      <button class="przycisk duch maly" onClick={wyloguj} aria-label={K.wyloguj} title={K.wyloguj}>
        <Ikona n="wyloguj" />
      </button>
    </div>
  );
}

const BAZA = import.meta.env.BASE_URL as string;
/** Adres wersji głównej z wersji testowej (/beatbuka/test/ → /beatbuka/) i odwrotnie. */
const ADRES_GLOWNEJ = BAZA.replace(/test\/$/, '');

function PasekTestowy() {
  return (
    <div class="pasek-testowy" role="note">
      <b>{T.test.pasek}</b>
      {GALAZ_TESTOWA && <span class="num">{T.test.galaz(GALAZ_TESTOWA)}</span>}
      <span class="mute-t">{import.meta.env.VITE_DANE_TESTOWE === '1' ? T.test.daneTestowe : T.test.daneGlowne}</span>
      <a href={`${ADRES_GLOWNEJ}${location.hash}`}>{T.test.wersjaGlowna}</a>
    </div>
  );
}

/** Link do wersji testowej na wersji głównej, tylko gdy taka wersja istnieje. */
export function LinkDoTestu() {
  if (WERSJA_TESTOWA || !ISTNIEJE_TEST) return null;
  return (
    <a class="link-test" href={`${BAZA}test/${location.hash}`}>
      {T.test.linkDoTestu(ISTNIEJE_TEST)}
    </a>
  );
}

export function Uklad({ children }: { children: ComponentChildren }) {
  const [wiecej, setWiecej] = useState(false);
  const u = uzytkownik.value;
  const pozycje: Pozycja[] = [
    { id: 'typy', href: '#/', nazwa: N.typy, ikona: 'typy' },
    { id: 'kupony', href: '#/kupony', nazwa: N.kupony, ikona: 'kupony' },
    { id: 'historia', href: '#/historia', nazwa: N.historia, ikona: 'historia' },
  ];
  const admin = u?.rola === 'admin';

  return (
    <div class={`app${WERSJA_TESTOWA ? ' z-testem' : ''}`}>
      {WERSJA_TESTOWA && <PasekTestowy />}
      {nowaWersja.value && (
        <div class="nowa-wersja" role="status">
          <span>{T.aplikacja.nowaWersja}</span>
          <button class="przycisk" onClick={() => location.reload()}>{T.aplikacja.odswiezStrone}</button>
        </div>
      )}
      <a class="skip" href="#tresc">{T.aplikacja.przejdzDoTresci}</a>
      <aside class="sidebar">
        <Logo />
        <nav class="menu" aria-label={T.aplikacja.menuGlowne}>
          {pozycje.map((p) => (
            <a key={p.id} href={p.href} aria-current={aktywny(p.id) ? 'page' : undefined}>
              <Ikona n={p.ikona} />
              {p.nazwa}
            </a>
          ))}
          {admin && (
            <>
              <div class="etykieta">{N.zarzadzanie}</div>
              <a href="#/admin" aria-current={aktywny('admin') ? 'page' : undefined}>
                <Ikona n="admin" />
                {N.admin}
              </a>
            </>
          )}
        </nav>
        <div class="stopka">
          <LinkDoTestu />
          {bramka.rodzaj === 'atrapa' && (
            <span class="znacznik atrapa-znak" title={T.aplikacja.demoOpis}>
              <Ikona n="sygnal" /> {T.aplikacja.demo}
            </span>
          )}
          <KartaUzytkownika />
        </div>
      </aside>

      <div class="glowna">
        <header class="gora">
          <Logo />
          {u ? (
            <button class="przycisk duch maly" onClick={() => setWiecej(true)} aria-label={K.konto(u.ksywka)}>
              <span class="awatar" aria-hidden="true">{u.ksywka.charAt(0)}</span>
            </button>
          ) : (
            <button class="przycisk maly" onClick={() => (oknoLogowania.value = true)}>
              {K.zalogujKrotko}
            </button>
          )}
        </header>
        <main id="tresc" class="tresc" tabIndex={-1}>
          {children}
        </main>
      </div>

      <nav class="dol" aria-label={T.aplikacja.menuGlowne}>
        {pozycje.map((p) => (
          <a key={p.id} href={p.href} aria-current={aktywny(p.id) ? 'page' : undefined}>
            <Ikona n={p.ikona} />
            {p.nazwa}
          </a>
        ))}
        <button onClick={() => setWiecej(true)} aria-haspopup="dialog" aria-current={aktywny('admin') ? 'page' : undefined}>
          <Ikona n="menu" />
          {N.wiecej}
        </button>
      </nav>

      <Okno otwarte={wiecej} tytul={N.wiecej} onZamknij={() => setWiecej(false)}>
        <div class="menu-wiecej">
          {u ? (
            <button class="uzytk uzytk-konto" onClick={() => { setWiecej(false); oknoKonta.value = true; }} aria-label={K.otworzKonto(u.ksywka)}>
              <span class="awatar" aria-hidden="true">{u.ksywka.charAt(0)}</span>
              <span class="kto">
                <b>{u.ksywka}</b>
                <span>{u.rola === 'admin' ? K.rola.admin : K.metoda[u.metoda]}</span>
              </span>
            </button>
          ) : (
            <button onClick={() => { setWiecej(false); oknoLogowania.value = true; }}>
              <Ikona n="osoba" /> {K.zaloguj}
            </button>
          )}
          {admin && (
            <a href="#/admin" onClick={() => setWiecej(false)}>
              <Ikona n="admin" /> {N.admin}
            </a>
          )}
          {ISTNIEJE_TEST && !WERSJA_TESTOWA && <LinkDoTestu />}
          <a href="https://github.com/matekrys/beatbuka#readme" target="_blank" rel="noopener">
            <Ikona n="ksiazka" /> {T.aplikacja.instrukcja}
          </a>
          {u && (
            <button onClick={() => { setWiecej(false); void wyloguj(); }}>
              <Ikona n="wyloguj" /> {K.wyloguj}
            </button>
          )}
        </div>
        {bramka.rodzaj === 'atrapa' && (
          <p class="mute" style={{ fontSize: 12.5 }}>{T.aplikacja.demoOpis}</p>
        )}
      </Okno>

      <Logowanie />
      <OknoKonta />
      <div class="sr-only" role="status" aria-live="polite">{komunikat.value ?? ''}</div>
      {komunikat.value && (
        <div class="toast" aria-hidden="true">
          {komunikat.value}
        </div>
      )}
    </div>
  );
}
