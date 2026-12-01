import { useState } from 'preact/hooks';
import { bramka } from '../bramka';
import { pokaz } from '../komunikat';
import { oknoLogowania, odswiezStanBramki, uzytkownik } from '../stan';
import { Ikona, IkonaGoogle } from './Ikona';
import { Okno } from './Okno';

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
  async function wynik(w: Awaited<ReturnType<typeof bramka.zalogujKodem>>) {
    if (w.status === 'ok') {
      uzytkownik.value = w.uzytkownik;
      void odswiezStanBramki();
      zamknij();
      setKod('');
      pokaz(`Cześć, ${w.uzytkownik.ksywka}!`);
    } else if (w.status === 'prosba') setInfo(w.komunikat);
    else setBlad(w.komunikat);
  }

  return (
    <Okno otwarte={oknoLogowania.value} tytul="Zaloguj się" onZamknij={zamknij}>
      <p class="mute" style={{ fontSize: 14.5 }}>
        Logowanie jest potrzebne do odświeżania danych, zapisu kuponów i historii. Typy i kupony możesz przeglądać bez niego. Dostęp jest na zaproszenie.
      </p>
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
        {czeka === 'google' ? 'Łączę z Google…' : 'Zaloguj przez Google'}
      </button>
      <div class="lub">albo kodem od admina</div>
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
          <label for="kod">Kod dostępu</label>
          <input
            id="kod"
            value={kod}
            onInput={(e) => setKod((e.target as HTMLInputElement).value)}
            placeholder="TOMEK-7K2Q9M"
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
          <Ikona n="klucz" /> {czeka === 'kod' ? 'Sprawdzam…' : 'Wejdź z kodem'}
        </button>
      </form>
      {bramka.rodzaj === 'atrapa' && (
        <p class="mute" style={{ fontSize: 12.5 }}>
          Atrapa bramki: Google loguje jako „Autor” (admin), kod ADMIN-XXXX daje admina, każdy inny NAZWA-XXXX zwykłe konto.
        </p>
      )}
    </Okno>
  );
}
