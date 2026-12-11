import { useEffect } from 'preact/hooks';
import { Uklad } from './komponenty/Uklad';
import { PustyStan } from './komponenty/Wspolne';
import { EkranAdmin } from './ekrany/Admin';
import { EkranHistoria } from './ekrany/Historia';
import { EkranKupony } from './ekrany/Kupony';
import { EkranMecz } from './ekrany/Mecz';
import { EkranMecze } from './ekrany/Mecze';
import { EkranTypy } from './ekrany/Typy';
import { odswiezSesje, odswiezStanBramki, trasa, zaladujIndeks } from './stan';
import { T } from './teksty';

const TYTULY = { mecze: T.nawigacja.mecze, typy: T.nawigacja.typy, kupony: T.nawigacja.kupony, historia: T.nawigacja.historia, admin: T.nawigacja.admin, brak: T.aplikacja.strona404 } as const;

export function App() {
  useEffect(() => {
    void zaladujIndeks();
    void odswiezSesje().then(odswiezStanBramki);
    const t = setInterval(odswiezStanBramki, 5 * 60_000);
    return () => clearInterval(t);
  }, []);

  const t = trasa.value;
  useEffect(() => {
    if (t.ekran !== 'mecz' && t.ekran !== 'mecze') document.title = `${TYTULY[t.ekran]} · BeatBuka`;
    window.scrollTo({ top: 0 });
  }, [t.ekran, t.ekran === 'mecz' || t.ekran === 'admin' ? t.id : t.ekran === 'mecze' ? t.liga : '']);

  return (
    <Uklad>
      {t.ekran === 'mecze' && <EkranMecze liga={t.liga} />}
      {t.ekran === 'typy' && <EkranTypy />}
      {t.ekran === 'mecz' && <EkranMecz t={t} />}
      {t.ekran === 'kupony' && <EkranKupony />}
      {t.ekran === 'historia' && <EkranHistoria />}
      {t.ekran === 'admin' && <EkranAdmin zakladka={t.zakladka} id={t.id} />}
      {t.ekran === 'brak' && (
        <PustyStan tytul={T.aplikacja.strona404} opis={T.aplikacja.strona404Opis}>
          <a class="bb-btn bb-btn--secondary bb-btn--sm" href="#/">{T.aplikacja.wrocDoTypow}</a>
        </PustyStan>
      )}
    </Uklad>
  );
}
