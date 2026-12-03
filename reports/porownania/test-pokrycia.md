# test/pokrycia: Model pokryć i „mała próba” poza wyjściem (porównanie stara vs nowa)

Gałąź `test/pokrycia`, 2026-12-03. Wejście: przebieg „Pobierz dane” z 2026-12-03 05:07 UTC (124 mecze).
Pełne porównanie typów: `data/wyjscie-test/porownanie.md` na gałęzi `dane`. Backtest:
[`reports/model/pokrycia-2025-26.md`](../model/pokrycia-2025-26.md).

## Co się zmienia

1. **Model statystyczny: bez zmian.** Żadna z 48 433 wspólnych pewności nie przesunęła się nawet o 2 pp.
   Pula kuponowa (≥ 70%, bez flag) ta sama: 6 833 zdarzeń.
2. **Mała próba znika z wyjścia:** 63 326 → 53 254 zdarzeń (−10 072, −16%). Wg grup: wynik 4 798, gole 4 584,
   rożne 515, obrony 79, celne 47, strzały 30, spalone 19. Wg zakresu: cały mecz 5 472, połowy 4 600. Źródła:
   drużyny z mniej niż 8 meczami w ostatnim roku (głównie puchary krajowe i Puchar Polski) oraz rynki połów
   statystyk bez danych z połów. Żadne z tych zdarzeń nie było w puli kuponowej (pula i tak wykluczała małą próbę).
   Wewnętrznie (migawki do kalibracji) zostają.
3. **Nowe pola (kolumny 16–24):** pokrycia w oknach f5, f10, dw5, dw10, h2h, górna połowa tabeli, średnia
   pokryć, kurs z pokryć, pewność i value Modelu pokryć, przeciętna wartość statystyki, kurs porównawczy.
   Na tej ofercie Model pokryć ma 9 585 zdarzeń ≥ 70% (statystyczny 7 809, oba 7 018); mediana różnicy
   pewności między modelami 5 pp, średnia ~0.

## Backtest 2025/26: Model pokryć kontra statystyczny (162 938 zdarzeń, te same mecze)

- **Kalibracja:** statystyczny trzyma zapowiedź w każdym przedziale (różnica ≤ 2 pp). Model pokryć jest dobry
  w środku (30–70%), ale **zawyża wysokie pewności**: 80–90% wchodzi 76%, 90–100% wchodzi 81%, a niskie zaniża
  (0–10% wchodzi 18%). To efekt małych okien: 10/10 w ostatnich meczach nie znaczy 100%.
- **Trafność:** Brier 0,2217 (statystyczny) vs 0,2279 (pokryć), log-loss 0,634 vs 0,649.
- **Pewność ≥ 70%:** statystyczny 26 961 typów, skuteczność 75,3%; pokryć 27 975 typów, 72,6%.
- **Kupony** (1X2 i gole 2,5 na kursach średnich, podatek 12%): wszystkie warianty tracą. Pokryć: 2,5–3,5
  30,9% trafień przy zapowiedzi 52%, bilans −54,5 j na 243 kupony; statystyczny bez rynku 30,8% przy 45%,
  −63,9 j; statystyczny z rynkiem 29,5% przy 37,4%, −35,3 j na 112. Szansa kuponu z Modelu pokryć jest
  najbardziej zawyżona (zapowiedź ~1,7× skuteczności), z rynkiem najmniej.

## Przypadek Brentford–Arsenal (2026-12-02): „Brentford: celne strzały poniżej 4,5” @1,52

| | Wartość |
| --- | --- |
| Pewność modelu (migawka z 19:45 UTC) | 81% (bez kursu Pinnacle na celne, limit 85% nie zadziałał) |
| Pokrycia stare | Brentford 7/10 (u siebie 3/5), rywale Arsenalu 6/10 (na wyjeździe 4/5), H2H 5/5 |
| Okna Modelu pokryć | f5 7/10, f10 13/20, dw5 7/10, dw10 14/20, h2h 5/5, górna połowa 14/20 |
| Średnia pokryć | 74,2% (kurs z pokryć 1,35) |
| Przeciętnie | Brentford oddawał 3,4 celnego (ostatnie 10 meczów obu drużyn z perspektywy zdarzenia) |
| Model: oczekiwane celne Brentfordu | 2,96 = średnia ligi u siebie 4,68 × atak Brentfordu 0,91 × obrona Arsenalu 0,69 |

Skąd różnica 7 pp: pokrycia liczą każdy mecz tak samo, a model mnoży siłę ataku Brentfordu przez obronę
Arsenalu (rywale oddają Arsenalowi o 31% mniej celnych niż przeciętnie). Pokrycia „u Arsenalu” to celne rywali
w jego meczach (6/10), ale bez rozróżnienia, kim byli ci rywale. Przy 2,96 oczekiwanych P(≤ 4) = 81%.
Uczciwie: przy tym kursie (1,52) obie wersje dawały value: model +23%, pokrycia +13%. Wynik celnych z tego meczu
jeszcze nie spłynął do historii.

## Poprawka: podwójna szansa z Pinnacle (zmiana liczb)

Pinnacle podaje podwójną szansę jako trzy wyniki (1X, 12, X2), których szanse sumują się do 2, a model
normalizował je do 1. `p_rynek` wychodził więc o połowę za niski. Przy fladze rozbieżności bezpiecznik obcinał
pewność do tej wartości (+5 pp). Na ofercie z 2026-12-03 poprawka zmienia **150 zdarzeń, wszystkie w górę**,
149 o ponad 10 pp. **58 wchodzi do puli kuponowej**, nic z niej nie wypada. Przykłady: CD Nacional–Benfica
„Remis lub Benfica” @1,02: 51,6% → 92,9%; Middlesbrough–Derby „Middlesbrough lub remis” @1,04: 50,5% → 89,8%;
Napoli–Lecce „Napoli lub remis” @1,06: 49,6% → 88,8%. Na ofercie z 2026-12-02 tak samo: Sporting–Maritimo
„Sporting lub remis” @1,02: 51,6% → 94,2%. Test regresji: `tests/model/test_rynek.py`.

## Wariant B: pokrycia w pewności modelu statystycznego

Metoda: logit p' = a·logit(p_model) + b·logit(średnia pokryć), pokrycia 0%/100% obcięte do 2%/98%.
Dopasowanie metodą największej wiarygodności na 2024/25 (167 654 zdarzeń), ocena na 2025/26 (162 910),
te same zdarzenia co backtest Modelu pokryć. Wynik: **a = 0,847, b = 0,123** (pokrycia ważą mało).
Wariant kontrolny: samo ściągnięcie modelu bez pokryć (a = 0,96), żeby oddzielić zysk z pokryć od kalibracji.

| 2025/26 | Model (stara) | Samo ściągnięcie | Model + pokrycia (nowa) |
| --- | --- | --- | --- |
| Brier | 0,22173 | 0,22169 | **0,22155** |
| Log-loss | 0,63378 | 0,63368 | **0,63339** |
| Pewność ≥ 70%: typów / skuteczność | 26 953 / 75,3% | 25 035 / 75,8% | 25 423 / 75,7% |
| 70–80%: zapowiedź / skuteczność | 74,3% / 73,4% | 74,1% / 74,0% | 74,2% / 74,1% |
| 80–90%: zapowiedź / skuteczność | 83,4% / 81,7% | 83,2% / 82,8% | 83,2% / 82,3% |
| 90–100%: zapowiedź / skuteczność | 92,1% / 94,8% | 92,1% / 94,6% | 91,9% / 96,3% |

W puli ≥ 70% na 2025/26 weszło 594 zdarzeń (skuteczność 70,9%) i wypadło 2 124 (69,2%).

**Werdykt:** mieszanie poprawia Brier i log-loss i nie psuje kalibracji w ≥ 70%, więc według ustalonego warunku
jest **włączone na test/pokrycia**. Uczciwie: zysk jest bardzo mały (−0,08% Brier), a mniej więcej jedną
czwartą daje samo ściągnięcie modelu. Pokrycia wnoszą realną, ale drobną informację. Włączone tylko tam, gdzie
to zmierzyliśmy: zdarzenia **bez kontroli rynkiem**, cały mecz, 1X2 / podwójna szansa / powyżej-poniżej / BTTS,
co najmniej 10 meczów w oknie f10. Na ofercie z 2026-12-03 zmienia to 371 pewności o 2–5 pp (188 w górę,
183 w dół), żadnej o więcej. Pula kuponowa bez zmian, bo zdarzenia bez kontroli rynkiem i tak do niej nie
wchodzą. Model pokryć zostaje czysty (bez ściągania); jego wysokie pewności są zawyżone (80–90% → 76%).
Parametry: `data/model/mieszanie-pokryc.json` (`wlaczone: true`); wyłączenie = `false`.

## Kupony: stare reguły vs nowe vs Model pokryć (oferta z 2026-12-03)

Wejście: `data/wyjscie-test/typy.json` z przebiegu 05:07 UTC, liczone od 05:30 UTC, okno 72 h (domyślne na stronie),
pewność od 70%, ten sam algorytm co strona (`kupony/kupony.ts`). Szansa statystycznego po korekcie 0,883,
Modelu pokryć bez korekty.

- **Stare:** model statystyczny, kontrola rynkiem, betbuilder włączony, bez minimalnego kursu.
- **Nowe:** jak stare + SuperBets ze zdarzeniami bez kontroli rynkiem (wszystkie okna pokryć ≥ 70%, H2H od 3 meczów,
  tylko Combinable) + minimalny kurs zdarzenia 1,10.
- **Pokryć:** pewność i value z Modelu pokryć (pewność obcięta do 99%), historia obu drużyn, SuperBets, min. 1,10.

| Przedział | Stare: kurs / szansa / value / zdarzeń | Nowe: kurs / szansa / value / zdarzeń | Pokryć: kurs / szansa wg pokryć / value / zdarzeń |
| --- | --- | --- | --- |
| 2,5–3,5 | 2,51 / 34% / −14,2% / 3 | to samo | 2,56 / 87% / +123% / 2 |
| 3,5–5 | 3,52 / 24% / −15,3% / 4 | to samo | 3,56 / 83% / +196% / 3 |
| 5–10 | 5,00 / 16,5% / −17,3% / 6 | to samo | 5,17 / 83% / +330% / 6 |
| 100+ | 100,85 / 0,7% / −34,4% / 17 | to samo | 102,79 / 41% / +4 084% / 19 |

Pula zdarzeń: stare 1 675, nowe 1 034 (−759 z kursem poniżej 1,10, +118 zdarzeń bez rynku dopuszczonych do SuperBets),
Model pokryć 4 674. Czas: 0,3–2,9 s na przedział w Node (w przeglądarce Worker, przy kolejnych przełączeniach szybciej).

**Wnioski.**

1. **Nowe reguły nie zmieniły dziś żadnego kuponu.** Najlepsze kupony statystycznego to pojedyncze zdarzenia z kursami
   1,21–1,42, więc próg 1,10 ich nie dotyka, a SuperBets ze zdarzeniami bez rynku nie wygrał szansą w żadnym przedziale
   (dodatkowe 118 zdarzeń weszło do puli, ale korekta zależności z symulacji obniża łączną szansę grupy). W filtrze
   „Dziś” (od 05:30 UTC zostały 34 zdarzenia) żaden wariant statystyczny nie składa kuponu 2,5+.
2. **Model pokryć składa zupełnie inne kupony** (Maritimo: strzały powyżej 6,5, Bournemouth: gole poniżej 2,5, rożne
   i „Gole: 1–5” z pokryciami 19/20–20/20) i deklaruje szanse rzędu 83–87% przy kursie 2,5–5. To jest dokładnie
   zawyżenie z backtestu (2,5–3,5: zapowiedź 52%, skuteczność 31%), tu jeszcze silniejsze, bo algorytm wybiera
   zdarzenia z pokryciami 100%. Strona pokazuje tę szansę jako „Szansa wg pokryć” z objaśnieniem (i).
3. **Model pokryć w 100+:** zdarzenia z pokryciami 100% „nic nie kosztują” w ocenie przeszukiwania, które zbierało
   same kursy 1,10 i nie dochodziło do 100 w 20 krokach. Dwie poprawki: pewność pokryć w kuponach obcięta do 99%
   i ponowienie z minimalnym kursem bliskim średniej potrzebnej do progu (kurs od ^ 1/20), uruchamiane tylko wtedy,
   gdy pierwsze przeszukiwanie nie dało kuponu. Na modelu statystycznym nic się przez to nie zmienia, bo kupony się
   znajdują.

**Backtest 2025/26 z minimalnym kursem 1,10** (kupony apki, z kontrolą rynkiem, 1X2 i gole 2,5; historia nie ma
symulatora meczu, więc SuperBets nie da się tu sprawdzić):

| Przedział | Bez progu: kupony / trafione / deklarowana / bilans 12% | Min. 1,10 |
| --- | --- | --- |
| 2,5–3,5 | 112 / 33 / 37,4% / −35,3 j | 112 / 33 / 37,4% / −35,2 j |
| 3,5–5 | 111 / 27 / 27,3% / −23,3 j | 111 / 26 / 27,3% / −26,4 j |
| 5–10 | 111 / 20 / 19,4% / −20,0 j | bez zmian |
| 100+ | 97 / 0 / 1,1% / −97 j | bez zmian |

Próg 1,10 w tym backteście praktycznie nic nie zmienia (rynki 1X2 i gole 2,5 rzadko mają kurs poniżej 1,10 przy value
≥ −5%). Na pełnej ofercie odcina 45% puli (głównie podwójne szanse i niskie linie goli po 1,01–1,09).

**Rozmiar danych strony:** `kupony.json` rośnie z ok. 90 kB do ok. 310 kB po kompresji (13 395 zdarzeń zamiast 6 436:
dochodzą zdarzenia Modelu pokryć od 60% i okna pokryć przy każdym wierszu).

## Poprawki po przeglądzie 2026-12-03 wieczorem

Nazwy modeli na stronie: model statystyczny = „Siła drużyn i rynek” (Zalecany, domyślny), Model pokryć = „Same pokrycia”.

**Typy u autora ze starymi kwadracikami (build 5c8fe83).** Build był poprawny: przebieg „Strona” 19:37:52 zbudował 5c8fe83
na danych testowych (5979 typów w rankingu) i wdrożył o 19:38:39. Widok autora (3840 zdarzeń, „Bez kontroli rynkiem”) to
build f6b88cd (wdrożony ok. 19:26, jego dane miały 3840 typów; tekstu „Bez kontroli rynkiem” nie ma w kodzie 5c8fe83),
podany z pamięci przeglądarki: GitHub Pages wysyła `Cache-Control: max-age=600`, więc index.html i dane mogą być
nieaktualne do 10 minut po wdrożeniu. Między 19:37:04 a 19:38:39 /test/ miał kod 5c8fe83 z danymi głównymi
(pierwszy przebieg ruszył przed „Model testowy”). Poprawka: `wersja.json` z identyfikatorem buildu (przy starcie inna
wersja = jedno przeładowanie, w trakcie pracy pasek „Odśwież”) i dane pobierane z `?v=<build>`.

**Kupony w stanie wczytywania.** Na świeżym buildzie i tych samych danych nie odtworzyło się: oba modele × 4 przedziały
(także 100+) liczą się w 0,5–5 s. Odtworzyło się przy zapisanym w przeglądarce filtrze, którego algorytm nie przyjmuje:
`minKurs: null` (NaN z niedokończonego wpisu zapisany jako null) albo tekst. Ekran nie wysyłał wtedy obliczeń
i zostawiał szkielety bez końca. Pamięć jest wspólna dla / i /test/ (ta sama domena). Poprawki: filtry z pamięci
naprawiane przy odczycie, błędny filtr = stan „Popraw filtry”, Worker z limitem 60 s i ponownym startem, błąd z
„Spróbuj ponownie”, wersja testowa z własnymi kluczami `bb.test.*`. Testy: `filtr.test.ts`, `klient.test.ts`,
`web/scripts/sprawdz-kupony.mjs` (Playwright: 24 kombinacje model × przedział × rodzaj, zepsute filtry, brak Workera).

**SuperBets na ofercie 2026-12-03 (stan 19:40 UTC, okno 72 h, pewność od 70%, min. kurs 1,10).**

| | Siła drużyn i rynek | Same pokrycia |
| --- | ---: | ---: |
| zdarzeń w puli | 1034 (1793 bez min. kursu) | 4664 |
| w tym Combinable | 119 | – |
| meczów z ≥ 2 zdarzeniami Combinable | 38 | 83 |
| par w tych meczach | 111 | 1368 |
| para z tej samej rodziny rynku (np. dwie linie rożnych) | 108 | 982 |
| para dozwolona | 3 | 386 |
| meczów z dozwoloną parą | **1** | 33 |

Przyczyna: tag Combinable w ofercie Superbetu ma 0 z 3092 kursów na gole powyżej/poniżej, 0 z 1618 multi, 0 z 245 BTTS;
mają go tylko rożne o/u (1170/2734), kartki o/u (130/287), celne o/u (80/161) i 1X2 (125/197). W „Sile drużyn i rynku”
przy pewności ≥ 70% zostają prawie same rożne (118 z 119 Combinable), a dwie linie rożnych to jedna rodzina. Jedyny
mecz z dozwoloną parą (Sporting: wygrana + rożne poniżej 11,5, 65%, kurs 1,48) nie wystarcza na żaden przedział, więc
„Tylko SuperBets” w tym modelu daje dziś pusty wynik. W „Samych pokryciach” są kupony (2,5–3,5: 4 zdarzenia z 2 meczów,
66%). Przy „Dowolnym” pary przegrywają z pojedynczymi zdarzeniami, bo korekta zależności zabiera kurs w tej samej
proporcji, w jakiej dodaje szansę (wsp. 0,99–1,01), a pojedyncze zdarzenia o wysokiej pewności są sprawniejsze.
Min. kurs i wykluczenia (brak symulacji, sprzeczne, jedno wynika z drugiego) nie odrzuciły tu żadnej pary.

Co by pomogło (bez zmiany progów): sprawdzić w aplikacji Superbetu, czy gole o/u i BTTS da się dodać do SuperBets.
Jeśli tak, tag Combinable z API nie jest pełnym znacznikiem i trzeba znaleźć właściwe źródło (Etap 1/2).

## BetBuilder bez warunku Combinable (decyzja autora 2026-12-03, wieczór)

W interfejsie „SuperBets” → „BetBuilder”, „Dowolny” z plakietką „Zalecany”. BetBuilder to kilka zdarzeń z jednego meczu:
tag Combinable z API nie jest już warunkiem (także dla zdarzeń bez kontroli rynkiem: okna pokryć ≥ 70% wystarczą).
Wykluczenia bez zmian: jedna linia na rodzinę rynku, sprzeczne, nakładające się lub wynikające jedno z drugiego
(symulator), szansa z korektą zależności. Kurs orientacyjny i „sprawdź w Superbecie” zostają.

**Pary bez wspólnej próbki symulatora:** na ofercie 2026-12-03 **0** (wszystkie 96 meczów w oknie mają symulację, każda
statystyka z puli da się rozliczyć). Reguła na przyszłość: dopuszczone tylko zdarzenia z różnych statystyk (gole, rożne,
kartki…), szansa = iloczyn, na karcie „Łączna szansa bez korekty zależności (mecz bez symulacji)”. W jednej statystyce
bez symulacji nie da się sprawdzić sprzeczności (np. gole w meczu i w połowie), więc takie pary są odrzucane.

**Oferta 2026-12-03, stan 19:40 UTC, okno 72 h, pewność od 70%, min. kurs 1,10** (szansa surowa, przed korektą
kalibracyjną kuponu 0,883 w „Sile drużyn i rynku”):

| | Siła drużyn i rynek | Same pokrycia |
| --- | ---: | ---: |
| zdarzeń w puli | 1158 | 4664 |
| meczów z ≥ 2 dopuszczalnymi zdarzeniami | 93 | 96 |
| par w tych meczach | 7739 | 120 456 |
| odrzucone: ta sama rodzina rynku | 1253 | 8233 |
| odrzucone: nakładające się / jedno wynika z drugiego | 83 | 963 |
| odrzucone: sprzeczne (symulator) | 0 | 0 |
| bez symulacji | 0 | 0 |
| **pary dozwolone** | **6403** (w 91 meczach) | **111 260** (w 96 meczach) |

Najlepszy kupon (zdarzenia / mecze, szansa surowa, kurs):

| przedział | Siła: Tylko BetBuilder | Siła: Dowolny | Pokrycia: Tylko BetBuilder | Pokrycia: Dowolny |
| --- | --- | --- | --- | --- |
| 2,5–3,5 | 4/2, 54,3%, 2,59 | 3/2 (jeden BB), 55,7%, 2,52 | 4/1, 97,0%, 2,56 | 2/2 bez BB, 87,3%, 2,56 |
| 3,5–5 | 4/2, 46,7%, 3,51 | 4/2 (oba BB), 46,7%, 3,51 | 7/2, 92,3%, 3,54 | 4/3 (jeden BB), 87,4%, 3,55 |
| 5–10 | 4/2, 39,0%, 5,24 | 4/2 (oba BB), 39,0%, 5,24 | 11/3, 88,3%, 5,73 | 6/3 (dwa BB), 86,7%, 5,09 |
| 100+ | 20/9, 2,9%, 101,46 | 20/8 (7 BB), 2,7%, 100,72 | 19/6, 39,8%, 101,58 | 18/6 (5 BB), 48,7%, 103,72 |

Przykład z „Siły drużyn i rynku” 2,5–3,5: Pisa – Sampdoria (celne strzały Pisy poniżej 5,5 + strzały Pisy poniżej 16,5)
i Cesena – Carrarese (2. połowa gole poniżej 2,5 + 2. połowa Carrarese gole poniżej 1,5). Przypadek autora
CD Nacional – Benfica (gole poniżej 5,5 + każda drużyna powyżej 5,5 strzałów) łączy się i ma test
(`kupony/test/nacional-benfica-2026-12-03.json`). Po zdjęciu warunku Combinable BetBuilder dominuje także w „Dowolnym”.
Najwolniejszy przypadek w przeglądarce: „Same pokrycia”, 100+, ok. 6,5 s.

## Alternatywy różnią się meczem (decyzja autora 2026-12-03)

Każda alternatywa ma mecz, którego nie ma najlepszy kupon, a dwie alternatywy mają nawzajem mecz, którego nie ma druga
(obok dotychczasowego warunku ≥ 2 różnych zdarzeń). Dotyczy strony i kuponów apki. Na ofercie 2026-12-03, „Siła drużyn
i rynek”, 5–10, wcześniej dwa kupony miały te same mecze (Pisa – Sampdoria i Sporting z innymi liniami), teraz trzy różne
zestawy meczów. Reguła nie zabrania wspólnego meczu: BetBuilder Pisa – Sampdoria nadal może być we wszystkich trzech
kuponach, jeśli każdy ma inny mecz obok niego (np. „Tylko BetBuilder” 2,5–3,5: Pisa + Cesena, Pisa + CD Nacional,
Pisa + Santa Clara). Test: `kupony/test/alternatywy-2026-12-03.json`.

**Sprawdzenie u bukmachera (autor):** BetBuilder Pisa: celne strzały poniżej 5,5 + strzały poniżej 16,5. Kurs Superbetu
2,05, nasz orientacyjny 2,15 (o 4,9% wyżej). Superbet wycenia tę zależność mocniej niż nasz symulator.
