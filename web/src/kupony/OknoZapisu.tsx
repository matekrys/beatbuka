import { WERSJA_TESTOWA } from '../bramka/testowa';
import { useEffect, useState } from 'preact/hooks';
import { bramka, type KuponZapisany, type NowyKupon } from '../bramka';
import { Ikona } from '../komponenty/Ikona';
import { Okno } from '../komponenty/Okno';
import { Segment } from '../komponenty/Segment';
import { kiedy, kurs as fmtKurs } from '../logika/format';
import { idz, odswiezSesje, oknoLogowania, uzytkownik } from '../stan';
import { T } from '../teksty';
import { czytajLiczbe } from './filtr';

const Z = T.kupony.zapis;

/** Nowy kupon (z ekranu Kupony) albo poprawka zapisanego (z Historii). */
export type CelZapisu = { rodzaj: 'nowy'; kupon: NowyKupon; betbuilder: boolean } | { rodzaj: 'poprawka'; kupon: KuponZapisany };

const tekstKursu = (k: number) => fmtKurs(k);

export function OknoZapisu(p: { cel: CelZapisu | null; podatekDomyslny: number; onZamknij: () => void; onZapisano?: (k: KuponZapisany) => void }) {
  const cel = p.cel;
  const [kursT, setKursT] = useState('');
  const [stawkaT, setStawkaT] = useState('1');
  const [podatek, setPodatek] = useState<'12' | '0'>('12');
  const [zagrany, setZagrany] = useState<'tak' | 'nie'>('tak');
  const [stan, setStan] = useState<{ t: 'edycja' } | { t: 'zapis' } | { t: 'blad'; opis: string } | { t: 'ok'; kupon: KuponZapisany }>({ t: 'edycja' });

  useEffect(() => {
    if (!cel) return;
    setStan({ t: 'edycja' });
    if (cel.rodzaj === 'nowy') {
      setKursT(tekstKursu(cel.kupon.kurs));
      setStawkaT('1');
      setPodatek(p.podatekDomyslny ? '12' : '0');
      setZagrany('tak');
    } else {
      setKursT(tekstKursu(cel.kupon.kurs));
      setStawkaT(String(cel.kupon.stawka).replace('.', ','));
      setPodatek(cel.kupon.podatek ? '12' : '0');
      setZagrany(cel.kupon.zagrany ? 'tak' : 'nie');
    }
  }, [cel]);

  const u = uzytkownik.value;
  const kursL = czytajLiczbe(kursT);
  const stawka = czytajLiczbe(stawkaT);
  const kursOk = kursL >= 1.01 && kursL <= 1_000_000;
  const stawkaOk = stawka >= 0.01 && stawka <= 1000;
  const wygrana = kursOk && stawkaOk ? stawka * (podatek === '12' ? 0.88 : 1) * kursL : null;
  const wyliczony = cel ? (cel.rodzaj === 'nowy' ? cel.kupon.zdarzenia.reduce((a, z) => a * z.kurs, 1) : cel.kupon.kursWyliczony ?? null) : null;
  const limit = u?.limity.zapis;
  const poLimicie = cel?.rodzaj === 'nowy' && limit?.limit != null && limit.uzyte >= limit.limit;
  const pierwszyStart = cel?.rodzaj === 'nowy' ? cel.kupon.zdarzenia.map((z) => z.start_utc).sort()[0] : cel?.kupon.zdarzenia.map((z) => z.start).filter(Boolean).sort()[0];

  async function zapisz() {
    if (!cel || !kursOk || !stawkaOk) return;
    setStan({ t: 'zapis' });
    try {
      const k =
        cel.rodzaj === 'nowy'
          ? await bramka.zapiszKupon({ ...cel.kupon, kurs: Math.round(kursL * 100) / 100, stawka_j: stawka, podatek: podatek === '12' ? 12 : 0, zagrany: zagrany === 'tak' })
          : await bramka.poprawKupon(cel.kupon.id, { kurs: Math.round(kursL * 100) / 100, stawka_j: stawka, podatek: podatek === '12' ? 12 : 0, zagrany: zagrany === 'tak' });
      setStan({ t: 'ok', kupon: k });
      void odswiezSesje();
      p.onZapisano?.(k);
    } catch (e) {
      setStan({ t: 'blad', opis: (e as Error).message });
    }
  }

  const tytul = cel?.rodzaj === 'poprawka' ? Z.tytulPoprawa : Z.tytul;
  if (!cel) return <Okno otwarte={false} tytul={tytul} onZamknij={p.onZamknij}>{null}</Okno>;

  if (!u && cel.rodzaj === 'nowy') {
    return (
      <Okno
        otwarte
        tytul={Z.zaloguj}
        onZamknij={p.onZamknij}
        stopka={
          <>
            <button class="przycisk duch" onClick={p.onZamknij}>{Z.anuluj}</button>
            <button class="przycisk zloty" onClick={() => { p.onZamknij(); oknoLogowania.value = true; }}>{Z.zalogujPrzycisk}</button>
          </>
        }
      >
        <p class="mute">{Z.zalogujOpis}</p>
      </Okno>
    );
  }

  if (stan.t === 'ok') {
    return (
      <Okno
        otwarte
        tytul={cel.rodzaj === 'nowy' ? Z.zapisano : Z.poprawiono}
        onZamknij={p.onZamknij}
        stopka={
          <>
            <button class="przycisk duch" onClick={p.onZamknij}>{T.aplikacja.zamknij}</button>
            {cel.rodzaj === 'nowy' && <button class="przycisk zloty" onClick={() => { p.onZamknij(); idz('#/historia'); }}>{Z.doHistorii}</button>}
          </>
        }
      >
        <div class="zapis-ok">
          <span class="ikona-ok" aria-hidden="true"><Ikona n="check" /></span>
          <div>
            <p class="num"><b>{fmtKurs(stan.kupon.kurs)}</b> · {stan.kupon.stawka.toLocaleString('pl-PL')} j · {stan.kupon.zagrany ? Z.zagralem : Z.zapisuje}</p>
            <p class="mute">{Z.zapisanoOpis}</p>
          </div>
        </div>
      </Okno>
    );
  }

  const bb = cel.rodzaj === 'nowy' ? cel.betbuilder : cel.kupon.zdarzenia.some((z) => z.betbuilder);
  return (
    <Okno
      otwarte
      tytul={tytul}
      onZamknij={p.onZamknij}
      stopka={
        <>
          <button class="przycisk duch" onClick={p.onZamknij}>{Z.anuluj}</button>
          <button class="przycisk zloty" disabled={WERSJA_TESTOWA || !kursOk || !stawkaOk || stan.t === 'zapis' || poLimicie} title={WERSJA_TESTOWA ? T.test.zapisWylaczony : undefined} onClick={() => void zapisz()}>
            {stan.t === 'zapis' ? Z.zapisywanie : cel.rodzaj === 'nowy' ? Z.zapisz : Z.zapiszPoprawke}
          </button>
        </>
      }
    >
      <form class="formularz-zapisu" onSubmit={(e) => { e.preventDefault(); void zapisz(); }}>
        <p class="skrot-kuponu">
          <b>{cel.kupon.przedzial}</b> · {T.kupony.zdarzen(cel.kupon.zdarzenia.length)}: {[...new Set(cel.kupon.zdarzenia.map((z) => z.mecz))].join(', ')}
        </p>
        <div class="pole-zapisu">
          <label for="zapis-kurs">{Z.kurs}</label>
          <input id="zapis-kurs" class="num duze" inputMode="decimal" autoComplete="off" value={kursT} aria-invalid={!kursOk} aria-describedby="zapis-kurs-opis" onInput={(e) => setKursT((e.target as HTMLInputElement).value)} />
          <p id="zapis-kurs-opis" class={`opis-pola${bb ? ' uwaga-bb' : ''}`}>
            {!kursOk ? Z.zlyKurs : bb ? Z.kursBb : Z.kursOpis}
            {wyliczony != null && kursOk && <span class="num"> {Z.kursWyliczony(fmtKurs(wyliczony))}.</span>}
          </p>
        </div>
        <div class="pole-zapisu">
          <label for="zapis-stawka">{Z.stawka}</label>
          <div class="z-jednostka">
            <input id="zapis-stawka" class="num" inputMode="decimal" autoComplete="off" value={stawkaT} aria-invalid={!stawkaOk} onInput={(e) => setStawkaT((e.target as HTMLInputElement).value)} />
            <span>{Z.stawkaJ}</span>
          </div>
          {!stawkaOk && <p class="opis-pola blad-pola">{Z.zlaStawka}</p>}
        </div>
        <div class="pole-zapisu">
          <span class="etykieta-pola" id="zapis-podatek">{Z.podatek}</span>
          <Segment etykieta={Z.podatek} wartosc={podatek} onZmiana={setPodatek} opcje={[{ id: '12', nazwa: T.kupony.podatek12 }, { id: '0', nazwa: T.kupony.podatek0 }]} />
        </div>
        <div class="pole-zapisu">
          <span class="etykieta-pola">{Z.tryb}</span>
          <Segment etykieta={Z.tryb} wartosc={zagrany} onZmiana={setZagrany} opcje={[{ id: 'tak', nazwa: Z.zagralem }, { id: 'nie', nazwa: Z.zapisuje }]} />
          <p class="opis-pola">{Z.trybOpis}</p>
        </div>
        <div class="podsumowanie-zapisu">
          <span>{Z.wygrana}</span>
          <b class="num">{wygrana == null ? '—' : `${fmtKurs(wygrana)} j`}</b>
        </div>
        {pierwszyStart && <p class="opis-pola num">{Z.edycjaDo(kiedy(pierwszyStart))}</p>}
        {limit?.limit != null && cel.rodzaj === 'nowy' && <p class="opis-pola num">{Z.limitStan(limit.uzyte, limit.limit)}</p>}
        {poLimicie && <p class="komunikat-bledu" role="alert">{Z.limit(limit!.limit!)}</p>}
        {stan.t === 'blad' && <p class="komunikat-bledu" role="alert">{stan.opis}</p>}
        {bramka.rodzaj === 'atrapa' && <p class="opis-pola">{Z.demo}</p>}
        <button type="submit" hidden />
      </form>
    </Okno>
  );
}
