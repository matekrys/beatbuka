# BeatBuka — projekt aplikacji (piłka nożna, etap 1)

2026-12-01 · źródło prawdy: [dokument w Claude Docs](https://claude.ai/artifact/2bV1QMVon6khmMWGXwZ4Xz). Ten plik to jego kopia w repo.

![Logo BeatBuka](../../../brand/logo.png)

Logo to złoty puls wybijający strzałką w górę („beat”, czyli pokonaj buka) i napis Inter Tight 800, „Beat” białe, „Buka” złote. Pliki SVG są w `brand/`.

## Po co i dla kogo

BeatBuka to przeglądarkowa apka, która przelicza ofertę piłkarską, wskazuje najbardziej prawdopodobne zdarzenia z kursem powyżej uczciwej ceny i składa z nich kupony do zagrania na Superbecie. Zastępuje ręczne przeglądanie oferty i statystyk mecz po meczu.

- **Użytkownicy:** autor i znajomi, którzy dostają link i osobisty kod. Brak kont i haseł.
- **Urządzenia:** komputer i telefon, zwykła przeglądarka, bez instalowania czegokolwiek i bez Claude'a.
- **Sukces:** po 2–3 miesiącach grania apka pokazuje uczciwą, rozliczoną historię kuponów. Wiadomo, które przedziały kursu i typy rynków dają dodatni bilans przy stawce 1j, a które nie.
- **Projekt ekranów i logiki** należy do budującego, który nie odwzorowuje dotychczasowego, ręcznego procesu autora. Autor wyznacza cele i reguły opisane niżej.

## Cele, nie-cele, anty-cele

**Cele etapu 1 (tylko piłka nożna):**

1. Pobrać ofertę Superbetu na najbliższe 72 h: mecze, rynki, linie, kursy. Na start około 30 lig z listy, którą admin może zmieniać: top 5 Europy i ich drugie ligi, Ekstraklasa, 1. liga, puchary europejskie i kilka mocnych lig spoza top 5. Po pierwszym weekendzie sprawdzamy zużycie limitów i w razie potrzeby zawężamy listę.
2. Dla każdego meczu zebrać historię obu drużyn: wyniki i statystyki meczowe (rożne, strzały, strzały celne, kartki, faule, spalone, gole w połowach).
3. Dla każdego rynku i linii policzyć pewność %, uczciwy kurs i value.
4. Składać kupony w przedziałach 2,5–3,5 / 3,5–5 / 5–10 / 100+ / własny kurs, z betbuilderem: najlepszy i 2 alternatywy.
5. Zapisywać kupony pod kodem, rozliczać je automatycznie i pokazywać statystyki skuteczności oraz bilans przy stawce 1j.
6. Pokazywać pełne statystyki meczu, żeby użytkownik mógł sam sprawdzić, skąd wziął się typ.

**Nie-cele (na teraz):** inne sporty niż piłka, kursy na żywo, konta i hasła, automatyczne stawianie zakładów u bukmachera, płatne źródła danych.

**Anty-cele, czyli porażka, nawet jeśli „działa”:**

- Pewność % bez pokrycia w rzeczywistości. Apka obiecuje 85%, a wchodzi 60%. Dlatego kalibracja (sekcja Model) i jej stały pomiar w statystykach.
- Kupon z wzajemnie zależnych zdarzeń wyceniony tak, jakby były niezależne.
- Typy bez uzasadnienia, których nie da się sprawdzić w liczbach.
- Przepalenie darmowych limitów API przez znajomych w godzinę.
- Fałszywy bilans: kupony nierozliczone, rozliczone błędnie albo z innym kursem niż zapisany.

## Ograniczenia

- **Wszystko za darmo.** Darmowe plany: GitHub (Actions, Pages), Cloudflare (Workers, D1), darmowe klucze API z kursami. Autor ma klucze do OddsPapi i API-Football (szczegóły w tabeli źródeł niżej), w folderze `Apka_kupny` na swoim komputerze. Klucze trafiają wyłącznie do sekretów GitHuba i Cloudflare, nigdy do kodu ani do czatu.
- **Superbet nie ma publicznego API.** Oferta pochodzi z wewnętrznych adresów używanych przez ich stronę. Są nieoficjalne i mogą się zmienić bez ostrzeżenia, więc kod pobierający musi być odizolowany: jeden moduł na źródło, łatwy do wymiany.
- **Statystyki meczowe** pochodzą z darmowych plików CSV [football-data.co.uk](https://www.football-data.co.uk/) (historia) i z API-Football (świeże mecze, ligi bez statystyk w CSV, rozliczenia). SofaScore odpadło po Etapie 1: blokuje adresy IP GitHuba (HTTP 403).
- **Pinnacle**, najlepszy wzorzec uczciwej ceny, zamknął publiczne API w lipcu 2025 ([dokumentacja Pinnacle](https://github.com/pinnacleapi/pinnacleapi-documentation)). Kursy innych buków bierzemy z darmowych API autora.
- **Blokady botów.** Źródła mogą odrzucać zapytania z serwerowni (GitHub, Cloudflare). Sprawdzamy to testem przed budową (sekcja Ryzyka).
- **Telefon i komputer.** Strona responsywna, czyli układ dopasowuje się do szerokości ekranu. Pełna obsługa od 360 px szerokości.
- **Polskie realia.** Kursy z przecinkiem (2,10), podatek 12% od stawki, więc możliwa wygrana = stawka × 0,88 × kurs łączny. Jednostka 1j to stawka przed podatkiem.
- **Autor uczy się budowania aplikacji.** Każdy krok, który musi zrobić sam (sekrety, Cloudflare, GitHub), dostaje instrukcję krok po kroku pod Windows.

### Źródła danych i budżet zapytań

Najciaśniejszy limit to OddsPapi, około 8 zapytań dziennie. Kontrola rynkiem to jedna poranna migawka kursów dla meczów z oferty z listy lig, pobierana najwyżej raz dziennie (szczegóły i rachunek zapytań w planie Etapu 2). Historię meczów pobieramy raz i trzymamy w repo, a potem dociągamy wyłącznie nowe mecze.

| Źródło | Do czego | Darmowy limit | Jak oszczędzamy |
| --- | --- | --- | --- |
| Superbet (wewnętrzne adresy strony) | oferta, kursy, betbuilder | brak oficjalnego | tylko ligi z listy, najwyżej 1 zapytanie na sekundę |
| [football-data.co.uk](https://www.football-data.co.uk/) (pliki CSV) | historia: wyniki, połowy, rożne, kartki, strzały, faule, kursy zamknięcia Pinnacle | brak, darmowe pliki | sezon zakończony pobierany raz, bieżący tylko gdy plik się zmienił |
| [API-Football](https://www.api-football.com/pricing) (klucz autora) | świeże mecze, ligi bez statystyk w CSV, rozliczenia | 100 zapytań na dzień; darmowy plan zna mecze tylko od wczoraj do jutra, sezony po lidze tylko 2022–2024 | kolejka z priorytetami (1 zapytanie na mecz, z 1. połową), reszta przechodzi na kolejny dzień |
| [OddsPapi](https://oddspapi.io/us/docs/requests-and-quota) (klucz autora) | kursy 350+ buków, w tym Pinnacle, do kontroli rynkiem | około 250 zapytań na miesiąc | raz dziennie rano, tylko mecze z kandydatami do kuponów; licznik w panelu admina |

Jeśli limity okażą się za ciasne, w zapasie są inne darmowe API kursów, np. odds-api.io albo PropLine (deklarują około 1000 zapytań dziennie, do sprawdzenia w praktyce).

## Podejścia

Wybrane: **A**, czyli GitHub Actions do liczenia, GitHub Pages na stronę i Cloudflare Worker z bazą D1 jako bramka. Autor zatwierdził je z własnymi poprawkami: kody zamiast kont, odświeżanie tylko przyciskiem, żeby nie przepalić darmowych limitów.

| | Podejście | Plusy | Minusy | Decyzja |
| --- | --- | --- | --- | --- |
| A | GitHub Actions + GitHub Pages + Cloudflare Worker/D1 | darmowe, bez serwera do utrzymania, kod i dane w GitHubie | dane odświeżane z przycisku, nie na żywo; ryzyko blokady adresów IP GitHuba | **wybrane** |
| B | darmowa maszyna wirtualna Oracle Cloud (Frankfurt) | pełna kontrola, odświeżanie co kilka minut | serwer do administrowania, Oracle wyłącza nieużywane darmowe maszyny, ryzyko blokad podobne | odrzucone: za dużo utrzymania na start; plan awaryjny |
| C | Cloudflare Workers + D1 do wszystkiego | szybkie, darmowe | darmowy plan daje za mało czasu procesora na przeliczenie setek rynków; źródła odrzucają zapytania z serwerowni | odrzucone |

Wcześniej odpadła też Supabase do kont użytkowników. Autor nie chce kont, a bramka z D1 robi to samo prościej.

**Plan awaryjny**, gdy źródła blokują GitHuba: ten sam skrypt pobierający uruchamiany na komputerze autora (Harmonogram zadań Windows) albo na maszynie z wariantu B. Wysyła wyniki do repo tak samo jak Actions. Kod pobierania nie może więc zależeć od tego, gdzie jest uruchamiany.

## Architektura

```
 Superbet            football-data CSV    API-Football + OddsPapi
 oferta, kursy,      historia wyników     świeże statystyki, rozliczenia;
 betbuilder          i statystyk          kursy innych buków
     │                   │                    │
     ▼                   ▼                    ▼
 ┌──────────────────────────────────────────────────────────────┐
 │ GitHub Actions · Python                                      │
 │ pobiera dane, liczy pewność i value, zapisuje kupony apki,   │
 │ rozlicza zakończone mecze                                    │
 │ przyciskiem przez bramkę + raz dziennie o 5:00 (rozliczenia) │
 └──────────────────────────────────────────────────────────────┘
        │ publikuje                     │ rozliczenia     ▲ uruchamia
        ▼                               ▼                 │
 ┌──────────────────────┐      ┌───────────────────────────────┐
 │ GitHub Pages         │      │ Bramka: Cloudflare Worker + D1│
 │ strona apki,         │      │ kody, limity, klucz do GitHuba│
 │ pliki JSON z typami  │      │ kupony, rozliczenia, statyst. │
 └──────────────────────┘      └───────────────────────────────┘
        ▲ czyta typy                    ▲ kod, zapis, odśwież
        └──────────── Przeglądarka: telefon albo komputer ───┘
                      składa kupony lokalnie, bez limitu
```

Ciężkie liczenie robi GitHub Actions, a wyniki publikuje jako pliki obok strony. Bramka jest jedynym miejscem z kluczami i jedyną drogą do zapisu kuponów oraz do uruchomienia przebiegu z przycisku. Przeglądarka składa kupony sama, więc nie zużywa żadnych limitów.

## Model: pewność, uczciwy kurs, value

Dla każdego zdarzenia apka liczy trzy liczby. **Pewność %** to szansa, że zdarzenie wejdzie. **Uczciwy kurs** to 1 / pewność. **Value** to pewność × kurs Superbetu − 1. Value powyżej zera oznacza, że buk przepłaca (definicja za [Covers](https://www.covers.com/guides/what-is-expected-value-in-sports-betting)).

Przykład: pewność 90% daje uczciwy kurs 1,11. Jeśli Superbet daje 1,25, value = 0,90 × 1,25 − 1 = +12,5%.

### Skąd pewność

**1. Pokrycia, czyli surowe trafienia.** Dla każdej linii (np. powyżej 9,5 rożnych) liczymy, w ilu z ostatnich meczów zdarzenie by weszło. Liczymy w kilku przekrojach:

- ostatnie 5 i 10 meczów każdej drużyny, wszystkie i osobno dom/wyjazd (gospodarz u siebie, gość na wyjeździe),
- H2H, czyli bezpośrednie mecze tych drużyn, z ostatnich 5 lat,
- średnie: dla statystyk liczbowych (rożne, strzały, kartki) średnia drużyny „za” i „przeciw” oraz średnia ligi.

**2. Model liczbowy zamiast samego liczenia trafień.** Dla statystyk, które się sumują (gole, rożne, strzały, kartki), oczekiwaną wartość w meczu liczymy z ataku jednej drużyny i obrony drugiej względem średniej ligi. Szansę przekroczenia każdej linii bierzemy z rozkładu: Poissona dla goli i kartek, ujemnego dwumianowego dla rożnych i strzałów, bo te są bardziej rozrzucone. Dzięki temu jeden model obsługuje każdą linię (8,5 / 9,5 / 10,5), a nie tylko te, które akurat wystąpiły w 10 meczach.

**3. Wynik meczu** (1X2, podwójna szansa, handicap, BTTS, gole w połowach) liczymy z tego samego modelu goli, czyli z dwóch rozkładów Poissona, gospodarza i gościa, z lekką poprawką na remisy (Dixon–Coles).

**4. Ściąganie do średniej.** Przy małej próbie wynik ciągniemy w stronę średniej ligi: 9/10 to nie 90%. Waga historii rośnie z liczbą meczów.

**5. Kontrola rynkiem.** Z kursów innych buków zdejmujemy marżę i wyliczamy szansę rynkową. Końcowa pewność to ważona średnia modelu i rynku. Gdy rynek istnieje, ma wysoką wagę, bo jest trudny do pobicia. Gdy model mocno odbiega od rynku, typ dostaje ostrzeżenie zamiast wysokiej pewności.

**6. Kalibracja.** Każdy rozliczony typ trafia do tabeli: jaka była pewność i czy weszło. Na tej podstawie apka poprawia swoje liczby: jeśli typy z pewnością 80% wchodzą w 70% przypadków, przesuwa skalę. Wykres kalibracji to jedna ze statystyk w historii. Do kalibracji trafia jedna migawka na zdarzenie: stan z ostatniego przebiegu przed pierwszym gwizdkiem. Rozlicza ją skrypt przy tej samej okazji co kupony. Tabela kalibracji leży w plikach repo, a nie w D1, żeby nie zjadać darmowego limitu zapisów bazy (moja decyzja).

### Co trafia do rankingu

Każde zdarzenie ma **pewność**, **value** i **pokrycia** w czytelnej postaci, np. „8/10 ostatnich, 4/5 u siebie, 3/3 H2H, średnia 10,8 rożnych”. Domyślnie ranking jest sortowany po pewności, a value jest wyróżnione złotym znacznikiem. Zdarzenia z ujemnym value poniżej −5% są ukryte z kuponów, ale widoczne w szczegółach meczu.

## Składanie kuponów

Apka składa kupon o najwyższej łącznej szansie trafienia, którego kurs mieści się w wybranym przedziale, plus 2 alternatywy. Liczy to przeglądarka z już pobranych danych, więc klikanie nic nie kosztuje.

- **Przedziały:** 2,5–3,5 / 3,5–5 / 5–10 / 100+ / własny (od–do). Dodatkowe filtry: okno czasowe (dziś / 24 h / 72 h), ligi, maksymalna liczba zdarzeń, minimalna pewność pojedynczego zdarzenia.
- **Kurs kuponu** = iloczyn kursów zdarzeń. Szansa kuponu = iloczyn pewności, gdy zdarzenia są z różnych meczów.
- **Betbuilder**, czyli kilka zdarzeń z jednego meczu: łączna szansa liczona jest symulacją meczu z modelu (np. 20 000 losowań goli, rożnych i kartek naraz), bo zdarzenia w jednym meczu są powiązane. Iloczyn byłby błędny. Kurs betbuildera Superbet liczy po swojemu, z uwzględnieniem tej zależności. Jeśli test źródeł pokaże, że da się go pobrać, bierzemy prawdziwy. Jeśli nie, apka pokazuje kurs orientacyjny z dopiskiem „sprawdź w Superbecie”.
- **Wykluczenia:** w jednym meczu nie łączymy zdarzeń, które się pokrywają (powyżej 1,5 i powyżej 2,5 goli; 1 i 1X) ani wykluczają (powyżej 2,5 i poniżej 1,5). Jedna linia na rynek na mecz. Tylko połączenia, które Superbet dopuszcza w betbuilderze.
- **Alternatywy** muszą różnić się od najlepszego kuponu i od siebie co najmniej 2 zdarzeniami, żeby nie były trzema kopiami tego samego.
- **Na karcie kuponu:** kurs łączny, szansa trafienia %, value kuponu, możliwa wygrana za 1j po podatku, a przy każdym zdarzeniu pewność, kurs i pokrycia.
- **Przedział 100+** wymaga wielu zdarzeń i ma szansę rzędu 1%. Apka mówi to wprost liczbą, a nie ozdabia.
- **Algorytm** (do wyboru budującego): przeszukiwanie z ograniczoną szerokością, czyli trzymanie np. 200 najlepszych częściowych kuponów na każdym kroku. Celem jest najwyższa szansa przy kursie w przedziale. Przy remisie wygrywa wyższe value.

## Kody, limity, historia, rozliczanie

**Kody zamiast kont.** Każdy znajomy dostaje link i kod w stylu `TOMEK-7K2Q`. Kod zapisuje się w przeglądarce po pierwszym wpisaniu. Bez kodu można przeglądać typy i składać kupony. Kod jest potrzebny do odświeżenia danych i do zapisu kuponu. Autor ma kod admina i prosty ekran do tworzenia, wyłączania i podglądu kodów.

**Limity**, pilnowane przez bramkę (moje wyjściowe wartości, do zmiany w ustawieniach admina):

| Akcja | Limit | Uwagi |
| --- | --- | --- |
| Odświeżenie danych z przycisku | 3 dziennie na kod | jeśli ktoś odświeżył w ostatnich 30 min, wszyscy dostają świeże dane bez zużycia limitu |
| Zapis kuponu | 30 dziennie na kod | chroni bazę przed zaśmieceniem |
| Składanie kuponów | bez limitu | liczy przeglądarka |
| Odświeżanie automatyczne | brak; jeden przebieg dziennie o 5:00 tylko do rozliczeń i kuponów apki | Superbet i football-data bez limitu; API-Football w ramach dziennej kolejki; poranna migawka OddsPapi, jeśli tego dnia jeszcze jej nie było |

**Odświeżanie tylko pod przyciskiem (decyzja autora).** Nie ma odpytywania co godzinę, bo zjadłoby darmowe limity. OddsPapi odpytujemy najwyżej raz dziennie, przy pierwszym przebiegu po 5:00, czyli zwykle w przebiegu o 5:00 (od Etapu 2). Kolejne naciśnięcia przycisku tego dnia odświeżają ofertę i statystyki, a kontrolę rynkiem biorą z porannej migawki.

**Czy warto odświeżyć.** Przy przycisku zawsze widać, kiedy było ostatnie odświeżenie (godzina, ile minut temu, który kod), a kliknięcie otwiera okno z podpowiedzią, zanim zużyje limit. Podpowiedź liczy apka z tego, co już ma:

- **warto**, gdy od ostatniego odświeżenia minęło ponad 3 h; gdy w ciągu 90 min startuje mecz z listy typów, a jego składy (publikowane ok. 60 min przed meczem) nie były jeszcze pobrane; gdy po północy dane są z poprzedniego dnia; albo gdy dzisiejsza poranna migawka OddsPapi jeszcze nie powstała,
- **nie warto**, gdy dane mają mniej niż 30 min. Wtedy przycisk i tak wczytuje najnowsze dane, bez zużycia limitu,
- w pozostałych przypadkach **można**, z podaniem najbliższego dobrego momentu, np. „warto po 19:30 (składy na Lech–Legia)”.

Progi 3 h, 90 min i 30 min to moje wyjściowe wartości, do zmiany w panelu admina.

**Zapis kuponu.** Przycisk „Zagraj / zapisz” otwiera okno z kursem łącznym do poprawienia, jeśli Superbet pokazał inny, oraz ze stawką w jednostkach (domyślnie 1j). Zapisujemy kurs z chwili zapisu, a nie późniejszy.

**Rozliczanie.** Przy każdym przebiegu skrypt dociąga wyniki i statystyki zakończonych meczów i rozlicza każde zdarzenie: wygrane, przegrane albo zwrot. Zwrot oznacza kurs 1,00, np. mecz przełożony o ponad 48 h. Kupon jest wygrany, gdy wszystkie zdarzenia są wygrane lub zwrotem. Mecz bez statystyki potrzebnej do rozliczenia trafia do „do ręcznego rozliczenia”, a nie jest zgadywany.

**Statystyki** dla własnego kodu i zbiorczo:

- liczba kuponów, skuteczność kuponów i pojedynczych zdarzeń, bilans w j, zwrot z inwestycji (ROI = bilans / suma stawek),
- wykres bilansu w czasie,
- podział na przedziały kursu, typy rynków (wynik, gole, rożne, kartki…) i ligi,
- wykres kalibracji: deklarowana pewność kontra faktyczna skuteczność,
- najdłuższa seria wygranych i przegranych.

**Kupony apki (moja propozycja).** Raz dziennie, w przebiegu o 5:00, apka sama zapisuje swój najlepszy kupon w każdym przedziale na mecze danego dnia, pod kontem „Apka”. Pomija betbuildery z kursem orientacyjnym, żeby bilans nie stał na zgadywanych kursach. Admin może dodać własne zlecenia kuponów apki: przedział kursu, okno meczów (np. weekend od piątku 18:00 do niedzieli 23:59), ligi, rynki oraz dzień i godzinę utworzenia, np. „co piątek o 12:00 kupon 5–10 na weekend”. Każde zlecenie ma osobne statystyki. Dzięki temu skuteczność modelu jest mierzona codziennie, nawet gdy nikt nie gra, i po miesiącu wiadomo, które przedziały mają sens.

**Ustalenia z przeglądu (moje decyzje):**

- **Zagrany czy tylko zapisany.** Okno zapisu ma przełącznik „zagrałem / tylko zapisuję”. Bilans i ROI domyślnie liczą tylko zagrane, a zapisane są osobnym filtrem. Kupony apki mają własne statystyki i nie mieszają się z kodami.
- **Kto co widzi.** Każdy kod widzi swoje kupony, zbiorcze anonimowe statystyki wszystkich kodów oraz kupony apki. Admin widzi wszystko. Dane pod kodem nigdy nie trafiają do publicznych plików na GitHub Pages, tylko do bramki.
- **Reguły rozliczenia** jak w Superbecie: liczy się regulaminowy czas gry z doliczonym, bez dogrywek i karnych. Kartki w rynkach kartek liczone są tak, jak definiuje je Superbet, co ustala tabela mapowania rynków. Mecz przerwany lub przełożony o ponad 48 h oznacza zwrot. Kolejkę do ręcznego rozliczenia obsługuje admin, a apka pokazuje licznik zaległych.

## Ekrany i wygląd

Pięć ekranów. Na telefonie nawigacja jest dolnym paskiem, na komputerze bocznym menu. Wygląd to Złota Noc z repo `matekrys/design-system` (kopia tokenów w `brand/zlota-noc-tokens.css`): czerń, złoto tylko na akcje i value, biały zaznaczony kurs, fonty Inter Tight + Inter, liczby o stałej szerokości cyfr. Brakujący kolor serii na wykresach (moja decyzja) to błękit `#4DA3FF`. Zielony i czerwony z tokenów służą tylko do wygranych i przegranych.

1. **Typy** (start): pasek świeżości danych z przyciskiem odświeżania i pozostałym limitem, filtry (czas, ligi, rynki, min. pewność) i ranking zdarzeń. Na komputerze jako tabela, na telefonie jako karty.
2. **Kupony:** przełącznik przedziałów, duża karta najlepszego kuponu, pod nią 2 alternatywy, przycisk „Zagraj / zapisz”.
3. **Mecz:** nagłówek z drużynami i kursami 1X2, zakładki Typy (wszystkie rynki meczu w rankingu) / Forma (ostatnie 10, dom/wyjazd) / Statystyki (średnie obu drużyn na tle ligi) / H2H.
4. **Historia i statystyki:** kafelki z liczbami (skuteczność, bilans, ROI), wykres bilansu, tabela przedziałów i rynków, wykres kalibracji, lista kuponów ze statusem.
5. **Admin** (tylko kod admina): kody, limity, zużycie API, kupony do ręcznego rozliczenia, lista lig, zlecenia kuponów apki.

Szkic ekranu Typy na telefonie:

```
┌─ BEATBUKA ·························─┐
│ Dane z 14:32   [↻ Odśwież 2/3]    │
│ [Dziś] [24h] [72h]   Ligi ▾  Min 70% │
├────────────────────────────────────┤
│ Lech – Legia · dziś 20:30           │
│ Rożne pow. 8,5        ████████░ 86% │
│ kurs 1,42 · uczciwy 1,16  ★ +22%  │
│ 8/10 · 4/5 u siebie · 3/3 H2H      │
├────────────────────────────────────┤
│ ...                                │
└─[Typy]──[Kupony]──[Historia]──[☰]─┘
```

Liczby w szkicu są przykładowe. Gwiazdka oznacza value i jest jedynym złotym elementem w wierszu.

## Ryzyka, test na start, decyzje dla budującego

**Test źródeł przed budową.** Jednorazowy skrypt uruchomiony w GitHub Actions odpytuje: ofertę Superbetu (mecze, wszystkie rynki jednego meczu, kurs betbuildera), SofaScore (terminarz, statystyki jednego zakończonego meczu, ostatnie mecze drużyny) oraz oba API autora (limit, ligi, rynki: rożne i kartki). Wynik to raport: kod odpowiedzi, czas, próbka danych. **Wynik (Etap 1):** Superbet, API-Football i OddsPapi działają z GitHuba, SofaScore blokuje (403). Decyzja autora: statystyki z football-data.co.uk i API-Football, bez SofaScore.

| Ryzyko | Skutek | Co robimy |
| --- | --- | --- |
| Źródła blokują serwery GitHuba | brak danych | test na start; plan awaryjny: komputer autora albo maszyna wirtualna |
| Superbet zmienia swoje wewnętrzne adresy | pobieranie pada | jeden moduł na źródło; błąd przebiegu widoczny w apce i w panelu admina |
| Inne nazwy drużyn w Superbecie, football-data, API-Football i OddsPapi | złe statystyki pod meczem | dopasowanie po dacie, lidze i podobieństwie nazw; tabela ręcznych powiązań; niepewne dopasowanie = mecz pominięty i zalogowany |
| Nazwy rynków Superbetu nie pasują do statystyk | rynek bez pewności | jawna tabela mapowania rynek → statystyka → reguła rozliczenia; nieznane rynki pomijane i liczone w raporcie |
| Darmowe limity API kursów | brak kontroli rynkiem | pobieranie tylko lig z listy, pamięć podręczna, licznik zużycia w adminie; bez rynku pewność = sam model z oznaczeniem |
| Model zbyt pewny siebie | straty mimo wysokich % | ściąganie do średniej, kontrola rynkiem, kalibracja na rozliczonych typach |

**Decyzje techniczne (moje, do zmiany przez budującego z uzasadnieniem):**

- Pobieranie, model i rozliczanie w Pythonie 3.12 (numpy, scipy), uruchamiane w Actions. Ten sam kod da się odpalić na Windowsie.
- Strona: TypeScript + Vite + Preact (lekki odpowiednik Reacta), wykresy uPlot. Hosting na GitHub Pages.
- Bramka: Cloudflare Worker w TypeScript + baza D1 (kody, limity, kupony, rozliczenia). Przycisk odświeżania uruchamia Actions przez API GitHuba z kluczem trzymanym tylko w bramce.
- Dane z każdego przebiegu: pliki JSON publikowane razem ze stroną, cel poniżej 2 MB po kompresji.
- Repo **publiczne**: GitHub Pages i nielimitowane minuty Actions są darmowe tylko dla publicznych repo. Sekrety są bezpieczne, ale kod i typy będą widoczne dla każdego, kto znajdzie repo.

**Zostawione budującemu:** dokładne wagi modelu i rynku, liczba symulacji, struktura plików JSON, schemat bazy D1, układ komponentów, testy.

## Etapy i sesje

Każdy etap to osobna sesja Claude Code na tym samym repo `matekrys/beatbuka` i z tym samym dokumentem. O starcie kolejnej sesji decyduje Claude, gdy poprzedni etap jest scalony i sprawdzony. Każda sesja zaczyna od przeczytania tego dokumentu i planu etapu, a kończy zmianami wypchniętymi na GitHuba i krótkim podsumowaniem tutaj.

1. **Etap 0, projekt (ta sesja):** projekt, nazwa, logo, repo z dokumentacją.
2. **Etap 1, test źródeł:** skrypt w Actions sprawdza Superbet, SofaScore, API-Football i OddsPapi z serwerów GitHuba. Wynik: SofaScore odpada (403), statystyki z football-data i API-Football.
3. **Etap 2, dane:** pobieranie oferty i historii, magazyn danych w repo, dopasowanie drużyn i tabela mapowania rynków.
4. **Etap 3, model:** pewność, uczciwy kurs, value, kontrola rynkiem, kalibracja, testy na historii.
5. **Etap 4, strona:** ekrany Typy i Mecz w Złotej Nocy, telefon i komputer, GitHub Pages.
6. **Etap 5, kupony:** składanie w przedziałach, betbuilder z symulacją, alternatywy.
7. **Etap 6, bramka:** kody, limity, przycisk odświeżania, zapis kuponów, rozliczanie, historia i statystyki, panel admina, zlecenia kuponów apki.

Po każdym etapie autor dostaje instrukcję, jak go sprawdzić u siebie (Windows lub telefon), i co powinien zobaczyć.
