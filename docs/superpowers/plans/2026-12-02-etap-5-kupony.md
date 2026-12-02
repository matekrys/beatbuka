# Etap 5: kupony i betbuilder — plan

> Wykonanie: ta sama sesja, zadanie po zadaniu, TDD dla algorytmu i skryptów, commit po każdym zadaniu na `main`, przed każdym pushem `git pull --rebase`. Równolegle drobne poprawki robią Etap 3 (pole `zrodla`) i Etap 4 (źródła, domyślne value bez podatku).
>
> Skill `superpowers:writing-plans` nie jest dostępny w tej sesji, plan jest pisany ręcznie w jego formacie.

**Cel:** ekran Kupony składa w przeglądarce najlepszy kupon w przedziale kursu i 2 alternatywy, z betbuilderem liczonym symulatorem Etapu 3; zapis kuponu do bramki; skrypty Actions rozliczają kupony i codziennie zapisują kupony apki tym samym algorytmem; krótki backtest kuponów na sezonie 2025/26.

**Źródła prawdy:** spec (sekcje „Składanie kuponów”, „Kody, limity, historia, rozliczanie”), `docs/kontrakty/typy.md`, `gateway/README.md`, `docs/jezyk-interfejsu.md`.

## Decyzje autora (z zlecenia)

- Kupon dobieramy pod **pewność** (łączną szansę). Value (bez podatku) rozstrzyga remisy, daje wyróżnienie i filtr „tylko z value”. Podatek 12%/0% zmienia tylko możliwą wygraną i bilans.
- Do kuponów nie wchodzą zdarzenia z flagami `podejrzane` i `brak_statystyk`. `brak_rynku` wolno w kuponach użytkownika (z oznaczeniem), nie w kuponach apki.

## Decyzje moje (do przeglądu przez kierownika)

1. **Jeden algorytm w TypeScript, w katalogu `kupony/`** obok `symulator/` (bez zależności). Przeglądarka uruchamia go w Web Workerze, skrypt Actions w Node (`node --experimental-strip-types kupony/cli.ts`). Wersja w Pythonie dawałaby „prawie” ten sam wynik (inne liczby losowe symulatora, inne zaokrąglenia); jeden kod daje wynik identyczny z definicji, a test zgodności sprawdza, że CLI i funkcja z przeglądarki zwracają to samo na tym samym pliku.
2. **Kurs orientacyjny betbuildera = iloczyn kursów ÷ współczynnik zależności z symulatora** (wzór z kontraktu Etapu 3), z dopiskiem „Kurs orientacyjny: sprawdź w Superbecie”. Zlecenie mówi „iloczyn”, ale sam iloczyn przy zdarzeniach, które się wspierają (1 i powyżej 1,5 gola), zawyża kurs o tyle, o ile rośnie szansa; algorytm szukający najwyższej szansy przy danym kursie wybierałby wtedy właśnie takie pary, a Superbet i tak policzy niższy kurs. Kurs ÷ współczynnik to najlepsze przybliżenie tego, co pokaże Superbet. Na karcie widać też zwykły iloczyn.
3. **Zdarzenia ze zwrotem (`zwrot > 0`: DNB, linie całkowite, ćwiartki) nie wchodzą do kuponów.** Szansa i kurs kuponu z możliwym zwrotem to już rozkład, nie jedna liczba; na dziś to ok. 8% zdarzeń.
4. **Value poniżej −5% (bez podatku) nie wchodzi do kuponów** (spec, „Value i ukrywanie”). Przy stałym kursie łącznym szansa kuponu = Π(1 + value_i) / kurs, więc maksymalizacja szansy i tak premiuje value; filtr tylko usuwa zdarzenia wyraźnie przepłacone marżą.
5. **Wykluczenia w jednym meczu:** jedno zdarzenie na rodzinę rynku: (statystyka, zakres, podmiot, rodzina), gdzie rodzina to `wynik` (1X2, podwójna szansa, DNB, handicapy, dokładny wynik, połowa/mecz, wygra do zera), `liczba` (powyżej/poniżej, przedziały, „każda połowa powyżej”) albo sam typ (BTTS, parzyste, która połowa). Dodatkowo para, w której jedno zdarzenie w symulacji prawie zawsze wynika z drugiego (P(A∩B) ≥ 0,99·min P), jest odrzucana jako pokrywająca się, a para wzajemnie wykluczająca (P(A∩B) = 0) też.
6. **Betbuilder** tylko ze zdarzeń z `combinable = 1` i tylko z rynków statystyk, które mecz ma w `symulator`. Bez tagu: najwyżej jedno zdarzenie z meczu.
7. **Zapis w bramce:** `rynek` = etykieta zdarzenia („Rożne: powyżej 8,5”, to widzi Historia i admin), `typ` = `<marketId>:<wybór>` (np. `704:pow`), `linia` jak w kontrakcie. Skrypt rozliczający czyta z `typ` rynek i wybór, regułę bierze z `config/rynki.toml`. Klucz zdarzenia w bramce zostaje jak był: `mecz_id|rynek|typ|linia`.
8. **Kupony apki domyślnie:** po pierwszym przebiegu danego dnia po 5:00, przedziały 2,5–3,5 / 3,5–5 / 5–10 / 100+, mecze od teraz do 23:59 tego dnia (czas polski), bez `brak_rynku`, bez betbuilderów. `idem` = `dzien:YYYY-MM-DD:<przedział>`, więc kolejne przebiegi tego dnia nic nie dublują. Zlecenia admina: `GET /actions/zlecenia` w każdym przebiegu + osobny workflow `kupony-apki.yml` uruchamiany przez cron bramki (`WORKFLOW_KUPONOW_APKI`).
9. **Plik danych dla kuponów:** `web/public/dane/kupony.json`, kolumnowy i odchudzony (tylko zdarzenia dopuszczalne do kuponów), z parametrami symulatora meczów. Ekran Kupony nie pobiera 7,5 MB `typy.json`.

## Algorytm (kupony/kupony.ts)

- Wejście: zdarzenia (mecz, rynek, wybór, linia, kurs, combinable, pewność, value, flagi, etykieta), mecze (start, liga, symulator), parametry wspólne symulatora; filtr (przedział od–do, okno czasu, ligi, grupy rynków, maks. zdarzeń, min. pewność, tylko z value, bez `brak_rynku`, bez betbuildera).
- Kandydaci: po filtrach, posortowani wg „sprawności” `−ln p / ln kurs` (ile szansy kosztuje jednostka kursu), przycięci do najlepszych 30 na mecz i 700 łącznie.
- Symulacja: dla meczów z co najmniej 2 kandydatami z tagiem combinable jedna próbka (`symuluj`, 8192 losowania, ziarno = id meczu), rozliczenie każdego kandydata na próbce do maski bitowej (Uint32Array). Łączna szansa betbuildera = Π pewność × P(∩)/Π P(sym), z obcięciem do min(pewność) (wzór kontraktu, tylko na wspólnej próbce).
- Przeszukiwanie z ograniczoną szerokością (200): stan = zbiór zdarzeń, rozszerzany o kandydata z wyższym numerem (bez permutacji), odrzucany przy kursie powyżej górnej granicy. Ocena częściowa = ln szansy / ln kursu (szansa na jednostkę kursu), kupony w przedziale zbierane do puli (do 2000, bez duplikatów).
- Wynik: najlepszy = najwyższa szansa, remis (różnica < 0,05 pp.) → wyższe value; alternatywy: kolejne z puli, które różnią się od najlepszego i od siebie co najmniej 2 zdarzeniami (max(|A∖B|, |B∖A|) ≥ 2).
- Deterministyczny: te same dane i filtr → ten sam wynik w przeglądarce i w Node.

## Zadania

1. **Algorytm + testy** (`kupony/kupony.ts`, `kupony/kupony.test.ts`): wykluczenia, betbuilder na próbce, przeszukiwanie, alternatywy, przedział 100+, pomiar czasu na pełnej ofercie (skrypt `kupony/pomiar.ts`).
2. **CLI** (`kupony/cli.ts`): `typy.json` + zadania JSON → kupony JSON; test zgodności z funkcją przeglądarki na tym samym pliku.
3. **Dane strony:** `przygotuj-dane.mjs` pisze `kupony.json` (test).
4. **Ekran Kupony:** Web Worker, przedziały, filtry, karty kuponu (kurs łączny, szansa, value, możliwa wygrana za 1 j, zdarzenia z pewnością, kursem, pokryciami i oznaczeniami betbuildera / `brak_rynku`), stany ładowania i pustki, teksty w `teksty.ts`.
5. **Okno zapisu:** kurs łączny do poprawienia, stawka, podatek 12/0, „Zagrałem / Tylko zapisuję” → `POST /kupony` (atrapa i bramka), poprawka `PATCH /kupony/:id` do startu meczu, szczegóły kuponu w Historii.
6. **Skrypty Actions** (`beatbuka/bramka.py`, `python -m beatbuka bramka rozlicz|kupony-apki|zuzycie`): rozliczanie z historii Etapu 2 regułami `rozliczenie.py`; kupony apki przez CLI Node; zużycie API z `przebieg.json`. Brak `BRAMKA_SEKRET_ACTIONS` = ostrzeżenie i wyjście 0. Testy z atrapą HTTP.
7. **Workflow:** kroki w „Pobierz dane” po modelu (setup-node 22), nowy `kupony-apki.yml`, `WORKFLOW_KUPONOW_APKI` w `gateway/wrangler.toml`, opis formatu `rynek`/`typ` w `gateway/README.md`.
8. **Backtest kuponów** (`beatbuka/model/backtest_kuponow.py` → `reports/model/kupony-2025-26.md`): z backtestu modelu na 2025/26 zdarzenia z kursami historycznymi (1X2, powyżej/poniżej 2,5; średnia rynku), kupony co dzień tym samym CLI, dla każdego przedziału: liczba kuponów, trafione, oczekiwana (średnia szansa) i faktyczna skuteczność, bilans na kursach średnich.
9. **Zrzuty** 390/1440 ekranu Kupony i okna zapisu (`docs/zrzuty/`), poprawki do skutku.
10. **README (Etap 5), Claude Docs „Etapy i sesje”, raport do kierownika.**

## Ręczne kroki autora (przewidywane)

- Sekret `BRAMKA_SEKRET_ACTIONS` (instrukcja w `gateway/README.md`, punkt 3). Bez niego kroki bramki w „Pobierz dane” pomijają się z ostrzeżeniem.
- Wdrożenie bramki po zmianie `WORKFLOW_KUPONOW_APKI` dzieje się samo (workflow bramki po pushu `gateway/`).

## Wynik wykonania (2026-12-02)

- Zadania 1–10 wykonane. Testy: algorytm i zgodność CLI 16 (`node --test kupony/*.test.ts`), strona 52 (vitest), skrypty Actions 9 (pytest, w tym prawdziwe wywołanie Node na próbce oferty), bramka 87.
- Czasy na pełnej ofercie z 2 grudnia (37 127 zdarzeń → 5 972 dopuszczalnych do kuponów, 72 mecze): 0,1–0,3 s na przedział, 100+ z okresem 72 h 0,7–1,3 s; pierwsza symulacja betbuildera ok. 40 ms na mecz (leniwie, tylko dla meczów, które algorytm sprawdza).
- Backtest kuponów: `reports/model/kupony-2025-26.md`. Najważniejszy wniosek: bez kontroli rynkiem szansa kuponu jest zawyżona (klątwa zwycięzcy), z kontrolą w miarę uczciwa; bilans ujemny.
- Zmiana poza planem: `rozneOdSiebie` dla kuponów jednozdarzeniowych wymaga tylko, żeby były różne (zamiana jedynego zdarzenia to inny kupon).
- Poprawka przy okazji (Etap 4): Historia na 390 px wystawała w poziomie (tabela w siatce bez `min-width: 0`).
- Decyzja autora po raporcie: domyślnie „Tylko z kontrolą rynkiem” (klucz w przeglądarce `bb.kupony.v2`, żeby stary zapis nie nadpisał nowej wartości), przy „Wszystkie zdarzenia” informacja na karcie kuponu. Kurs betbuildera z poprawką na zależność i zdarzenia ze zwrotem poza kuponami zatwierdzone.
- Korekta szansy kuponu (zlecenie kierownika): wspólny współczynnik 0,883 (dopasowany na 2024/25, sprawdzony na 2025/26), `kupony/korekta.json`; karta pokazuje szansę po korekcie, surową w podpowiedzi i pod paskiem; ranking bez zmian. Korekta osobna na przedział odrzucona: na 2025/26 suma kwadratów błędów 88 wobec 17 przy wspólnej.
- Porządki UI (decyzje autora po obejrzeniu strony): reguły doboru (pewność od 70% domyślnie, historia obu drużyn n ≥ 5 z ostatnich 10, bez `mala_proba`, kontrola rynkiem zawsze), bez przełącznika kontroli rynkiem i bez linii „Przeszukano…”, kurs uczciwy i wzór wygranej w podpowiedziach, (i) przy value, filtry stale widoczne, pokrycia jako grafika kwadracików (sekwencja z pliku meczu zgodna z licznikami w 96% zdarzeń, reszta z liczników), w interfejsie tylko oznaczenia „Mała próba” i „Bez kontroli rynkiem”. Backtestu z progiem 70% nie da się zrobić na historii (1 kupon w sezonie), korekta 0,883 zostaje jako przybliżenie.
- Kolory progów (pokrycia 80/60%, pewność 80/70%, poniżej 70% szary zamiast czerwonego) w `web/src/logika/progi.ts` z testem; nagłówki kolumn nad listami zdarzeń, etykiety przy wartościach na telefonie.
