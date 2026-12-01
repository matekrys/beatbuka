import { useEffect, useMemo, useState } from 'preact/hooks';
import type { AlignedData, Options } from 'uplot';
import { bramka, type FiltrZagrane, type KuponZapisany, type Statystyki, type ZakresHistorii } from '../bramka';
import { Segment } from '../komponenty/Segment';
import { Blad, Pusty, Szkielet } from '../komponenty/Stany';
import { osie, Wykres } from '../komponenty/Wykres';
import { dataKrotka, dzienPL, jednostki, kurs, liczba, procent, value } from '../logika/format';
import { wyplata } from '../logika/statystyki';
import { oknoLogowania, uzytkownik, ustawienia } from '../stan';

const STATUS: Record<KuponZapisany['status'], { n: string; k: string }> = {
  wygrany: { n: 'wygrany', k: 'wygrana' },
  przegrany: { n: 'przegrany', k: 'przegrana' },
  zwrot: { n: 'zwrot', k: 'zwrot' },
  otwarty: { n: 'w grze', k: 'otwarty' },
  reczny: { n: 'do ręcznego', k: 'reczny' },
};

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
        { label: 'Bilans', stroke: '#4DA3FF', width: 2.5, fill: 'rgba(77,163,255,.10)', points: { show: false } },
        { label: 'zero', stroke: '#9B9BA5', width: 1, dash: [3, 4], points: { show: false } },
      ],
    };
    return { dane, opcje };
  }, [s]);
  if (s.bilansWCzasie.length < 2) return <Pusty tytul="Za mało rozliczonych kuponów" opis="Wykres pojawi się po rozliczeniu kuponów z co najmniej dwóch dni." ikona="historia" />;
  return <Wykres dane={w.dane} opcje={w.opcje} wysokosc={240} opis={`Bilans w czasie, obecnie ${jednostki(s.bilans)}`} />;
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
        { label: 'Faktycznie weszło', stroke: '#4DA3FF', width: 2, points: { size: 9, fill: '#4DA3FF', stroke: '#0A0A0B', width: 2 } },
        { label: 'Idealnie', stroke: '#9B9BA5', width: 1, dash: [3, 4], points: { show: false } },
      ],
    };
    return { dane, opcje };
  }, [s]);
  if (!s.kalibracja.length) return <Pusty tytul="Brak rozliczonych zdarzeń" ikona="historia" />;
  return <Wykres dane={w.dane} opcje={w.opcje} wysokosc={240} opis="Kalibracja: deklarowana pewność kontra faktyczna skuteczność" />;
}

export function EkranHistoria() {
  const u = uzytkownik.value;
  const [zakres, setZakres] = useState<ZakresHistorii>('moje');
  const [filtr, setFiltr] = useState<FiltrZagrane>('zagrane');
  const tryb = ustawienia.value.podatekHistoria;
  const [dane, setDane] = useState<{ s: Statystyki; k: KuponZapisany[] } | null>(null);
  const [blad, setBlad] = useState<string | null>(null);
  const [proba, setProba] = useState(0);

  useEffect(() => {
    if (!u) return;
    let wazne = true;
    setDane(null);
    setBlad(null);
    Promise.all([bramka.statystyki(zakres, tryb, filtr), bramka.kupony(zakres)]).then(
      ([s, k]) => wazne && setDane({ s, k }),
      (e: Error) => wazne && setBlad(e.message),
    );
    return () => {
      wazne = false;
    };
  }, [u, zakres, tryb, filtr, proba]);

  const naglowek = (
    <div class="naglowek-ekranu">
      <div>
        <h1>Historia</h1>
        <p>Rozliczone kupony, bilans przy stawce 1j i to, czy pewność się sprawdza.</p>
      </div>
    </div>
  );
  if (!u) {
    return (
      <>
        {naglowek}
        <Pusty tytul="Zaloguj się, żeby zobaczyć historię" opis="Historia, bilans i statystyki są zapisane w bramce pod Twoim kontem. Zobaczysz też kupony apki i zbiorcze statystyki wszystkich." ikona="osoba">
          <button class="przycisk zloty" onClick={() => (oknoLogowania.value = true)}>Zaloguj się</button>
        </Pusty>
      </>
    );
  }

  const s = dane?.s;
  const kupony = (dane?.k ?? []).filter((k) => (filtr === 'wszystkie' ? true : filtr === 'zagrane' ? k.zagrany : !k.zagrany));
  return (
    <>
      {naglowek}
      <div class="kontrolki">
        <Segment etykieta="Czyje kupony" wartosc={zakres} onZmiana={setZakres} opcje={[{ id: 'moje', nazwa: 'Moje' }, { id: 'apka', nazwa: 'Apka' }, { id: 'wszyscy', nazwa: 'Wszyscy' }]} />
        <Segment etykieta="Podatek" wartosc={tryb} onZmiana={(v) => (ustawienia.value = { ...ustawienia.value, podatekHistoria: v })} opcje={[{ id: 'jak', nazwa: 'Jak zagrane' }, { id: '12', nazwa: 'Wszystko 12%' }, { id: '0', nazwa: 'Bez podatku' }]} />
        <span class="pole">
          <label class="sr-only" for="filtr-h">Które kupony</label>
          <select id="filtr-h" value={filtr} onChange={(e) => setFiltr((e.target as HTMLSelectElement).value as FiltrZagrane)}>
            <option value="zagrane">Tylko zagrane</option>
            <option value="zapisane">Tylko zapisane</option>
            <option value="wszystkie">Zagrane i zapisane</option>
          </select>
        </span>
      </div>

      {blad && <div style={{ marginTop: 20 }}><Blad opis={blad} onPonow={() => setProba(proba + 1)} /></div>}
      {!blad && !s && (
        <div style={{ marginTop: 20, display: 'grid', gap: 12 }} aria-busy="true">
          <div class="kafelki">{Array.from({ length: 5 }, (_, i) => <Szkielet key={i} h={88} r={12} />)}</div>
          <Szkielet h={300} r={12} />
        </div>
      )}
      {s && s.kupony === 0 && (
        <div style={{ marginTop: 20 }}>
          <Pusty tytul="Jeszcze nic tu nie ma" opis={zakres === 'moje' ? 'Zapisz pierwszy kupon na ekranie Kupony, a po meczach rozliczy się sam.' : 'Brak kuponów w tym widoku.'} ikona="kupony" />
        </div>
      )}
      {s && s.kupony > 0 && (
        <>
          <div class="kafelki" style={{ marginTop: 20 }}>
            <div class="karta kafelek"><small>Kupony</small><b class="num">{s.kupony}</b><span>{s.rozliczone} rozliczonych</span></div>
            <div class="karta kafelek"><small>Skuteczność</small><b class="num">{procent(s.rozliczone ? s.wygrane / s.rozliczone : 0)}</b><span>zdarzenia {procent(s.zdarzenia.rozliczone ? s.zdarzenia.trafione / s.zdarzenia.rozliczone : 0)}</span></div>
            <div class="karta kafelek"><small>Bilans</small><b class={`num ${s.bilans > 0 ? 'plusowy' : s.bilans < 0 ? 'minusowy' : ''}`}>{jednostki(s.bilans)}</b><span>stawki {liczba(s.stawki, 0)} j</span></div>
            <div class="karta kafelek"><small>ROI</small><b class={`num ${s.roi > 0 ? 'plusowy' : s.roi < 0 ? 'minusowy' : ''}`}>{value(s.roi)}</b><span>bilans / stawki</span></div>
            <div class="karta kafelek"><small>Najdłuższe serie</small><b class="num"><span class="plusowy">{s.serie.wygranych}</span> <span class="mute">/</span> <span class="minusowy">{s.serie.przegranych}</span></b><span>wygranych / przegranych</span></div>
          </div>

          <div class="siatka-2" style={{ marginTop: 16 }}>
            <section class="karta panel" aria-label="Bilans w czasie">
              <header><h3>Bilans w czasie</h3><span class="mute num" style={{ fontSize: 14 }}>{jednostki(s.bilans)}</span></header>
              <WykresBilansu s={s} />
            </section>
            <section class="karta panel" aria-label="Kalibracja">
              <header><h3>Kalibracja</h3><span class="mute" style={{ fontSize: 13 }}>kropki na przekątnej = uczciwa pewność</span></header>
              <WykresKalibracji s={s} />
            </section>
          </div>

          <div class="siatka-2" style={{ marginTop: 16 }}>
            <section class="karta panel" aria-label="Przedziały kursu">
              <header><h3>Przedziały kursu</h3></header>
              <div class="przewijana">
                <table class="tabela">
                  <thead><tr><th scope="col">Przedział</th><th scope="col" class="prawo">Kupony</th><th scope="col" class="prawo">Skut.</th><th scope="col" class="prawo">Bilans</th><th scope="col" class="prawo">ROI</th></tr></thead>
                  <tbody>
                    {s.przedzialy.map((p) => (
                      <tr key={p.nazwa}>
                        <td><b class="num">{p.nazwa}</b></td>
                        <td class="prawo num">{p.kupony}</td>
                        <td class="prawo num">{procent(p.skutecznosc)}</td>
                        <td class={`prawo num ${p.bilans > 0 ? 'plusowy' : p.bilans < 0 ? 'minusowy' : ''}`}>{jednostki(p.bilans)}</td>
                        <td class="prawo num">{value(p.roi)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
            <section class="karta panel" aria-label="Rynki">
              <header><h3>Rynki</h3></header>
              <table class="tabela">
                <thead><tr><th scope="col">Rynek</th><th scope="col" class="prawo">Zdarzenia</th><th scope="col" class="prawo">Skuteczność</th></tr></thead>
                <tbody>
                  {s.rynki.map((r) => (
                    <tr key={r.nazwa}><td>{r.nazwa}</td><td class="prawo num">{r.zdarzenia}</td><td class="prawo num">{procent(r.skutecznosc)}</td></tr>
                  ))}
                </tbody>
              </table>
            </section>
          </div>

          <h2 class="sekcja-tytul">Kupony</h2>
          <section class="karta" aria-label="Lista kuponów">
            {kupony.slice(0, 25).map((k) => {
              const w = wyplata(k, tryb);
              const b = w == null ? null : w - k.stawka;
              return (
                <div class="kupon-wiersz" key={k.id}>
                  <span class={`status ${STATUS[k.status].k}`}>{STATUS[k.status].n}</span>
                  <div style={{ minWidth: 0 }}>
                    <div class="tytul">{k.zdarzenia.map((z) => z.mecz).slice(0, 2).join(', ')}{k.zdarzenia.length > 2 ? ` +${k.zdarzenia.length - 2}` : ''}</div>
                    <div class="pod">{dataKrotka(dzienPL(k.utworzono))} · {k.przedzial} · {k.zdarzenia.length} zdarz. · {k.zagrany ? 'zagrany' : 'zapisany'} · podatek {k.podatek ? '12%' : '0%'}{zakres === 'wszyscy' ? ` · ${k.kto}` : ''}</div>
                  </div>
                  <div class="kw">
                    <div class="kurs">{kurs(k.kurs)}</div>
                    <div class={`pod ${b != null && b > 0 ? 'plusowy' : b != null && b < 0 ? 'minusowy' : ''}`}>{b == null ? '—' : jednostki(b)}</div>
                  </div>
                </div>
              );
            })}
          </section>
        </>
      )}
      {bramka.rodzaj === 'atrapa' && <p class="mute" style={{ fontSize: 12.5, marginTop: 14 }}>Przykładowe kupony z atrapy bramki. Prawdziwa historia pojawi się po wdrożeniu bramki (Etap 6).</p>}
    </>
  );
}
