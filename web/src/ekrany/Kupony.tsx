import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { CELE, zKorekta, zdarzeniaDoBramki, type Kupon, type WynikK } from '../../../kupony/kupony.ts';
import { Ikona } from '../komponenty/Ikona';
import { Objasnienie } from '../komponenty/Liczby';
import { PoleMinKursu } from '../komponenty/PoleMinKursu';
import { PrzelacznikModelu } from '../komponenty/PrzelacznikModelu';
import { Segment } from '../komponenty/Segment';
import { Blad, Pusty, Szkielet } from '../komponenty/Stany';
import { nazwaLigi } from '../logika/etykieta';
import { GRUPY, kurs, procent, type Grupa } from '../logika/format';
import type { Okno } from '../logika/filtry';
import { KartaKuponu } from '../kupony/KartaKuponu';
import { OPCJE_MAKS_BB, PROGI_KUPONOW, celKursu, czytajLiczbe, filtrAlgorytmu, ileZmienionych, jedenNa, minKursPoprawny, zakresCelu } from '../kupony/filtr';
import { licz } from '../kupony/klient';
import { OknoZapisu, type CelZapisu } from '../kupony/OknoZapisu';
import { FILTRY_KUPONOW, filtryKuponow, kupony, modelKuponow, ustawienia, zaladujKupony, type FiltryKuponow, type ModelKuponow } from '../stan';
import { T } from '../teksty';
import type { PlikKuponow } from '../typy';

const K = T.kupony;
const CELE_OPCJE: { id: FiltryKuponow['cel']; nazwa: string }[] = [...CELE.map((c) => ({ id: c.id, nazwa: c.nazwa })), { id: 'wlasny', nazwa: K.wlasny }];
const OKNA: { id: Okno; nazwa: string }[] = (['dzis', '24h', '72h'] as const).map((id) => ({ id, nazwa: T.typy.okna[id] }));
const RODZAJE: { id: FiltryKuponow['rodzaj']; nazwa: string }[] = (['dowolny', 'tylko', 'bez'] as const).map((id) => ({ id, nazwa: K.rodzaje[id] }));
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

/** Pole „własny cel kursu”: jedna liczba (przecinek albo kropka); błędny wpis = NaN w stanie, komunikat pod polami. */
function PoleCelu({ wartosc, onZmiana }: { wartosc: number; onZmiana: (v: number) => void }) {
  const [t, setT] = useState(Number.isFinite(wartosc) ? String(wartosc).replace('.', ',') : '');
  return (
    <span class="pole-kursu pole-celu">
      <label for="k-cel">{K.wlasnyCel}</label>
      <input
        id="k-cel"
        class="num"
        inputMode="decimal"
        autoComplete="off"
        value={t}
        aria-invalid={!Number.isFinite(wartosc)}
        onInput={(e) => {
          const v = (e.target as HTMLInputElement).value;
          setT(v);
          onZmiana(czytajLiczbe(v));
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

/** Pole „Więcej ustawień” z podpisem nad kontrolką (na telefonie i komputerze ta sama siatka). */
function Pole({ etykieta, id, children, szerokie, klasa, dodatek }: { etykieta: string; id?: string; children: preact.ComponentChildren; szerokie?: boolean; klasa?: string; dodatek?: preact.ComponentChildren }) {
  return (
    <div class={`ustawienie${szerokie ? ' szerokie' : ''}${klasa ? ` ${klasa}` : ''}`}>
      <span class="ustawienie-glowa">
        {id ? <label class="ustawienie-etykieta" for={id}>{etykieta}</label> : <span class="ustawienie-etykieta">{etykieta}</span>}
        {dodatek}
      </span>
      <div class="ustawienie-pole">{children}</div>
    </div>
  );
}

/**
 * Filtry „pyk pyk” (decyzja autora 2026-12-11): na wierzchu model (nad panelem), cel kursu i termin. Reszta pod jednym
 * zwiniętym przyciskiem „Więcej ustawień (N zmienionych)” ze stałymi domyślnymi i „Przywróć domyślne” w środku.
 */
function PanelFiltrow({ dane }: { dane: PlikKuponow }) {
  const f = filtryKuponow.value;
  const [wiecej, setWiecej] = useState(false);
  const grupy = new Set(f.grupy);
  const pod = ustawienia.value.podatek;
  const ile = ileZmienionych(f) + (pod !== 0.12 ? 1 : 0);
  const c = celKursu(f);
  const zakres = c ? zakresCelu(c.cel) : null;
  const przywroc = () => {
    filtryKuponow.value = { ...FILTRY_KUPONOW, cel: f.cel, wlasnyCel: f.wlasnyCel, okno: f.okno };
    ustawienia.value = { ...ustawienia.value, podatek: 0.12 };
  };
  return (
    <div class="filtry filtry-kuponow">
      <div class="rzad rzad-glowny">
        <span class="wybor-celu">
          <Segment etykieta={K.cel} wartosc={f.cel} opcje={CELE_OPCJE} onZmiana={(cel) => zmien({ cel })} />
          {f.cel === 'wlasny' && <PoleCelu wartosc={f.wlasnyCel} onZmiana={(wlasnyCel) => zmien({ wlasnyCel })} />}
        </span>
        <Segment etykieta={K.okno} wartosc={f.okno} opcje={OKNA} onZmiana={(okno) => zmien({ okno })} />
      </div>
      {c && zakres ? (
        <p class="opis-celu mute">{K.opisCelu(kurs(zakres.od), kurs(zakres.do))}</p>
      ) : (
        <p class="komunikat-bledu">{K.wlasnyBlad}</p>
      )}
      <button type="button" class="wiecej-ustawien" aria-expanded={wiecej} aria-controls="k-wiecej" onClick={() => setWiecej(!wiecej)}>
        <Ikona n="filtr" />
        <span>{K.wiecej}</span>
        {ile > 0 && <span class="licznik-zmian">{K.zmienionych(ile)}</span>}
        <svg class="szewron" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
      </button>
      {!wiecej && !minKursPoprawny(f.minKurs) && <p class="komunikat-bledu">{K.minKursBlad}</p>}
      {wiecej && (
        <div class="panel-ustawien" id="k-wiecej">
          <Pole etykieta={K.minPewnosc} id="k-minp">
            <span class="pole"><select id="k-minp" value={String(f.minPewnosc)} onChange={(e) => { const v = (e.target as HTMLSelectElement).value; zmien({ minPewnosc: v === 'auto' ? 'auto' : Number(v) }); }}>
              <option value="auto">{K.pewnoscAuto}</option>
              {PROGI_KUPONOW.map((p) => (
                <option key={p} value={String(p)}>{K.minOd(procent(p))}</option>
              ))}
            </select></span>
          </Pole>
          <Pole etykieta={K.rodzaj} klasa="podwojne" dodatek={<Objasnienie tekst={K.rodzajOpis} etykieta={K.rodzajEtykieta} />}>
            <Segment etykieta={K.rodzaj} wartosc={f.rodzaj} opcje={RODZAJE} onZmiana={(rodzaj) => zmien({ rodzaj })} />
          </Pole>
          {f.rodzaj !== 'bez' && (
            <Pole etykieta={K.maksBB} id="k-bb">
              <span class="pole"><select id="k-bb" value={String(f.maksBB)} onChange={(e) => zmien({ maksBB: Number((e.target as HTMLSelectElement).value) })}>
                {OPCJE_MAKS_BB.map((n) => (
                  <option key={n} value={String(n)}>{K.maksBBOd(n)}</option>
                ))}
              </select></span>
            </Pole>
          )}
          <Pole etykieta={K.maksZdarzen} id="k-maks">
            <span class="pole"><select id="k-maks" value={String(f.maksZdarzen ?? '')} onChange={(e) => { const v = (e.target as HTMLSelectElement).value; zmien({ maksZdarzen: v ? Number(v) : null }); }}>
              {MAKS.map((n) => (
                <option key={String(n)} value={String(n ?? '')}>{n == null ? K.maksDowolna : K.maksOd(n)}</option>
              ))}
            </select></span>
          </Pole>
          <Pole etykieta={K.podatek}>
            <PrzelacznikPodatku />
          </Pole>
          <Pole etykieta={K.minKurs}>
            <PoleMinKursu id="k-minkurs" etykieta={K.minKurs} wartosc={f.minKurs} bladId="k-minkurs-blad" onZmiana={(minKurs) => zmien({ minKurs })} />
            {!minKursPoprawny(f.minKurs) && <p class="komunikat-bledu" id="k-minkurs-blad">{K.minKursBlad}</p>}
          </Pole>
          <Pole etykieta={K.valueKrotko}>
            <button class="przelacznik" aria-pressed={f.tylkoValue} onClick={() => zmien({ tylkoValue: !f.tylkoValue })}>
              <span class="gw" aria-hidden="true">★</span> {K.tylkoValue}
            </button>
          </Pole>
          <Pole etykieta={K.ligi}>
            <WyborLig dane={dane} />
          </Pole>
          <Pole etykieta={K.rynki} szerokie>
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
            </div>
          </Pole>
          <div class="ustawienia-stopka">
            <span class="mute">{K.domyslneOpis}</span>
            <button type="button" class="chip przywroc" disabled={ile === 0} onClick={przywroc}>
              <Ikona n="zamknij" /> {K.wyczysc}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function SzkieletyKuponow() {
  return (
    <div class="kupony-wynik" aria-busy="true" aria-label={K.liczenie}>
      {[0, 1, 2].map((i) => <SzkieletKuponu key={i} />)}
    </div>
  );
}

function SzkieletKuponu() {
  return (
    <div class="karta kupon">
      <div class="kupon-liczby">
        {[0, 1, 2, 3].map((i) => (
          <div class="kl" key={i}>
            <Szkielet w={80} h={12} />
            <Szkielet w={64} h={22} />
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


export function EkranKupony() {
  const w = kupony.value;
  const f = filtryKuponow.value;
  const pod = ustawienia.value.podatek;
  const dane = w.stan === 'ok' ? w.dane : null;
  const model = modelKuponow.value;
  const [wynik, setWynik] = useState<
    { stan: 'liczenie' } | { stan: 'ok'; w: WynikK; model: ModelKuponow; auto: boolean } | { stan: 'blad'; opis: string } | { stan: 'zly-filtr' }
  >({ stan: 'liczenie' });
  const [cel, setCel] = useState<CelZapisu | null>(null);
  const [ponow, setPonow] = useState(0);

  useEffect(() => void zaladujKupony(), []);
  useEffect(() => {
    if (!dane) return;
    const filtr = filtrAlgorytmu(f, new Date(), model);
    // błędny wpis (min. kurs, własny przedział): nie liczymy i nie pokazujemy wczytywania, komunikat jest przy polu
    if (!filtr) return setWynik({ stan: 'zly-filtr' });
    setWynik((s) => (s.stan === 'ok' ? s : { stan: 'liczenie' }));
    const t = setTimeout(() => {
      setWynik({ stan: 'liczenie' });
      licz(dane, filtr, new Date())
        .then((r) => r && setWynik({ stan: 'ok', w: r, model, auto: !!filtr.pewnoscAuto }))
        .catch((e: Error) => setWynik({ stan: 'blad', opis: e.message }));
    }, 120);
    return () => clearTimeout(t);
  }, [dane, f, model, ponow]);

  // korekta 0,883 jest dopasowana do modelu statystycznego; Model pokryć pokazuje szansę surową z podpowiedzią
  const modelWyniku = wynik.stan === 'ok' ? wynik.model : model;
  const lista = useMemo(() => (wynik.stan === 'ok' ? wynik.w.kupony.map((k) => zKorekta(k, wynik.model === 'pokrycia' ? null : dane?.korekta)) : []), [wynik, dane]);
  const ligi = useMemo(() => (dane ? ligiZDanych(dane) : {}), [dane]);
  const p = celKursu(f);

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
          <SzkieletyKuponow />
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
          <PrzelacznikModelu objasnienie />
          <PanelFiltrow dane={dane} />
          <div class="sr-only" aria-live="polite">{wynik.stan === 'liczenie' ? K.liczenie : ''}</div>
          {wynik.stan === 'liczenie' && <SzkieletyKuponow />}
          {wynik.stan === 'blad' && <Blad opis={wynik.opis} onPonow={() => setPonow((n) => n + 1)} />}
          {wynik.stan === 'zly-filtr' && <Pusty tytul={K.zlyFiltr} opis={K.zlyFiltrOpis} ikona="filtr" />}
          {wynik.stan === 'ok' && lista.length === 0 && <Pusty tytul={K.brak} opis={f.rodzaj === 'tylko' ? K.brakSuperBetsOpis : K.brakOpis} ikona="filtr" />}
          {wynik.stan === 'ok' && lista.length > 0 && (
            <>
              {lista[0]!.szansa < 0.05 && <p class="uwaga-100">{K.uwaga100(jedenNa(lista[0]!.szansa) ?? '')}</p>}
              <div class="kupony-wynik">
                {lista.map((k, i) => (
                  <KartaKuponu key={k.klucz} kupon={k} tytul={i === 0 ? K.najlepszy : K.alternatywa(i)} najlepszy={i === 0} model={modelWyniku} podatek={pod} ligi={ligi} pewnoscAuto={wynik.auto} onZapisz={() => zapisz(k)} />
                ))}
              </div>
              {lista.length === 1 && <p class="mute" style={{ marginTop: 12 }}>{K.brakAlternatyw}</p>}
            </>
          )}
        </>
      )}
      <OknoZapisu cel={cel} podatekDomyslny={pod} onZamknij={() => setCel(null)} />
    </>
  );
}
