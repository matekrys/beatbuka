// Przełącznik „Siła drużyn i rynek (Zalecany) | Same pokrycia”: jeden wspólny stan ekranów Typy, Mecz i Kupony (stan.modelKuponow).
import { modelKuponow, type ModelKuponow } from '../stan';
import { T } from '../teksty';
import { Objasnienie } from './Liczby';
import { Segment } from './Segment';

const K = T.kupony;

export function PrzelacznikModelu({ opis, odstep }: { opis?: boolean; odstep?: boolean }) {
  const m = modelKuponow.value;
  return (
    <div class={`przelacznik-modelu${odstep ? " z-odstepem" : ""}`}>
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
        {m === 'pokrycia' && !opis && <Objasnienie tekst={T.pokrycia.modelPokrycZawyza} etykieta={T.pokrycia.modelPokrycZawyzaEtykieta} />}
      </span>
      {opis && <p class="opis-filtra">{K.modelOpis[m]}</p>}
    </div>
  );
}
