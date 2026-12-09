# Wersja testowa „konta”: monotoniczność kuponów, progi 70–90%, BetBuilder do 2 zdarzeń (2026-12-09)

Oferta z gałęzi `dane` z 2026-12-09 (typy.json wygenerowany 04:40 UTC, 81 meczów), okres „Dziś”, rodzaj „Dowolny”,
min. kurs zdarzenia 1,20, liczone w Node (`kupony/kupony.ts`, ten sam kod co Web Worker strony i CLI kuponów apki).
Szansa po korekcie (`kupony/korekta.json`, jak na stronie), w nawiasie surowa.

## Problem A: przykład autora

| Filtr („Siła drużyn i rynek”, 2,5–3,5) | Przed | Po |
|---|---|---|
| Pewność: dowolna (przed) / od 70% (po) | kurs 2,51, szansa 45,9% (52,0%), 2 zdarzenia: 69% i 75% (BetBuilder) | kurs 2,61, szansa 48,5% (55,0%), 4 zdarzenia: 82, 83, 83, 80% (2 BetBuildery po 2) |
| Pewność od 80% | kurs 2,61, szansa 48,5% (55,0%) | kurs 2,61, szansa 48,5% (55,0%) |

**Przyczyna.** Beam search trzyma 200 częściowych kuponów na krok i ocenia je ilorazem „ln szansy / ln kursu”.
Przy luźniejszym filtrze dochodzi więcej zdarzeń i więcej grup BetBuildera (do 4 zdarzeń z meczu), które przy
częściowym kuponie wyglądają lepiej, zajmują miejsca w beamie i wypychają ścieżki prowadzące do najlepszego kuponu.
Ostrzejszy filtr tych „wabików” nie ma, więc znajduje lepszy kupon. To cecha heurystyki, nie danych: zbiór kuponów
„od 80%” jest podzbiorem zbioru „dowolna”.

**Metoda (wybrana po pomiarze).** Najlepszy kupon to najlepszy wynik z kilku przebiegów: filtr użytkownika i każdy
ostrzejszy wariant (wyższe progi 75/80/85/90%, mniejsze grupy BetBuilder, przy „Dowolny” też „Bez BetBuildera”
i „Tylko BetBuilder”; `warianty()` w `kupony/kupony.ts`). Każdy kupon ostrzejszego wariantu spełnia filtr luźniejszy,
więc luźniejszy filtr ma zawsze co najmniej te same kandydaty: monotoniczność jest gwarantowana, nie tylko
„zwykle zachodzi”. Żeby przebiegi zmieściły się w czasie, przeszukiwanie przyspieszone: wybór 200 najlepszych stanów
kopcem zamiast sortowania wszystkich potomków (do 140 tys. na krok), pamięć wspólnych trafień grup meczu na próbce
symulatora (wspólna dla przebiegów), lekka pula kuponów. Wynik pojedynczego przebiegu bez zmian (sprawdzone na tej
ofercie: te same kupony przy 200).

Odrzucone po pomiarze: szerszy beam (600) zmienia wynik tylko w 100+ i kosztuje 3–5× więcej czasu (Same pokrycia,
100+: 5,9 s), a monotoniczności nie gwarantuje; przeszukiwanie dokładne nie mieści się w czasie przy 700 kandydatach.

**Test własności** (`kupony/kupony.test.ts`): 12 losowych ofert syntetycznych i fixture z prawdziwej oferty
2026-12-03 (oba modele), przedziały 2,5–3,5 / 3,5–5 / 5–10: szansa(najlepszy | luźniejszy) ≥ szansa(najlepszy | ostrzejszy)
dla progów 70→90%, „Dowolny” wobec „Bez” i „Tylko BetBuilder”, BetBuilder 4 ≥ 3 ≥ 2. Test liczy wąskim beamem (10),
żeby łatwiej łapał zgubione kupony: na starym kodzie oba testy monotoniczności padają, na nowym przechodzą.

## Najlepszy kupon przed i po: oba modele, 4 przedziały

Przed: pewność od 70% (domyślna), grupy BetBuilder do 4 zdarzeń, jeden przebieg. Po: pewność od 70%, BetBuilder do 2
zdarzeń (nowe domyślne), przebiegi z wariantami. BB = liczba BetBuilderów na kuponie (w nawiasie największa grupa).
Czas: jedno liczenie przedziału, próbki symulatora już w pamięci (jak w Workerze po pierwszym zapytaniu; pierwsze
zapytanie dokłada ok. 0,6–0,9 s symulacji meczów).

| Model | Przedział | Kurs przed | Szansa przed | Zdarzeń | BB | Czas [ms] | Kurs po | Szansa po | Zdarzeń | BB | Czas [ms] |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Siła drużyn i rynek | 2,5–3,5 | 2,61 | 48,5% (55,0%) | 4 | 2 (maks. 2) | 220 | 2,61 | 48,5% (55,0%) | 4 | 2 (maks. 2) | 173 |
| Siła drużyn i rynek | 3,5–5 | 3,57 | 37,0% (41,9%) | 5 | 2 (maks. 2) | 521 | 3,57 | 37,0% (41,9%) | 5 | 2 (maks. 2) | 155 |
| Siła drużyn i rynek | 5–10 | 5,15 | 28,5% (32,2%) | 7 | 2 (maks. 4) | 885 | 5,00 | 27,7% (31,4%) | 7 | 3 (maks. 2) | 227 |
| Siła drużyn i rynek | 100+ | brak | – | – | – | 2969 | 103,02 | 1,5% (1,7%) | 20 | 10 (maks. 2) | 410 |
| Same pokrycia | 2,5–3,5 | 2,61 | 74,2% (84,0%) | 2 | 1 (maks. 2) | 294 | 2,66 | 78,8% (89,2%) | 4 | 2 (maks. 2) | 411 |
| Same pokrycia | 3,5–5 | 3,60 | 74,2% (84,0%) | 3 | 1 (maks. 3) | 247 | 3,94 | 74,1% (83,9%) | 6 | 3 (maks. 2) | 386 |
| Same pokrycia | 5–10 | 6,42 | 66,2% (75,0%) | 3 | 1 (maks. 3) | 209 | 5,07 | 70,1% (79,4%) | 6 | 3 (maks. 2) | 450 |
| Same pokrycia | 100+ | 102,16 | 17,1% (19,4%) | 20 | 4 (maks. 4) | 5867 | 101,38 | 20,6% (23,3%) | 14 | 0 | 1423 |

Wnioski:
- „Siła drużyn i rynek”: 2,5–3,5 i 3,5–5 bez zmian; 5–10 szansa niższa o 0,8 pp., bo grupa 4 zdarzeń z jednego meczu
  nie jest już dozwolona (decyzja C), w zamian 3 BetBuildery po 2; 100+ ma teraz kupon (1,5%), wcześniej „brak”.
- „Same pokrycia”: 2,5–3,5 +4,6 pp., 5–10 +3,9 pp., 100+ +3,5 pp.; 3,5–5 −0,1 pp. (wcześniej grupa 3 zdarzeń).
- Żaden BetBuilder po zmianie nie ma więcej niż 2 zdarzeń.
- Czasy po: 0,15–0,45 s w przedziałach 2,5–10, 100+ 0,4–1,4 s (Node 22; Chromium ma ten sam silnik V8, w przeglądarce osobno nie mierzone),
  w limicie 2 s / 4 s. Najdłuższy przypadek, „Same pokrycia” 100+ od 70%: 1,1–1,4 s (przed: 5,7–5,9 s).

## Progi pewności i BetBuilder (B, C)

- Kupony, oba modele: Pewność od 70% (domyślnie) | 75% | 80% | 85% | 90%, bez „dowolna”. Zapisane w przeglądarce
  „dowolna” albo próg poniżej 70% wraca do 70% (`naprawProg` w `naprawFiltryKuponow`), próg spoza listy w dół do
  najbliższego progu. Typy bez zmian.
- Nowe pole „Zdarzeń w BetBuilderze” (na ekranie „BetBuilder: do 2 | 3 | 4”, ukryte przy „Bez BetBuildera”),
  domyślnie 2; filtr `maksBB` algorytmu (domyślnie `MAKS_BB` = 2). Kupony apki: `maksBB: 2` w filtrze kombinacji
  (`beatbuka/bramka.py`, `MAKS_BB_APKI`).
- Kurs orientacyjny przy silnie powiązanych zdarzeniach nadal bywa wyższy niż w Superbecie: limit 2 zdarzeń zmniejsza
  rozjazd, objaśnienie „Rodzaj kuponu” mówi o tym wprost. Korekta samego kursu wymagałaby danych z Superbetu o kursach
  BetBuildera (osobna decyzja).

Zrzuty: `docs/zrzuty/test-konta/kupony-filtry-1440.webp`, `kupony-filtry-390.webp`.

## Bez kontroli rynkiem poza kuponami (decyzja autora 2026-12-09)

Zdarzenia z flagą „brak_rynku” nie wchodzą do kuponów w obu modelach, także do BetBuildera (strona i kupony apki,
ten sam kod). Odwołany wyjątek z 2026-12-03 (BetBuilder, gdy wszystkie okna pokryć ≥ 70%). Typy i Mecz bez zmian.
Powrót statystyki: wpis w `kupony/bez-rynku.json` (dziś pusta lista), gdy kalibracja na żywo ma ≥ 500 rozliczonych
typów bez rynku tej statystyki i trzyma zapowiedź w ±3 pp. (README).

Uzasadnienie (kalibracja na żywo 2–8.12, `data/kalibracja/rozliczone/2026-12.csv` na main, liczby od kierownika):
bez rynku zapowiedź 80–90% weszła w 71%, 70–80% w 65,8%; strzały 77→66,5%, faule 82→55%, obrony 80→70%;
z rynkiem wszystko w ±3 pp.

**Pula kuponowa** (ta sama oferta, Dziś, od 70%, min. kurs 1,20):

| Model | Zdarzeń przed | w tym bez rynku | Zdarzeń po |
|---|---|---|---|
| Siła drużyn i rynek | 232 | 52 (celne 16, strzaly 28, czerwone 2, kartki 3, gole 3) | 180 |
| Same pokrycia | 732 | 203 (kartki 14, celne 54, strzaly 95, czerwone 5, faule 8, gole 21, rozne 6) | 529 |

**Najlepszy kupon przed i po** (przed = poprzedni commit tej gałęzi: monotoniczność, BB do 2; szansa po korekcie;
„bez r.” = zdarzeń bez kontroli rynkiem na kuponie):

| Model | Przedział | Kurs przed | Szansa przed | Zdarzeń | BB | bez r. | Czas [ms] | Kurs po | Szansa po | Zdarzeń | BB | bez r. | Czas [ms] |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Siła drużyn i rynek | 2,5–3,5 | 2,61 | 48,5% | 4 | 2 | 4 | 151 | 2,53 | 40,0% | 4 | 1 | 0 | 154 |
| Siła drużyn i rynek | 3,5–5 | 3,57 | 37,0% | 5 | 2 | 4 | 196 | 3,52 | 29,3% | 5 | 1 | 0 | 215 |
| Siła drużyn i rynek | 5–10 | 5,00 | 27,7% | 7 | 3 | 6 | 314 | 5,01 | 21,2% | 7 | 2 | 0 | 347 |
| Siła drużyn i rynek | 100+ | 103,02 | 1,5% | 20 | 10 | 9 | 513 | 100,07 | 1,2% | 20 | 6 | 0 | 421 |
| Same pokrycia | 2,5–3,5 | 2,66 | 78,8% | 4 | 2 | 0 | 233 | 2,66 | 78,8% | 4 | 2 | 0 | 220 |
| Same pokrycia | 3,5–5 | 3,94 | 74,1% | 6 | 3 | 0 | 526 | 3,94 | 74,1% | 6 | 3 | 0 | 433 |
| Same pokrycia | 5–10 | 5,07 | 70,1% | 6 | 3 | 0 | 553 | 5,07 | 70,1% | 6 | 3 | 0 | 546 |
| Same pokrycia | 100+ | 101,38 | 20,6% | 14 | 0 | 2 | 1613 | 100,05 | 21,0% | 20 | 9 | 0 | 1353 |

Wnioski:
- „Siła drużyn i rynek” traci najwięcej: najlepsze kupony stały na BetBuilderach ze strzałami i celnymi bez rynku.
  Szansa po korekcie spada o 6–8 pp. (2,5–3,5: 48,5 → 40,0%, 3,5–5: 37,0 → 29,3%, 5–10: 27,7 → 21,2%, 100+: 1,5 → 1,2%).
  To spadek zapowiedzi, nie realnej szansy: wcześniejsze kupony liczyły na zawyżone pewności bez rynku.
- „Same pokrycia”: 2,5–10 bez zmian (najlepsze kupony i tak nie miały zdarzeń bez rynku); 100+ 20,6 → 21,0%. Lepszy
  wynik przy mniejszej puli to szum przeszukiwania (beam), gwarancja monotoniczności dotyczy progów, BB i rodzaju kuponu.
- Czasy bez istotnej zmiany (mniejsza pula).
