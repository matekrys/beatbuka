import { useState } from 'preact/hooks';
import { Ikona } from '../komponenty/Ikona';
import { Segment } from '../komponenty/Segment';
import { kurs, procent } from '../logika/format';
import { ustawienia } from '../stan';

const PRZEDZIALY = [
  { id: '2.5-3.5', nazwa: '2,5–3,5', srodek: 3 },
  { id: '3.5-5', nazwa: '3,5–5', srodek: 4.2 },
  { id: '5-10', nazwa: '5–10', srodek: 7 },
  { id: '100+', nazwa: '100+', srodek: 120 },
  { id: 'wlasny', nazwa: 'Własny', srodek: 6 },
] as const;
type P = (typeof PRZEDZIALY)[number]['id'];

export function EkranKupony() {
  const [p, setP] = useState<P>('2.5-3.5');
  const pod = ustawienia.value.podatek;
  const przedzial = PRZEDZIALY.find((x) => x.id === p)!;
  const wygrana = (1 - pod) * przedzial.srodek;

  return (
    <>
      <div class="naglowek-ekranu">
        <div>
          <h1>Kupony</h1>
          <p>Najwyższa szansa trafienia przy kursie w wybranym przedziale, plus 2 alternatywy.</p>
        </div>
      </div>
      <div class="kontrolki" style={{ justifyContent: 'space-between' }}>
        <Segment etykieta="Przedział kursu" wartosc={p} onZmiana={setP} opcje={PRZEDZIALY.map(({ id, nazwa }) => ({ id, nazwa }))} />
        <Segment
          etykieta="Podatek od stawki"
          wartosc={pod === 0.12 ? '12' : '0'}
          onZmiana={(v) => (ustawienia.value = { ...ustawienia.value, podatek: v === '12' ? 0.12 : 0 })}
          opcje={[
            { id: '12', nazwa: 'Podatek 12%' },
            { id: '0', nazwa: 'Bez podatku' },
          ]}
        />
      </div>

      <section class="karta etap5" style={{ marginTop: 20 }} aria-labelledby="etap5-t">
        <div style={{ position: 'relative' }}>
          <span class="znacznik">Etap 5 · w budowie</span>
          <h2 id="etap5-t" style={{ marginTop: 14 }}>Składanie kuponów jeszcze się buduje</h2>
          <p>
            Przeglądarka sama złoży kupon z typów, które widzisz na ekranie Typy. Bez limitów i bez czekania na serwer.
          </p>
          <ul>
            <li><Ikona n="check" /> Kurs łączny w przedziale {przedzial.nazwa}, najwyższa szansa trafienia, przy remisie wyższe value.</li>
            <li><Ikona n="check" /> Betbuilder z jednego meczu liczony symulacją, bo zdarzenia w meczu są powiązane.</li>
            <li><Ikona n="check" /> 2 alternatywy różniące się co najmniej 2 zdarzeniami.</li>
            <li><Ikona n="check" /> „Zagraj / zapisz”: kurs z Superbetu do poprawienia, stawka w j, zagrany albo tylko zapisany.</li>
          </ul>
        </div>
        <div class="makieta" aria-label="Podgląd karty kuponu">
          <div class="naglowek-kuponu">
            <div>
              <small class="mute">kurs łączny</small>
              <div class="duzy">{przedzial.id === '100+' ? '120,00' : kurs(przedzial.srodek)}</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <small class="mute">szansa</small>
              <div class="kurs" style={{ fontSize: 28 }}>{procent(0.93 / przedzial.srodek, przedzial.id === '100+' ? 1 : 0)}</div>
            </div>
          </div>
          {[0.72, 0.58, 0.66].map((w, i) => (
            <div class="rz" key={i} aria-hidden="true">
              <span class="szary-pasek" style={{ width: `${w * 100}%` }} />
              <span class="szary-pasek" style={{ width: 44 }} />
            </div>
          ))}
          <p class="wzor">
            Za 1j: 1 × {pod === 0.12 ? '0,88' : '1,00'} × {przedzial.id === '100+' ? '120,00' : kurs(przedzial.srodek)} = <b>{kurs(przedzial.id === '100+' ? (1 - pod) * 120 : wygrana)} j</b>
          </p>
          <button class="przycisk" disabled title="Dostępne w Etapie 5">
            Zagraj / zapisz · Etap 5
          </button>
        </div>
      </section>
      <p class="mute" style={{ fontSize: 13, marginTop: 12 }}>
        Przełącznik podatku zapamiętuje się w tej przeglądarce i zmienia value na ekranie Typy. Każdy zapisany kupon zapamięta podatek z chwili zapisu.
      </p>
    </>
  );
}
