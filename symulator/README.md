# Symulator betbuildera (dla Etapu 5)

`symulator.ts` liczy łączną szansę kilku zdarzeń z jednego meczu. Bez zależności, działa w przeglądarce i w Node.

```ts
import { szansaLaczna, zdarzenieZTypu } from "../symulator/symulator.ts";

const typy = await (await fetch("typy.json")).json();
const mecz = typy.mecze[0];
const wybrane = [mecz.typy[0], mecz.typy[5]];                // wiersze z typy.json
const wynik = szansaLaczna(
  wybrane.map((t) => ({ zdarzenie: zdarzenieZTypu(typy.rynki, t), pewnosc: t[5] })),
  mecz.symulator,
  typy.symulator,
);
// wynik.szansa: łączna szansa betbuildera, wynik.wspolczynnik: >1 gdy zdarzenia się wspierają, <1 gdy wykluczają
```

- Model: opis w [`docs/kontrakty/typy.md`](../docs/kontrakty/typy.md#symulator-betbuilder-etap-5), wzorzec w Pythonie: `beatbuka/model/symulator.py`.
- 20 000 losowań to w przeglądarce około 100–300 ms na betbuilder. Przy szukaniu kuponów (Etap 5) warto liczyć
  jedną próbkę na mecz (`symuluj`) i rozliczać na niej wiele kombinacji, zamiast losować od nowa dla każdej.
- Losowanie jest deterministyczne (`ziarno`), więc ten sam kupon zawsze dostaje tę samą szansę.

Test zgodności z Pythonem (wzorzec w `wzorzec.json`, generuje go `python symulator/generuj_wzorzec.py`):

```
node --experimental-strip-types --test symulator/symulator.test.ts
```
