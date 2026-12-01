import { useEffect, useMemo, useState } from 'preact/hooks';
import type { AlignedData, Options } from 'uplot';
import { Ikona } from '../komponenty/Ikona';
import { Pewnosc, Value } from '../komponenty/Liczby';
import { Pokrycia } from '../komponenty/Pokrycia';
import { Segment } from '../komponenty/Segment';
import { Blad, Pusty, Szkielet, SzkieletLista } from '../komponenty/Stany';
import { osie, Wykres } from '../komponenty/Wykres';
import { wczytajMecz } from '../dane';
import { valueTypu } from '../logika/filtry';
import { dataKrotka, GRUPY, grupaRynku, kiedy, kurs, liczba, nazwaZdarzenia, procent, STATY, type Grupa } from '../logika/format';
import { daneIndeksu, ustawienia, type Trasa } from '../stan';
import type { PlikMeczu, Typ, WierszFormy } from '../typy';

type Zakladka = 'typy' | 'forma' | 'statystyki' | 'h2h';
const ZAKLADKI: { id: Zakladka; nazwa: string }[] = [
  { id: 'typy', nazwa: 'Typy' },
  { id: 'forma', nazwa: 'Forma' },
  { id: 'statystyki', nazwa: 'Statystyki' },
  { id: 'h2h', nazwa: 'H2H' },
];

// ---------------------------------------------------------------- nagłówek

function Naglowek({ d }: { d: PlikMeczu }) {
  const m = d.mecz;
  const ligi = daneIndeksu.value?.ligi ?? {};
  const typy1x2 = d.typy.filter((t) => d.rynki[t.rynek]?.typ === '1x2' && d.rynki[t.rynek]?.zakres === 'mecz' && d.rynki[t.rynek]?.stat === 'gole');
  const p = (w: string) => typy1x2.find((t) => t.wybor === w)?.pewnosc ?? null;
  return (
    <section class="karta glowa-meczu" aria-label="Mecz">
      <div class="meta">
        <span>{ligi[m.liga] ?? m.liga}</span>
        <span aria-hidden="true">·</span>
        <span class="num">{kiedy(m.start_utc)}</span>
      </div>
      <div class="druzyny">
        <h1 class="druzyna">{m.gospodarz}</h1>
        <span class="vs" aria-hidden="true">VS</span>
        <span class="druzyna" role="heading" aria-level={1}>{m.gosc}</span>
      </div>
      <div class="kursy-1x2">
        {(['1', 'X', '2'] as const).map((w, i) => (
          <div key={w}>
            <small>{w === '1' ? '1 · gospodarz' : w === 'X' ? 'X · remis' : '2 · gość'}</small>
            <b>{m.kursy_1x2[i] != null ? kurs(m.kursy_1x2[i]!) : '—'}</b>
            <span>{p(w) != null ? procent(p(w)!) : ' '}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- Typy meczu

const POKAZ = 6;
const KURS_MIN = 1.15;

function ZakladkaTypy({ d }: { d: PlikMeczu }) {
  const podatek = ustawienia.value.podatek;
  const [rozwiniete, setRozwiniete] = useState<Set<Grupa>>(new Set());
  const [niskie, setNiskie] = useState(false);
  const ileNiskich = d.typy.filter((t) => t.pewnosc != null && t.kurs < KURS_MIN).length;
  const grupy = useMemo(() => {
    const mapa = new Map<Grupa, (Typ & { value: number })[]>();
    for (const t of d.typy) {
      const r = d.rynki[t.rynek];
      if (!r || t.pewnosc == null || (!niskie && t.kurs < KURS_MIN)) continue;
      const g = grupaRynku(r);
      if (!mapa.has(g)) mapa.set(g, []);
      mapa.get(g)!.push({ ...t, value: valueTypu(t.pewnosc, t.kurs, podatek) });
    }
    for (const l of mapa.values()) l.sort((a, b) => (b.pewnosc ?? 0) - (a.pewnosc ?? 0));
    return GRUPY.filter((g) => mapa.has(g.id)).map((g) => ({ ...g, typy: mapa.get(g.id)! }));
  }, [d, podatek, niskie]);

  if (!grupy.length) return <Pusty tytul="Brak rynków z pewnością" opis="Ten mecz nie ma jeszcze kursów, z których da się policzyć pewność." />;
  return (
    <>
      <div class="info-meczu">
        <p class="mute">
          Wszystkie rynki meczu, od najpewniejszych. Value z podatkiem {podatek === 0.12 ? '12%' : '0%'}. Typy z value poniżej −5% nie trafią do kuponów, ale widać je tutaj.
        </p>
        {ileNiskich > 0 && (
          <button class="przelacznik" aria-pressed={niskie} onClick={() => setNiskie(!niskie)}>
            Kursy poniżej 1,15 ({ileNiskich})
          </button>
        )}
      </div>
      {grupy.map((g) => {
        const caly = rozwiniete.has(g.id);
        const lista = caly ? g.typy : g.typy.slice(0, POKAZ);
        return (
          <section key={g.id} class="grupa-rynkow" aria-labelledby={`g-${g.id}`}>
            <h3 id={`g-${g.id}`}>
              {g.nazwa} <span>{g.typy.length}</span>
            </h3>
            <div class="karta lista">
              {lista.map((t) => (
                <div class="wiersz-typu" key={`${t.rynek}-${t.wybor}-${t.linia}`}>
                  <span class="nazwa">
                    {nazwaZdarzenia(d.rynki[t.rynek], t.wybor, t.linia, d.mecz)}
                    {t.ostrzezenie && (
                      <span class="ostrzezenie" title={t.ostrzezenie}>
                        {' '}
                        <Ikona n="uwaga" />
                      </span>
                    )}
                  </span>
                  <Pokrycia p={t.pokrycia} krotko />
                  <Pewnosc p={t.pewnosc!} />
                  <span class="kurs-box" title={`Uczciwy kurs ${kurs(1 / t.pewnosc!)}`}>{kurs(t.kurs)}</span>
                  <span class="value-kol" style={{ textAlign: 'right' }}>
                    <Value v={t.value} />
                  </span>
                </div>
              ))}
            </div>
            {g.typy.length > POKAZ && (
              <button
                class="przycisk duch maly"
                style={{ marginTop: 6 }}
                aria-expanded={caly}
                onClick={() => {
                  const s = new Set(rozwiniete);
                  if (caly) s.delete(g.id);
                  else s.add(g.id);
                  setRozwiniete(s);
                }}
              >
                {caly ? 'Zwiń' : `Pokaż wszystkie (${g.typy.length})`}
              </button>
            )}
          </section>
        );
      })}
    </>
  );
}

// ---------------------------------------------------------------- Forma

const KLASA = { W: 'wygrana', P: 'przegrana', R: 'remis' } as const;
const LITERA = { W: 'W', P: 'P', R: 'R' } as const;

function PanelFormy({ nazwa, wiersze, strona }: { nazwa: string; wiersze: WierszFormy[]; strona: 'g' | 'a' }) {
  const [tylko, setTylko] = useState<'wszystkie' | 'miejsce'>('wszystkie');
  const lista = (tylko === 'miejsce' ? wiersze.filter((w) => w.dom === (strona === 'g')) : wiersze).slice(0, 10);
  const bilans = { W: 0, R: 0, P: 0 };
  lista.forEach((w) => bilans[w.wynik]++);
  const ligi = daneIndeksu.value?.ligi ?? {};
  return (
    <section class="karta panel" aria-label={`Forma: ${nazwa}`}>
      <header>
        <h3>{nazwa}</h3>
        <Segment
          etykieta="Zakres meczów"
          wartosc={tylko}
          onZmiana={setTylko}
          opcje={[
            { id: 'wszystkie', nazwa: 'Ostatnie 10' },
            { id: 'miejsce', nazwa: strona === 'g' ? 'U siebie' : 'Na wyjeździe' },
          ]}
        />
      </header>
      {lista.length === 0 ? (
        <Pusty tytul="Brak meczów w historii" opis="Ta drużyna nie ma jeszcze meczów w magazynie (puchary i niższe ligi mają tylko część danych)." />
      ) : (
        <>
          <div class="seria" aria-label={`Bilans: ${bilans.W} wygranych, ${bilans.R} remisów, ${bilans.P} porażek`}>
            {[...lista].reverse().map((w, i) => (
              <i key={i} class={KLASA[w.wynik]} title={`${dataKrotka(w.data)} ${w.rywal} ${w.gole[0]}:${w.gole[1]}`}>
                {LITERA[w.wynik]}
              </i>
            ))}
          </div>
          <div class="przewijana">
            <table class="tabela">
              <thead>
                <tr>
                  <th scope="col">Data</th>
                  <th scope="col">Rywal</th>
                  <th scope="col" class="prawo">Wynik</th>
                  <th scope="col" class="prawo" title="Rożne: za – przeciw">Rożne</th>
                  <th scope="col" class="prawo" title="Kartki (punktacja Superbetu): za – przeciw">Kartki</th>
                  <th scope="col" class="prawo" title="Strzały celne: za – przeciw">Celne</th>
                </tr>
              </thead>
              <tbody>
                {lista.map((w, i) => (
                  <tr key={i}>
                    <td class="num mute" title={ligi[w.liga] ?? w.liga}>{dataKrotka(w.data)}</td>
                    <td class="rywal">
                      <span class="miejsce" title={w.dom ? 'u siebie' : 'na wyjeździe'}>{w.dom ? 'dom' : 'wyj'}</span>
                      {w.rywal}
                    </td>
                    <td class="prawo">
                      <span class={`wynik ${KLASA[w.wynik]}`}>{w.gole[0]}:{w.gole[1]}</span>
                    </td>
                    {(['rozne', 'kartki', 'celne'] as const).map((s) => (
                      <td key={s} class="prawo num">{w.staty[s] ? `${w.staty[s][0]}–${w.staty[s][1]}` : <span class="mute">—</span>}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

function ZakladkaForma({ d }: { d: PlikMeczu }) {
  return (
    <div class="dwie-kolumny">
      <PanelFormy nazwa={d.mecz.gospodarz} wiersze={d.forma.g} strona="g" />
      <PanelFormy nazwa={d.mecz.gosc} wiersze={d.forma.a} strona="a" />
    </div>
  );
}

// ---------------------------------------------------------------- Statystyki

const STATY_POKAZ = ['gole', 'rozne', 'kartki', 'strzaly', 'celne', 'faule', 'spalone'];

function ZakladkaStatystyki({ d }: { d: PlikMeczu }) {
  const [stat, setStat] = useState('rozne');
  const dostepne = STATY_POKAZ.filter((s) => d.srednie.g[s] || d.srednie.a[s]);
  useEffect(() => {
    if (dostepne.length && !dostepne.includes(stat)) setStat(dostepne[0]);
  }, [d]);

  const wykres = useMemo(() => {
    const g = d.forma.g.slice(0, 10).reverse();
    const a = d.forma.a.slice(0, 10).reverse();
    const n = Math.max(g.length, a.length);
    if (!n) return null;
    const x = Array.from({ length: n }, (_, i) => i + 1);
    const wart = (l: WierszFormy[]) => Array.from({ length: n }, (_, i) => {
      const w = l[i - (n - l.length)];
      const pr = w?.staty[stat];
      return pr ? pr[0] + pr[1] : null;
    });
    const liga = d.srednie.liga[stat]?.druzyna;
    const dane: AlignedData = [x, wart(g), wart(a), x.map(() => (liga != null ? liga * 2 : null))];
    const opcje: Omit<Options, 'width' | 'height'> = {
      scales: { x: { time: false } },
      axes: osie({ values: (_u, t) => t.map((v) => (Number.isInteger(v) ? `${v}` : '')) }, { values: (_u, t) => t.map((v) => liczba(v, 0)) }),
      cursor: { points: { size: 8 }, y: false, drag: { x: false, y: false } },
      legend: { show: false },
      series: [
        {},
        { label: d.mecz.gospodarz, stroke: '#4DA3FF', width: 2.5, points: { size: 7, fill: '#4DA3FF', stroke: '#4DA3FF' }, spanGaps: true },
        { label: d.mecz.gosc, stroke: 'rgba(77,163,255,.55)', width: 2, dash: [6, 5], points: { size: 6, fill: '#0A0A0B', stroke: 'rgba(77,163,255,.8)' }, spanGaps: true },
        { label: 'Średnia ligi', stroke: '#9B9BA5', width: 1.25, dash: [2, 4], points: { show: false } },
      ],
    };
    return { dane, opcje };
  }, [d, stat]);

  if (!dostepne.length) {
    return <Pusty tytul="Brak statystyk meczowych" opis={d.mecz.staty_ligi === 'brak' ? 'Dla tej ligi żadne darmowe źródło nie podaje statystyk meczowych (tylko wyniki).' : 'Historia tych drużyn nie ma jeszcze statystyk. API-Football dociąga je codziennie.'} ikona="historia" />;
  }
  const nazwa = (s: string) => (STATY[s] ?? s).replace(/^./, (c) => c.toUpperCase());
  return (
    <>
      <section class="karta panel" style={{ marginTop: 18 }} aria-label="Średnie drużyn na tle ligi">
        <header>
          <h3>Średnie z 10 ostatnich</h3>
        </header>
        <div class="legenda">
          <span><i style={{ background: '#4DA3FF' }} /> za</span>
          <span><i style={{ background: 'rgba(77,163,255,.38)' }} /> przeciw</span>
          <span><i style={{ background: '#F5F5F6', width: 2, height: 12 }} /> średnia ligi na drużynę</span>
        </div>
        <div class="porownanie">
          <div class="rz" aria-hidden="true">
            <b style={{ textAlign: 'right', fontSize: 14 }}>{d.mecz.gospodarz}</b>
            <span class="nazwa-st" />
            <b style={{ textAlign: 'left', fontSize: 14 }}>{d.mecz.gosc}</b>
          </div>
          {dostepne.map((s) => {
            const g = d.srednie.g[s];
            const a = d.srednie.a[s];
            const l = d.srednie.liga[s]?.druzyna;
            const max = Math.max(g?.za ?? 0, g?.przeciw ?? 0, a?.za ?? 0, a?.przeciw ?? 0, l ?? 0) * 1.1 || 1;
            const belka = (v: number | undefined, przeciw = false, lewa = false) => (
              <span class={`belka${przeciw ? ' przeciw' : ''}`}>
                <i style={{ width: `${((v ?? 0) / max) * 100}%` }} />
                {l != null && <span class="liga" style={{ [lewa ? 'right' : 'left']: `${(l / max) * 100}%` }} />}
              </span>
            );
            return (
              <div class="rz" key={s}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <span class="strona lewa">{belka(g?.za, false, true)}<b>{g ? liczba(g.za, 1) : '—'}</b></span>
                  <span class="strona lewa">{belka(g?.przeciw, true, true)}<b class="mute">{g ? liczba(g.przeciw, 1) : '—'}</b></span>
                </div>
                <span class="nazwa-st">
                  {nazwa(s)}
                  {l != null && <small>liga {liczba(l, 1)}</small>}
                </span>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <span class="strona">{belka(a?.za)}<b>{a ? liczba(a.za, 1) : '—'}</b></span>
                  <span class="strona">{belka(a?.przeciw, true)}<b class="mute">{a ? liczba(a.przeciw, 1) : '—'}</b></span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {wykres && (
        <section class="karta panel" style={{ marginTop: 16 }} aria-label="Wykres: suma w meczu">
          <header>
            <h3>{nazwa(stat)} w meczach drużyn</h3>
            <span class="pole">
              <label class="sr-only" for="stat-wyk">Statystyka</label>
              <select id="stat-wyk" value={stat} onChange={(e) => setStat((e.target as HTMLSelectElement).value)}>
                {dostepne.map((s) => <option key={s} value={s}>{nazwa(s)}</option>)}
              </select>
            </span>
          </header>
          <div class="legenda">
            <span><i style={{ background: '#4DA3FF' }} /> {d.mecz.gospodarz}</span>
            <span><i style={{ background: 'repeating-linear-gradient(90deg, rgba(77,163,255,.8) 0 5px, transparent 5px 8px)' }} /> {d.mecz.gosc}</span>
            {d.srednie.liga[stat] && <span><i style={{ background: 'repeating-linear-gradient(90deg, #9B9BA5 0 2px, transparent 2px 5px)' }} /> średnia ligi (mecz)</span>}
          </div>
          <Wykres dane={wykres.dane} opcje={wykres.opcje} wysokosc={220} opis={`Suma: ${nazwa(stat)} w 10 ostatnich meczach obu drużyn, od najstarszego`} />
          <p class="mute" style={{ fontSize: 12.5, marginTop: 6 }}>Suma obu drużyn w meczu, 10 ostatnich spotkań, od najstarszego do najnowszego.</p>
        </section>
      )}
    </>
  );
}

// ---------------------------------------------------------------- H2H

function ZakladkaH2H({ d }: { d: PlikMeczu }) {
  if (!d.h2h.length) return <Pusty tytul="Brak bezpośrednich meczów" opis="Te drużyny nie grały ze sobą w ostatnich 5 latach w ligach z magazynu." ikona="pilka" />;
  let g = 0, r = 0, a = 0, gole = 0, rozne = 0, nRozne = 0;
  for (const m of d.h2h) {
    const [x, y] = m.nasz_gospodarz_u_siebie ? m.gole : [m.gole[1], m.gole[0]];
    if (x > y) g++;
    else if (x < y) a++;
    else r++;
    gole += m.gole[0] + m.gole[1];
    if (m.staty.rozne) {
      rozne += m.staty.rozne[0] + m.staty.rozne[1];
      nRozne++;
    }
  }
  const ligi = daneIndeksu.value?.ligi ?? {};
  return (
    <>
      <section class="karta panel" style={{ marginTop: 18 }}>
        <header>
          <h3>Bilans {d.h2h.length} {d.h2h.length === 1 ? 'meczu' : 'meczów'}</h3>
          <span class="mute num" style={{ fontSize: 14 }}>
            śr. goli {liczba(gole / d.h2h.length, 1)}
            {nRozne ? ` · śr. rożnych ${liczba(rozne / nRozne, 1)}` : ''}
          </span>
        </header>
        <div class="h2h-sum">
          <div><b>{g}</b><small>{d.mecz.gospodarz}</small></div>
          <div><b>{r}</b><small>remisy</small></div>
          <div><b>{a}</b><small>{d.mecz.gosc}</small></div>
        </div>
      </section>
      <section class="karta panel" style={{ marginTop: 16 }}>
        <div class="przewijana">
          <table class="tabela">
            <thead>
              <tr>
                <th scope="col">Data</th>
                <th scope="col">Mecz</th>
                <th scope="col" class="prawo">Wynik</th>
                <th scope="col" class="prawo">1. poł.</th>
                <th scope="col" class="prawo">Rożne</th>
                <th scope="col" class="prawo">Kartki</th>
              </tr>
            </thead>
            <tbody>
              {d.h2h.map((m, i) => (
                <tr key={i}>
                  <td class="num mute" title={ligi[m.liga] ?? m.liga}>{dataKrotka(m.data)}</td>
                  <td class="rywal">{m.gospodarz} – {m.gosc}</td>
                  <td class="prawo"><span class="wynik remis" style={{ color: 'var(--color-ink)' }}>{m.gole[0]}:{m.gole[1]}</span></td>
                  <td class="prawo num">{m.gole_1p ? `${m.gole_1p[0]}:${m.gole_1p[1]}` : <span class="mute">—</span>}</td>
                  <td class="prawo num">{m.staty.rozne ? `${m.staty.rozne[0]}–${m.staty.rozne[1]}` : <span class="mute">—</span>}</td>
                  <td class="prawo num">{m.staty.kartki ? `${m.staty.kartki[0]}–${m.staty.kartki[1]}` : <span class="mute">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

// ---------------------------------------------------------------- ekran

export function EkranMecz({ t }: { t: Extract<Trasa, { ekran: 'mecz' }> }) {
  const [stan, setStan] = useState<{ id: string; d?: PlikMeczu; blad?: string } | null>(null);
  const ladujD = (swiezo = false) => {
    setStan({ id: t.id });
    wczytajMecz(t.id, swiezo).then(
      (d) => setStan({ id: t.id, d }),
      (e: Error) => setStan({ id: t.id, blad: e.message.includes('Brak pliku') ? 'Nie ma takiego meczu w aktualnej ofercie. Mógł się już zacząć albo zniknąć z oferty.' : e.message }),
    );
  };
  useEffect(() => ladujD(), [t.id]);
  useEffect(() => {
    document.title = stan?.d ? `${stan.d.mecz.gospodarz} – ${stan.d.mecz.gosc} · BeatBuka` : 'Mecz · BeatBuka';
  }, [stan?.d]);

  const d = stan?.id === t.id ? stan.d : undefined;
  const ile: Partial<Record<Zakladka, number>> = d ? { typy: d.typy.filter((x) => x.pewnosc != null).length, h2h: d.h2h.length } : {};

  return (
    <>
      <a class="wstecz" href="#/">
        <Ikona n="wstecz" /> Typy
      </a>
      {stan?.blad && <Blad opis={stan.blad} onPonow={() => ladujD(true)} />}
      {!d && !stan?.blad && (
        <div aria-busy="true">
          <Szkielet h={210} r={12} />
          <div style={{ height: 66 }} />
          <SzkieletLista ile={5} h={58} />
        </div>
      )}
      {d && (
        <>
          <Naglowek d={d} />
          <nav class="zakladki" role="tablist" aria-label="Zakładki meczu"
            onKeyDown={(e) => {
              if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
              const i = ZAKLADKI.findIndex((z) => z.id === t.zakladka);
              const n = ZAKLADKI[(i + (e.key === 'ArrowRight' ? 1 : ZAKLADKI.length - 1)) % ZAKLADKI.length];
              location.replace(`#/mecz/${t.id}/${n.id}`);
              requestAnimationFrame(() => document.getElementById(`zak-${n.id}`)?.focus());
            }}
          >
            {ZAKLADKI.map((z) => (
              <a
                key={z.id}
                id={`zak-${z.id}`}
                role="tab"
                href={`#/mecz/${t.id}/${z.id}`}
                aria-selected={t.zakladka === z.id}
                aria-controls="panel-meczu"
                tabIndex={t.zakladka === z.id ? 0 : -1}
                onClick={(e) => {
                  e.preventDefault();
                  location.replace(`#/mecz/${t.id}/${z.id}`);
                }}
              >
                {z.nazwa}
                {ile[z.id] != null && <span class="ile">{ile[z.id]}</span>}
              </a>
            ))}
          </nav>
          <div id="panel-meczu" role="tabpanel" aria-labelledby={`zak-${t.zakladka}`}>
            {t.zakladka === 'typy' && <ZakladkaTypy d={d} />}
            {t.zakladka === 'forma' && <ZakladkaForma d={d} />}
            {t.zakladka === 'statystyki' && <ZakladkaStatystyki d={d} />}
            {t.zakladka === 'h2h' && <ZakladkaH2H d={d} />}
          </div>
        </>
      )}
    </>
  );
}

