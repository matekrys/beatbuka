import { useEffect, useRef, useState } from 'preact/hooks';
import { bramka } from '../bramka';
import type { WynikLogowania } from '../bramka/typy';
import { pokaz } from '../komunikat';
import { oknoLogowania, odswiezStanBramki, uzytkownik } from '../stan';
import { T } from '../teksty';
import { Ikona, IkonaGoogle } from './Ikona';
import { Okno } from './Okno';

const K = T.konto;
const BAZA = import.meta.env.BASE_URL as string;

/**
 * Okno logowania: wyłącznie konto Google (decyzja autora z 2026-12-04). Konta są otwarte: pierwsze logowanie zakłada
 * konto gracza. Logowanie kodem zostaje w bramce jako zapas administratora (PowerShell, gateway/README.md).
 */
export function Logowanie() {
  const [blad, setBlad] = useState<string | null>(null);
  const [czeka, setCzeka] = useState(false);

  const zamknij = () => {
    oknoLogowania.value = false;
    setBlad(null);
  };
  async function wynik(w: WynikLogowania) {
    if (w.status === 'ok') {
      uzytkownik.value = w.uzytkownik;
      void odswiezStanBramki();
      zamknij();
      pokaz(K.zalogowano(w.uzytkownik.ksywka));
    } else setBlad(w.komunikat);
  }
  async function zaloguj(credential?: string) {
    setBlad(null);
    setCzeka(true);
    await wynik(await bramka.zalogujGoogle(credential));
    setCzeka(false);
  }

  return (
    <Okno otwarte={oknoLogowania.value} tytul={K.tytul} onZamknij={zamknij}>
      <p class="mute" style={{ fontSize: 'var(--text-label)' }}>{K.wstep}</p>
      {bramka.przyciskGoogle ? (
        <PrzyciskGoogle czeka={czeka} onCredential={(c) => void zaloguj(c)} />
      ) : (
        <button class="google" disabled={czeka} onClick={() => void zaloguj()}>
          <IkonaGoogle />
          {czeka ? K.googleCzeka : K.google}
        </button>
      )}
      {blad && (
        <p class="blad-tekst" role="alert">
          <Ikona n="uwaga" />
          {blad}
        </p>
      )}
      <p class="mute logowanie-stopka">
        <a href={`${BAZA}prywatnosc.html`} target="_blank" rel="noopener">{K.prywatnosc}</a>
      </p>
      {bramka.rodzaj === 'atrapa' && <p class="mute" style={{ fontSize: 'var(--text-small)' }}>{K.demoPodpowiedz}</p>}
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
