import { WERSJA_TESTOWA } from '../bramka/testowa';
import { useEffect, useState } from 'preact/hooks';
import { bramka } from '../bramka';
import { pokaz } from '../komunikat';
import { czyWarto, PROGI_DOMYSLNE, type Podpowiedz } from '../logika/czyWarto';
import { godzina, ileTemu, kiedy } from '../logika/format';
import { daneIndeksu, oknoLogowania, odswiezSesje, odswiezStanBramki, stanBramki, uzytkownik, zaladujIndeks } from '../stan';
import { T } from '../teksty';
import { Ikona } from './Ikona';
import { Okno } from './Okno';

const S = T.swiezosc;

function useMinuta() {
  const [, set] = useState(0);
  useEffect(() => {
    const t = setInterval(() => set((x) => x + 1), 30_000);
    return () => clearInterval(t);
  }, []);
}

/** Podpowiedź z bramki, a gdy bramka nie odpowiada, wyliczona lokalnie z danych strony. */
function podpowiedz(): { ostatnie: string; kto: string | null; w_toku: boolean; p: Podpowiedz } | null {
  const ind = daneIndeksu.value;
  if (!ind) return null;
  const sb = stanBramki.value;
  if (sb) return { ostatnie: sb.ostatnie?.czas_utc ?? sb.dane_utc, kto: sb.ostatnie?.kto ?? null, w_toku: sb.w_toku, p: sb.podpowiedz };
  const teraz = new Date();
  const mecze = ind.mecze
    .filter((m) => Date.parse(m.start_utc) > teraz.getTime() && Date.parse(m.start_utc) - teraz.getTime() < 86_400_000)
    .map((m) => ({ nazwa: `${m.gospodarz} – ${m.gosc}`, start_utc: m.start_utc, sklady: false }));
  return { ostatnie: ind.dane_utc, kto: null, w_toku: false, p: czyWarto({ teraz, ostatnie: ind.dane_utc, migawkaDzien: ind.migawka_dzien, mecze, progi: PROGI_DOMYSLNE }) };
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
          <strong>{S.wczytywanie}</strong>
          <span>{S.zakres}</span>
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
      if (!cicho) pokaz(S.wczytano);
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
  const zamknijIWczytaj = () => {
    setOtwarte(false);
    void wczytajNajnowsze();
  };
  return (
    <>
      <section class="swiezosc" aria-label={S.etykieta}>
        <span class={`kropka${s.w_toku ? ' w-toku' : wiekMin < 30 ? ' swieze' : ''}`} aria-hidden="true" />
        <div class="opis">
          <strong class="num">
            {s.w_toku ? S.trwa : (
              <>
                <span class="dlugi">{S.ostatnia(kiedy(s.ostatnie))}</span>
                <span class="krotki">{S.ostatniaKrotka(kiedy(s.ostatnie))}</span>
              </>
            )}
          </strong>
          <span>
            {ileTemu(s.ostatnie)} · {s.kto ? S.odswiezyl(s.kto) : S.automatyczna}
            {ind.migawka_dzien ? ` · ${S.pinnacle(`${ind.migawka_dzien.slice(8, 10)}.${ind.migawka_dzien.slice(5, 7)}`)}` : ''}
          </span>
        </div>
        <div class="akcje">
          <button class="przycisk zloty" onClick={() => setOtwarte(true)} aria-haspopup="dialog" aria-label={zostalo != null ? `${S.odswiez}. ${S.pozostalo(zostalo, lim!.limit!)}` : S.odswiez} title={zostalo != null ? S.pozostalo(zostalo, lim!.limit!) : undefined}>
            <Ikona n="odswiez" />
            <span class="etykieta-odsw dlugi">{S.odswiez}</span>
            <span class="etykieta-odsw krotki">{S.odswiezKrotko}</span>
            {zostalo != null && <span class="licznik">{zostalo}/{lim!.limit}</span>}
          </button>
        </div>
      </section>

      <Okno
        otwarte={otwarte}
        tytul={S.tytulOkna}
        onZamknij={() => setOtwarte(false)}
        stopka={
          !u ? (
            <>
              <button class="przycisk zloty" onClick={() => { setOtwarte(false); oknoLogowania.value = true; }}>
                <Ikona n="osoba" /> {T.konto.zaloguj}
              </button>
              <button class="przycisk" onClick={zamknijIWczytaj}>{S.przyciskWczytaj}</button>
            </>
          ) : !p.zuzyjeLimit ? (
            // Wersja testowa: zamiast wywołania bramki samo wczytanie opublikowanych plików (odczyt).
            <button class="przycisk bialy" disabled={czeka} onClick={WERSJA_TESTOWA ? zamknijIWczytaj : odswiez}>
              <Ikona n="odswiez" /> {czeka ? S.trwaWczytywanie : S.przyciskWczytajBezLimitu}
            </button>
          ) : (
            <>
              <button class="przycisk zloty" disabled={czeka || zostalo === 0 || WERSJA_TESTOWA} title={WERSJA_TESTOWA ? T.test.zapisWylaczony : undefined} onClick={odswiez}>
                <Ikona n="odswiez" />
                {czeka ? S.trwaUruchamianie : S.przyciskOdswiez(zostalo)}
              </button>
              <button class="przycisk" disabled={czeka} onClick={zamknijIWczytaj}>{S.przyciskWczytaj}</button>
            </>
          )
        }
      >
        <div class={`werdykt ${p.werdykt}`}>
          <div>
            <div class="slowo">{S.werdykt[p.werdykt]}</div>
            <small class="num">{S.ostatniaSzczegol(godzina(s.ostatnie), ileTemu(s.ostatnie), s.kto)}</small>
          </div>
        </div>
        <ul class="powody">
          {p.powody.map((x) => <li key={x}>{x}</li>)}
          {p.kiedy && <li>{S.zalecanyTermin(p.kiedy.godzina, p.kiedy.powod)}</li>}
        </ul>
        {u && lim && (
          <div class="limit-info">
            <span>{S.limitDzis}</span>
            <b>{lim.limit == null ? S.bezLimitu : S.limitStan(lim.uzyte, lim.limit)}</b>
          </div>
        )}
        {!u && <p class="komunikat">{S.wymagaLogowania}</p>}
        {bramka.rodzaj === 'atrapa' && <p class="mute" style={{ fontSize: 12.5 }}>{S.demo}</p>}
      </Okno>
    </>
  );
}
