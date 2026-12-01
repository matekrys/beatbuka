import { useEffect } from 'preact/hooks';
import { Uklad } from './komponenty/Uklad';
import { Pusty } from './komponenty/Stany';
import { EkranAdmin } from './ekrany/Admin';
import { EkranHistoria } from './ekrany/Historia';
import { EkranKupony } from './ekrany/Kupony';
import { EkranMecz } from './ekrany/Mecz';
import { EkranTypy } from './ekrany/Typy';
import { odswiezSesje, odswiezStanBramki, trasa, zaladujIndeks } from './stan';

const TYTULY = { typy: 'Typy', kupony: 'Kupony', historia: 'Historia', admin: 'Admin', brak: 'Nie ma takiej strony' } as const;

export function App() {
  useEffect(() => {
    void zaladujIndeks();
    void odswiezSesje().then(odswiezStanBramki);
    const t = setInterval(odswiezStanBramki, 5 * 60_000);
    return () => clearInterval(t);
  }, []);

  const t = trasa.value;
  useEffect(() => {
    if (t.ekran !== 'mecz') document.title = `${TYTULY[t.ekran]} · BeatBuka`;
    window.scrollTo({ top: 0 });
  }, [t.ekran, t.ekran === 'mecz' ? t.id : '']);

  return (
    <Uklad>
      {t.ekran === 'typy' && <EkranTypy />}
      {t.ekran === 'mecz' && <EkranMecz t={t} />}
      {t.ekran === 'kupony' && <EkranKupony />}
      {t.ekran === 'historia' && <EkranHistoria />}
      {t.ekran === 'admin' && <EkranAdmin zakladka={t.zakladka} />}
      {t.ekran === 'brak' && (
        <div style={{ marginTop: 32 }}>
          <Pusty tytul="Nie ma takiej strony" opis="Link jest nieaktualny albo literówka w adresie." ikona="pusto">
            <a class="przycisk" href="#/">Wróć do typów</a>
          </Pusty>
        </div>
      )}
    </Uklad>
  );
}
