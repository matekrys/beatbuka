import { WERSJA_TESTOWA } from '../bramka/testowa';
import { useEffect, useMemo, useState } from 'preact/hooks';
import type { AlignedData, Options } from 'uplot';
import { bramka, type FiltrZagrane, type KuponZapisany, type Statystyki, type ZakresHistorii } from '../bramka';
import { Segment } from '../komponenty/Segment';
import { Blad, Pusty, Szkielet } from '../komponenty/Stany';
import { osie, Wykres } from '../komponenty/Wykres';
import { dataKrotka, dzienPL, jednostki, kiedy, kurs, liczba, procent, value } from '../logika/format';
import { wyplata } from '../logika/statystyki';
import { OknoZapisu, type CelZapisu } from '../kupony/OknoZapisu';
import { oknoLogowania, uzytkownik, ustawienia } from '../stan';
import { T } from '../teksty';

const H = T.historia;

const KLASA: Record<KuponZapisany['status'], string> = { wygrany: 'wygrana', przegrany: 'przegrana', zwrot: 'zwrot', otwarty: 'otwarty', reczny: 'reczny' };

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
        { label: H.kafelki.bilans, stroke: '#4DA3FF', width: 2.5, fill: 'rgba(77,163,255,.10)', points: { show: false } },
        { label: 'zero', stroke: '#9B9BA5', width: 1, dash: [3, 4], points: { show: false } },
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
        { label: H.kalibracja, stroke: '#4DA3FF', width: 2, points: { size: 9, fill: '#4DA3FF', stroke: '#0A0A0B', width: 2 } },
        { label: H.kalibracjaOpis, stroke: '#9B9BA5', width: 1, dash: [3, 4], points: { show: false } },
      ],
    };
    return { dane, opcje };
  }, [s]);
  if (!s.kalibracja.length) return <Pusty tytul={H.kalibracjaPusta} ikona="historia" />;
  return <Wykres dane={w.dane} opcje={w.opcje} wysokosc={240} opis={H.wykresKalibracji} />;
}

export function EkranHistoria() {
  const u = uzytkownik.value;
  const [zakres, setZakres] = useState<ZakresHistorii>('moje');
  const [filtr, setFiltr] = useState<FiltrZagrane>('zagrane');
  const tryb = ustawienia.value.podatekHistoria;
  const [dane, setDane] = useState<{ s: Statystyki; k: KuponZapisany[] } | null>(null);
  const [blad, setBlad] = useState<string | null>(null);
  const [proba, setProba] = useState(0);
  const [otwarty, setOtwarty] = useState<string | null>(null);
  const [cel, setCel] = useState<CelZapisu | null>(null);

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

  const s = dane?.s;
  const kupony = (dane?.k ?? []).filter((k) => (filtr === 'wszystkie' ? true : filtr === 'zagrane' ? k.zagrany : !k.zagrany));
  return (
    <>
      {naglowek}
      <div class="kontrolki">
        <Segment etykieta={H.zakres} wartosc={zakres} onZmiana={setZakres} opcje={(['moje', 'apka', 'wszyscy'] as const).map((id) => ({ id, nazwa: H.zakresy[id] }))} />
        <Segment etykieta={H.podatek} wartosc={tryb} onZmiana={(v) => (ustawienia.value = { ...ustawienia.value, podatekHistoria: v })} opcje={(['jak', '12', '0'] as const).map((id) => ({ id, nazwa: H.tryby[id] }))} />
        <span class="pole">
          <label class="sr-only" for="filtr-h">{H.filtr}</label>
          <select id="filtr-h" value={filtr} onChange={(e) => setFiltr((e.target as HTMLSelectElement).value as FiltrZagrane)}>
            {(['zagrane', 'zapisane', 'wszystkie'] as const).map((id) => <option key={id} value={id}>{H.filtry[id]}</option>)}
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
          <Pusty tytul={H.pusta} opis={zakres === 'moje' ? H.pustaMoje : H.pustaInne} ikona="kupony" />
        </div>
      )}
      {s && s.kupony > 0 && (
        <>
          <div class="kafelki" style={{ marginTop: 20 }}>
            <div class="karta kafelek"><small>{H.kafelki.kupony}</small><b class="num">{s.kupony}</b><span>{H.kafelki.rozliczone(s.rozliczone)}</span></div>
            <div class="karta kafelek"><small>{H.kafelki.skutecznosc}</small><b class="num">{procent(s.rozliczone ? s.wygrane / s.rozliczone : 0)}</b><span>{H.kafelki.zdarzenia(procent(s.zdarzenia.rozliczone ? s.zdarzenia.trafione / s.zdarzenia.rozliczone : 0))}</span></div>
            <div class="karta kafelek"><small>{H.kafelki.bilans}</small><b class={`num ${s.bilans > 0 ? 'plusowy' : s.bilans < 0 ? 'minusowy' : ''}`}>{jednostki(s.bilans)}</b><span>{H.kafelki.stawki(`${liczba(s.stawki, 0)} j`)}</span></div>
            <div class="karta kafelek"><small>{H.kafelki.roi}</small><b class={`num ${s.roi > 0 ? 'plusowy' : s.roi < 0 ? 'minusowy' : ''}`}>{value(s.roi)}</b><span>{H.kafelki.roiOpis}</span></div>
            <div class="karta kafelek"><small>{H.kafelki.serie}</small><b class="num"><span class="plusowy">{s.serie.wygranych}</span> <span class="mute">/</span> <span class="minusowy">{s.serie.przegranych}</span></b><span>{H.kafelki.serieOpis}</span></div>
          </div>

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
                        <td class={`prawo num ${p.bilans > 0 ? 'plusowy' : p.bilans < 0 ? 'minusowy' : ''}`}>{jednostki(p.bilans)}</td>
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
            {kupony.slice(0, 25).map((k) => {
              const w = wyplata(k, tryb);
              const b = w == null ? null : w - k.stawka;
              return (
                <div class={`kupon-wpis${otwarty === k.id ? ' otwarty' : ''}`} key={k.id}>
                  <button class="kupon-wiersz" aria-expanded={otwarty === k.id} onClick={() => setOtwarty(otwarty === k.id ? null : k.id)}>
                    <span class={`status ${KLASA[k.status]}`}>{H.status[k.status]}</span>
                    <div style={{ minWidth: 0 }}>
                      <div class="tytul">{k.zdarzenia.map((z) => z.mecz).slice(0, 2).join(', ')}{k.zdarzenia.length > 2 ? ` +${k.zdarzenia.length - 2}` : ''}</div>
                      <div class="pod">{dataKrotka(dzienPL(k.utworzono))} · {k.przedzial} · {H.zdarzen(k.zdarzenia.length)} · {k.zagrany ? H.zagrany : H.zapisany} · {H.podatekKuponu(k.podatek ? '12%' : '0%')}{zakres === 'wszyscy' ? ` · ${k.kto}` : ''}</div>
                    </div>
                    <div class="kw">
                      <div class="kurs">{kurs(k.kurs)}</div>
                      <div class={`pod ${b != null && b > 0 ? 'plusowy' : b != null && b < 0 ? 'minusowy' : ''}`}>{b == null ? T.aplikacja.brakDanych : jednostki(b)}</div>
                    </div>
                  </button>
                  {otwarty === k.id && (
                    <div class="kupon-szczegoly">
                      <ul>
                        {k.zdarzenia.map((z, i) => (
                          <li key={i}>
                            <span class={`kropka ${KLASA[z.status]}`} title={H.status[z.status]} />
                            <div style={{ minWidth: 0 }}>
                              <div>{z.nazwa}{z.betbuilder && <span class="znacznik bb-znacznik maly">{T.kupony.bbZnacznik}</span>}</div>
                              <div class="pod">{z.mecz}{z.start ? ` · ${kiedy(z.start)}` : ''}</div>
                            </div>
                            <span class="num mute">{procent(z.pewnosc)}</span>
                            <span class="kurs">{kurs(z.kurs)}</span>
                          </li>
                        ))}
                      </ul>
                      <div class="pod num">
                        {H.szczegoly(kurs(k.stawka).replace(/,00$/, ''), k.kursWyliczony ? kurs(k.kursWyliczony) : null)}
                      </div>
                      {k.edytowalny && (
                        <button class="przycisk maly" onClick={() => setCel({ rodzaj: 'poprawka', kupon: k })} disabled={WERSJA_TESTOWA} title={WERSJA_TESTOWA ? T.test.zapisWylaczony : undefined}>{T.kupony.zapis.tytulPoprawa}</button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </section>
        </>
      )}
      {bramka.rodzaj === 'atrapa' && <p class="mute" style={{ fontSize: 12.5, marginTop: 14 }}>{H.demo}</p>}
      <OknoZapisu cel={cel} podatekDomyslny={ustawienia.value.podatek} onZamknij={() => setCel(null)} onZapisano={() => setProba((x) => x + 1)} />
    </>
  );
}
