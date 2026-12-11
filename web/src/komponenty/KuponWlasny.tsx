// Kupon z kursów zaznaczonych na liście meczów (wzorzec BetSlip). Etap 1: podgląd wybranych typów i kursu łącznego.
// Stawka, możliwa wygrana i „Zapisz” dochodzą w etapie 3 (kupon składany klikaniem w kursy).
import { kurs, procent } from '../logika/format';
import { KLASA_DS, poziomPewnosci } from '../logika/progi';
import { daneIndeksu, usunKurs, wybrane, type WybranyKurs } from '../stan';
import { T } from '../teksty';
import { Ikona } from './Ikona';
import { Odpowiedzialnie, PustyStan } from './Wspolne';

const K = T.kuponWlasny;

export const kursLaczny = (w: WybranyKurs[]): number => w.reduce((a, x) => a * x.kurs, 1);

function nazwaWyboru(x: WybranyKurs, g: string, a: string): string {
  return x.wybor === 'X' ? K.remis : K.wygrana(x.wybor === '1' ? g : a);
}

export function KuponWlasny({ klasa = '' }: { klasa?: string }) {
  const w = wybrane.value;
  const ind = daneIndeksu.value;
  const mecze = new Map(ind?.mecze.map((m) => [m.id, m]) ?? []);
  return (
    <aside class={`bb-card bb-slip kupon-wlasny${klasa ? ` ${klasa}` : ''}`} aria-label={K.tytul}>
      <div class="bb-slip__hd">
        {w.length > 0 && <span class="bb-count">{w.length}</span>}
        <h2 class="bb-title">{K.tytul}</h2>
        {w.length > 0 && (
          <button type="button" class="bb-btn bb-btn--ghost bb-btn--sm kupon-wlasny__wyczysc" onClick={() => (wybrane.value = [])}>
            {K.wyczysc}
          </button>
        )}
      </div>
      {w.length === 0 ? (
        <PustyStan tytul={K.pusty} opis={K.pustyOpis} klasa="kupon-wlasny__pusty">
          <a class="bb-btn bb-btn--secondary bb-btn--sm" href="#/kupony">{K.gotowe}</a>
        </PustyStan>
      ) : (
        <>
          {w.map((x) => {
            const m = mecze.get(x.mecz);
            const nazwa = m ? nazwaWyboru(x, m.gospodarz, m.gosc) : x.wybor;
            return (
              <div class="bb-leg" key={x.mecz}>
                <div class="bb-leg__pick">{nazwa}</div>
                <span class="bb-leg__odds">{kurs(x.kurs)}</span>
                <button type="button" class="bb-leg__x" aria-label={K.usun(nazwa)} title={K.usun(nazwa)} onClick={() => usunKurs(x.mecz)}>
                  <Ikona n="zamknij" klasa="bb-ico" />
                </button>
                <div class="bb-leg__sub">{m ? `${m.gospodarz} – ${m.gosc} · ${K.wynik}` : K.wynik}</div>
                {x.pewnosc != null && (
                  <div class="bb-cov">
                    <div class="bb-cov__head">
                      <span>{T.zdarzenie.naglowki.pewnosc}</span>
                      <span class={`bb-pct ${KLASA_DS[poziomPewnosci(x.pewnosc)]}`}>{procent(x.pewnosc)}</span>
                    </div>
                    <div class={`bb-meter ${KLASA_DS[poziomPewnosci(x.pewnosc)]}`} role="img" aria-label={K.pewnosc(procent(x.pewnosc))}>
                      <i style={{ width: `${Math.round(x.pewnosc * 100)}%` }} />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
          <div class="bb-slip__sum">
            <div class="bb-row">
              <span>{K.lacznyKurs}</span>
              <span class="bb-total">{kurs(kursLaczny(w))}</span>
            </div>
            <p class="bb-help">{K.wkrotce}</p>
            <a class="bb-btn bb-btn--secondary bb-btn--block" href="#/kupony">{K.gotowe}</a>
          </div>
        </>
      )}
      <div class="kupon-wlasny__rg">
        <Odpowiedzialnie />
      </div>
    </aside>
  );
}
