# test/kupony-proste: porównanie starej i nowej wersji kuponów

Dane: przebieg z 2026-12-11 16:46 (typy.json z gałęzi `dane`, 181 meczów), zegar 2026-12-11 16:50 czasu polskiego.
Stara wersja = `main` (przedziały od–do, pewność od 70%, min. kurs zdarzenia 1,20, bez limitu statystyki).
Nowa = `test/kupony-proste` (cel kursu, pewność automatyczna, min. kurs 1,15, najwyżej 2 zdarzenia z jednej statystyki).
Oba przebiegi tym samym skryptem na tych samych danych (`zlozKupony` z każdej gałęzi, Dowolny, BetBuilder do 2, szansa po korekcie 0,883 w modelu „Siła drużyn i rynek”).

## Główny cel: koniec z samymi rożnymi

Zdarzenia we wszystkich kuponach z tabeli niżej (36 kuponów starej, 35 nowej):

| | Stara | Nowa |
| --- | --- | --- |
| Siła drużyn i rynek | **rożne 100 ze 100 (100%)** | rożne 34 (38%), wynik 24 (27%), gole 23 (26%), kartki 8 (9%) |
| Same pokrycia | gole 32 (43%), rożne 17 (23%), kartki 13 (18%), wynik 12 (16%) | gole 33 (33%), kartki 26 (26%), rożne 25 (25%), wynik 17 (17%) |
| Razem | rożne 117 (67%), gole 32 (18%), kartki 13 (7%), wynik 12 (7%) | rożne 59 (31%), gole 56 (29%), wynik 41 (22%), kartki 34 (18%) |

Pula zdarzeń modelu „Siła drużyn i rynek”, 72 h, po regułach kuponów:

| Min. kurs · pewność | gole | rożne | wynik | kartki |
| --- | ---: | ---: | ---: | ---: |
| 1,20 · od 70% | 398 | 858 | 232 | 7 |
| 1,20 · od 80% | 11 | 252 | 21 | 0 |
| 1,15 · od 70% | 505 | 1177 | 371 | 12 |
| 1,15 · od 80% | 115 | 570 | 156 | 5 |

**Co faktycznie usuwa rożne: limit 2 zdarzeń z jednej statystyki.** Sam min. kurs 1,15 wpuszcza gole i wynik do puli, ale wyszukiwarka i tak wybiera rożne, bo mają lepszy stosunek szansy do kursu.
Najlepszy kupon modelu „Siła drużyn i rynek”, 72 h (szansa po korekcie, kurs):

| Cel | Stara reguła (1,20, od 70%, bez limitu) | 1,15, od 70%, bez limitu | 1,15, od 70%, limit 2 | **Nowa: 1,15, auto, limit 2** |
| --- | --- | --- | --- | --- |
| ~2,5 | 47,0% (2,52) | 48,4% (2,53) | 42,7% (2,51) | 40,7% (2,51) |
| ~3,5 | 38,4% (3,52) | 38,5% (3,53) | 30,1% (3,63) | 28,1% (3,53) |
| ~5 | 28,9% (5,11) | 29,4% (5,02) | 21,6% (5,01) | 21,6% (5,01) |

**Słabe miejsce:** różnorodność kosztuje według modelu 5–8 pp szansy deklarowanej, a pewność automatyczna (wyższy próg, np. 80%) jeszcze 0–2 pp. Model uważa rożne za najtańsze w szansie, więc limit z definicji wybiera kupon, który model ocenia gorzej. Czy w rzeczywistości kupony trafiają rzadziej, pokażą dopiero rozliczenia kuponów apki (Historia, filtr kombinacji). Kupon z 4 rożnymi z 2 meczów to w praktyce 2 mocno powiązane zakłady, więc spadek realnej skuteczności może być mniejszy niż deklarowany.

## Kupony starej i nowej wersji

Stara w przedziałach 2,5–3,5 / 3,5–5 / 5–10, nowa w celach ~2,5 / ~3,5 / ~5. Każda komórka: najlepszy kupon i 2 alternatywy. Kolumna „próg” w nowej: próg pewności, przy którym kupon powstał (pewność automatyczna).

| Model | Termin | Stara: przedział (od 70%, min. kurs 1,20) | Kupony starej: kurs · szansa · zdarzenia | Nowa: cel (pewność auto, 1,15) | Kupony nowej: kurs · szansa · próg · zdarzenia |
|---|---|---|---|---|---|
| Siła drużyn i rynek | Dziś | 2,5–3,5 | 2,51 · 41,7% · rożne 4<br>2,52 · 39,4% · rożne 4<br>2,52 · 38,4% · rożne 4 | ~2,5 | 2,50 · 35,2% · 80% · rożne 2, wynik 2, gole 1<br>2,52 · 33,2% · 80% · gole 2, rożne 2, wynik 1<br>2,52 · 31,8% · 80% · rożne 2, gole 2, wynik 1 |
| Siła drużyn i rynek | Dziś | 3,5–5 | 3,51 · 31,2% · rożne 6<br>3,52 · 28,9% · rożne 5<br>3,51 · 27,3% · rożne 5 | ~3,5 | 3,51 · 23,5% · 80% · gole 2, rożne 2, wynik 2, kartki 1<br>3,51 · 23,6% · 75% · rożne 2, gole 2, wynik 1<br>3,53 · 25,2% · 70% · rożne 2, wynik 1, kartki 1 |
| Siła drużyn i rynek | Dziś | 5–10 | 5,01 · 22,9% · rożne 7<br>5,03 · 20,8% · rożne 7<br>5,01 · 18,6% · rożne 7 | ~5 | 5,05 · 18,6% · 70% · rożne 2, kartki 2, gole 1<br>5,04 · 16,1% · 70% · gole 2, rożne 2, wynik 2<br>5,12 · 15,2% · 70% · rożne 2, gole 2, wynik 2 |
| Siła drużyn i rynek | 72 h | 2,5–3,5 | 2,54 · 47,4% · rożne 4<br>2,51 · 44,1% · rożne 4<br>2,52 · 42,7% · rożne 4 | ~2,5 | 2,51 · 40,7% · 80% · wynik 2, rożne 2<br>2,52 · 37,3% · 80% · wynik 2, rożne 2, gole 1<br>2,50 · 36,6% · 80% · rożne 2, gole 2, wynik 1 |
| Siła drużyn i rynek | 72 h | 3,5–5 | 3,52 · 38,4% · rożne 6<br>3,51 · 32,8% · rożne 5<br>3,51 · 32,6% · rożne 6 | ~3,5 | 3,53 · 28,1% · 80% · gole 2, wynik 2, rożne 2<br>3,52 · 26,2% · 75% · rożne 2, wynik 2, gole 2<br>3,67 · 25,4% · 70% · kartki 2, rożne 2, gole 1 |
| Siła drużyn i rynek | 72 h | 5–10 | 5,11 · 28,9% · rożne 8<br>5,01 · 24,6% · rożne 7<br>5,00 · 23,7% · rożne 7 | ~5 | 5,01 · 21,6% · 70% · rożne 2, wynik 2, kartki 1<br>5,00 · 20,0% · 70% · rożne 2, kartki 1, wynik 1, gole 1 |
| Same pokrycia | Dziś | 2,5–3,5 | 2,53 · 84,0% · gole 2, rożne 1, wynik 1<br>2,51 · 73,5% · kartki 2, rożne 1<br>2,69 · 70,9% · rożne 2, wynik 1 | ~2,5 | 2,54 · 89,4% · 90% · rożne 2, gole 2, kartki 1<br>2,51 · 69,9% · 90% · wynik 1, gole 1, rożne 1, kartki 1<br>2,58 · 62,0% · 90% · gole 2, rożne 2, kartki 2 |
| Same pokrycia | Dziś | 3,5–5 | 3,50 · 75,6% · gole 3, rożne 2, wynik 1<br>3,98 · 60,6% · kartki 2, gole 1<br>3,62 · 59,3% · rożne 2, gole 1 | ~3,5 | 3,66 · 80,0% · 90% · rożne 2, kartki 2, gole 2, wynik 1<br>3,56 · 61,1% · 85% · gole 2, rożne 2, kartki 2<br>3,55 · 53,0% · 80% · rożne 2, gole 2, wynik 1, kartki 1 |
| Same pokrycia | Dziś | 5–10 | 5,29 · 66,7% · wynik 2, rożne 2, gole 2, kartki 1<br>5,00 · 54,2% · rożne 2, gole 2<br>5,10 · 46,8% · kartki 3, gole 2, wynik 1 | ~5 | 5,17 · 68,7% · 90% · wynik 2, rożne 2, kartki 2, gole 2<br>5,01 · 46,7% · 85% · rożne 2, gole 2, kartki 2, wynik 1<br>5,03 · 36,2% · 80% · rożne 2, gole 2, kartki 2, wynik 1 |
| Same pokrycia | 72 h | 2,5–3,5 | 2,67 · 94,0% · kartki 2, rożne 1<br>2,56 · 91,0% · gole 2, wynik 1<br>2,72 · 88,3% · gole 2, wynik 1 | ~2,5 | 2,67 · 94,0% · 90% · kartki 2, rożne 1<br>2,67 · 90,5% · 90% · gole 2, wynik 2<br>2,58 · 88,6% · 90% · gole 2, kartki 1 |
| Same pokrycia | 72 h | 3,5–5 | 3,51 · 91,2% · rożne 1, gole 1, wynik 1, kartki 1<br>3,62 · 84,6% · gole 4<br>3,61 · 78,4% · rożne 1, gole 1, wynik 1 | ~3,5 | 3,87 · 91,6% · 90% · gole 2, kartki 2, rożne 1<br>3,70 · 88,1% · 90% · kartki 2, wynik 2, gole 2, rożne 1<br>3,53 · 84,9% · 90% · gole 2, wynik 1 |
| Same pokrycia | 72 h | 5–10 | 5,15 · 89,7% · gole 2, kartki 2, rożne 1, wynik 1<br>5,94 · 81,2% · gole 3, wynik 1<br>5,78 · 70,8% · gole 4, rożne 1 | ~5 | 5,15 · 89,7% · 90% · gole 2, kartki 2, rożne 1, wynik 1<br>5,15 · 82,2% · 90% · rożne 2, kartki 2, wynik 2, gole 2<br>5,34 · 72,4% · 90% · rożne 2, gole 2, wynik 2 |

Przykład (Siła drużyn i rynek, 72 h, najlepszy kupon):

- Stara 2,5–3,5 (2,54, 47,4%): Burton Albion – Reading: rożne poniżej 12,5 i Reading: rożne poniżej 7,5; Hoffenheim – Bayern: rożne poniżej 12,5 i Bayern: rożne poniżej 8,5.
- Nowa ~2,5 (2,51, 40,7%, próg 80%): Preston – Middlesbrough: handicap Preston (+2,5) 1,23; Burton – Reading: rożne poniżej 12,5 1,33; Hoffenheim – Bayern: rożne poniżej 13,5 1,30; Parma – Fiorentina: handicap Parma (+2,5) 1,18.

Uwagi do nowej wersji:
- **Pewność automatyczna i alternatywy:** najlepszy kupon ma najwyższy próg, przy którym da się złożyć kupon, a brakujące alternatywy dochodzą z niższych progów. Przez to alternatywa bywa wyższa szansą od „najlepszego” (Siła i rynek, Dziś, ~3,5: najlepszy 80% → 23,5%, alternatywa 2 od 70% → 25,2%). To zgodne z regułą „najpierw pewność zdarzeń”, ale może dziwić. Próg widać na każdej karcie.
- **Tolerancja celu:** wszystkie kupony z tabeli są w oknie [cel, cel +15%]. Okno ±15% zadziałało w suchym przebiegu apki 1 raz na 164 kupony (dziś po 16:50) i 14 razy na 196 (rano 12.12). Na karcie jest wtedy dopisek „kurs poniżej celu”.
- **Same pokrycia** zostaje przy progu 90% (pewności tego modelu są wysokie i zawyżone, opis przy modelu bez zmian).

## Reguła wyboru w tolerancji: dlaczego zostaje „najwyższa szansa”

Rozważyłem „kurs najbliżej celu” i „najwyższe value”. Przy stałych zdarzeniach szansa maleje z kursem, więc najwyższa szansa w oknie [cel, cel +15%] i tak ląduje tuż nad celem: kursy najlepszych kuponów w tabeli to 2,50–2,54, 3,51–3,53 i 5,00–5,05 (wyjątki: Same pokrycia 2,67, 3,87, 5,15, gdzie szansa ~90% nie maleje z kursem). „Najbliżej celu” wybierałby kupony gorsze o kilka pp przy różnicy kursu 0,02, a „value” to głównie różnica Pinnacle – Superbet i premiuje dziwne zdarzenia (backtest: najwyższe value = największy rozjazd modelu z rynkiem). Zostaje najwyższa szansa, remis rozstrzyga value, jak dotąd.

## Monotoniczność i testy

- Wariantowe przebiegi zostały; doszedł limit statystyki we wszystkich przebiegach i cel kursu. Test własności (`kupony/kupony.test.ts`) sprawdza teraz także cele ~2,5 / ~3,5 / ~5 (12 losowych ofert i oferta z 2026-12-03, oba modele): luźniejszy filtr nie daje gorszego najlepszego kuponu. Przy celu kupon z okna [cel, cel +15%] liczy się jako lepszy od każdego z okna ±15%.
- Alternatywy nadal bez wspólnego meczu z najlepszym i ze sobą (także te z niższych progów pewności automatycznej: szukane bez meczów już wybranych kuponów).
- Nowe testy: limit 2 na statystykę (także w grupie BetBuildera i z limitem 1), okna celu i przejście do ±15%, pewność automatyczna (próg na kuponie, alternatywy z niższego progu bez wspólnych meczów), prawdziwa oferta z 2026-12-03 przy limicie.
- Wyniki: `node --experimental-strip-types --test kupony/*.test.ts` 36/36, `cd web && npm test` 95/95, `npm run build` (tsc + vite) bez błędów, `python -m pytest tests` 244/244, `cd gateway && npx vitest run` 100/100 i `npx tsc --noEmit` bez błędów, `node web/scripts/sprawdz-kupony.mjs` (prawdziwa przeglądarka, 59 przypadków: modele × cele × rodzaje × pewność auto/90%, zepsute i stare filtry, brak Workera) wszystkie zakończone.

## Czas liczenia

Pierwsze złożenie po wejściu na ekran trwa 5–6 s w modelu „Siła drużyn i rynek” (symulacja meczów do BetBuildera liczona na zimno); stara wersja na tych danych potrzebowała tyle samo (5,3 s). Kolejne przełączenia celu: ok. 0,5–1 s. Same pokrycia: 0,6–3 s.

## Kupony apki: suchy przebieg

`beatbuka/bramka.py` (`zadania_apki` + `kupony/cli.ts`) bez zapisu do bramki, na tych samych danych. Dwa momenty: dziś po przebiegu (16:50, zostało 21 meczów dnia) i „jutro rano” (5:30, mecze 12.12, typowy poranny przebieg).

| | Stara (24 kombinacje, 1 kupon) dziś 16:50 | Nowa dziś 16:50 | Stara rano 12.12 | Nowa rano 12.12 |
| --- | --- | --- | --- | --- |
| Kombinacje | 24 | 90 | 24 | 90 |
| Kupony | 18 | **164** (najlepsze 64, alt. 1 54, alt. 2 46) | 20 | **196** (najlepsze 70, alt. 1 66, alt. 2 60) |
| Kombinacje bez kuponu | 6 | 26 | 4 | 20 |
| Zdarzenia | 147 | 827 | 182 | 990 |
| Rozkład statystyk | rożne 76 (52%), gole 39 (27%), wynik 17 (12%), kartki 15 (10%) | rożne 273 (33%), gole 249 (30%), kartki 176 (21%), wynik 129 (16%) | rożne 81 (45%), gole 76 (42%), wynik 24 (13%), kartki 1 (1%) | gole 343 (35%), rożne 307 (31%), wynik 277 (28%), kartki 63 (6%) |
| Najwięcej z jednej statystyki na kuponie | — | 2 | — | 2 |
| Kurs poniżej celu (okno ±15%) | — | 1 | — | 14 |
| Czas liczenia (Node, 90 kombinacji) | — | 11 s | — | 28 s |

Kombinacje bez kuponu (rano 12.12): wszystkie w modelu „Siła drużyn i rynek”, głównie progi 85% i 90% (9 + 9), po równo w każdym celu i wariancie; przy 90% w tym modelu jest za mało zdarzeń z kontrolą rynkiem. Same pokrycia: 0. Pełna lista kuponów suchego przebiegu nie trafia do repo (zmienia się z każdym przebiegiem).

**Do 270 kuponów dziennie, realnie ok. 200** przy pełnej ofercie (część kombinacji nie ma alternatyw bez wspólnych meczów albo nie ma kuponu).

## Bramka: zmiana wstecznie zgodna, NIEWDROŻONA

Bramka nie ma kopii testowej, a kupony apki liczą się na `main`, więc nic z tego nie działa, dopóki kierownik nie wdroży bramki. Kolejność wdrożenia: **najpierw bramka** (migracja), potem `main` z nowym `bramka.py`. Odwrotnie stara bramka odrzuci całą paczkę (próg 0,75 i 0,85 spoza listy, HTTP 400 `zla_kombinacja`; skrypt zgłosi ostrzeżenie, przebieg danych się nie wywróci).

- Migracja `gateway/migrations/0004_kupony_apki_cele.sql`: tylko nowe kolumny `kupony.wariant_bb`, `kupony.miejsce`, `apka_braki.wariant_bb` i indeks. Stare wiersze `NULL`, nic nie jest usuwane.
- `POST /actions/kupony-apki`: progi 70/75/80/85/90, opcjonalne `wariant_bb` (`dowolny`/`tylko`/`bez`) i `miejsce` (0–2). Stary skrypt (bez tych pól) działa bez zmian.
- `GET /kupony`, `GET /statystyki`: nowe filtry `wariant`, `miejsce` (stare kupony apki bez miejsca = najlepszy). `GET /statystyki/kombinacje`: 90 wierszy nowych kombinacji plus stare kombinacje z kuponami, pole `wariant_bb`, opcjonalnie `miejsce`. Stara strona dostaje więcej wierszy, a pokazuje tylko te z dawnymi przedziałami, więc się nie wywraca.
- Odczyt kuponów: kupony i ich zdarzenia dwoma zapytaniami w jednym `batch` (było: jedno zapytanie o zdarzenia na każde 90 kuponów).

**Limity:**
- Limity antybotowe 500 na dobę i 15 na minutę **nie dotyczą konta „Apka”**: `zapiszKuponyApki` nie woła `zuzyj`/`zuzyjTempo` (te są tylko w `POST /kupony` graczy). Sprawdzone w kodzie i teście (270 kuponów w paczkach po 10 zapisanych w całości).
- Zapis: ok. 270 kuponów i ~1 300 zdarzeń dziennie, czyli kilka tysięcy zapisanych wierszy z indeksami. To mały ułamek dziennego limitu zapisów D1 w darmowym planie (z pamięci: 100 tys. wierszy; **strony Cloudflare z limitami nie dało się otworzyć z tej sesji**, host poza dozwoloną siecią).
- Zapytania na jedno wywołanie Workera: każdy kupon to 3 zapytania D1, a darmowy plan ma limit zapytań na wywołanie (z pamięci: 50, niepotwierdzone). Dlatego skrypt wysyła **paczki po 8 kuponów** (`PACZKA_APKI`), ok. 35 wywołań dziennie zamiast kilku dużych.
- **Odczyt w Historii był tykającą bombą:** dotychczas jedno zapytanie o zdarzenia na każde 90 kuponów. Przy 270 kuponach dziennie zakres „Kupony aplikacji” przekroczyłby 50 zapytań po ok. 2–3 tygodniach. Teraz to zawsze 2 zapytania.
- **Słabe miejsce, którego nie naprawiłem:** czas procesora (darmowy plan: 10 ms na wywołanie, z pamięci). Zestawienie kombinacji i statystyki apki liczą się w Workerze ze wszystkich kuponów apki. Po miesiącu to ok. 8 tys. kuponów i 35 tys. zdarzeń w jednym wywołaniu. Odczyt z D1 nie liczy się do CPU, ale budowa obiektów i statystyk już tak. Propozycja na później: agregacja zestawienia w SQL (`GROUP BY` po kombinacji, bez zdarzeń) albo zakres dat w Historii apki.
- Czas przebiegu: 90 kombinacji liczy się w Node ok. 30 s przy pełnej porannej ofercie (limit czasu CLI podniesiony z 10 do 30 min na zapas). Zapis 35 paczek to kilkanaście sekund.

## Decyzje podjęte w sesji

1. Statystyka do limitu = grupa rynku z kontraktu (gole, rożne, kartki, wynik, strzały, celne, faule…). Wynik (1X2, podwójna szansa, handicap) jest osobną statystyką, choć w modelu liczy się z goli. Kartki gospodarza/gościa i czerwone liczą się razem jako „kartki”.
2. Pewność automatyczna: najpierw okno [cel, cel +15%] na wszystkich progach 90 → 70%, dopiero potem ±15%. Wolę próg 80% przy kursie 2,50 niż 90% przy 2,13.
3. Pewność automatyczna nie dotyczy kuponów apki: apka liczy każdy próg osobno (to jest kombinacja do statystyk).
4. Stare filtry z przeglądarki: przedział → najbliższy cel (100+ → ~5), pewność 70% (dawne domyślne) → automatyczna, min. kurs 1,20 i 1,10 → 1,15; ręcznie ustawione wartości zostają. Typy: min. kurs 1,20/1,10 zapisany przez starszą stronę → 1,15 raz, potem już szanowany.
5. Backtest kuponów (`beatbuka/model/backtest_kuponow.py`) zostaje przy przedziałach i bez limitu statystyki: ma tylko rynki 1X2 i gole 2,5, z limitem 5–10 i 100+ byłyby puste. Wyniki backtestu w README się nie zmieniają.
6. Zlecenia admina (bramka) zostają przy przedziałach od–do i 1 kuponie; limit statystyki działa też w nich. Zlecenie 100+ z limitem praktycznie nie da kuponu (najwyżej ok. 10 zdarzeń).
7. Opis modelu na Kuponach przeniesiony do dymku (i) przy przełączniku, żeby ekran był krótki. Rodzaj „Dowolny” bez plakietki „Zalecany” (jest domyślny i schowany w ustawieniach).

## Zrzuty

`docs/zrzuty/test-kupony-proste/`: `kupony-stara-1440.webp`, `kupony-stara-390.webp`, `kupony-nowa-zwiniete-1440.webp`, `kupony-nowa-rozwiniete-1440.webp`, `kupony-nowa-zwiniete-390.webp`, `kupony-nowa-rozwiniete-390.webp` (tryb demonstracyjny, dane z przebiegu 2026-12-11 16:46, zegar 16:55).
