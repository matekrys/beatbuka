# Model kontra pokrycia_v1 (sezon 2025/26)

Te same mecze (ligi z football-data), te same 268 174 zdarzeń (gole, rożne, kartki), ta sama reguła rozliczenia. Model: prognoza z sił drużyn z meczów sprzed tygodnia, bez rynku i bez korekty kalibracji. pokrycia_v1: minimum wygładzonych okien (f5, f10, dom/wyjazd 5 i 10, H2H przy n ≥ 3).

## Kalibracja

| Przedział | Model: typów | Model: śr. pewność | Model: skuteczność | v1: typów | v1: śr. pewność | v1: skuteczność |
| --- | --- | --- | --- | --- | --- | --- |
| 0–10% | 5845 | 6.9% | 6.5% | 18625 | 8.1% | 19.3% |
| 10–20% | 10520 | 15.9% | 16.8% | 48674 | 14.6% | 33.7% |
| 20–30% | 29506 | 25.5% | 25.8% | 64338 | 26.8% | 46.8% |
| 30–40% | 31544 | 35.1% | 35.6% | 15790 | 33.8% | 50.9% |
| 40–50% | 39557 | 45.2% | 45.6% | 53709 | 42.3% | 62.6% |
| 50–60% | 42329 | 54.9% | 54.6% | 46019 | 55.2% | 72.2% |
| 60–70% | 40123 | 65.1% | 64.9% | 8627 | 65.5% | 79.3% |
| 70–80% | 42066 | 74.6% | 74.4% | 10056 | 71.8% | 85.6% |
| 80–90% | 19192 | 84.2% | 83.9% | 2336 | 83.6% | 92.5% |
| 90–100% | 7492 | 92.9% | 93.1% | – | – | – |

Log-loss: model **0.5954**, v1 **0.7159**. Brier: model 0.2051, v1 0.2504 (mniej = lepiej).

## Typy z pewnością ≥ 70%

| Wariant | Grupa | Typów | Skuteczność | Śr. pewność |
| --- | --- | --- | --- | --- |
| model | gole | 36109 | 80.1% | 80.0% |
| model | rozne | 24447 | 77.7% | 78.6% |
| model | kartki | 8194 | 78.8% | 78.4% |
| model | razem | 68750 | 79.1% | 79.3% |
| pokrycia_v1 | gole | 7833 | 89.3% | 74.8% |
| pokrycia_v1 | rozne | 2890 | 82.6% | 72.5% |
| pokrycia_v1 | kartki | 1669 | 83.2% | 72.7% |
| pokrycia_v1 | razem | 12392 | 86.9% | 74.0% |
| hybryda: model ≥ 70% i v1 ≥ 60% | gole | 11430 | 86.9% | 86.2% |
| hybryda: model ≥ 70% i v1 ≥ 60% | rozne | 5386 | 82.3% | 82.6% |
| hybryda: model ≥ 70% i v1 ≥ 60% | kartki | 2520 | 83.0% | 80.8% |
| hybryda: model ≥ 70% i v1 ≥ 60% | razem | 19336 | 85.1% | 84.5% |
| oba ≥ 70% | gole | 7680 | 89.7% | 88.9% |
| oba ≥ 70% | rozne | 2784 | 83.3% | 84.3% |
| oba ≥ 70% | kartki | 1489 | 83.7% | 81.6% |
| oba ≥ 70% | razem | 11953 | 87.5% | 86.9% |

## Kupony na kursach zamknięcia (jeden kupon dziennie w przedziale, bez podatku)

Rynki z kursami w historii: 1X2, podwójna szansa (kurs wyliczony z kursów 1X2), O/U 2,5 i handicap azjatycki, średnia rynku z football-data. Jedno zdarzenie na mecz (bez betbuilderów). Wysokie pewności v1 (np. powyżej 1,5 gola, rożne) nie mają kursów w historii, więc ten test jest dla v1 trudny.

| Wariant | Przedział | Kuponów | Wygrane | ROI |
| --- | --- | --- | --- | --- |
| model | 2,5–3,5 | 227 | 77 | -24.1% |
| model | 3,5–5,0 | 225 | 69 | -17.4% |
| model | 5,0–10,0 | 218 | 42 | -14.6% |
| pokrycia_v1 | 2,5–3,5 | 46 | 18 | -3.4% |
| pokrycia_v1 | 3,5–5,0 | 32 | 8 | -22.2% |
| pokrycia_v1 | 5,0–10,0 | 18 | 1 | -82.2% |
| hybryda (model + v1 ≥ 0,60) | 2,5–3,5 | 52 | 18 | -21.7% |
| hybryda (model + v1 ≥ 0,60) | 3,5–5,0 | 40 | 11 | -34.8% |
| hybryda (model + v1 ≥ 0,60) | 5,0–10,0 | 32 | 7 | -16.6% |

## Werdykt

- **Kalibracja:** model trzyma deklarowaną pewność w każdym przedziale (różnica ≤ 0,5 pp). pokrycia_v1 jako
  liczba jest zaniżona o 10–20 pp (deklaruje 72%, wchodzi 86%), bo minimum z wielu małych okien jest z natury
  ostrożne. Jako „pewność %” dla użytkownika v1 wprowadza w błąd, jako ranking działa.
- **Selekcja przy tej samej skuteczności:** v1 ≥ 0,70 daje 12 392 typów ze skutecznością 86,9%; model z
  p ≥ 0,80 daje 26 684 typów ze skutecznością ~86,5% (z tabeli kalibracji). Model znajduje dwa razy więcej
  typów tej samej jakości.
- **Hybryda:** filtr „najsłabszego ogniwa” nic nie dokłada do pewności modelu (typy, które przechodzą oba
  progi, wchodzą tak, jak przewiduje model: 87,5% przy deklarowanych 86,9%). Nie włączam go.
- **Kupony na kursach zamknięcia:** wszystkie warianty tracą; v1 w przedziale 2,5–3,5 ma najlepszy wynik
  (−3,4%), ale na 46 kuponach, czyli w granicach przypadku (błąd standardowy ROI przy tej liczbie to ok. ±20 pp).
  Kursy zamknięcia to najtrudniejszy przeciwnik; maksymalizacja szansy kuponu nie szuka value i na takich
  kursach musi tracić mniej więcej marżę na każdej nodze.
