// Wirtualny kupon (wzorzec BetSlip): na ≥ 1024 px stała kolumna po prawej, na telefonie bottom sheet z paska
// „Kupon (N) · @ kurs” nad tabbarem. Pozycje: zdarzenie, mecz · zakres, kurs, X, pewność z paskiem w kolorze progu
// i pokrycie Forma 5. Na dole pewność kuponu (z korektą BetBuildera i korektą kalibracyjną jak w Kuponach), łączny
// kurs, stawka (StakeInput, szybkie kwoty), możliwa wygrana z podatkiem 12% i „Zapisz” (bramka, jak gotowe kupony).
// Logika: logika/kupon.ts, stan: stan.ts (kupon, przelaczWKuponie).
import { useEffect, useMemo, useState } from 'preact/hooks';
import { kategoria } from '../../../kupony/kupony.ts';
import { bramka, type NowyKupon } from '../bramka';
import { WERSJA_TESTOWA } from '../bramka/testowa';
import { pokaz } from '../komunikat';
import { kurs as fmtKurs, kwota, procent } from '../logika/format';
import { czytajStawke, mozliwaWygrana, podsumuj, pewnoscPozycji, stawkaPoprawna, SZYBKIE_KWOTY, type GrupaKuponu, type PozycjaKuponu } from '../logika/kupon';
import { KLASA_DS, poziomPewnosci, poziomPokryc } from '../logika/progi';
import { OknoZapisu, type CelZapisu } from '../kupony/OknoZapisu';
import { kupon, kupony, modelKuponow, odswiezSesje, przelaczWKuponie, symulacjaKuponu, ustawStawke, usunZKuponu, uzytkownik, wczytajSymulacjeKuponu, wKuponie, wyczyscKupon, zaladujKupony } from '../stan';
import { T } from '../teksty';
import { Ikona } from './Ikona';
import { Odpowiedzialnie, PustyStan } from './Wspolne';

const K = T.kupon;

/** Przycisk „Dodaj do kuponu” przy zdarzeniu (ikona +, po dodaniu zaznaczony z ptaszkiem; ponowny klik usuwa). */
export function PrzyciskKuponu({ pozycja, klasa = '' }: { pozycja: PozycjaKuponu | null; klasa?: string }) {
  if (!pozycja) return null;
  const jest = wKuponie.value.has(pozycja.klucz);
  const opis = jest ? K.usunCo(pozycja.nazwa) : K.dodajCo(pozycja.nazwa);
  return (
    <button
      type="button"
      class={`kupon-plus${klasa ? ` ${klasa}` : ''}`}
      aria-pressed={jest}
      aria-label={opis}
      title={opis}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        void przelaczWKuponie(pozycja);
      }}
    >
      <Ikona n={jest ? 'check' : 'plus'} klasa="bb-ico" />
    </button>
  );
}

/** Podsumowanie kuponu w wybranym modelu (pasek na telefonie i kolumna). */
export function usePodsumowanie() {
  const lista = kupon.value.pozycje;
  const model = modelKuponow.value;
  const sym = symulacjaKuponu.value;
  const korekta = kupony.value.stan === 'ok' ? kupony.value.dane.korekta : null;
  useEffect(() => {
    if (lista.length) {
      wczytajSymulacjeKuponu();
      // korekta kalibracyjna kuponu leży w kupony.json (jak na ekranie Kupony)
      if (model === 'stat') void zaladujKupony();
    }
  }, [lista, model]);
  return useMemo(() => podsumuj(lista, model, sym, korekta), [lista, model, sym, korekta]);
}

function Pozycja({ p }: { p: PozycjaKuponu }) {
  const pw = pewnoscPozycji(p, modelKuponow.value);
  const klasa = pw == null ? '' : KLASA_DS[poziomPewnosci(pw)];
  const pp = p.pokrycie ? poziomPokryc(p.pokrycie[0], p.pokrycie[1]) : null;
  return (
    <div class="bb-leg">
      <div class="bb-leg__pick">{p.nazwa}</div>
      <span class="bb-leg__odds">{fmtKurs(p.kurs)}</span>
      <button type="button" class="bb-leg__x" aria-label={K.usun(p.nazwa)} title={K.usun(p.nazwa)} onClick={() => usunZKuponu(p.klucz)}>
        <Ikona n="zamknij" klasa="bb-ico" />
      </button>
      <div class="bb-leg__sub">
        <a href={`#/mecz/${p.mecz}`}>{p.gospodarz} – {p.gosc}</a> · {K.zakres[p.r.zakres] ?? p.r.zakres}
      </div>
      <div class="bb-cov">
        <div class="bb-cov__head">
          <span class={`kupon-pokrycie ${pp ?? ''}`}>{p.pokrycie ? K.pokrycie(p.pokrycie[0], p.pokrycie[1]) : K.pewnosc}</span>
          {pw == null ? <span class="bb-pct" title={K.brakPewnosci}>—</span> : <span class={`bb-pct ${klasa}`} aria-label={K.pewnoscZd(procent(pw))}>{procent(pw)}</span>}
        </div>
        <div class={`bb-meter ${klasa}`} role="img" aria-label={pw == null ? K.brakPewnosci : K.pewnoscZd(procent(pw))}>
          <i style={{ width: `${pw == null ? 0 : Math.round(pw * 100)}%` }} />
        </div>
      </div>
    </div>
  );
}

function Grupa({ g }: { g: GrupaKuponu }) {
  if (!g.betbuilder) return <Pozycja p={g.pozycje[0]!} />;
  return (
    <div class={`kupon-grupa${g.sprzeczne ? ' sprzeczna' : ''}`}>
      {g.pozycje.map((p) => <Pozycja key={p.klucz} p={p} />)}
      <div class="kupon-grupa__razem">
        <span class="bb-badge bb-badge--brand">{K.betbuilder}</span>
        {g.sprzeczne ? (
          <span class="kupon-grupa__blad" role="alert">{K.sprzecznyMecz}</span>
        ) : (
          <>
            <span class="kupon-grupa__szansa num" title={g.bezKorekty ? K.bezKorekty : undefined}>{g.szansa == null ? '—' : procent(g.szansa)}</span>
            <span class="kupon-grupa__kurs num" title={K.kursBb}>@ {g.bezKorekty ? '' : '≈'}{fmtKurs(g.kurs)}</span>
          </>
        )}
      </div>
    </div>
  );
}

let licznik = 0;

export function KuponWirtualny({ klasa = '' }: { klasa?: string }) {
  const [id] = useState(() => `kupon-${++licznik}`);
  const lista = kupon.value.pozycje;
  const s = usePodsumowanie();
  const [cel, setCel] = useState<CelZapisu | null>(null);
  const [zapis, setZapis] = useState<'nie' | 'trwa' | 'ok'>('nie');
  useEffect(() => setZapis('nie'), [lista]);
  const stawkaT = kupon.value.stawka;
  const stawka = czytajStawke(stawkaT);
  const stawkaOk = stawkaPoprawna(stawka);
  const wygrana = stawkaOk ? mozliwaWygrana(stawka, s.kurs) : null;
  const model = modelKuponow.value;

  function nowyKupon(): NowyKupon {
    return {
      kurs: Math.round(s.kurs * 100) / 100,
      stawka_j: stawka ?? 1,
      podatek: 12,
      zagrany: true,
      przedzial: K.przedzial,
      zdarzenia: s.grupy.flatMap((g) =>
        g.pozycje.map((p) => ({
          mecz_id: p.mecz,
          mecz: `${p.gospodarz} – ${p.gosc}`,
          liga: p.liga,
          start_utc: p.start_utc,
          rynek: p.nazwa,
          typ: `${p.rynek}:${p.wybor}`,
          linia: p.linia,
          kategoria: kategoria(p.r.grupa),
          kurs: p.kurs,
          pewnosc: Math.round((pewnoscPozycji(p, model) ?? 0) * 10000) / 10000,
          betbuilder: g.betbuilder,
          ...(g.betbuilder ? { kurs_orientacyjny: true } : {}),
        })),
      ),
    };
  }
  async function zapisz() {
    if (!lista.length || !stawkaOk || s.sprzeczne) return;
    // niezalogowany: okno z prośbą o logowanie (to samo co przy gotowych kuponach)
    if (!uzytkownik.value) return setCel({ rodzaj: 'nowy', kupon: nowyKupon(), betbuilder: s.grupy.some((g) => g.betbuilder) });
    setZapis('trwa');
    try {
      await bramka.zapiszKupon(nowyKupon());
      setZapis('ok');
      pokaz(K.zapisano);
      void odswiezSesje();
    } catch (e) {
      setZapis('nie');
      pokaz((e as Error).message, 6000);
    }
  }

  return (
    <aside class={`bb-card bb-slip kupon-wlasny${klasa ? ` ${klasa}` : ''}`} aria-labelledby={`${id}-t`}>
      <div class="bb-slip__hd">
        {lista.length > 0 && <span class="bb-count">{lista.length}</span>}
        <h2 class="bb-title" id={`${id}-t`}>{K.tytul}</h2>
        {lista.length > 0 && (
          <button type="button" class="bb-btn bb-btn--ghost bb-btn--sm kupon-wlasny__wyczysc" onClick={wyczyscKupon}>
            {K.wyczysc}
          </button>
        )}
      </div>
      {lista.length === 0 ? (
        <PustyStan tytul={K.pusty} opis={K.pustyOpis} klasa="kupon-wlasny__pusty">
          <a class="bb-btn bb-btn--secondary bb-btn--sm" href="#/kupony">{K.gotowe}</a>
        </PustyStan>
      ) : (
        <>
          <div class="kupon-wlasny__pozycje">
            {s.grupy.map((g) => <Grupa key={g.mecz} g={g} />)}
          </div>
          <div class="bb-slip__sum">
            <div class="bb-row">
              <span>{K.pewnoscKuponu}</span>
              <b class={s.szansa == null ? '' : `kupon-pewnosc ${KLASA_DS[poziomPewnosci(s.szansa)]}`}>{s.szansa == null || s.sprzeczne ? '—' : procent(s.szansa, s.szansa < 0.1 ? 1 : 0)}</b>
            </div>
            <div class="bb-row">
              <span>{K.lacznyKurs}</span>
              <span class="bb-total" title={s.orientacyjny ? K.kursBb : undefined}>{s.orientacyjny ? '≈' : ''}{fmtKurs(s.kurs)}</span>
            </div>
            <label class="bb-meta kupon-wlasny__etykieta" for={`${id}-stawka`}>{K.stawka}</label>
            <div class={`bb-input${stawkaOk ? '' : ' is-error'}`}>
              <input
                id={`${id}-stawka`}
                inputMode="decimal"
                autoComplete="off"
                value={stawkaT}
                aria-invalid={!stawkaOk}
                aria-describedby={stawkaOk ? undefined : `${id}-stawka-blad`}
                onInput={(e) => ustawStawke((e.target as HTMLInputElement).value.slice(0, 12))}
              />
              <span>{K.jednostka}</span>
            </div>
            {!stawkaOk && <span class="bb-help is-error" id={`${id}-stawka-blad`}>{K.zlaStawka}</span>}
            <div class="bb-quick">
              {SZYBKIE_KWOTY.map((k) => (
                <button key={k} type="button" class="bb-btn bb-btn--sm" aria-pressed={stawka === k} aria-label={K.szybkaKwota(k)} onClick={() => ustawStawke(String(k))}>
                  {k}
                </button>
              ))}
            </div>
            <div class="bb-row">
              <span title={K.wygranaOpis}>{K.mozliwaWygrana}</span>
              <b class="win">{wygrana == null ? '—' : `${kwota(wygrana)} ${K.jednostka}`}</b>
            </div>
            {zapis === 'ok' ? (
              <a class="bb-btn bb-btn--secondary bb-btn--block" href="#/historia">
                <Ikona n="check" klasa="bb-ico" /> {K.zapisano} · {K.doHistorii}
              </a>
            ) : (
              <button
                type="button"
                class="bb-btn bb-btn--primary bb-btn--block"
                disabled={(WERSJA_TESTOWA && uzytkownik.value != null) || !stawkaOk || s.sprzeczne || zapis === 'trwa'}
                title={WERSJA_TESTOWA && uzytkownik.value ? T.test.zapisWylaczony : undefined}
                onClick={() => void zapisz()}
              >
                {zapis === 'trwa' ? K.zapisywanie : K.zapisz}
              </button>
            )}
          </div>
        </>
      )}
      <div class="kupon-wlasny__rg">
        <Odpowiedzialnie />
      </div>
      <OknoZapisu cel={cel} podatekDomyslny={0.12} onZamknij={() => setCel(null)} />
    </aside>
  );
}
