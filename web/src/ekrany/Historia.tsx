import { WERSJA_TESTOWA } from '../bramka/testowa';
import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import type { AlignedData, Options } from 'uplot';
import {
  bramka, type FiltrKombinacji, type KuponZapisany, type ModelKombinacji, type Statystyki, type WariantBb, type WierszKombinacji,
  type WynikKuponuAdmin, type WynikZdarzeniaAdmin, type ZakresHistorii,
} from '../bramka';
import { Okno } from '../komponenty/Okno';
import { Segment } from '../komponenty/Segment';
import { Blad, Pusty, Szkielet } from '../komponenty/Stany';
import { osie, Wykres } from '../komponenty/Wykres';
import { pokaz } from '../komunikat';
import { dataKrotka, dzienPL, jednostki, kiedy, kurs, kwota, liczba, procent, value } from '../logika/format';
import { CELE_APKI, MIEJSCA_APKI, MODELE_APKI, PROGI_APKI, PRZEDZIALY_APKI, WARIANTY_APKI, wyplata } from '../logika/statystyki';
import { OknoZapisu, type CelZapisu } from '../kupony/OknoZapisu';
import { oknoLogowania, uzytkownik, ustawienia } from '../stan';
import { T } from '../teksty';
import { token, zAlfa } from '../styl/kolory';

const H = T.historia;
const NA_STRONE = 25;

const KLASA: Record<KuponZapisany['status'], string> = { wygrany: 'wygrana', przegrany: 'przegrana', zwrot: 'zwrot', otwarty: 'otwarty', reczny: 'reczny' };
const klasaBilansu = (b: number | null | undefined) => (b == null ? '' : b > 0 ? 'plusowy' : b < 0 ? 'minusowy' : '');
const zablokowane = WERSJA_TESTOWA ? { disabled: true, title: T.test.zapisWylaczony } : {};

function WykresBilansu({ s }: { s: Statystyki }) {
  const w = useMemo(() => {
    const x = s.bilansWCzasie.map((p) => Date.parse(`${p.dzien}T12:00:00Z`) / 1000);
    const y = s.bilansWCzasie.map((p) => p.bilans);
    const dane: AlignedData = [x, y, x.map(() => 0)];
    const opcje: Omit<Options, 'width' | 'height'> = {
      axes: osie({ values: (_u, t) => t.map((v) => dataKrotka(dzienPL(new Date(v * 1000))).slice(0, 5)) }, { values: (_u, t) => t.map((v) => liczba(v, 0)) }),
      cursor: { points: { size: 8 }, y: false, drag: { x: false, y: false } },
      legend: { show: false },
      series: [
        {},
        { label: H.kafelki.bilans, stroke: token('--color-series'), width: 2.5, fill: zAlfa('--color-series', 0.1), points: { show: false } },
        { label: 'zero', stroke: token('--ink-muted'), width: 1, dash: [3, 4], points: { show: false } },
      ],
    };
    return { dane, opcje };
  }, [s]);
  if (s.bilansWCzasie.length < 2) return <Pusty tytul={H.bilansPusty} opis={H.bilansPustyOpis} ikona="historia" />;
  return <Wykres dane={w.dane} opcje={w.opcje} wysokosc={240} opis={H.wykresBilansu(jednostki(s.bilans))} />;
}

function WykresKalibracji({ s }: { s: Statystyki }) {
  const w = useMemo(() => {
    const x = s.kalibracja.map((k) => k.pewnosc * 100);
    const dane: AlignedData = [x, s.kalibracja.map((k) => k.skutecznosc * 100), x];
    const opcje: Omit<Options, 'width' | 'height'> = {
      scales: { x: { time: false, range: [0, 100] }, y: { range: [0, 100] } },
      axes: osie({ values: (_u, t) => t.map((v) => `${v}%`) }, { values: (_u, t) => t.map((v) => `${v}%`) }),
      cursor: { points: { size: 9 }, y: false, drag: { x: false, y: false } },
      legend: { show: false },
      series: [
        {},
        { label: H.kalibracja, stroke: token('--color-series'), width: 2, points: { size: 9, fill: token('--color-series'), stroke: token('--bg'), width: 2 } },
        { label: H.kalibracjaOpis, stroke: token('--ink-muted'), width: 1, dash: [3, 4], points: { show: false } },
      ],
    };
    return { dane, opcje };
  }, [s]);
  if (!s.kalibracja.length) return <Pusty tytul={H.kalibracjaPusta} ikona="historia" />;
  return <Wykres dane={w.dane} opcje={w.opcje} wysokosc={240} opis={H.wykresKalibracji} />;
}

// ---------------------------------------------------------------- kombinacje kuponów apki

const etykietaProgu = (p: number) => H.prog(p);
const tenSam = (a: FiltrKombinacji, w: Pick<WierszKombinacji, 'przedzial' | 'model' | 'prog' | 'wariant'>) =>
  a.przedzial === w.przedzial && a.model === w.model && a.prog != null && Math.abs(a.prog - w.prog) < 1e-6 && (a.wariant ?? null) === w.wariant;
/** Wiersz zestawienia → filtr Historii (miejsce z filtra zostaje). */
const filtrWiersza = (w: WierszKombinacji, f: FiltrKombinacji): FiltrKombinacji => ({ przedzial: w.przedzial, model: w.model, prog: w.prog, wariant: w.wariant, miejsce: f.miejsce ?? null });

/** Filtry kombinacji w Historii (zakres „Kupony aplikacji”): przedział, model, próg pewności. */
function FiltrKombinacjiPola({ f, onZmiana }: { f: FiltrKombinacji; onZmiana: (f: FiltrKombinacji) => void }) {
  const pusty = !f.przedzial && !f.model && f.prog == null && !f.wariant && f.miejsce == null;
  return (
    <div class="filtr-kombinacji" role="group" aria-label={H.kombinacja}>
      <span class="pole">
        <label class="sr-only" for="h-przedzial">{H.filtrPrzedzial}</label>
        <select id="h-przedzial" value={f.przedzial ?? ''} onChange={(e) => onZmiana({ ...f, przedzial: (e.target as HTMLSelectElement).value || null })}>
          <option value="">{H.wszystkiePrzedzialy}</option>
          {CELE_APKI.map((p) => <option key={p} value={p}>{p}</option>)}
          {PRZEDZIALY_APKI.map((p) => <option key={p} value={p}>{H.staryPrzedzial(p)}</option>)}
        </select>
      </span>
      <span class="pole">
        <label class="sr-only" for="h-wariant">{H.filtrWariant}</label>
        <select id="h-wariant" value={f.wariant ?? ''} onChange={(e) => onZmiana({ ...f, wariant: ((e.target as HTMLSelectElement).value || null) as WariantBb | null })}>
          <option value="">{H.wszystkieWarianty}</option>
          {WARIANTY_APKI.map((w) => <option key={w} value={w}>{H.warianty[w]}</option>)}
        </select>
      </span>
      <span class="pole">
        <label class="sr-only" for="h-miejsce">{H.filtrMiejsce}</label>
        <select id="h-miejsce" value={f.miejsce == null ? '' : String(f.miejsce)} onChange={(e) => { const v = (e.target as HTMLSelectElement).value; onZmiana({ ...f, miejsce: v === '' ? null : Number(v) }); }}>
          <option value="">{H.wszystkieMiejsca}</option>
          {MIEJSCA_APKI.map((m) => <option key={m} value={String(m)}>{H.miejsca[m]}</option>)}
        </select>
      </span>
      <span class="pole">
        <label class="sr-only" for="h-model">{H.filtrModel}</label>
        <select id="h-model" value={f.model ?? ''} onChange={(e) => onZmiana({ ...f, model: ((e.target as HTMLSelectElement).value || null) as ModelKombinacji | null })}>
          <option value="">{H.wszystkieModele}</option>
          {MODELE_APKI.map((m) => <option key={m} value={m}>{H.modele[m]}</option>)}
        </select>
      </span>
      <span class="pole">
        <label class="sr-only" for="h-prog">{H.filtrProg}</label>
        <select id="h-prog" value={f.prog == null ? '' : String(f.prog)} onChange={(e) => { const v = (e.target as HTMLSelectElement).value; onZmiana({ ...f, prog: v ? Number(v) : null }); }}>
          <option value="">{H.wszystkieProgi}</option>
          {PROGI_APKI.map((p) => <option key={p} value={String(p)}>{etykietaProgu(p)}</option>)}
        </select>
      </span>
      {!pusty && <button class="przycisk duch maly" onClick={() => onZmiana({})}>{H.wyczyscFiltr}</button>}
    </div>
  );
}

/** Zestawienie kombinacji (90 od 2026-12-11 i stare z kuponami): liczba kuponów, „brak kuponu”, skuteczność, bilans, ROI, średni kurs, szansa zapowiedziana i faktyczna. */
function ZestawienieKombinacji({ podatek, f, onWybierz }: { podatek: ZakresPodatku; f: FiltrKombinacji; onWybierz: (w: FiltrKombinacji) => void }) {
  const [stan, setStan] = useState<{ d?: WierszKombinacji[]; b?: string } | null>(null);
  const [proba, setProba] = useState(0);
  useEffect(() => {
    let wazne = true;
    setStan(null);
    bramka.kombinacje(podatek, f.miejsce ?? null).then((d) => wazne && setStan({ d }), (e: Error) => wazne && setStan({ b: e.message }));
    return () => {
      wazne = false;
    };
  }, [podatek, proba, f.miejsce]);
  // grupy: cele od 2026-12-11 zawsze, stare przedziały tylko z kuponami albo „brakiem kuponu”
  const grupy = stan?.d ? [...CELE_APKI, ...PRZEDZIALY_APKI.filter((p) => stan.d!.some((w) => w.przedzial === p && (w.kupony || w.braki)))] : [];
  const K = H.zestawienieKolumny;
  let tresc: ComponentChildren;
  if (!stan) tresc = <Szkielet h={420} r={12} />;
  else if (stan.b) tresc = <Blad opis={stan.b} onPonow={() => setProba(proba + 1)} />;
  else if (!stan.d!.some((w) => w.kupony || w.braki)) tresc = <Pusty tytul={H.zestawieniePuste} ikona="kupony" />;
  else {
    tresc = (
      <div class="przewijana">
        <table class="tabela zestawienie">
          <thead>
            <tr>
              <th scope="col">{K.model}</th>
              <th scope="col">{K.prog}</th>
              <th scope="col">{K.wariant}</th>
              <th scope="col" class="prawo">{K.kupony}</th>
              <th scope="col" class="prawo" title={H.brakiOpis}>{K.braki}</th>
              <th scope="col" class="prawo">{K.skut}</th>
              <th scope="col" class="prawo">{K.bilans}</th>
              <th scope="col" class="prawo">{K.roi}</th>
              <th scope="col" class="prawo">{K.kurs}</th>
              <th scope="col" class="prawo">{K.zapowiedziana}</th>
              <th scope="col" class="prawo">{K.faktyczna}</th>
              <th scope="col" class="prawo" title={H.roznicaOpis}>{K.roznica}</th>
            </tr>
          </thead>
          {grupy.map((p) => (
            <tbody key={p}>
              <tr class="grupa"><th scope="rowgroup" colSpan={12}>{K.przedzial} {(CELE_APKI as readonly string[]).includes(p) ? p : H.staryPrzedzial(p)}</th></tr>
              {stan.d!.filter((w) => w.przedzial === p).map((w) => {
                const roznica = w.szansaFaktyczna != null && w.szansaZapowiedziana != null ? w.szansaFaktyczna - w.szansaZapowiedziana : null;
                const wybrany = tenSam(f, w);
                const pusty = !w.kupony;
                return (
                  <tr
                    key={`${w.model}-${w.prog}-${w.wariant ?? ''}`}
                    class={`wiersz-klik${wybrany ? ' wybrany' : ''}${pusty ? ' pusty' : ''}`}
                    tabIndex={0}
                    aria-selected={wybrany}
                    onClick={() => onWybierz(wybrany ? { miejsce: f.miejsce ?? null } : filtrWiersza(w, f))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onWybierz(wybrany ? { miejsce: f.miejsce ?? null } : filtrWiersza(w, f));
                      }
                    }}
                  >
                    <td>{H.modele[w.model]}</td>
                    <td class="num">{etykietaProgu(w.prog)}</td>
                    <td>{w.wariant ? H.wariantyKrotko[w.wariant] : '—'}</td>
                    <td class="prawo num">{w.kupony}{w.otwarte ? <span class="mute"> ({w.otwarte} w grze)</span> : ''}</td>
                    <td class={`prawo num${w.braki ? '' : ' mute'}`}>{w.braki}</td>
                    <td class="prawo num">{w.skutecznosc == null ? '—' : procent(w.skutecznosc)}</td>
                    <td class={`prawo num ${w.rozliczone ? klasaBilansu(w.bilans) : 'mute'}`}>{w.rozliczone ? jednostki(w.bilans) : '—'}</td>
                    <td class={`prawo num ${klasaBilansu(w.roi)}`}>{w.roi == null ? '—' : value(w.roi)}</td>
                    <td class="prawo num">{w.sredniKurs == null ? '—' : kurs(w.sredniKurs)}</td>
                    <td class="prawo num">{w.szansaZapowiedziana == null ? '—' : procent(w.szansaZapowiedziana, 1)}</td>
                    <td class="prawo num">{w.szansaFaktyczna == null ? '—' : procent(w.szansaFaktyczna, 1)}</td>
                    <td class={`prawo num ${klasaBilansu(roznica)}`}>{roznica == null ? '—' : `${roznica > 0 ? '+' : roznica < 0 ? '−' : ''}${liczba(Math.abs(roznica) * 100, 1)} pp`}</td>
                  </tr>
                );
              })}
            </tbody>
          ))}
        </table>
      </div>
    );
  }
  return (
    <section class="karta panel" aria-label={H.zestawienie} style={{ marginTop: 16 }}>
      <header>
        <h3>{H.zestawienie}</h3>
        <span class="mute" style={{ fontSize: 13 }}>{H.zestawienieKliknij}</span>
      </header>
      <p class="mute opis-panelu">{H.zestawienieOpis}</p>
      {tresc}
    </section>
  );
}
type ZakresPodatku = 'jak' | '12' | '0';

// ---------------------------------------------------------------- ręczne rozliczenie (administrator)

const WYNIKI_ZD: WynikZdarzeniaAdmin[] = ['automat', 'wygrane', 'przegrane', 'zwrot'];
const WYNIKI_KUP: WynikKuponuAdmin[] = ['automat', 'wygrany', 'przegrany', 'zwrot'];
const ZD_NA_STATUS: Record<string, string> = { wygrane: 'wygrany', przegrane: 'przegrany', zwrot: 'zwrot' };
const STATUS_NA_ZD: Record<string, WynikZdarzeniaAdmin> = { wygrany: 'wygrane', przegrany: 'przegrane', zwrot: 'zwrot' };

function OknoRozliczenia({ kupon, onZamknij, onZapisano }: { kupon: KuponZapisany | null; onZamknij: () => void; onZapisano: () => void }) {
  const poczatkowe = useMemo(
    () => (kupon ? kupon.zdarzenia.map((z): WynikZdarzeniaAdmin => (z.rozliczyl === 'admin' ? STATUS_NA_ZD[z.status] ?? 'automat' : 'automat')) : []),
    [kupon],
  );
  const [zd, setZd] = useState<WynikZdarzeniaAdmin[]>([]);
  const [kup, setKup] = useState<WynikKuponuAdmin>('automat');
  const [uwagi, setUwagi] = useState('');
  const [czeka, setCzeka] = useState(false);
  const [blad, setBlad] = useState<string | null>(null);
  useEffect(() => {
    setZd(poczatkowe);
    setKup(kupon?.statusReczny ?? 'automat');
    setUwagi(kupon?.uwagi ?? '');
    setBlad(null);
  }, [kupon]);
  if (!kupon) return <Okno otwarte={false} tytul={H.rozliczTytul} onZamknij={onZamknij}>{null}</Okno>;

  const zmianyZd = kupon.zdarzenia.map((z, i) => ({ z, w: zd[i] })).filter((x, i) => x.w !== poczatkowe[i] && x.z.klucz);
  const zmianaKup = kup !== (kupon.statusReczny ?? 'automat');
  async function zapisz() {
    if (!zmianyZd.length && !zmianaKup) {
      setBlad(H.rozliczBrakZmian);
      return;
    }
    setCzeka(true);
    setBlad(null);
    try {
      for (const { z, w } of zmianyZd) await bramka.admin.rozliczZdarzenie(z.klucz!, w!, uwagi);
      if (zmianaKup) await bramka.admin.rozliczKupon(kupon!.id, kup, uwagi);
      pokaz(H.rozliczono);
      onZapisano();
      onZamknij();
    } catch (e) {
      setBlad((e as Error).message);
    } finally {
      setCzeka(false);
    }
  }
  const nazwaAutomatu = (status: string) => `${H.rozliczAutomat}: ${(H.wynikiZdarzenia[status] ?? H.status[status] ?? '').toLowerCase()}`;
  return (
    <Okno
      otwarte
      tytul={H.rozliczTytul}
      onZamknij={onZamknij}
      stopka={
        <>
          <button class="przycisk duch" onClick={onZamknij}>{T.kupony.zapis.anuluj}</button>
          <button class="przycisk zloty" disabled={czeka || WERSJA_TESTOWA} title={WERSJA_TESTOWA ? T.test.zapisWylaczony : undefined} onClick={zapisz}>
            {czeka ? H.rozliczZapisywanie : H.rozliczZapisz}
          </button>
        </>
      }
    >
      <p class="mute" style={{ fontSize: 13.5 }}>{H.rozliczOpis}</p>
      <div class="pole-tekst">
        <label for="rk-kupon">{H.rozliczKupon} · {kurs(kupon.kurs)} · {kupon.kto}</label>
        <span class="pole pelne">
          <select id="rk-kupon" value={kup} onChange={(e) => setKup((e.target as HTMLSelectElement).value as WynikKuponuAdmin)}>
            {WYNIKI_KUP.map((w) => <option key={w} value={w}>{w === 'automat' ? H.rozliczAutomatKupon : H.status[w]}</option>)}
          </select>
        </span>
      </div>
      <fieldset class="rozliczenie-zdarzen">
        <legend>{H.rozliczZdarzenia}</legend>
        {kupon.zdarzenia.map((z, i) => (
          <div class="rozliczenie-wiersz" key={i}>
            <div style={{ minWidth: 0 }}>
              <div class="nazwa">{z.nazwa}</div>
              <div class="pod mute">{z.mecz}{z.start ? ` · ${kiedy(z.start)}` : ''}</div>
            </div>
            <span class="pole">
              <label class="sr-only" for={`rk-z-${i}`}>{z.nazwa}</label>
              <select id={`rk-z-${i}`} value={zd[i] ?? 'automat'} disabled={!z.klucz} onChange={(e) => setZd(zd.map((x, j) => (j === i ? ((e.target as HTMLSelectElement).value as WynikZdarzeniaAdmin) : x)))}>
                {WYNIKI_ZD.map((w) => (
                  <option key={w} value={w}>{w === 'automat' ? (z.rozliczyl === 'automat' ? nazwaAutomatu(z.status) : H.rozliczAutomat) : H.wynikiZdarzenia[ZD_NA_STATUS[w]]}</option>
                ))}
              </select>
            </span>
          </div>
        ))}
      </fieldset>
      <div class="pole-tekst">
        <label for="rk-uwagi">{H.rozliczUwagi}</label>
        <input id="rk-uwagi" class="tekst-zwykly" value={uwagi} maxLength={300} placeholder={H.rozliczUwagiPrzyklad} onInput={(e) => setUwagi((e.target as HTMLInputElement).value)} />
      </div>
      {blad && <p class="blad-tekst" role="alert">{blad}</p>}
    </Okno>
  );
}

// ---------------------------------------------------------------- widok historii (Historia i podgląd użytkownika w panelu admina)

/**
 * Statystyki i kupony jednego zakresu. Używa go ekran Historia i panel administracji (zakres `osoba:ID`, tylko do odczytu:
 * bez poprawek kuponu; administrator może rozliczyć ręcznie). `zakresy` = przełącznik zakresu przed pozostałymi kontrolkami.
 */
export function WidokHistorii({ zakres, zakresy }: { zakres: ZakresHistorii; zakresy?: ComponentChildren }) {
  const u = uzytkownik.value;
  const admin = u?.rola === 'admin';
  const apka = zakres === 'apka';
  // Decyzja autora: bez podziału na zagrane i zapisane, każdy zapisany kupon liczy się jednakowo.
  const filtr = 'wszystkie' as const;
  const [komb, setKomb] = useState<FiltrKombinacji>({});
  const tryb = ustawienia.value.podatekHistoria;
  const [dane, setDane] = useState<{ s: Statystyki; k: KuponZapisany[] } | null>(null);
  const [blad, setBlad] = useState<string | null>(null);
  const [proba, setProba] = useState(0);
  const [otwarty, setOtwarty] = useState<string | null>(null);
  const [ile, setIle] = useState(NA_STRONE);
  const [cel, setCel] = useState<CelZapisu | null>(null);
  const [rozliczany, setRozliczany] = useState<KuponZapisany | null>(null);

  useEffect(() => setKomb({}), [zakres]);
  const kombinacja = apka ? komb : undefined;
  useEffect(() => {
    if (!u) return;
    let wazne = true;
    setDane(null);
    setBlad(null);
    setIle(NA_STRONE);
    Promise.all([bramka.statystyki(zakres, tryb, filtr, kombinacja), bramka.kupony(zakres, kombinacja)]).then(
      ([s, k]) => wazne && setDane({ s, k }),
      (e: Error) => wazne && setBlad(e.message),
    );
    return () => {
      wazne = false;
    };
  }, [u?.ksywka, zakres, tryb, filtr, proba, kombinacja?.przedzial, kombinacja?.model, kombinacja?.prog, kombinacja?.wariant, kombinacja?.miejsce]);

  const s = dane?.s;
  const kupony = dane?.k ?? [];
  const pokazKto = zakres === 'wszyscy';
  return (
    <>
      <div class="kontrolki">
        {zakresy}
        <Segment etykieta={H.podatek} wartosc={tryb} onZmiana={(v) => (ustawienia.value = { ...ustawienia.value, podatekHistoria: v })} opcje={(['jak', '12', '0'] as const).map((id) => ({ id, nazwa: H.tryby[id] }))} />
      </div>
      {apka && <FiltrKombinacjiPola f={komb} onZmiana={setKomb} />}

      {blad && <div style={{ marginTop: 20 }}><Blad opis={blad} onPonow={() => setProba(proba + 1)} /></div>}
      {!blad && !s && (
        <div style={{ marginTop: 20, display: 'grid', gap: 12 }} aria-busy="true">
          <div class="kafelki">{Array.from({ length: 5 }, (_, i) => <Szkielet key={i} h={88} r={12} />)}</div>
          <Szkielet h={300} r={12} />
        </div>
      )}
      {s && s.kupony === 0 && (
        <div style={{ marginTop: 20 }}>
          <Pusty tytul={H.pusta} opis={zakres === 'moje' ? H.pustaMoje : apka && s.braki ? `${H.pustaInne} ${H.braki(s.braki)}.` : H.pustaInne} ikona="kupony" />
        </div>
      )}
      {s && s.kupony > 0 && (
        <>
          <div class="kafelki" style={{ marginTop: 20 }}>
            <div class="karta kafelek"><small>{H.kafelki.kupony}</small><b class="num">{s.kupony}</b><span>{H.kafelki.rozliczone(s.rozliczone)}{s.braki ? ` · ${H.braki(s.braki).toLowerCase()}` : ''}</span></div>
            <div class="karta kafelek"><small>{H.kafelki.skutecznosc}</small><b class="num">{procent(s.rozliczone ? s.wygrane / s.rozliczone : 0)}</b><span>{H.kafelki.zdarzenia(procent(s.zdarzenia.rozliczone ? s.zdarzenia.trafione / s.zdarzenia.rozliczone : 0))}</span></div>
            <div class="karta kafelek"><small>{H.kafelki.bilans}</small><b class={`num ${klasaBilansu(s.bilans)}`}>{jednostki(s.bilans)}</b><span>{H.kafelki.stawki(`${liczba(s.stawki, 0)} j`)}</span></div>
            <div class="karta kafelek"><small>{H.kafelki.roi}</small><b class={`num ${klasaBilansu(s.roi)}`}>{value(s.roi)}</b><span>{H.kafelki.roiOpis}</span></div>
            <div class="karta kafelek"><small>{H.kafelki.serie}</small><b class="num"><span class="plusowy">{s.serie.wygranych}</span> <span class="mute">/</span> <span class="minusowy">{s.serie.przegranych}</span></b><span>{H.kafelki.serieOpis}</span></div>
          </div>
        </>
      )}

      {apka && u && <ZestawienieKombinacji podatek={tryb} f={komb} onWybierz={(w) => { setKomb(w); }} />}

      {s && s.kupony > 0 && (
        <>
          <div class="siatka-2" style={{ marginTop: 16 }}>
            <section class="karta panel" aria-label={H.bilansWCzasie}>
              <header><h3>{H.bilansWCzasie}</h3><span class="mute num" style={{ fontSize: 14 }}>{jednostki(s.bilans)}</span></header>
              <WykresBilansu s={s} />
            </section>
            <section class="karta panel" aria-label={H.kalibracja}>
              <header><h3>{H.kalibracja}</h3><span class="mute" style={{ fontSize: 13 }}>{H.kalibracjaOpis}</span></header>
              <WykresKalibracji s={s} />
            </section>
          </div>

          <div class="siatka-2" style={{ marginTop: 16 }}>
            <section class="karta panel" aria-label={H.przedzialy}>
              <header><h3>{H.przedzialy}</h3></header>
              <div class="przewijana">
                <table class="tabela">
                  <thead><tr><th scope="col">{H.kolumny.przedzial}</th><th scope="col" class="prawo">{H.kolumny.kupony}</th><th scope="col" class="prawo">{H.kolumny.skut}</th><th scope="col" class="prawo">{H.kolumny.bilans}</th><th scope="col" class="prawo">{H.kolumny.roi}</th></tr></thead>
                  <tbody>
                    {s.przedzialy.map((p) => (
                      <tr key={p.nazwa}>
                        <td><b class="num">{p.nazwa}</b></td>
                        <td class="prawo num">{p.kupony}</td>
                        <td class="prawo num">{procent(p.skutecznosc)}</td>
                        <td class={`prawo num ${klasaBilansu(p.bilans)}`}>{jednostki(p.bilans)}</td>
                        <td class="prawo num">{value(p.roi)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
            <section class="karta panel" aria-label={H.rynki}>
              <header><h3>{H.rynki}</h3></header>
              <table class="tabela">
                <thead><tr><th scope="col">{H.kolumny.rynek}</th><th scope="col" class="prawo">{H.kolumny.zdarzenia}</th><th scope="col" class="prawo">{H.kolumny.skut}</th></tr></thead>
                <tbody>
                  {s.rynki.map((r) => (
                    <tr key={r.nazwa}><td>{r.nazwa}</td><td class="prawo num">{r.zdarzenia}</td><td class="prawo num">{procent(r.skutecznosc)}</td></tr>
                  ))}
                </tbody>
              </table>
            </section>
          </div>

          <h2 class="sekcja-tytul">{H.lista}</h2>
          <section class="karta" aria-label={H.lista}>
            {kupony.slice(0, ile).map((k) => {
              const w = wyplata(k, tryb);
              const b = w == null ? null : w - k.stawka;
              const opisKomb = k.model
                ? ` · ${H.modeleKrotko[k.model]} · ${etykietaProgu(k.prog ?? 0)}${k.wariantBb ? ` · ${H.wariantyKrotko[k.wariantBb]}` : ''}${k.miejsce ? ` · ${H.miejsca[k.miejsce]}` : ''}`
                : '';
              return (
                <div class={`kupon-wpis${otwarty === k.id ? ' otwarty' : ''}`} key={k.id}>
                  <button class="kupon-wiersz" aria-expanded={otwarty === k.id} onClick={() => setOtwarty(otwarty === k.id ? null : k.id)}>
                    <span class={`status ${KLASA[k.status]}`}>{H.status[k.status]}</span>
                    <div style={{ minWidth: 0 }}>
                      <div class="tytul">{k.zdarzenia.map((z) => z.mecz).slice(0, 2).join(', ')}{k.zdarzenia.length > 2 ? ` +${k.zdarzenia.length - 2}` : ''}</div>
                      <div class="pod">{dataKrotka(dzienPL(k.utworzono))} · {k.przedzial}{opisKomb} · {H.zdarzen(k.zdarzenia.length)} · {H.podatekKuponu(k.podatek ? '12%' : '0%')}{pokazKto ? ` · ${k.kto}` : ''}{k.statusReczny ? ` · ${H.recznie}` : ''}</div>
                    </div>
                    <div class="kw">
                      <div class="kurs">{kurs(k.kurs)}</div>
                      <div class={`pod ${klasaBilansu(b)}`}>{b == null ? T.aplikacja.brakDanych : jednostki(b)}</div>
                    </div>
                  </button>
                  {otwarty === k.id && (
                    <div class="kupon-szczegoly">
                      <ul>
                        {k.zdarzenia.map((z, i) => (
                          <li key={i}>
                            <span class={`kropka ${KLASA[z.status]}`} title={H.status[z.status]} />
                            <div style={{ minWidth: 0 }}>
                              <div>{z.nazwa}{z.betbuilder && <span class="znacznik bb-znacznik maly">{T.kupony.bbZnacznik}</span>}{z.rozliczyl === 'admin' && <span class="znacznik maly">{H.recznie}</span>}</div>
                              <div class="pod">{z.mecz}{z.start ? ` · ${kiedy(z.start)}` : ''}{z.uwagi ? ` · ${z.uwagi}` : ''}</div>
                            </div>
                            <span class="num mute">{procent(z.pewnosc)}</span>
                            <span class="kurs">{kurs(z.kurs)}</span>
                          </li>
                        ))}
                      </ul>
                      <div class="pod num">
                        {H.szczegoly(kwota(k.stawka).replace(/,00$/, ''), k.kursWyliczony ? kurs(k.kursWyliczony) : null)}
                        {k.szansa != null ? ` · ${T.kupony.szansa.toLowerCase()} ${procent(k.szansa, 1)}` : ''}
                      </div>
                      {k.statusReczny && <p class="komunikat maly">{H.recznieKupon(k.uwagi ?? null)}</p>}
                      {(k.edytowalny || admin) && (
                        <div class="akcje-kuponu">
                          {k.edytowalny && (
                            <button class="przycisk maly" onClick={() => setCel({ rodzaj: 'poprawka', kupon: k })} {...zablokowane}>{T.kupony.zapis.tytulPoprawa}</button>
                          )}
                          {admin && <button class="przycisk maly" onClick={() => setRozliczany(k)}>{H.rozlicz}</button>}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </section>
          {kupony.length > ile && (
            <button class="przycisk wiecej-kuponow" onClick={() => setIle(ile + NA_STRONE)}>{T.historia.wiecej(kupony.length - ile)}</button>
          )}
        </>
      )}
      {bramka.rodzaj === 'atrapa' && <p class="mute" style={{ fontSize: 12.5, marginTop: 14 }}>{H.demo}</p>}
      <OknoZapisu cel={cel} podatekDomyslny={ustawienia.value.podatek} onZamknij={() => setCel(null)} onZapisano={() => setProba((x) => x + 1)} />
      <OknoRozliczenia kupon={rozliczany} onZamknij={() => setRozliczany(null)} onZapisano={() => setProba((x) => x + 1)} />
    </>
  );
}

export function EkranHistoria() {
  const u = uzytkownik.value;
  const [zakres, setZakres] = useState<'moje' | 'apka' | 'wszyscy'>('moje');
  const naglowek = (
    <div class="naglowek-ekranu">
      <div>
        <h1>{H.tytul}</h1>
        <p>{H.opis}</p>
      </div>
    </div>
  );
  if (!u) {
    return (
      <>
        {naglowek}
        <Pusty tytul={H.zaloguj} opis={H.zalogujOpis} ikona="osoba">
          <button class="przycisk zloty" onClick={() => (oknoLogowania.value = true)}>{T.konto.zaloguj}</button>
        </Pusty>
      </>
    );
  }
  return (
    <>
      {naglowek}
      <WidokHistorii
        key={zakres}
        zakres={zakres}
        zakresy={<Segment etykieta={H.zakres} wartosc={zakres} onZmiana={setZakres} opcje={(['moje', 'apka', 'wszyscy'] as const).map((id) => ({ id, nazwa: H.zakresy[id] }))} />}
      />
    </>
  );
}
