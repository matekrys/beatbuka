// Przełącznik „Siła drużyn i rynek (Zalecany) | Same pokrycia”: jeden wspólny stan ekranów Typy, Mecz i Kupony (stan.modelKuponow).
import { modelKuponow, type ModelKuponow } from '../stan';
import { T } from '../teksty';
import { Objasnienie } from './Liczby';
import { Segment } from './Segment';

const K = T.kupony;

/** `opis`: opis modelu pod przełącznikiem; `objasnienie`: ten sam opis w dymku (i), gdy ekran ma być zwarty (Kupony). */
export function PrzelacznikModelu({ opis, odstep, objasnienie }: { opis?: boolean; odstep?: boolean; objasnienie?: boolean }) {
  const m = modelKuponow.value;
  return (
    <div class={`przelacznik-modelu${odstep ? " z-odstepem" : ""}${objasnienie ? " zwarty" : ""}`}>
      <span class="segment-z-i">
        <Segment
          etykieta={K.model}
          wartosc={m}
          onZmiana={(v: ModelKuponow) => (modelKuponow.value = v)}
          opcje={[
            { id: 'stat', nazwa: K.modele.stat, plakietka: K.zalecany },
            { id: 'pokrycia', nazwa: K.modele.pokrycia },
          ]}
        />
        {objasnienie && <Objasnienie tekst={K.modelOpis[m]} etykieta={K.modelEtykieta} />}
        {m === 'pokrycia' && !opis && !objasnienie && <Objasnienie tekst={T.pokrycia.modelPokrycZawyza} etykieta={T.pokrycia.modelPokrycZawyzaEtykieta} />}
      </span>
      {opis && <p class="opis-filtra">{K.modelOpis[m]}</p>}
    </div>
  );
}
