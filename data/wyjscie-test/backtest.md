# test/betbuilder: tylko BetBuildery, które da się złożyć, i prawdziwy łączny kurs

Porównanie reguły: dane z przebiegu 2026-12-13 16:08 czasu polskiego (`typy.json` z gałęzi `dane`, 48 meczów ze zdarzeniami do kuponów),
zegar 16:10. Stara = `main`, nowa = `test/betbuilder`, obie tym samym skryptem (`zlozKupony` z każdej wersji) i z domyślnymi filtrami strony
(pewność automatyczna, min. kurs 1,15, rozmiar BetBuildera „Dowolnie”). Szansa w modelu „Siła drużyn i rynek” po korekcie.
Badanie kursów: zapytania na żywo 2026-12-13, najwyżej 1 na sekundę, bez logowania.

## Najważniejsze

- **20 ze 108 kuponów starej wersji (19%) zawierało BetBuilder, którego nie dało się złożyć.** W nowej: 0.
- **Żadna z 36 kombinacji nie została bez kuponu**, każda dalej ma najlepszy kupon i 2 alternatywy.
- Najlepszy kupon zmienił się tylko tam, gdzie stary był niemożliwy do postawienia. Alternatywy zmieniły się częściej.
- Zestawy zbudowane z listy naprawdę przechodzą: 168 z 168 losowych i 123 ze 123 z gotowych kuponów.
- Kurs orientacyjny zwykle był za wysoki: prawdziwy to typowo 91–97% orientacyjnego, a przy 6 przypadkowych zdarzeniach 74%.

## Ile zdarzeń wypada z grup BetBuilder

Wszystkie 48 meczów miały znaną listę. Na liście jest 6799 z 7757 zdarzeń (88%), więc z grup wypada 958 (12%). Pojedynczo grają dalej.

| Rodzaj | Zdarzeń | Spoza listy |
| --- | ---: | ---: |
| wynik (z handicapami) | 1671 | 659 (39%) |
| gole | 2467 | 241 (10%) |
| rożne | 1188 | 50 (4%) |
| kartki | 686 | 8 (1%) |
| strzały, strzały celne, faule | 1745 | 0 |

| Pula kuponów (kurs od 1,15) | od 70% | od 80% | od 90% |
| --- | ---: | ---: | ---: |
| Siła drużyn i rynek | 64 z 940 | 23 z 349 | 0 z 0 |
| Same pokrycia | 221 z 2194 | 93 z 872 | 24 z 154 |

## Jak zmieniają się kupony

| Model | Rodzaj | Stare kupony nie do złożenia | w tym najlepszy | Średnia szansa najlepszego | Średnia szansa wszystkich |
| --- | --- | ---: | ---: | --- | --- |
| Siła drużyn i rynek | Dowolny | 2 z 18 | 0 z 6 | 31,9% → 31,9% | 29,0% → 29,0% |
| Siła drużyn i rynek | Tylko BetBuilder | 4 z 18 | 2 z 6 | 27,0% → 29,0% | 27,6% → 28,0% |
| Same pokrycia | Dowolny | 7 z 18 | 0 z 6 | 90,1% → 90,1% | 83,8% → 82,9% |
| Same pokrycia | Tylko BetBuilder | 7 z 18 | 0 z 6 | 89,2% → 89,2% | 81,7% → 81,1% |

„Bez BetBuildera”: wszystkie 12 kombinacji (36 kuponów) bez żadnej zmiany.

Każda komórka: najlepszy kupon i 2 alternatywy (kurs · szansa · mecze / zdarzenia). ✗ = kupon z BetBuilderem, którego nie dało się złożyć.
Kursy BetBuildera w tej tabeli są w obu wersjach orientacyjne, żeby było widać skutek samej reguły.

| Model | Termin | Cel | Rodzaj | Stara | Nowa |
| --- | --- | --- | --- | --- | --- |
| Siła drużyn i rynek | Dziś | ~2,5 | Dowolny | 2,52 · 41,7% · 5 m. / 7 zd.<br>2,52 · 38,0% · 6 m. / 6 zd.<br>2,52 · 35,1% · 6 m. / 6 zd. | 2,52 · 41,7% · 5 m. / 7 zd.<br>2,52 · 38,0% · 6 m. / 6 zd.<br>2,52 · 35,1% · 6 m. / 6 zd. |
| Siła drużyn i rynek | Dziś | ~2,5 | Tylko BetBuilder | 2,65 · 33,3% · 3 m. / 7 zd. ✗<br>2,51 · 38,8% · 3 m. / 6 zd.<br>2,51 · 38,3% · 3 m. / 6 zd. | 2,52 · 38,8% · 3 m. / 6 zd.<br>2,50 · 38,0% · 3 m. / 6 zd.<br>2,54 · 36,0% · 2 m. / 5 zd. |
| Siła drużyn i rynek | Dziś | ~3,5 | Dowolny | 3,51 · 31,2% · 7 m. / 9 zd.<br>3,50 · 26,3% · 7 m. / 8 zd.<br>3,51 · 30,0% · 5 m. / 7 zd. | 3,51 · 31,2% · 7 m. / 9 zd.<br>3,50 · 26,3% · 7 m. / 8 zd.<br>3,51 · 30,0% · 5 m. / 7 zd. |
| Siła drużyn i rynek | Dziś | ~3,5 | Tylko BetBuilder | 3,52 · 27,2% · 4 m. / 8 zd.<br>3,54 · 27,2% · 4 m. / 8 zd. ✗<br>3,53 · 26,8% · 3 m. / 7 zd. | 3,52 · 27,2% · 4 m. / 8 zd.<br>3,54 · 27,2% · 4 m. / 8 zd.<br>3,53 · 26,8% · 3 m. / 7 zd. |
| Siła drużyn i rynek | Dziś | ~5 | Dowolny | 5,03 · 22,1% · 9 m. / 12 zd.<br>5,25 · 16,4% · 10 m. / 11 zd. ✗<br>5,01 · 21,0% · 7 m. / 9 zd. | 5,03 · 22,1% · 9 m. / 12 zd.<br>5,47 · 16,0% · 10 m. / 11 zd.<br>5,01 · 21,0% · 7 m. / 9 zd. |
| Siła drużyn i rynek | Dziś | ~5 | Tylko BetBuilder | 5,03 · 19,2% · 4 m. / 10 zd.<br>5,05 · 18,1% · 5 m. / 11 zd. ✗<br>5,06 · 18,0% · 4 m. / 9 zd. | 5,03 · 19,2% · 4 m. / 10 zd.<br>5,11 · 18,1% · 5 m. / 11 zd.<br>5,03 · 17,9% · 4 m. / 9 zd. |
| Siła drużyn i rynek | 72 h | ~2,5 | Dowolny | 2,52 · 42,2% · 5 m. / 7 zd.<br>2,52 · 38,6% · 6 m. / 6 zd.<br>2,52 · 36,3% · 6 m. / 6 zd. | 2,52 · 42,2% · 5 m. / 7 zd.<br>2,52 · 38,6% · 6 m. / 6 zd.<br>2,52 · 36,3% · 6 m. / 6 zd. |
| Siła drużyn i rynek | 72 h | ~2,5 | Tylko BetBuilder | 2,65 · 33,3% · 3 m. / 7 zd. ✗<br>2,51 · 40,2% · 3 m. / 6 zd.<br>2,53 · 36,4% · 2 m. / 5 zd. | 2,51 · 40,2% · 3 m. / 6 zd.<br>2,53 · 38,4% · 3 m. / 6 zd.<br>2,59 · 35,3% · 2 m. / 5 zd. |
| Siła drużyn i rynek | 72 h | ~3,5 | Dowolny | 3,51 · 31,6% · 7 m. / 9 zd.<br>3,51 · 27,6% · 8 m. / 8 zd.<br>3,84 · 21,8% · 8 m. / 9 zd. ✗ | 3,51 · 31,6% · 7 m. / 9 zd.<br>3,51 · 27,6% · 8 m. / 8 zd.<br>3,83 · 21,8% · 9 m. / 9 zd. |
| Siła drużyn i rynek | 72 h | ~3,5 | Tylko BetBuilder | 3,50 · 28,7% · 4 m. / 8 zd.<br>3,53 · 27,5% · 4 m. / 8 zd.<br>3,51 · 27,1% · 4 m. / 8 zd. | 3,50 · 28,7% · 4 m. / 8 zd.<br>3,53 · 27,5% · 4 m. / 8 zd.<br>3,51 · 27,1% · 4 m. / 8 zd. |
| Siła drużyn i rynek | 72 h | ~5 | Dowolny | 5,04 · 22,6% · 10 m. / 11 zd.<br>5,03 · 18,2% · 10 m. / 11 zd.<br>5,03 · 22,0% · 7 m. / 8 zd. | 5,04 · 22,6% · 10 m. / 11 zd.<br>5,03 · 18,2% · 10 m. / 11 zd.<br>5,03 · 22,0% · 7 m. / 8 zd. |
| Siła drużyn i rynek | 72 h | ~5 | Tylko BetBuilder | 5,01 · 20,0% · 5 m. / 10 zd.<br>5,03 · 18,9% · 5 m. / 10 zd.<br>5,08 · 18,3% · 4 m. / 9 zd. | 5,01 · 20,0% · 5 m. / 10 zd.<br>5,03 · 18,9% · 5 m. / 10 zd.<br>5,08 · 18,3% · 4 m. / 9 zd. |
| Same pokrycia | Dziś | ~2,5 | Dowolny | 2,59 · 93,3% · 1 m. / 4 zd.<br>2,58 · 90,0% · 1 m. / 8 zd. ✗<br>2,60 · 84,0% · 2 m. / 6 zd. | 2,59 · 93,3% · 1 m. / 4 zd.<br>2,67 · 86,3% · 2 m. / 6 zd.<br>2,54 · 84,2% · 3 m. / 4 zd. |
| Same pokrycia | Dziś | ~2,5 | Tylko BetBuilder | 2,59 · 93,3% · 1 m. / 4 zd.<br>2,58 · 90,0% · 1 m. / 8 zd. ✗<br>2,60 · 84,0% · 2 m. / 6 zd. | 2,59 · 93,3% · 1 m. / 4 zd.<br>2,67 · 86,3% · 2 m. / 6 zd.<br>2,58 · 82,2% · 2 m. / 6 zd. |
| Same pokrycia | Dziś | ~3,5 | Dowolny | 3,61 · 89,3% · 3 m. / 6 zd.<br>3,51 · 82,3% · 2 m. / 10 zd. ✗<br>3,55 · 77,0% · 3 m. / 8 zd. | 3,61 · 89,3% · 3 m. / 6 zd.<br>3,52 · 80,4% · 2 m. / 7 zd.<br>3,58 · 72,8% · 5 m. / 10 zd. |
| Same pokrycia | Dziś | ~3,5 | Tylko BetBuilder | 3,64 · 87,9% · 2 m. / 6 zd.<br>3,69 · 74,1% · 2 m. / 11 zd. ✗<br>3,60 · 72,1% · 2 m. / 7 zd. | 3,64 · 87,9% · 2 m. / 6 zd.<br>3,52 · 80,4% · 2 m. / 7 zd.<br>3,53 · 73,6% · 2 m. / 9 zd. |
| Same pokrycia | Dziś | ~5 | Dowolny | 5,11 · 86,3% · 2 m. / 8 zd.<br>5,03 · 74,7% · 3 m. / 14 zd. ✗<br>5,04 · 68,7% · 3 m. / 11 zd. | 5,11 · 86,3% · 2 m. / 8 zd.<br>5,00 · 75,1% · 3 m. / 10 zd.<br>5,02 · 64,3% · 6 m. / 12 zd. |
| Same pokrycia | Dziś | ~5 | Tylko BetBuilder | 5,11 · 86,3% · 2 m. / 8 zd.<br>5,26 · 75,9% · 2 m. / 11 zd. ✗<br>5,35 · 57,6% · 4 m. / 13 zd. ✗ | 5,11 · 86,3% · 2 m. / 8 zd.<br>5,18 · 73,1% · 3 m. / 9 zd.<br>5,15 · 61,1% · 3 m. / 10 zd. |
| Same pokrycia | 72 h | ~2,5 | Dowolny | 2,59 · 93,3% · 1 m. / 4 zd.<br>2,58 · 90,0% · 1 m. / 8 zd. ✗<br>2,64 · 89,7% · 2 m. / 6 zd. | 2,59 · 93,3% · 1 m. / 4 zd.<br>2,64 · 89,7% · 2 m. / 6 zd.<br>2,50 · 88,2% · 3 m. / 5 zd. |
| Same pokrycia | 72 h | ~2,5 | Tylko BetBuilder | 2,59 · 93,3% · 1 m. / 4 zd.<br>2,58 · 90,0% · 1 m. / 8 zd. ✗<br>2,64 · 89,7% · 2 m. / 6 zd. | 2,59 · 93,3% · 1 m. / 4 zd.<br>2,64 · 89,7% · 2 m. / 6 zd.<br>2,51 · 78,5% · 1 m. / 6 zd. |
| Same pokrycia | 72 h | ~3,5 | Dowolny | 3,73 · 90,5% · 3 m. / 6 zd.<br>3,56 · 84,6% · 3 m. / 8 zd. ✗<br>3,65 · 79,2% · 3 m. / 7 zd. ✗ | 3,73 · 90,5% · 3 m. / 6 zd.<br>3,67 · 84,3% · 4 m. / 8 zd.<br>3,54 · 76,4% · 3 m. / 6 zd. |
| Same pokrycia | 72 h | ~3,5 | Tylko BetBuilder | 3,64 · 87,9% · 2 m. / 6 zd.<br>3,69 · 74,1% · 2 m. / 11 zd. ✗<br>3,53 · 78,9% · 2 m. / 6 zd. | 3,64 · 87,9% · 2 m. / 6 zd.<br>3,56 · 80,6% · 2 m. / 9 zd.<br>3,54 · 75,6% · 3 m. / 8 zd. |
| Same pokrycia | 72 h | ~5 | Dowolny | 5,10 · 87,8% · 5 m. / 8 zd.<br>5,01 · 76,5% · 3 m. / 9 zd.<br>5,05 · 71,9% · 4 m. / 8 zd. ✗ | 5,10 · 87,8% · 5 m. / 8 zd.<br>5,09 · 77,1% · 3 m. / 10 zd.<br>5,22 · 72,1% · 4 m. / 9 zd. |
| Same pokrycia | 72 h | ~5 | Tylko BetBuilder | 5,11 · 86,3% · 2 m. / 8 zd.<br>5,26 · 78,0% · 2 m. / 12 zd. ✗<br>5,10 · 71,1% · 3 m. / 10 zd. | 5,11 · 86,3% · 2 m. / 8 zd.<br>5,21 · 77,3% · 3 m. / 9 zd.<br>5,06 · 66,7% · 4 m. / 12 zd. |

### Kupony apki (90 kombinacji: cel × pewność × model × rodzaj, najwyżej 2 zdarzenia w grupie, do końca dnia)

| | Stara | Nowa |
| --- | ---: | ---: |
| Kupony | 229 | 228 |
| w tym nie do złożenia | 46 (20%) | 0 |
| Kombinacje bez kuponu | 11 | 12 |

Jedyna nowa luka: Siła drużyn i rynek, od 85%, ~2,5, Tylko BetBuilder (był 1 kupon, nie ma żadnego).
Najlepszy kupon zmienił się w 9 kombinacjach, szansa o −1,4 do +1,6 pp (bez korekty).

## Prawdziwy łączny kurs

Badane zapytanie: `getSgaOddPrice` (mecz i identyfikatory zdarzeń), to samo, którym strona bukmachera wycenia BetBuilder.

| Próba | Zestawów | Przeszło | Zablokowane |
| --- | ---: | ---: | --- |
| Losowe 2–6 zdarzeń z listy, 17 meczów z 17 lig, nasze wykluczenia | 168 | 168 | 0 |
| Grupy z gotowych kuponów | 123 | 123 | 0 |
| Celowo z tej samej rodziny rynku | 34 | 22 | 11 `CONFLICTING_LEGS`, 1 bez powodu |
| Celowo: jedno wynika z drugiego | 34 | 34 | 0 |
| Celowo: sprzeczne w naszej symulacji | 15 | 7 | 8 |
| Ze zdarzeniem spoza listy | 34 | 0 | 34 (błąd 404 `ODD_NOT_FOUND`) |

Wnioski: lista meczu jest dokładna, a nasze wykluczenia wystarczają. Zablokowany zestaw ma w odpowiedzi `price: 1`, raz było nawet
`price: 900`, dlatego kurs czytamy tylko przy stanie `ACTIVE`.

| Zdarzeń w zestawie | Losowe: prawdziwy / orientacyjny (mediana) | Z gotowych kuponów (mediana, liczba pomiarów) |
| ---: | ---: | ---: |
| 2 | 1,011 | 0,973 (133) |
| 3 | 0,967 | 0,961 (94) |
| 4 | 0,904 | 0,930 (30) |
| 5 | 0,811 | 1,055 (6) |
| 6 | 0,740 | 1,004 (6) |

Losowe razem: mediana 0,910, środkowe 80% między 0,673 a 1,020, średni błąd 13,2%. Odpowiedź zwykle w 0,13 s, 95% poniżej 0,34 s.
W gotowych kuponach ta sama grupa może być liczona kilka razy, stąd więcej pomiarów niż grup; przy 5 i 6 zdarzeniach próba jest za mała na wnioski.

### Skutek dla kuponów

Pętla „złóż, sprawdź grupy, złóż jeszcze raz” na 12 filtrach z prawdziwymi kursami (72 h): 2–3 rundy, 6–25 sprawdzonych grup na filtr,
0,5–5,8 s liczenia. W 10 z 12 filtrów wszystkie kupony miały na końcu kurs sprawdzony, w 2 jeden kupon został z orientacyjnym. Przykłady najlepszego kuponu (bez korekty):

| Filtr | Na kursach orientacyjnych | Po sprawdzeniu |
| --- | --- | --- |
| Siła drużyn i rynek, ~2,5, Dowolny | 2,52 · 46% | 2,52 · 46% |
| Siła drużyn i rynek, ~5, Tylko BetBuilder | 5,01 · 22% | 4,35 · 23% (szersza tolerancja celu) |
| Same pokrycia, ~2,5, Dowolny | 2,59 · 93% | 2,61 · 90% |
| Same pokrycia, ~5, Tylko BetBuilder | 5,15 · 86% | 5,31 · 73% |

Spadek szansy w ostatnim wierszu to nie pogorszenie: stary kupon miał 5,15 tylko na papierze.

## Co trzeba wdrożyć, żeby prawdziwy kurs było widać na `/test/`

Bez tych kroków strona działa, a BetBuilder ma kurs orientacyjny z „≈” i opisem. Reguła „tylko z listy” działa od razu.

1. **Bramka 1.4.0:** zmiany z `gateway/` na `main`. Workflow „Bramka” sam uruchamia testy, nakłada migrację `0005_laczne_kursy.sql`
   i wdraża Workera. Nowa trasa `POST /kursy/laczne`, starych nie zmienia.
2. **Dane:** zmiany w `beatbuka/zrodla/superbet.py` i `beatbuka/przebieg.py` na `main` i jeden przebieg „Pobierz dane”. Powstaną pliki
   `data/wyjscie/laczone/<mecz>.json` na gałęzi `dane` (identyfikatory zdarzeń z listy). Samo `beatbuka/bramka.py` (pole `rodzaj`)
   musi wejść razem z `kupony/`, inaczej kupony apki tracą wybór rodzaju.
3. Sprawdzenie: `POST /kursy/laczne` z zestawem z dzisiejszego meczu ma zwrócić `stan: "dostepny"`.

## Słabe miejsca

- **Nie wiadomo, czy bukmacher odpowie bramce.** Badanie szło z domowego łącza, a bramka pyta z sieci Cloudflare. Przy odmowie zostaje kurs orientacyjny.
- **Kupony apki mają nową regułę, ale dalej kurs orientacyjny**: powstają w GitHub Actions, bez sprawdzania.
- **Dwa różne momenty:** kurs pojedynczych zdarzeń ma do kilku godzin, łączny jest bieżący (do ok. 15 min).
- **Limit 60 zapytań na minutę dla wszystkich.** Kilka osób klikających filtry naraz może go wyczerpać, wtedy część kuponów ma kurs orientacyjny.
- **Gdy część meczów ma kurs nieznany**, najpierw idą kupony ze sprawdzonym kursem, więc czasem brakuje jednej alternatywy.
- **Kupony liczą się dłużej** (2–4 liczenia zamiast jednego). Po 12 s strona przestaje sprawdzać i pokazuje to, co ma.
- **Jeden dzień i 48 meczów.** Skala zmian w innym dniu może być inna.
- **Pomysł, niewdrożony:** poprawka kursu orientacyjnego zależna od liczby zdarzeń, bo dla dużych grup jest wyraźnie za wysoki.

Zrzuty: `docs/zrzuty/test-betbuilder/`, te same dane, zegar 18:05. Na „nowa” odpowiedzi bramki były podstawione lokalnie, ale kursy w nich są prawdziwe
(zapytania z 2026-12-13 ok. 18:00). „nowa-bez-bramki” pokazuje stan `/test/` przed wdrożeniem bramki.
