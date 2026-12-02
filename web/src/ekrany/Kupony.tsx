import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { PRZEDZIALY, zKorekta, zdarzeniaDoBramki, type Kupon, type WynikK } from '../../../kupony/kupony.ts';
import { Ikona } from '../komponenty/Ikona';
import { Segment } from '../komponenty/Segment';
import { Blad, Pusty, Szkielet } from '../komponenty/Stany';
import { wczytajMecz } from '../dane';
import { nazwaLigi } from '../logika/etykieta';
import { GRUPY, procent, type Grupa } from '../logika/format';
import type { Okno } from '../logika/filtry';
import { KartaKuponu, kluczPokrycia, type PokrycieZdarzenia } from '../kupony/KartaKuponu';
import { czytajLiczbe, filtrAlgorytmu, jedenNa, przedzialKursu } from '../kupony/filtr';
import { licz } from '../kupony/klient';
import { OknoZapisu, type CelZapisu } from '../kupony/OknoZapisu';
import { FILTRY_KUPONOW, filtryKuponow, kupony, ustawienia, zaladujKupony, type FiltryKuponow } from '../stan';
import { T } from '../teksty';
import type { PlikKuponow } from '../typy';

const K = T.kupony;
const PRZ: { id: FiltryKuponow['przedzial']; nazwa: string }[] = [...PRZEDZIALY.map((p) => ({ id: p.id, nazwa: p.nazwa })), { id: 'wlasny', nazwa: K.wlasny }];
const OKNA: { id: Okno; nazwa: string }[] = (['dzis', '24h', '72h'] as const).map((id) => ({ id, nazwa: T.typy.okna[id] }));
const MIN_P = [0, 0.5, 0.6, 0.7, 0.8];
const MAKS = [null, 2, 3, 4, 5, 6, 8, 10, 12];

const zmien = (z: Partial<FiltryKuponow>) => (filtryKuponow.value = { ...filtryKuponow.value, ...z });

function WyborLig({ dane }: { dane: PlikKuponow }) {
  const [otwarte, setOtwarte] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const f = filtryKuponow.value;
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
  const ligiNazwy = useMemo(() => ligiZDanych(dane), [dane]);
  const ligi = [...new Set(dane.mecze.map((m) => m.liga))]
    .map((l) => ({ l, n: dane.mecze.filter((m) => m.liga === l).length }))
    .sort((a, b) => b.n - a.n || nazwaLigi(ligiNazwy, a.l).localeCompare(nazwaLigi(ligiNazwy, b.l), 'pl'));
  const wyb = new Set(f.ligi);
  const napis = f.ligi.length === 0 ? T.typy.wszystkieLigi : f.ligi.length === 1 ? nazwaLigi(ligiNazwy, f.ligi[0]) : T.typy.ligiWybrane(f.ligi.length);
  return (
    <div class="popover" ref={ref}>
      <button class="chip" aria-pressed={f.ligi.length > 0} aria-expanded={otwarte} aria-haspopup="true" onClick={() => setOtwarte(!otwarte)}>
        {napis}
        <Ikona n="dol" />
      </button>
      {otwarte && (
        <div class="panel" role="menu" aria-label={K.ligi}>
          <button class="opcja" role="menuitemcheckbox" aria-checked={wyb.size === 0} onClick={() => zmien({ ligi: [] })}>
            <span class="pud">{wyb.size === 0 && <Ikona n="check" />}</span>
            {T.typy.wszystkieLigi}
          </button>
          {ligi.map(({ l, n }) => (
            <button
              key={l}
              class="opcja"
              role="menuitemcheckbox"
              aria-checked={wyb.has(l)}
              onClick={() => {
                const s = new Set(wyb);
                if (s.has(l)) s.delete(l);
                else s.add(l);
                zmien({ ligi: [...s] });
              }}
            >
              <span class="pud">{wyb.has(l) && <Ikona n="check" />}</span>
              {nazwaLigi(ligiNazwy, l)}
              <span class="ile">{n}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Nazwy lig z kupony.json (klucz ligi → nazwa); brak nazwy = klucz. */
function ligiZDanych(d: PlikKuponow): Record<string, { nazwa: string; statystyki: boolean }> {
  const out: Record<string, { nazwa: string; statystyki: boolean }> = {};
  for (const m of d.mecze) out[m.liga] ??= { nazwa: d.ligi?.[m.liga]?.nazwa ?? m.liga, statystyki: d.ligi?.[m.liga]?.statystyki ?? true };
  return out;
}

function PoleKursu({ id, etykieta, wartosc, onZmiana, pusty }: { id: string; etykieta: string; wartosc: number | null; onZmiana: (v: number | null) => void; pusty?: string }) {
  const [t, setT] = useState(wartosc == null ? '' : String(wartosc).replace('.', ','));
  return (
    <span class="pole-kursu">
      <label for={id}>{etykieta}</label>
      <input
        id={id}
        class="num"
        inputMode="decimal"
        autoComplete="off"
        placeholder={pusty}
        value={t}
        onInput={(e) => {
          const v = (e.target as HTMLInputElement).value;
          setT(v);
          const n = czytajLiczbe(v);
          if (v.trim() === '' && pusty) onZmiana(null);
          else if (Number.isFinite(n)) onZmiana(n);
        }}
      />
    </span>
  );
}

function PrzelacznikPodatku() {
  const pod = ustawienia.value.podatek;
  return (
    <Segment
      etykieta={K.podatek}
      wartosc={pod === 0.12 ? '12' : '0'}
      onZmiana={(v) => (ustawienia.value = { ...ustawienia.value, podatek: v === '12' ? 0.12 : 0 })}
      opcje={[
        { id: '12', nazwa: K.podatek12 },
        { id: '0', nazwa: K.podatek0 },
      ]}
    />
  );
}

function PanelFiltrow({ dane }: { dane: PlikKuponow }) {
  const f = filtryKuponow.value;
  const [wiecej, setWiecej] = useState(false);
  const grupy = new Set(f.grupy);
  const zmienione = (Object.keys(FILTRY_KUPONOW) as (keyof FiltryKuponow)[]).filter(
    (k) => !['przedzial', 'wlasnyOd', 'wlasnyDo'].includes(k) && JSON.stringify(f[k]) !== JSON.stringify(FILTRY_KUPONOW[k]),
  ).length;
  const zlyWlasny = f.przedzial === 'wlasny' && !przedzialKursu(f);
  return (
    <div class="filtry filtry-kuponow">
      <div class="rzad">
        <Segment etykieta={K.przedzial} wartosc={f.przedzial} opcje={PRZ} onZmiana={(przedzial) => zmien({ przedzial })} />
        <span class="rozpycha">
          <PrzelacznikPodatku />
        </span>
        {f.przedzial === 'wlasny' && (
          <span class="wlasny-przedzial">
            <PoleKursu id="k-od" etykieta={K.wlasnyOd} wartosc={f.wlasnyOd} onZmiana={(v) => zmien({ wlasnyOd: v ?? NaN })} />
            <span aria-hidden="true">–</span>
            <PoleKursu id="k-do" etykieta={K.wlasnyDo} wartosc={f.wlasnyDo} pusty={K.wlasnyBezGranicy} onZmiana={(v) => zmien({ wlasnyDo: v })} />
          </span>
        )}
      </div>
      {zlyWlasny && <p class="komunikat-bledu">{K.wlasnyBlad}</p>}
      <div class="rzad">
        <Segment etykieta={K.okno} wartosc={f.okno} opcje={OKNA} onZmiana={(okno) => zmien({ okno })} />
        <WyborLig dane={dane} />
        <span class="pole">
          <label class="sr-only" for="k-minp">{K.minPewnosc}</label>
          <select id="k-minp" value={String(f.minPewnosc)} onChange={(e) => zmien({ minPewnosc: Number((e.target as HTMLSelectElement).value) })}>
            {MIN_P.map((p) => (
              <option key={p} value={String(p)}>{p === 0 ? K.minDowolna : K.minOd(procent(p))}</option>
            ))}
          </select>
        </span>
        <button class="przelacznik" aria-pressed={f.tylkoValue} onClick={() => zmien({ tylkoValue: !f.tylkoValue })}>
          <span class="gw" aria-hidden="true">★</span> {K.tylkoValue}
        </button>
        <button class="chip rozpycha" aria-expanded={wiecej} aria-controls="k-wiecej" onClick={() => setWiecej(!wiecej)}>
          <Ikona n="filtr" /> {wiecej ? K.mniejFiltrow : K.wiecejFiltrow}
          {!wiecej && zmienione > 0 && <span class="licznik-filtrow num">{zmienione}</span>}
        </button>
      </div>
      {wiecej && (
        <div id="k-wiecej" class="wiecej-filtrow">
          <div class="rzad">
            <span class="pole">
              <label class="sr-only" for="k-maks">{K.maksZdarzen}</label>
              <select id="k-maks" value={String(f.maksZdarzen ?? '')} onChange={(e) => { const v = (e.target as HTMLSelectElement).value; zmien({ maksZdarzen: v ? Number(v) : null }); }}>
                {MAKS.map((n) => (
                  <option key={String(n)} value={String(n ?? '')}>{n == null ? K.maksDowolna : K.maksOd(n)}</option>
                ))}
              </select>
            </span>
            <Segment
              etykieta={K.kontrola}
              wartosc={f.tylkoKontrola ? 'tak' : 'nie'}
              opcje={[{ id: 'tak', nazwa: K.kontrolaTylko }, { id: 'nie', nazwa: K.kontrolaWszystkie }]}
              onZmiana={(v) => zmien({ tylkoKontrola: v === 'tak' })}
            />
            <button class="przelacznik" aria-pressed={f.betbuilder} title={K.betbuilderOpis} onClick={() => zmien({ betbuilder: !f.betbuilder })}>
              {K.betbuilder}
            </button>
          </div>
          <div class="rzad">
            <div class="chipy" role="group" aria-label={K.rynki}>
              <button class="chip" aria-pressed={grupy.size === 0} onClick={() => zmien({ grupy: [] })}>{K.wszystkieRynki}</button>
              {GRUPY.map((g) => (
                <button
                  key={g.id}
                  class="chip"
                  aria-pressed={grupy.has(g.id)}
                  onClick={() => {
                    const s = new Set<Grupa>(grupy);
                    if (s.has(g.id)) s.delete(g.id);
                    else s.add(g.id);
                    zmien({ grupy: [...s] });
                  }}
                >
                  {g.nazwa}
                </button>
              ))}
              {zmienione > 0 && (
                <button class="chip" style={{ borderStyle: 'dashed' }} onClick={() => (filtryKuponow.value = { ...FILTRY_KUPONOW, przedzial: f.przedzial, wlasnyOd: f.wlasnyOd, wlasnyDo: f.wlasnyDo })}>
                  <Ikona n="zamknij" /> {K.wyczysc}
                </button>
              )}
            </div>
          </div>
          <p class="opis-filtra">{K.kontrolaOpis}</p>
        </div>
      )}
    </div>
  );
}

/** Pokrycia zdarzeń z plików meczów (te same, co na ekranie Mecz), dociągane tylko dla pokazanych kuponów. */
function usePokrycia(lista: Kupon[]): Map<string, PokrycieZdarzenia> {
  const [mapa, setMapa] = useState(new Map<string, PokrycieZdarzenia>());
  const ids = [...new Set(lista.flatMap((k) => k.mecze.map((m) => m.id)))].sort().join(',');
  useEffect(() => {
    if (!ids) return;
    let aktualne = true;
    void Promise.all(ids.split(',').map((id) => wczytajMecz(id).catch(() => null))).then((pliki) => {
      if (!aktualne) return;
      const m = new Map<string, PokrycieZdarzenia>();
      for (const p of pliki) {
        if (!p) continue;
        for (const t of p.typy) m.set(kluczPokrycia(p.mecz.id, t.rynek, t.wybor, t.linia), { pokrycia: t.pokrycia, opis: t.opis });
      }
      setMapa(m);
    });
    return () => {
      aktualne = false;
    };
  }, [ids]);
  return mapa;
}

function SzkieletKuponu() {
  return (
    <div class="karta kupon glowny" aria-busy="true" aria-label={K.liczenie}>
      <div class="kupon-liczby">
        {[0, 1, 2, 3].map((i) => (
          <div class="kl" key={i}>
            <Szkielet w={90} h={12} />
            <Szkielet w={110} h={34} />
          </div>
        ))}
      </div>
      {[0, 1, 2].map((i) => (
        <div key={i} style={{ padding: '14px 0', borderTop: '1px solid var(--color-line)', display: 'grid', gap: 8 }}>
          <Szkielet w="40%" h={14} />
          <Szkielet w="75%" h={18} />
        </div>
      ))}
    </div>
  );
}

const fmtCzas = (ms: number) => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toLocaleString('pl-PL', { maximumFractionDigits: 1 })} s`);

export function EkranKupony() {
  const w = kupony.value;
  const f = filtryKuponow.value;
  const pod = ustawienia.value.podatek;
  const dane = w.stan === 'ok' ? w.dane : null;
  const [wynik, setWynik] = useState<{ stan: 'liczenie' } | { stan: 'ok'; w: WynikK } | { stan: 'blad'; opis: string }>({ stan: 'liczenie' });
  const [cel, setCel] = useState<CelZapisu | null>(null);

  useEffect(() => void zaladujKupony(), []);
  useEffect(() => {
    if (!dane) return;
    const filtr = filtrAlgorytmu(f, new Date());
    if (!filtr) return;
    setWynik((s) => (s.stan === 'ok' ? s : { stan: 'liczenie' }));
    const t = setTimeout(() => {
      setWynik({ stan: 'liczenie' });
      licz(dane, filtr, new Date())
        .then((r) => r && setWynik({ stan: 'ok', w: r }))
        .catch((e: Error) => setWynik({ stan: 'blad', opis: e.message }));
    }, 120);
    return () => clearTimeout(t);
  }, [dane, f]);

  const lista = useMemo(() => (wynik.stan === 'ok' ? wynik.w.kupony.map((k) => zKorekta(k, dane?.korekta)) : []), [wynik, dane]);
  const pokrycia = usePokrycia(lista);
  const ligi = useMemo(() => (dane ? ligiZDanych(dane) : {}), [dane]);
  const p = przedzialKursu(f);

  const zapisz = (k: Kupon) => {
    if (!dane || !p) return;
    setCel({
      rodzaj: 'nowy',
      betbuilder: k.betbuilder,
      kupon: { kurs: Math.round(k.kurs * 100) / 100, stawka_j: 1, podatek: pod ? 12 : 0, zagrany: true, przedzial: p.nazwa, zdarzenia: zdarzeniaDoBramki(dane, k) },
    });
  };

  return (
    <>
      <div class="naglowek-ekranu">
        <div>
          <h1>{K.tytul}</h1>
          <p>{K.opis}</p>
        </div>
      </div>

      {w.stan === 'ladowanie' && (
        <div style={{ marginTop: 20 }}>
          <SzkieletKuponu />
        </div>
      )}
      {w.stan === 'blad' && (
        <div style={{ marginTop: 20 }}>
          <Blad opis={w.blad} onPonow={() => void zaladujKupony(true)} />
        </div>
      )}
      {dane && dane.zrodlo_typow !== 'model' && <Pusty tytul={K.brakModelu} opis={K.brakModeluOpis} ikona="kupony" />}
      {dane && dane.zrodlo_typow === 'model' && dane.mecze.length === 0 && <Pusty tytul={K.pustaOferta} opis={K.pustaOfertaOpis} ikona="pilka" />}
      {dane && dane.zrodlo_typow === 'model' && dane.mecze.length > 0 && (
        <>
          <PanelFiltrow dane={dane} />
          <div class="podsumowanie" aria-live="polite">
            <span class="num">
              {wynik.stan === 'ok' ? K.przeszukano(wynik.w.zdarzen, wynik.w.meczow, fmtCzas(wynik.w.czas_ms)) : wynik.stan === 'liczenie' ? K.liczenie : ''}
            </span>
            <span>{K.podatekWzor(pod ? '12%' : '0%')}</span>
          </div>
          {wynik.stan === 'liczenie' && <SzkieletKuponu />}
          {wynik.stan === 'blad' && <Blad opis={wynik.opis} />}
          {wynik.stan === 'ok' && lista.length === 0 && <Pusty tytul={K.brak} opis={K.brakOpis} ikona="filtr" />}
          {wynik.stan === 'ok' && lista.length > 0 && (
            <div class="kupony-wynik">
              {lista[0]!.szansa < 0.05 && <p class="uwaga-100">{K.uwaga100(jedenNa(lista[0]!.szansa) ?? '')}</p>}
              <KartaKuponu kupon={lista[0]!} tytul={K.najlepszy} podatek={pod} ligi={ligi} pokrycia={pokrycia} onZapisz={() => zapisz(lista[0]!)} />
              {lista.length > 1 ? (
                <div class="alternatywy">
                  {lista.slice(1).map((k, i) => (
                    <KartaKuponu key={k.klucz} kupon={k} tytul={K.alternatywa(i + 1)} podatek={pod} ligi={ligi} pokrycia={pokrycia} kompakt onZapisz={() => zapisz(k)} />
                  ))}
                </div>
              ) : (
                <p class="mute" style={{ marginTop: 12 }}>{K.brakAlternatyw}</p>
              )}
            </div>
          )}
          <p class="mute przypis">{K.przelacznikOpis}</p>
        </>
      )}
      <OknoZapisu cel={cel} podatekDomyslny={pod} onZamknij={() => setCel(null)} />
    </>
  );
}
