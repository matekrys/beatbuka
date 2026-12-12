import { GALAZ_TESTOWA, ISTNIEJE_TEST, WERSJA_TESTOWA } from '../bramka/testowa';
import { nowaWersja } from '../wersja';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { bramka } from '../bramka';
import { komunikat, pokaz } from '../komunikat';
import { kupon, motyw, oknoLogowania, odswiezStanBramki, trasa, usunWygasle, uzytkownik } from '../stan';
import { signal } from '@preact/signals';
import { Ikona, Logo } from './Ikona';
import { KuponWirtualny, usePodsumowanie } from './Kupon';
import { PanelSzukaj, PrzyciskSzukaj, szukajOtwarte } from './Szukaj';
import { Stopka } from './Wspolne';
import { kurs } from '../logika/format';
import { Logowanie } from './Logowanie';
import { Okno } from './Okno';
import { T } from '../teksty';

const N = T.nawigacja;
const K = T.konto;

type Pozycja = { id: string; href: string; nazwa: string; ikona: string };

/** Sekcja aktywna w nawigacji: ekran meczu należy do „Mecze”, Historia i Administracja na telefonie do „Konto”. */
function aktywny(id: string, telefon = false): boolean {
  const e = trasa.value.ekran;
  if (id === 'mecze') return e === 'mecze' || e === 'mecz';
  if (telefon && id === 'konto') return e === 'historia' || e === 'admin';
  return e === id;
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
      <p class="mute" style={{ fontSize: 'var(--text-small)' }}>
        {K.usunKonto} <a href={`${BAZA}prywatnosc.html`} target="_blank" rel="noopener">{K.prywatnosc}</a>
      </p>
    </Okno>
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

/** Przełącznik motywu: ikona w pasku (web) albo przełącznik w menu konta. */
function PrzyciskMotywu() {
  const jasny = motyw.value === 'jasny';
  const opis = jasny ? T.motyw.naCiemny : T.motyw.naJasny;
  return (
    <button type="button" class="bb-iconbtn" aria-label={opis} title={opis} onClick={() => (motyw.value = jasny ? 'ciemny' : 'jasny')}>
      <Ikona n={jasny ? 'ksiezyc' : 'slonce'} klasa="bb-ico" />
    </button>
  );
}

function WyborMotywu() {
  return (
    <div class="menu-konta__motyw" role="group" aria-label={T.motyw.etykieta}>
      <span>{T.motyw.etykieta}</span>
      <div class="segment">
        {(['ciemny', 'jasny'] as const).map((m) => (
          <button key={m} type="button" aria-pressed={motyw.value === m} onClick={() => (motyw.value = m)}>
            <Ikona n={m === 'ciemny' ? 'ksiezyc' : 'slonce'} />
            {T.motyw[m]}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Treść menu konta: ta sama na komputerze (rozwijane pod awatarem) i na telefonie (okno z zakładki „Konto”). */
function MenuKonta({ zamknij, telefon }: { zamknij: () => void; telefon: boolean }) {
  const u = uzytkownik.value;
  const admin = u?.rola === 'admin';
  return (
    <div class="menu-konta">
      {u ? (
        <button type="button" class="menu-konta__osoba" onClick={() => { zamknij(); oknoKonta.value = true; }} aria-label={K.otworzKonto(u.ksywka)}>
          <span class="bb-avatar" aria-hidden="true">{u.ksywka.charAt(0)}</span>
          <span class="kto">
            <b>{u.ksywka}</b>
            <span>{u.rola === 'admin' ? K.rola.admin : K.metoda[u.metoda]}</span>
          </span>
          <Ikona n="dalej" klasa="bb-ico" />
        </button>
      ) : (
        <button type="button" class="bb-btn bb-btn--secondary bb-btn--block" onClick={() => { zamknij(); oknoLogowania.value = true; }}>
          <Ikona n="konto" klasa="bb-ico" /> {K.zaloguj}
        </button>
      )}
      {telefon && (
        <a href="#/historia" class="menu-konta__poz" aria-current={trasa.value.ekran === 'historia' ? 'page' : undefined} onClick={zamknij}>
          <Ikona n="historia" klasa="bb-ico" /> {N.historia}
        </a>
      )}
      {admin && (
        <a href="#/admin" class="menu-konta__poz" aria-current={trasa.value.ekran === 'admin' ? 'page' : undefined} onClick={zamknij}>
          <Ikona n="admin" klasa="bb-ico" /> {N.admin}
        </a>
      )}
      <WyborMotywu />
      <a href="https://github.com/matekrys/beatbuka#readme" target="_blank" rel="noopener" class="menu-konta__poz">
        <Ikona n="ksiazka" klasa="bb-ico" /> {T.aplikacja.instrukcja}
      </a>
      {ISTNIEJE_TEST && !WERSJA_TESTOWA && <LinkDoTestu />}
      {u && (
        <button type="button" class="menu-konta__poz" onClick={() => { zamknij(); void wyloguj(); }}>
          <Ikona n="wyloguj" klasa="bb-ico" /> {K.wyloguj}
        </button>
      )}
      {bramka.rodzaj === 'atrapa' && <p class="bb-help">{T.aplikacja.demoOpis}</p>}
    </div>
  );
}

/** Konto w pasku górnym (web): „Zaloguj” albo awatar z rozwijanym menu. */
function KontoWPasku() {
  const [otwarte, setOtwarte] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const u = uzytkownik.value;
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
  return (
    <div class="konto-pasek" ref={ref}>
      {u ? (
        <button type="button" class="konto-pasek__btn" aria-haspopup="true" aria-expanded={otwarte} aria-label={K.konto(u.ksywka)} onClick={() => setOtwarte(!otwarte)}>
          <span class="bb-avatar" aria-hidden="true">{u.ksywka.charAt(0)}</span>
          <span class="konto-pasek__ksywka">{u.ksywka}</span>
          <Ikona n="dol" klasa="bb-ico" />
        </button>
      ) : (
        <>
          <button type="button" class="bb-btn bb-btn--secondary bb-btn--sm" onClick={() => (oknoLogowania.value = true)}>{K.zalogujKrotko}</button>
          <button type="button" class="bb-iconbtn" aria-haspopup="true" aria-expanded={otwarte} aria-label={N.wiecej} title={N.wiecej} onClick={() => setOtwarte(!otwarte)}>
            <Ikona n="menu" klasa="bb-ico" />
          </button>
        </>
      )}
      {otwarte && (
        <div class="konto-pasek__menu bb-card">
          <MenuKonta zamknij={() => setOtwarte(false)} telefon={false} />
        </div>
      )}
    </div>
  );
}

/** Pasek kuponu nad tabbarem (telefon) albo w rogu (gdy ekran nie ma kolumny kuponu): „Kupon (N) · @ kurs”, otwiera kupon. */
function PasekKuponu({ onOtworz }: { onOtworz: () => void }) {
  const n = kupon.value.pozycje.length;
  const s = usePodsumowanie();
  if (!n) return null;
  const k = `${s.orientacyjny ? '≈' : ''}${kurs(s.kurs)}`;
  return (
    <button type="button" class="pasek-kuponu" onClick={onOtworz} aria-haspopup="dialog" aria-label={`${T.kupon.otworz}: ${T.kupon.pasek(n)}, ${T.kupon.lacznyKurs} ${k}`}>
      <span class="bb-count">{n}</span>
      <span><b>{T.kupon.tytul} ({n})</b></span>
      <span class="bb-total">@ {k}</span>
      <Ikona n="strzalkaGora" klasa="bb-ico" />
    </button>
  );
}

/** Ekrany z kolumną kuponu po prawej: Mecze od 1024 px (własny układ), Pokrycia i Mecz od 1280 px (szerokie tabele). */
const KOLUMNA_KUPONU: Record<string, string> = { mecze: 'kol-kupon-1024', typy: 'kol-kupon-1280', mecz: 'kol-kupon-1280' };

export function Uklad({ children }: { children: ComponentChildren }) {
  const [konto, setKonto] = useState(false);
  const [kuponOtwarty, setKupon] = useState(false);
  const e = trasa.value.ekran;
  const sekcje: Pozycja[] = [
    { id: 'mecze', href: '#/', nazwa: N.mecze, ikona: 'mecze' },
    { id: 'typy', href: '#/pokrycia', nazwa: N.typy, ikona: 'pokrycia' },
    { id: 'kupony', href: '#/kupony', nazwa: N.kupony, ikona: 'kupon' },
    { id: 'historia', href: '#/historia', nazwa: N.historia, ikona: 'historia' },
  ];
  const ileKursow = kupon.value.pozycje.length;
  const kolumna = KOLUMNA_KUPONU[e] ?? '';
  // mecze, które się zaczęły, wypadają z kuponu
  useEffect(() => {
    usunWygasle();
    const t = setInterval(() => usunWygasle(), 60_000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    szukajOtwarte.value = false;
    setKonto(false);
    setKupon(false);
  }, [e, e === 'mecz' ? trasa.value.id : '']);

  return (
    <div class={`app${WERSJA_TESTOWA ? ' z-testem' : ''}${ileKursow ? ' z-kuponem' : ''}${kolumna ? ` ${kolumna}` : ''}`}>
      {WERSJA_TESTOWA && <PasekTestowy />}
      {nowaWersja.value && (
        <div class="nowa-wersja" role="status">
          <span>{T.aplikacja.nowaWersja}</span>
          <button class="przycisk" onClick={() => location.reload()}>{T.aplikacja.odswiezStrone}</button>
        </div>
      )}
      <a class="skip" href="#tresc">{T.aplikacja.przejdzDoTresci}</a>

      <header class="bb-topbar gora-strony">
        <Logo klasa="tylko-web" />
        <Logo znak klasa="tylko-tel" />
        <nav class="gora-strony__nav" aria-label={T.aplikacja.menuGlowne}>
          {sekcje.map((p) => (
            <a key={p.id} href={p.href} aria-current={aktywny(p.id) ? 'page' : undefined}>{p.nazwa}</a>
          ))}
        </nav>
        <div class="bb-topbar__end">
          <PrzyciskSzukaj />
          <span class="tylko-web"><PrzyciskMotywu /></span>
          <span class="tylko-web"><KontoWPasku /></span>
        </div>
        <PanelSzukaj />
      </header>

      <main id="tresc" class="tresc" tabIndex={-1}>
        {kolumna === 'kol-kupon-1280' ? (
          <div class="z-kuponem-uklad">
            <div class="z-kuponem-uklad__tresc">{children}</div>
            <div class="z-kuponem-uklad__kupon"><KuponWirtualny /></div>
          </div>
        ) : (
          children
        )}
      </main>
      <Stopka />

      <PasekKuponu onOtworz={() => setKupon(true)} />
      <nav class="bb-tabbar dol-strony" aria-label={T.aplikacja.menuGlowne}>
        <a href="#/" aria-current={aktywny('mecze') ? 'page' : undefined}><Ikona n="mecze" klasa="bb-ico" />{N.mecze}</a>
        <a href="#/pokrycia" aria-current={aktywny('typy') ? 'page' : undefined}><Ikona n="pokrycia" klasa="bb-ico" />{N.typy}</a>
        {/* Kupon: z pozycjami otwiera kupon (bottom sheet), pusty prowadzi do gotowych kuponów */}
        <a
          href="#/kupony"
          aria-current={aktywny('kupony') ? 'page' : undefined}
          aria-haspopup={ileKursow > 0 ? 'dialog' : undefined}
          onClick={(ev) => {
            if (!ileKursow) return;
            ev.preventDefault();
            setKupon(true);
          }}
        >
          <Ikona n="kupon" klasa="bb-ico" />
          {ileKursow > 0 && <span class="dot" aria-hidden="true">{ileKursow}</span>}
          {N.kupon}
          {ileKursow > 0 && <span class="sr-only"> ({T.kupon.pasek(ileKursow)})</span>}
        </a>
        <button type="button" onClick={() => setKonto(true)} aria-haspopup="dialog" aria-current={aktywny('konto', true) ? 'page' : undefined}>
          <Ikona n="konto" klasa="bb-ico" />{N.konto}
        </button>
      </nav>

      <Okno otwarte={konto} tytul={N.konto} onZamknij={() => setKonto(false)}>
        <MenuKonta zamknij={() => setKonto(false)} telefon />
      </Okno>
      <Okno otwarte={kuponOtwarty} tytul={T.kupon.tytul} klasa="arkusz" onZamknij={() => setKupon(false)}>
        <KuponWirtualny klasa="w-oknie" />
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
