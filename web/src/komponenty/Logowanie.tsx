import { useEffect, useRef, useState } from 'preact/hooks';
import { bramka } from '../bramka';
import type { WynikLogowania } from '../bramka/typy';
import { pokaz } from '../komunikat';
import { oknoLogowania, odswiezStanBramki, uzytkownik } from '../stan';
import { T } from '../teksty';
import { Ikona, IkonaGoogle } from './Ikona';
import { Okno } from './Okno';

const K = T.konto;

export function Logowanie() {
  const [kod, setKod] = useState('');
  const [blad, setBlad] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [czeka, setCzeka] = useState<'google' | 'kod' | null>(null);

  const zamknij = () => {
    oknoLogowania.value = false;
    setBlad(null);
    setInfo(null);
  };
  async function wynik(w: WynikLogowania) {
    if (w.status === 'ok') {
      uzytkownik.value = w.uzytkownik;
      void odswiezStanBramki();
      zamknij();
      setKod('');
      pokaz(K.zalogowano(w.uzytkownik.ksywka));
    } else if (w.status === 'prosba') setInfo(w.komunikat);
    else setBlad(w.komunikat);
  }

  return (
    <Okno otwarte={oknoLogowania.value} tytul={K.tytul} onZamknij={zamknij}>
      <p class="mute" style={{ fontSize: 14.5 }}>{K.wstep}</p>
      {bramka.przyciskGoogle ? (
        <PrzyciskGoogle
          czeka={czeka === 'google'}
          onCredential={async (c) => {
            setBlad(null);
            setInfo(null);
            setCzeka('google');
            await wynik(await bramka.zalogujGoogle(c));
            setCzeka(null);
          }}
        />
      ) : (
        <button
          class="google"
          disabled={czeka != null}
          onClick={async () => {
            setBlad(null);
            setCzeka('google');
            await wynik(await bramka.zalogujGoogle());
            setCzeka(null);
          }}
        >
          <IkonaGoogle />
          {czeka === 'google' ? K.googleCzeka : K.google}
        </button>
      )}
      <div class="lub">{K.lub}</div>
      <form
        style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
        onSubmit={async (e) => {
          e.preventDefault();
          setBlad(null);
          setCzeka('kod');
          await wynik(await bramka.zalogujKodem(kod));
          setCzeka(null);
        }}
      >
        <div class="pole-tekst">
          <label for="kod">{K.kod}</label>
          <input
            id="kod"
            value={kod}
            onInput={(e) => setKod((e.target as HTMLInputElement).value)}
            placeholder={K.kodPrzyklad}
            autocomplete="one-time-code"
            autocapitalize="characters"
            spellcheck={false}
            aria-invalid={blad != null}
            aria-describedby={blad ? 'kod-blad' : undefined}
          />
        </div>
        {blad && (
          <p class="blad-tekst" id="kod-blad" role="alert">
            <Ikona n="uwaga" />
            {blad}
          </p>
        )}
        {info && <p class="komunikat">{info}</p>}
        <button class="przycisk bialy" type="submit" disabled={!kod.trim() || czeka != null}>
          <Ikona n="klucz" /> {czeka === 'kod' ? K.kodCzeka : K.kodWejdz}
        </button>
      </form>
      {bramka.rodzaj === 'atrapa' && <p class="mute" style={{ fontSize: 12.5 }}>{K.demoPodpowiedz}</p>}
    </Okno>
  );
}

/** Oficjalny przycisk Google Identity Services (prawdziwa bramka). Szerokość dopasowana do okna. */
function PrzyciskGoogle(p: { czeka: boolean; onCredential: (c: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const cb = useRef(p.onCredential);
  cb.current = p.onCredential;
  const [stan, setStan] = useState<'laduje' | 'gotowy' | string>('laduje');

  useEffect(() => {
    const el = ref.current;
    if (!el || !bramka.przyciskGoogle) return;
    let zywy = true;
    // Pomiar w następnej klatce: <dialog> otwiera się (showModal) dopiero po efektach dzieci.
    const klatka = requestAnimationFrame(() => {
      if (!zywy || !bramka.przyciskGoogle) return;
      bramka
        .przyciskGoogle(el, el.clientWidth, (c) => cb.current(c))
        .then(() => zywy && setStan('gotowy'))
        .catch((e: Error) => zywy && setStan(e.message || K.googleBlad));
    });
    return () => {
      zywy = false;
      cancelAnimationFrame(klatka);
    };
  }, []);

  const blad = stan !== 'laduje' && stan !== 'gotowy' ? stan : null;
  return (
    <div class="google-gis" aria-busy={stan === 'laduje' || p.czeka}>
      <div ref={ref} class="google-gis-przycisk" data-testid="przycisk-google" hidden={blad != null} />
      {stan === 'laduje' && <p class="mute google-gis-info">{K.googleLaduje}</p>}
      {p.czeka && <p class="mute google-gis-info">{K.googleCzeka}</p>}
      {blad && (
        <p class="blad-tekst" role="alert">
          <Ikona n="uwaga" />
          {blad}
        </p>
      )}
    </div>
  );
}
