import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { bramka } from '../bramka';
import { komunikat, pokaz } from '../komunikat';
import { oknoLogowania, odswiezStanBramki, trasa, uzytkownik } from '../stan';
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
      <span class="awatar" aria-hidden="true">{u.ksywka.charAt(0)}</span>
      <span class="kto">
        <b>{u.ksywka}</b>
        <span>{u.rola === 'admin' ? K.rola.admin : K.metoda[u.metoda]}</span>
      </span>
      <button class="przycisk duch maly" onClick={wyloguj} aria-label={K.wyloguj} title={K.wyloguj}>
        <Ikona n="wyloguj" />
      </button>
    </div>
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
    <div class="app">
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
            <div class="uzytk">
              <span class="awatar" aria-hidden="true">{u.ksywka.charAt(0)}</span>
              <span class="kto">
                <b>{u.ksywka}</b>
                <span>{u.rola === 'admin' ? K.rola.admin : K.metoda[u.metoda]}</span>
              </span>
            </div>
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
      <div class="sr-only" role="status" aria-live="polite">{komunikat.value ?? ''}</div>
      {komunikat.value && (
        <div class="toast" aria-hidden="true">
          {komunikat.value}
        </div>
      )}
    </div>
  );
}
