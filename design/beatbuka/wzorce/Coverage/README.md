# Coverage

Pokrycie = w ilu z ostatnich N meczów dana linia by weszła. To serce BeatBuka: każdy kurs może mieć obok swój dowód.

Trzy formy, od najdokładniejszej:
1. **Segmenty** `bb-segs` – jeden słupek na mecz, od najstarszego (lewo) do ostatniego (prawo). Trafienie: wysoki słupek `hit`; pudło: niski `miss`; zwrot/brak danych: średni `ink-faint`. Wysokość różni się, żeby czytało się to bez koloru (daltonizm).
2. **Pasek** `bb-meter` + **procent** `bb-pct` – gdy liczy się tylko wynik (lista linii, kafel).
3. **Mini-pasek w kaflu** `bb-odds__cov` – 3px, gdy miejsca brak.

Progi (stałe w całej aplikacji): `t-hi` ≥ 70% → `hit`; `t-mid` 40–69% → `mid`; `t-lo` < 40% → `miss`.

Zawsze podawaj próbę: „8/10”, nie samo „80%”. Przy próbie < 5 meczów pokaż ostrzeżenie „Mała próba”. Forma: Z (zwycięstwo) / R (remis) / P (porażka), najnowszy mecz po prawej.

Pokrycie opisuje przeszłość – w UI nie piszemy „pewniak” ani „gwarantowane”.
