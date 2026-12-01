import { useState } from 'preact/hooks';
import { Ikona } from '../komponenty/Ikona';
import { Segment } from '../komponenty/Segment';
import { kurs, procent } from '../logika/format';
import { ustawienia } from '../stan';
import { T } from '../teksty';

const K = T.kupony;

const PRZEDZIALY = [
  { id: '2.5-3.5', nazwa: '2,5–3,5', srodek: 3 },
  { id: '3.5-5', nazwa: '3,5–5', srodek: 4.2 },
  { id: '5-10', nazwa: '5–10', srodek: 7 },
  { id: '100+', nazwa: '100+', srodek: 120 },
  { id: 'wlasny', nazwa: T.kupony.wlasny, srodek: 6 },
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
          <h1>{K.tytul}</h1>
          <p>{K.opis}</p>
        </div>
      </div>
      <div class="kontrolki" style={{ justifyContent: 'space-between' }}>
        <Segment etykieta={K.przedzial} wartosc={p} onZmiana={setP} opcje={PRZEDZIALY.map(({ id, nazwa }) => ({ id, nazwa }))} />
        <Segment
          etykieta={K.podatek}
          wartosc={pod === 0.12 ? '12' : '0'}
          onZmiana={(v) => (ustawienia.value = { ...ustawienia.value, podatek: v === '12' ? 0.12 : 0 })}
          opcje={[
            { id: '12', nazwa: K.podatek12 },
            { id: '0', nazwa: K.podatek0 },
          ]}
        />
      </div>

      <section class="karta etap5" style={{ marginTop: 20 }} aria-labelledby="etap5-t">
        <div style={{ position: 'relative' }}>
          <span class="znacznik">{K.wkrotce}</span>
          <h2 id="etap5-t" style={{ marginTop: 14 }}>{K.modulTytul}</h2>
          <p>{K.modulOpis}</p>
          <ul>
            {K.cechy(przedzial.nazwa).map((c) => (
              <li key={c}><Ikona n="check" /> {c}</li>
            ))}
          </ul>
        </div>
        <div class="makieta" aria-label={K.podglad}>
          <div class="naglowek-kuponu">
            <div>
              <small class="mute">{K.kursLaczny}</small>
              <div class="duzy">{przedzial.id === '100+' ? '120,00' : kurs(przedzial.srodek)}</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <small class="mute">{K.szansa}</small>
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
            {K.wygrana}: 1 × {pod === 0.12 ? '0,88' : '1,00'} × {przedzial.id === '100+' ? '120,00' : kurs(przedzial.srodek)} = <b>{kurs(przedzial.id === '100+' ? (1 - pod) * 120 : wygrana)} j</b>
          </p>
          <button class="przycisk" disabled title={K.wkrotce}>
            {K.zapisz}
          </button>
        </div>
      </section>
      <p class="mute" style={{ fontSize: 13, marginTop: 12 }}>{K.przelacznikOpis}</p>
    </>
  );
}
