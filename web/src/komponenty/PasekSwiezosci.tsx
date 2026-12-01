import { useEffect, useState } from 'preact/hooks';
import { bramka } from '../bramka';
import { pokaz } from '../komunikat';
import { czyWarto, PROGI_DOMYSLNE, type Podpowiedz } from '../logika/czyWarto';
import { godzina, ileTemu, kiedy } from '../logika/format';
import {
  daneIndeksu, oknoLogowania, odswiezSesje, odswiezStanBramki, stanBramki, uzytkownik, zaladujIndeks,
} from '../stan';
import { Ikona } from './Ikona';
import { Okno } from './Okno';

const SLOWO: Record<Podpowiedz['werdykt'], string> = { warto: 'Warto', mozna: 'Można', nie_warto: 'Nie warto' };

function useMinuta() {
  const [, set] = useState(0);
  useEffect(() => {
    const t = setInterval(() => set((x) => x + 1), 30_000);
    return () => clearInterval(t);
  }, []);
}

/** Podpowiedź z bramki, a gdy milczy, policzona lokalnie z danych strony. */
function podpowiedz(): { ostatnie: string; kto: string | null; w_toku: boolean; p: Podpowiedz } | null {
  const ind = daneIndeksu.value;
  if (!ind) return null;
  const sb = stanBramki.value;
  if (sb) return { ostatnie: sb.ostatnie?.czas_utc ?? sb.dane_utc, kto: sb.ostatnie?.kto ?? null, w_toku: sb.w_toku, p: sb.podpowiedz };
  const teraz = new Date();
  const mecze = ind.mecze
    .filter((m) => Date.parse(m.start_utc) > teraz.getTime() && Date.parse(m.start_utc) - teraz.getTime() < 86_400_000)
    .map((m) => ({ nazwa: `${m.gospodarz} – ${m.gosc}`, start_utc: m.start_utc, sklady: false }));
  return {
    ostatnie: ind.dane_utc,
    kto: null,
    w_toku: false,
    p: czyWarto({ teraz, ostatnie: ind.dane_utc, migawkaDzien: ind.migawka_dzien, mecze, progi: PROGI_DOMYSLNE }),
  };
}

export function PasekSwiezosci() {
  useMinuta();
  const [otwarte, setOtwarte] = useState(false);
  const [czeka, setCzeka] = useState(false);
  const ind = daneIndeksu.value;
  const u = uzytkownik.value;
  const s = podpowiedz();

  if (!ind || !s) {
    return (
      <div class="swiezosc" aria-busy="true">
        <span class="kropka" />
        <div class="opis">
          <strong>Wczytuję dane…</strong>
          <span>oferta, kursy i historia</span>
        </div>
      </div>
    );
  }

  const wiekMin = (Date.now() - Date.parse(s.ostatnie)) / 60_000;
  const lim = u?.limity.odswiez;
  const zostalo = lim && lim.limit != null ? Math.max(0, lim.limit - lim.uzyte) : null;

  async function wczytajNajnowsze(cicho = false) {
    try {
      await zaladujIndeks(true);
      if (!cicho) pokaz('Wczytano najnowsze dane.');
    } catch (e) {
      pokaz((e as Error).message);
    }
  }

  async function odswiez() {
    setCzeka(true);
    try {
      const w = await bramka.odswiez();
      await Promise.all([wczytajNajnowsze(true), odswiezSesje(), odswiezStanBramki()]);
      pokaz(w.komunikat, 6000);
      setOtwarte(false);
    } catch (e) {
      pokaz((e as Error).message);
    } finally {
      setCzeka(false);
    }
  }

  const p = s.p;
  return (
    <>
      <section class="swiezosc" aria-label="Świeżość danych">
        <span class={`kropka${s.w_toku ? ' w-toku' : wiekMin < 30 ? ' swieze' : ''}`} aria-hidden="true" />
        <div class="opis">
          <strong class="num">
            {s.w_toku ? 'Trwa pobieranie danych…' : `Dane z ${kiedy(s.ostatnie)}`}
          </strong>
          <span>
            {ileTemu(s.ostatnie)}
            {s.kto ? ` · odświeżył ${s.kto}` : ' · przebieg automatyczny'}
            {ind.migawka_dzien ? ` · Pinnacle z ${ind.migawka_dzien.slice(8, 10)}.${ind.migawka_dzien.slice(5, 7)}` : ''}
          </span>
        </div>
        <div class="akcje">
          <button class="przycisk zloty" onClick={() => setOtwarte(true)} aria-haspopup="dialog" title={zostalo != null ? `Zostało ${zostalo} z ${lim!.limit} odświeżeń na dziś` : undefined}>
            <Ikona n="odswiez" />
            <span class="etykieta-odsw">Odśwież</span>
            {zostalo != null && <span class="licznik">{zostalo}/{lim!.limit}</span>}
          </button>
        </div>
      </section>

      <Okno
        otwarte={otwarte}
        tytul="Czy warto odświeżyć?"
        onZamknij={() => setOtwarte(false)}
        stopka={
          !u ? (
            <>
              <button class="przycisk zloty" onClick={() => { setOtwarte(false); oknoLogowania.value = true; }}>
                <Ikona n="osoba" /> Zaloguj się
              </button>
              <button class="przycisk" onClick={() => { setOtwarte(false); void wczytajNajnowsze(); }}>
                Wczytaj najnowsze
              </button>
            </>
          ) : p.werdykt === 'nie_warto' || !p.zuzyjeLimit ? (
            <button class="przycisk bialy" disabled={czeka} onClick={odswiez}>
              <Ikona n="odswiez" /> {czeka ? 'Wczytuję…' : 'Wczytaj najnowsze (bez limitu)'}
            </button>
          ) : (
            <>
              <button class="przycisk zloty" disabled={czeka || zostalo === 0} onClick={odswiez}>
                <Ikona n="odswiez" />
                {czeka ? 'Uruchamiam…' : zostalo != null ? `Odśwież (zużyje 1 z ${zostalo})` : 'Odśwież'}
              </button>
              <button class="przycisk" disabled={czeka} onClick={() => { setOtwarte(false); void wczytajNajnowsze(); }}>
                Tylko wczytaj najnowsze
              </button>
            </>
          )
        }
      >
        <div class={`werdykt ${p.werdykt}`}>
          <div>
            <div class="slowo">{SLOWO[p.werdykt]}</div>
            <small class="num">
              ostatnie odświeżenie {godzina(s.ostatnie)}, {ileTemu(s.ostatnie)}
              {s.kto ? ` (${s.kto})` : ''}
            </small>
          </div>
        </div>
        <ul class="powody">
          {p.powody.map((x) => (
            <li key={x}>{x.charAt(0).toUpperCase() + x.slice(1)}.</li>
          ))}
          {p.kiedy && (
            <li>
              <span>
                Najbliższy dobry moment: <b class="num">po {p.kiedy.godzina}</b> ({p.kiedy.powod}).
              </span>
            </li>
          )}
        </ul>
        {u && lim && (
          <div class="limit-info">
            <span>Odświeżenia dziś</span>
            <b>{lim.limit == null ? 'bez limitu (admin)' : `${lim.uzyte} z ${lim.limit} zużyte`}</b>
          </div>
        )}
        {!u && <p class="komunikat">Odświeżenie uruchamia pobieranie danych i wymaga logowania. Wczytanie najnowszych plików jest zawsze darmowe.</p>}
        {bramka.rodzaj === 'atrapa' && <p class="mute" style={{ fontSize: 12.5 }}>Bramka działa jeszcze na atrapie: limit liczy się w tej przeglądarce, a przebieg nie rusza naprawdę.</p>}
      </Okno>
    </>
  );
}
