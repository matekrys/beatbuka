<p align="center"><img src="brand/logo.png" alt="BeatBuka" width="420"></p>

# BeatBuka

Przeglądarkowa apka, która przelicza ofertę piłkarską Superbetu, liczy pewność trafienia i value każdego zdarzenia, składa kupony w wybranych przedziałach kursu i rozlicza je po meczach.

**Status:** etapy 2, 3, 4 i 6 zrobione: dane, model, strona i bramka. Strona: https://matekrys.github.io/beatbuka/ (po włączeniu GitHub Pages).

- Projekt (źródło prawdy): [Claude Docs](https://claude.ai/artifact/2bV1QMVon6khmMWGXwZ4Xz)
- Kopia projektu w repo: [`docs/superpowers/specs/2026-12-01-beatbuka-design.md`](docs/superpowers/specs/2026-12-01-beatbuka-design.md)
- Wygląd: design system BeatBuka (limonkowy, od 2026-12-11) w [`design/beatbuka/`](design/beatbuka/README.md), podgląd: [strona DS](https://claude.ai/artifact/RPD1hj4DNTNPh9t4DUbi6Z). Zasady dla Claude: [`CLAUDE.md`](CLAUDE.md). Wcześniej „Złota Noc” z `matekrys/design-system`.

## Etapy

| Etap | Zakres | Status |
| --- | --- | --- |
| 0 | projekt, nazwa, logo, repo | ✅ |
| 1 | test źródeł danych z GitHub Actions | ✅ |
| 2 | pobieranie danych i mapowanie | ✅ |
| 3 | model: pewność, value, kalibracja, symulator betbuildera | ✅ |
| 4 | strona: Typy, Mecz, szkielety Kupony, Historia, Admin | ✅ (czeka na włączenie Pages) |
| 5 | kupony i betbuilder | ✅ (rozliczanie i kupony apki ruszą po dodaniu sekretu `BRAMKA_SEKRET_ACTIONS`) |
| 6 | bramka: kody, limity, zapis, rozliczanie, statystyki | ✅ (czeka na sekrety i Google Client ID autora) |

Każdy etap powstaje w osobnej sesji Claude Code.

## Wersja testowa test/betbuilder

Podgląd: https://matekrys.github.io/beatbuka/test/ (Ctrl+F5). Porównanie: [`reports/porownania/test-betbuilder.md`](reports/porownania/test-betbuilder.md), opis: [`docs/wersje-testowe.md`](docs/wersje-testowe.md), zrzuty: `docs/zrzuty/test-betbuilder/`.

- **BetBuilder tylko z tego, co da się złożyć** (decyzja autora 2026-12-12): grupa ≥ 2 zdarzeń z meczu powstaje wyłącznie ze zdarzeń z listy BetBuildera tego meczu (`betbuilder: true` i `combinable`). Pojedynczo gra każde zdarzenie. Dotyczy strony i kuponów apki.
- **Prawdziwy łączny kurs**: strona pyta bramkę (`POST /kursy/laczne`) tylko o grupy z gotowych kuponów i z własnego kuponu. Gdy się nie uda, zostaje kurs orientacyjny z „≈” i opisem. Wymaga bramki 1.4.0 i plików `laczone/` z „Pobierz dane”.
- **Własny kupon** mówi, których zdarzeń z jednego meczu nie da się połączyć. Dodawania ani zapisu nie blokuje.

## Wersja testowa test/kupony-proste

Podgląd: https://matekrys.github.io/beatbuka/test/ (Ctrl+F5). Porównanie: [`reports/porownania/test-kupony-proste.md`](reports/porownania/test-kupony-proste.md), zrzuty stara vs nowa: `docs/zrzuty/test-kupony-proste/`.

- **Cel kursu zamiast widełek** (decyzja autora 2026-12-11): `~2,5` · `~3,5` · `~5` · `Własny` (jedna liczba). Kupon ma kurs łączny od celu do celu +15% (~2,5 → 2,50–2,88), a gdy tam nic nie ma, w ±15%; w oknie wygrywa najwyższa szansa (`CELE`, `oknaCelu` w `kupony/kupony.ts`). Przedziały 5–10 i 100+ zniknęły z ekranu (zlecenia admina dalej mają od–do).
- **Ekran „pyk pyk”:** na wierzchu model, kurs i termin (Dziś / 24 h / 72 h). Reszta pod jednym zwiniętym przyciskiem „Więcej ustawień” z licznikiem zmienionych: pewność (domyślnie **Automatyczna**: najwyższy próg 90 → 70%, przy którym jest kupon w tolerancji kursu; próg na karcie kuponu, alternatywy mogą mieć niższy), rodzaj kuponu, zdarzeń w BetBuilderze, liczba zdarzeń, podatek, min. kurs, value, ligi, rynki, „Przywróć domyślne”.
- ~~Najwyżej 2 zdarzenia z jednej statystyki na kuponie~~ **odwołane tego samego dnia** (decyzja autora 2026-12-11 wieczorem, gałąź `test/nowy-wyglad`): „wybieramy najlepsze pewności. Jak będą różne, to będą same różne”. Kupony znowu składają się ze zdarzeń o najwyższej pewności bez względu na statystykę, na stronie i w kuponach apki.
- **Min. kurs zdarzenia 1,15** domyślnie (Kupony, Typy, kupony apki). Zapisane w przeglądarce dawne domyślne (1,20, 1,10) zmieniają się na 1,15; ręcznie ustawione progi zostają (filtry Kuponów: klucz `kupony.v4` z przeniesieniem z `kupony.v3`, Typy: pole `wersja`).
- **Kupony apki do statystyk:** co rano 3 cele × 5 progów (70–90%) × 2 modele × 3 warianty BetBuildera = 90 kombinacji, z każdej najlepszy kupon i 2 alternatywy (do 270 dziennie). Każdy kupon zapisuje cel, próg, model, wariant i miejsce; Historia ma filtry „BetBuilder” i „Miejsce” oraz zestawienie 90 kombinacji. Wymaga bramki z migracją `0004_kupony_apki_cele.sql` (wstecznie zgodna, opis w raporcie).

## Wersja testowa test/pokrycia

Podgląd: https://matekrys.github.io/beatbuka/test/ (obok wersji głównej, te same dane z przebiegu). Porównanie modeli:
[`reports/porownania/test-pokrycia.md`](reports/porownania/test-pokrycia.md). Zrzuty stara vs nowa: `docs/zrzuty/test-pokrycia/`.

- **Dwa modele pewności**, przełącznik na ekranach Typy, Mecz i Kupony, jeden wspólny wybór (pamiętany w przeglądarce):
  „**Siła drużyn**” (plakietka „Zalecany”, domyślny; w kodzie model statystyczny; do 2026-12-11 „Siła drużyn i rynek”)
  i „**Same pokrycia**” (w kodzie Model pokryć). Opis modelu tylko w dymku (i) przy przełączniku: „Siła drużyn” liczy
  pokrycia (jak często zdarzenie wchodziło w ostatnich meczach) i dokłada siłę obu drużyn oraz rywala, z przykładem
  na prawdziwym meczu; „Same pokrycia” to tylko statystyki, bez siły rywala. Interfejs nie wspomina o Pinnacle. Pewność, value i sortowanie idą za
  wybranym modelem. „Same pokrycia”: tylko zdarzenia z historią obu drużyn (≥ 5 z ostatnich 10), pewność najwyżej 99%,
  wysokie szanse zawyżone (sprawdzenie 2025/26: zapowiedź 80–90%, weszło 76%).
- **Pokrycia jako paski** zamiast kwadracików: Forma 5 · Forma 10 · D/W 5 · D/W 10 · H2H · Górna ½,
  każda kolumna „x/y” z paskiem (od 2026-12-11: ≥ 80% `--hit`, 60–79% `--mid`, < 60% `--miss`, `web/src/logika/progi.ts`). Średnia pokryć nie ma
  własnej kolumny (zostaje w danych: z niej kurs z pokryć i pewność „Same pokrycia”). Na komputerze to kolumny
  tabeli Typów i wiersza zdarzenia w Meczu, z sortowaniem po kliknięciu nagłówka; na telefonie skrót Forma 5 · D/W 5 · H2H
  z rozwinięciem (pozostałe okna), jak w Kuponach. **Podpowiedź z rozbiciem na drużyny** (najechanie, fokus albo dotknięcie
  wartości „x/y”): zdarzenie drużynowe „Bournemouth 5/5 (strzelone) · Hull City 5/5 (stracone)” (inne statystyki: własne /
  rywali), meczowe „Bournemouth 5/5 · Hull City 4/5”, D/W z dopiskiem u siebie / na wyjeździe, H2H liczba meczów. Dane:
  f5, f10, dw5 z pola `pokrycia`, dw10 i górna z `pokrycia_gosp` (kontrakt, pole 25).
- **Typy, sortowanie:** każda kolumna (Mecz, Zdarzenie, okna pokryć, Pewność, Kurs, Value) w obie strony: pierwszy klik
  liczby malejąco, Mecz od najbliższego startu, Zdarzenie A→Ż; drugi klik odwraca; strzałka ↓/↑ w nagłówku, `aria-sort`, wybór pamiętany
  w przeglądarce. Okno pokryć bez meczów zawsze na końcu.
- **Typy, wyszukiwarka** „Szukaj drużyny lub zdarzenia” nad listą (też na telefonie): nazwy obu drużyn, zdarzenie i liga,
  bez wielkości liter i polskich znaków, każde słowo musi pasować, działa razem z filtrami; przycisk i Escape czyszczą.
- **Jedno zdarzenie = jeden wiersz:** Superbet wystawia gole drużyny 0,5 w dwóch rynkach („liczba goli” i „strzeli gola”,
  też w połowach), przez co w Typach i Meczu zdarzenie było dwa razy. Model zostawia linię z lepszym kursem
  (`bez_dubli` w `beatbuka/model/typy.py`), `przygotuj-dane` robi to samo dla danych ze starszego modelu.
- **Kurs z pokryć** („z pokryć 1,26”) pod kursem Superbetu na wszystkich trzech ekranach; inne źródło kursu jest podpisane.
- **Bez oznaczeń** „Bez kontroli rynkiem” i „Mała próba” (zdarzenia z małą próbą są już poza danymi).
- **Min. kurs** (1,01–5,00, przecinek lub kropka, domyślnie 1,20 od 2026-12-04, wcześniej 1,10; zapisany w przeglądarce własny próg zostaje) w Typach i Kuponach: wspólne pole
  (`web/src/komponenty/PoleMinKursu.tsx`), osobna wartość na każdym ekranie.
- Kupony: **Rodzaj kuponu: Dowolny (Zalecany) | Tylko BetBuilder | Bez BetBuildera**. BetBuilder to kilka zdarzeń
  z jednego meczu, tylko z listy BetBuildera tego meczu (od 2026-12-12, wcześniej lista nie była warunkiem). Wykluczenia: jedna linia na
  rodzinę rynku, zdarzenia sprzeczne, nakładające się lub wynikające jedno z drugiego (symulator meczu), szansa
  z korektą zależności. Mecz bez wspólnej próbki symulatora: tylko zdarzenia z różnych statystyk, szansa = iloczyn
  z dopiskiem „bez korekty zależności”. Kurs BetBuildera sprawdzony przez bramkę albo orientacyjny („≈”). „Tylko BetBuilder”
  składa kupon wyłącznie z grup ≥ 2 zdarzeń z jednego meczu. „Same pokrycia” bez zdarzeń z flagą „podejrzane”.
- Kupony (wersja testowa 2026-12-09): **Pewność od 70% (domyślnie) | 75% | 80% | 85% | 90%** w obu modelach, bez
  „dowolna” (zapisane w przeglądarce „dowolna” albo próg poniżej 70% wraca do 70%; Typy bez zmian). **Zdarzeń
  w BetBuilderze: Dowolnie (domyślnie od 2026-12-11, `maksBB: 0`: tyle, ile przepuszczą wykluczenia rodziny rynku
  i limit zdarzeń kuponu) | do 2 | do 3 | do 4**; kupony apki zostają przy 2 (`maksBB` w filtrze `beatbuka/bramka.py`).
  **Monotoniczność:** luźniejszy filtr nigdy nie daje gorszego najlepszego kuponu niż ostrzejszy (próg pewności,
  rozmiar grupy BetBuilder, „Dowolny” wobec „Bez” i „Tylko BetBuilder”); test własności w `kupony/kupony.test.ts`.
- **Bez kontroli rynkiem poza kuponami** (decyzja autora 2026-12-09, kalibracja na żywo 2–8.12: bez rynku zapowiedź
  80–90% weszła w 71%, 70–80% w 65,8%; z rynkiem ±3 pp.): zdarzenia z flagą „brak_rynku” nie wchodzą do kuponów
  w obu modelach, także do BetBuildera, na stronie i w kuponach apki. Odwołany wyjątek z 2026-12-03 (BetBuilder przy
  oknach pokryć ≥ 70%). Typy i Mecz dalej je pokazują. Powrót statystyki: wpis w `kupony/bez-rynku.json`
  (`statystyki`, dziś pusta), gdy kalibracja na żywo ma co najmniej 500 rozliczonych typów bez rynku tej statystyki
  i trafialność trzyma zapowiedź w ±3 pp.
- Odporność na starą wersję z pamięci przeglądarki: `wersja.json` z identyfikatorem buildu (przy starcie inna wersja =
  jedno przeładowanie, w trakcie pracy pasek „Odśwież”), dane pobierane z `?v=<build>`, Worker kuponów z limitem
  czasu i ponownym startem, filtry z pamięci przeglądarki naprawiane przy odczycie, wersja testowa ma własne klucze
  pamięci (`bb.test.*`). Kontrola w przeglądarce: `node web/scripts/sprawdz-kupony.mjs` (po `npm run build`).
- Ranking w `indeks.json`: do 40 najlepszych zdarzeń meczu według każdego modelu (suma zbiorów).

## Etap 3: model

Po każdym pobraniu danych krok **Model** w workflow „Pobierz dane” liczy dla każdego meczu z oferty, każdego rynku i każdej linii: **pewność** (skalibrowaną, po kontroli rynkiem Pinnacle), **uczciwy kurs**, **value** przy podatku 0% i 12% oraz **pokrycia** (5/10 ostatnich, dom/wyjazd, H2H z 5 lat, średnie). Wynik: `data/wyjscie/typy.json` i `data/wyjscie/mecze/<id>.json` na gałęzi [`dane`](../../tree/dane). Model nie robi żadnych nowych zapytań do API.

- Kontrakt plików (dla strony i kuponów): [`docs/kontrakty/typy.md`](docs/kontrakty/typy.md), schematy JSON obok.
- Plan, decyzje i wynik wykonania: [`docs/superpowers/plans/2026-12-01-etap-3-model.md`](docs/superpowers/plans/2026-12-01-etap-3-model.md)
- Backtest sezonu 2025/26: [`reports/model/backtest-2025-26.md`](reports/model/backtest-2025-26.md); porównanie z algorytmem wcześniejszej apki: [`reports/model/porownanie-v1-2025-26.md`](reports/model/porownanie-v1-2025-26.md)
- Symulator betbuildera (TypeScript, dla Etapu 5): [`symulator/`](symulator/)

**Jak liczy (w skrócie).** Siły drużyn z historii (atak, obrona, z wagą świeżości i ściąganiem do średniej ligi przy małej próbie) → rozkład każdej statystyki w meczu: gole Poisson z poprawką Dixona–Colesa, rożne, kartki, strzały, celne i faule jako „suma + podział” (suma ujemna dwumianowa, podział beta-dwumianowy, bo rożne drużyn są skorelowane ujemnie, a kartki dodatnio) → kontrola rynkiem: parametry z kursów Pinnacle po zdjęciu marży, waga rynku 0,8 dla goli i 0,7 dla rożnych i kartek → kalibracja → pewność. Ligi bez statystyk (1. liga, Puchar Polski) mają tylko gole i wynik, reszta zdarzeń ma `pewnosc = null` i flagę `brak_statystyk`.

**Wyniki backtestu 2025/26 (470 tys. typów, bez wycieku przyszłości):** pewność trzyma się skuteczności w każdym przedziale z dokładnością ~1 pp, poza kartkami (model zawyżał o ~4,6 pp, korekta to poprawia). Uczciwie: sam model bez rynku **nie bije kursów zamknięcia** (ROI od −4% do −16%), więc value w apce bierze się głównie z różnic między Pinnacle a Superbetem.

**Kalibracja na żywo.** Każdy przebieg zapisuje migawkę typów meczów, które jeszcze się nie zaczęły (`data/kalibracja/oczekujace/`). Po meczu typy są rozliczane do `data/kalibracja/rozliczone/<miesiąc>.csv`, a tabela kalibracji (`data/kalibracja/tabela.csv`, otwiera się w Excelu) i korekta skali liczą się od nowa.

**Uruchomienie u siebie (Windows, w folderze repo, w oknie `cmd`):**

1. `pip install .` (raz, dochodzą numpy i scipy).
2. Pliki z gałęzi `dane` do `data\wyjscie\`: `git fetch origin dane`, potem `git show origin/dane:data/wyjscie/oferta.json > data\wyjscie\oferta.json` i to samo dla `migawka-kursow.json`.
3. `python -m beatbuka model`. Na końcu zobaczysz raport z liczbą meczów i tabelą największego value, a w `data\wyjscie\` pojawią się `typy.json` i folder `mecze`.
4. Backtest (ok. 20 minut): `python -m beatbuka model --backtest`; porównanie z wcześniejszą apką: `python -m beatbuka model --porownanie`.

## Etap 5: kupony i betbuilder

Ekran **Kupony** składa w przeglądarce kupon o **najwyższej łącznej szansie trafienia** w wybranym przedziale kursu (2,5–3,5 / 3,5–5 / 5–10 / 100+ / własny) i 2 alternatywy. Od 2026-12-04 najlepszy kupon i alternatywy **nie mają żadnego wspólnego meczu** (każdy kupon gra inne mecze; gdy pula z jednego przeszukania takich nie ma, algorytm szuka jeszcze raz bez meczów już wybranych kuponów, a gdy i to się nie uda, alternatyw jest mniej). Kod wspólny dla strony i kuponów apki; apka zapisuje tylko najlepszy kupon, więc reguła jej nie zmienia. Value (bez podatku) rozstrzyga remisy szansy i daje filtr „Tylko z value”. Podatek 12% / 0% zmienia tylko możliwą wygraną. Liczy Web Worker, więc strona nie zamarza; dane to odchudzony `kupony.json` (ok. 90 kB po kompresji).

- **Algorytm** ([`kupony/kupony.ts`](kupony/kupony.ts), bez zależności): przeszukiwanie z ograniczoną szerokością (200 częściowych kuponów na krok, wybór najlepszych kopcem zamiast sortowania wszystkich potomków), kandydaci uszeregowani wg „ile szansy kosztuje kurs”. Najlepszy kupon to najlepszy z kilku przebiegów: filtr użytkownika i każdy ostrzejszy wariant (wyższe progi pewności 75–90%, mniejsze grupy BetBuilder, przy „Dowolny” też „Bez” i „Tylko BetBuilder”; `warianty()`), więc luźniejszy filtr nie przegrywa z ostrzejszym. Alternatywy jak dotąd. Zdarzenia z różnych meczów: iloczyn pewności. **Betbuilder** (kilka zdarzeń z meczu, wszystkie z listy BetBuildera: `mozeLaczyc`): pewności poprawione o zależność zmierzoną na wspólnej próbce symulatora Etapu 3 (4096 losowań na mecz), kurs orientacyjny = iloczyn ÷ współczynnik zależności, a potem prawdziwy kurs z bramki (pętla w [`kupony/sprawdzanie.ts`](kupony/sprawdzanie.ts)). Wykluczenia: jedna linia na rodzinę rynku w meczu (1 i 1X, dwie linie goli), pary pokrywające się albo wykluczające w symulacji.
- **Reguły doboru (kupony użytkownika i apki, decyzje autora z 2 grudnia):** tylko zdarzenia z kontrolą rynkiem (zawsze, bez przełącznika), z historią obu drużyn (co najmniej 5 z ostatnich 10 meczów każdej z tą statystyką; bez „Brak historii”), bez flag `mala_proba`, `brak_statystyk` i `podejrzane`, z value od −5% i bez zwrotu; domyślnie pewność zdarzenia od 70% (filtr).
- **Ekran:** filtry stale widoczne, na karcie kurs łączny, szansa (po korekcie), value z objaśnieniem (i) i wygrana za 1 j; wzór wygranej i kurs uczciwy w podpowiedziach. **Pokrycia jako grafika** (też w Typach i Meczu): rząd 10 kwadracików na drużynę (wypełniony = zdarzenie by weszło), H2H krótszym rzędem; na ekranach Kupony i Mecz w kolejności meczów z kropką przy meczach w tej samej roli (u siebie / na wyjeździe), w Typach z liczników. Z oznaczeń zostały tylko „Mała próba” i „Bez kontroli rynkiem”. **Kolory progów** (jedno miejsce: `web/src/logika/progi.ts`, legenda w podpowiedzi): pokrycia ≥ 80% zielone (`--color-win` #2FD67B), 60–79% zwykły tekst (`--color-ink`, pasek jasnoszary `--color-neutralny` #C9C9D1), poniżej 60% szare (`--color-mute` #9B9BA5): wyróżniamy tylko dobre wartości, bez pomarańczu i czerwieni; pewność ≥ 80% zielona, 70–79% zwykły tekst, poniżej 70% szara, te same kolory co pokrycia. **Karta kuponu** (2026-12-04): nazwy drużyn jasnym niebieskim (`--color-druzyny` #8FB8FF), BetBuilder z czerwoną plakietką i czerwonym paskiem przy zdarzeniach grupy (`--color-betbuilder` #E11D2E) oraz jedną linijką „Kurs orientacyjny · szansa łączna”; przy zdarzeniu sama pewność (liczba) i kurs, pokrycia po kliknięciu ptaszka w jednej linii „F5 · F10 · D/W5 · D/W10 · H2H · Górna ½”. Nad listami zdarzeń nagłówek kolumn (Zdarzenie · Pokrycia (ostatnie 10) · Pewność · Kurs · Value), na telefonie etykiety przy wartościach.
- **Czasy** (pełna oferta 2 grudnia: 37 tys. zdarzeń, 6 tys. dopuszczalnych do kuponów): 0,1–0,3 s na przedział, 100+ z okresem 72 h ok. 0,7–1,3 s.
- **Zapis:** „Zapisz” → okno (kurs łączny do poprawienia, stawka w j, domyślnie 1, podatek 12/0) → `POST /kupony`. Od 2026-12-04 nie ma podziału na „zagrane” i „zapisane”: każdy zapisany kupon liczy się jednakowo w Historii i statystykach. W **Historii** kupon się rozwija; do startu pierwszego meczu jest przycisk „Popraw kupon” (`PATCH /kupony/:id`).
- **Skrypty Actions** ([`beatbuka/bramka.py`](beatbuka/bramka.py), krok „Bramka (Etap 5)” w „Pobierz dane” po modelu): rozliczanie otwartych zdarzeń ze statystyk Etapu 2 regułami `config/rynki.toml` (brak meczu lub statystyki 72 h po starcie → do ręcznego rozliczenia), kupony apki (codziennie po porannym przebiegu 5:00 najlepszy kupon z każdej z 24 kombinacji: 4 przedziały 2,5–3,5 / 3,5–5 / 5–10 / 100+ × 2 modele „Siła drużyn i rynek” i „Same pokrycia” × 3 progi pewności od 70 / 80 / 90%, rodzaj „Dowolny” z BetBuilderem, min. kurs zdarzenia 1,20, mecze do końca dnia; kombinacja bez kuponu zapisuje się jako „brak kuponu”, kolejne przebiegi tego dnia niczego nie dublują; plus zlecenia admina, także przez workflow „Kupony apki”) i zużycie limitów API. Kupony apki liczy ten sam kod co strona, uruchomiony w Node; test zgodności sprawdza, że wynik jest identyczny. Bez sekretu `BRAMKA_SEKRET_ACTIONS` kroki pomijają się z ostrzeżeniem.
- **Backtest kuponów 2025/26:** [`reports/model/kupony-2025-26.md`](reports/model/kupony-2025-26.md) (wyniki niżej).
- Plan i decyzje: [`docs/superpowers/plans/2026-12-02-etap-5-kupony.md`](docs/superpowers/plans/2026-12-02-etap-5-kupony.md), zrzuty: `docs/zrzuty/kupony-*.webp`.

**Backtest kuponów 2025/26** (kupon dzienny w każdym przedziale, rynki z kursami historycznymi: 1X2 i gole 2,5, ten sam algorytm):

| Przedział | Z kontrolą rynkiem: kupony / skuteczność / deklarowana | Sam model: skuteczność / deklarowana |
| --- | --- | --- |
| 2,5–3,5 | 112 / 29,5% / 37,4% | 30,3% / 44,9% |
| 3,5–5 | 111 / 24,3% / 27,3% | 22,6% / 35,4% |
| 5–10 | 111 / 18,0% / 19,4% | 12,0% / 27,9% |
| 100+ | 97 / 0% / 1,1% | 0% / 2,9% |

**Korekta szansy kuponu:** strona i kupony apki pokazują szansę × 0,883 (surowa w podpowiedzi). Jeden wspólny współczynnik ze ściągnięciem do 1, dopasowany na 2024/25 i sprawdzony na 2025/26, plik `kupony/korekta.json` z datą, przeliczenie: `python -m beatbuka.model.backtest_kuponow --korekta`. Na 2025/26 suma kwadratów błędów spadła z 92 do 17, a współczynniki osobne na przedział dały 88, czyli za mało danych na przedział. Z kontrolą rynkiem szansa kuponu jest w miarę uczciwa (2,5–3,5 nieco zawyżona), bez niej wyraźnie zawyżona: przy stałym kursie łącznym najwyższa szansa = najwyższe value, więc algorytm wybiera zdarzenia, w których model najbardziej odbiega od rynku. Bilans jest ujemny w każdym przedziale (ROI od −18% do −31% przy podatku 12%): kupony mierzą szansę trafienia, nie gwarantują zysku. Szczegóły i zastrzeżenia: raport wyżej.

**Testy:** `node --experimental-strip-types --test kupony/*.test.ts` (algorytm, zgodność CLI z przeglądarką), `cd web && npm test`, `python -m pytest tests/dane/test_bramka.py`.

## Etap 6: bramka

Cloudflare Worker + D1 pod adresem https://beatbuka-bramka.matekrys.workers.dev: konta otwarte z logowaniem Google (od 2026-12-04: pierwsze logowanie zakłada konto gracza z ksywką z imienia; kody tylko jako zapas admina), dziennik aktywności, zapis kuponów bez dziennego limitu (techniczna ochrona przed botami: 500 na dobę i 15 na minutę), przycisk odświeżania uruchamiający „Pobierz dane” (tylko admin), podpowiedź „warto / nie warto / można, warto po HH:MM”, zapis i automatyczne rozliczanie kuponów, statystyki z trybem podatku, panel admina (API, w tym ręczne rozliczanie i poprawianie wyników automatu z dziennikiem zmian), kupony apki z kombinacjami i ich zestawieniem, zlecenia, zużycie limitów API. Wdrożenie i testy (98) w workflow „Bramka — testy i wdrożenie”.

- Opis, endpointy i **pierwsze ustawienie krok po kroku pod Windows** (4 sekrety i Google Client ID w GitHubie): [`gateway/README.md`](gateway/README.md)
- Plan i decyzje: [`docs/superpowers/plans/2026-12-01-etap-6-bramka.md`](docs/superpowers/plans/2026-12-01-etap-6-bramka.md)
- Test SofaScore z Cloudflare (1 grudnia 2026): 403 na `api.sofascore.com` i `www.sofascore.com`, czyli Cloudflare też jest zablokowany.

## Etap 4: strona

**Adres:** https://matekrys.github.io/beatbuka/ (działa po włączeniu GitHub Pages, instrukcja niżej). Kod: [`web/`](web/), plan: [`docs/superpowers/plans/2026-12-01-etap-4-strona.md`](docs/superpowers/plans/2026-12-01-etap-4-strona.md), zrzuty ekranów: [`docs/zrzuty/`](docs/zrzuty/), język interfejsu: [`docs/jezyk-interfejsu.md`](docs/jezyk-interfejsu.md).

<p><img src="docs/zrzuty/typy-1440.webp" alt="Ekran Typy na komputerze" width="640"> <img src="docs/zrzuty/mecz-typy-390.webp" alt="Ekran Mecz na telefonie" width="180"></p>

| Ekran | Co pokazuje | Dane |
| --- | --- | --- |
| Typy (start) | pasek aktualności („Ostatnia aktualizacja” dla wszystkich; „Odśwież dane” i okno „czy warto” tylko dla admina), filtry (okres, ligi, rynki, min. pewność, tylko z value), ranking: tabela na komputerze, karty na telefonie | prawdziwe (model Etapu 3) |
| Mecz | nagłówek z kursami 1X2, zakładki Typy / Forma / Statystyki (średnie na tle ligi, prognoza, wykres) / H2H | prawdziwe (model Etapu 3) |
| Kupony | najlepszy kupon i 2 alternatywy w przedziale kursu, filtry, betbuilder, okno „Zapisz” (opis: Etap 5) | prawdziwe (model Etapu 3, algorytm Etapu 5) |
| Historia | kafelki, bilans w czasie, kalibracja, przedziały, rynki, lista kuponów, tryb podatku, zakres moje / apka / wszyscy; w kuponach aplikacji filtr kombinacji (przedział, model, próg) i zestawienie 24 kombinacji (kupony, brak kuponu, skuteczność, bilans, ROI, śr. kurs, szansa zapowiedziana vs faktyczna); tylko po zalogowaniu | bramka (Etap 6) albo atrapa |
| Administracja | użytkownicy (ksywka, e-mail, dołączenie, aktywność, kupony, bilans, skuteczność, blokada) z podglądem kuponów i statystyk osoby, rozliczenia ręczne z dziennikiem, ustawienia, zużycie API, kupony aplikacji, ligi, dziennik | bramka albo atrapa |

**Jak to działa.** Workflow **Strona** ([`.github/workflows/strona.yml`](.github/workflows/strona.yml)) rusza po każdym zakończonym przebiegu **Pobierz dane**, po zmianie w `web/` i z przycisku. Pobiera gałąź `dane`, odchudza pliki modelu do `indeks.json` i `mecz/<id>.json` ([`web/scripts/przygotuj-dane.mjs`](web/scripts/przygotuj-dane.mjs)), testuje, buduje i publikuje na Pages. Strona łączy się z bramką https://beatbuka-bramka.matekrys.workers.dev (logowanie Google lub kodem, limity, historia, admin). Bez adresu bramki, czyli lokalnie, działa tryb demonstracyjny z danymi przykładowymi.

**Włączenie Pages (raz, autor):** repo → **Settings** → po lewej **Pages** → **Build and deployment** → **Source: GitHub Actions**. Potem **Actions** → **Strona** → **Run workflow**. Po ok. 2 min przebieg ma zielony znaczek, a pod adresem strony widać ekran Typy. Logowanie Google wymaga zmiennej repo `GOOGLE_CLIENT_ID` (Settings → Secrets and variables → Actions → zakładka **Variables**), tej samej co w bramce.

**Podgląd u siebie (Windows):**

1. Zainstaluj Node.js 22 LTS z [nodejs.org](https://nodejs.org/) (instalator, wszystko domyślnie).
2. W folderze repo otwórz `cmd` (pasek adresu Eksploratora → `cmd` → Enter) i wpisz: `git worktree add _dane origin/dane`, potem `cd web` i `npm ci`.
3. `node scripts/przygotuj-dane.mjs --wejscie ../_dane/data/wyjscie`, potem `npm run dev`.
4. Otwórz w przeglądarce adres z okna (`http://localhost:5173/beatbuka/`). Widzisz ekran Typy z dzisiejszą ofertą i znacznik „Tryb demonstracyjny” w menu. Żeby lokalnie użyć prawdziwej bramki, przed `npm run dev` wpisz `set VITE_BRAMKA_URL=https://beatbuka-bramka.matekrys.workers.dev`.

**Wersje testowe.** Zmiany wyglądu najpierw trafiają na gałąź `test/*` i są widoczne pod https://matekrys.github.io/beatbuka/test/ obok wersji głównej, z wyłączonymi zapisami. Opis: [`docs/wersje-testowe.md`](docs/wersje-testowe.md).

Testy: `npm test` (formatowanie liczb i czasu, filtry, „czy warto”, statystyki, przygotowanie danych, adapter bramki). Zrzuty: `npm run build`, potem `node scripts/zrzuty.mjs`.

## Etap 2: dane

Workflow **Pobierz dane** ([`.github/workflows/pobierz-dane.yml`](.github/workflows/pobierz-dane.yml)) rusza codziennie o 5:07 (pełny przebieg) oraz o 11:07 i 16:07 (odświeżenie samej oferty Superbetu, bez zapytań do API-Football i OddsPapi) czasu polskiego, i z przycisku. Budzi go cron bramki, a crony GitHuba są zapasem; o rodzaju przebiegu decyduje [`beatbuka/czas.py`](beatbuka/czas.py). Skąd te godziny: [`docs/swieze-kursy.md`](docs/swieze-kursy.md). Plan: [`docs/superpowers/plans/2026-12-01-etap-2-dane.md`](docs/superpowers/plans/2026-12-01-etap-2-dane.md). Ostatni raport: [`reports/dane/`](reports/dane/).

| Źródło | Co bierzemy | Jak oszczędzamy |
| --- | --- | --- |
| Superbet | oferta na 72 h dla lig z listy, wszystkie rynki, linie, kursy oraz lista kursów dopuszczonych w BetBuilderze każdego meczu (kolumna `combinable`, znacznik meczu `betbuilder`: tak / nie / nie wiadomo) | 1 zapytanie na sekundę do każdego z dwóch adresów |
| football-data.co.uk | historia 5 sezonów: wynik, połowa, strzały, celne, rożne, faule, kartki, kursy zamknięcia | zakończony sezon raz, bieżący tylko gdy plik się zmienił |
| API-Football | statystyki lig bez CSV (Ekstraklasa, puchary, Austria, Szwajcaria, Dania, Czechy), z podziałem na połowy; wyniki | kolejka z priorytetami, 90 zapytań na dzień, reszta czeka na kolejny dzień |
| OddsPapi | kursy Pinnacle (też rożne i kartki) dla meczów z oferty | jedna migawka dziennie, 3–6 zapytań, limit 8/dzień i 240/miesiąc |

**Gdzie są dane**

- `data/historia/<liga>/<sezon>.csv`: magazyn meczów (otwiera się w Excelu: Dane → Z tekstu/CSV, kodowanie UTF-8, separator przecinek),
- `data/stan/`: stan przyrostowy (pliki football-data, kolejka API-Football, zużycie limitów),
- gałąź [`dane`](../../tree/dane): pliki dla Etapu 3, nadpisywane przy każdym przebiegu: `oferta.json` (mecze, dopasowania, kursy), `migawka-kursow.json` (Pinnacle), `dopasowania.json`, `przebieg.json`,
- `reports/dane/`: raport każdego przebiegu (pokrycie dopasowań, nieznane rynki, zużycie limitów).

**Co edytujesz sam**

- [`config/ligi.toml`](config/ligi.toml): lista lig (31 na start). Dopisz blok `[[liga]]`, wypchnij i uruchom przebieg.
- [`config/druzyny.toml`](config/druzyny.toml): ręczne powiązania nazw drużyn, gdy raport pokaże „brak pewnej pary”.
- [`config/rynki.toml`](config/rynki.toml): mapowanie rynków Superbetu na statystykę i regułę rozliczenia; nieznane rynki pokazuje raport.

**Uruchomienie z przycisku (GitHub):** repo → zakładka **Actions** → po lewej **Pobierz dane** → **Run workflow** → zostaw `auto` → **Run workflow**. Po około 10 minutach przebieg ma zielony znaczek, a po kliknięciu w niego widzisz raport w podsumowaniu.

**Uruchomienie u siebie (Windows, plan awaryjny):**

1. W folderze repo kliknij pasek adresu Eksploratora, wpisz `cmd` i Enter.
2. `pip install .` (raz).
3. Klucze tylko na czas tego okna: `set APIFOOTBALL_KEY=twój_klucz` i `set ODDSPAPI_KEY=twój_klucz` (bez nich przebieg pominie te źródła).
4. `python -m beatbuka pobierz`. Na końcu zobaczysz raport, a pliki pojawią się w `data\wyjscie\` i `reports\dane\`.

## Etap 1: wynik testu źródeł

**Decyzja z raportu:** Potrzebny plan awaryjny dla: sofascore.

Raport: [`reports/probe-2026-12-01-1430.md`](reports/probe-2026-12-01-1430.md) (przebieg w GitHub Actions, 2026-12-01 14:30).

| Źródło | Werdykt z GitHuba | Co wiemy na Etap 2 |
| --- | --- | --- |
| Superbet | 🟢 OK | 273 mecze piłkarskie dziś–jutro; Inter–Genoa ma 369 rynków i 4772 kursy, w tym rożne i kartki. Endpointu wyceny betbuildera nie znaleziono (79 kursów ma tag `Combinable`). |
| SofaScore | 🔴 ZABLOKOWANE | 403 na `api.sofascore.com` i `www.sofascore.com`, czyli blokada adresów IP GitHuba. |
| API-Football | 🟢 OK | plan Free, 100/dzień; statystyki meczu mają rożne, kartki, strzały, faule i spalone; kursy z Pinnacle. |
| OddsPapi | 🟢 OK | 325 buków (jest Pinnacle i Superbet), 391 meczów piłkarskich na 3 dni; w wybranym meczu brak kursów Pinnacle mimo id Pinnacle, do sprawdzenia w Etapie 2. |

### Uruchomienie testu u siebie (Windows)

1. Zainstaluj Python 3.12 z [python.org](https://www.python.org/downloads/) i zaznacz w instalatorze **Add python.exe to PATH**.
2. Otwórz folder repo w Eksploratorze, kliknij pasek adresu, wpisz `cmd` i Enter.
3. Wpisz `pip install .`, potem `python -m probe --where "Windows autora"`.
4. Na końcu zobaczysz werdykty źródeł i ścieżkę nowego raportu w `reports\`. Klucze API są opcjonalne: bez nich API-Football i OddsPapi wyjdą jako POMINIĘTE, a SofaScore i tak sprawdzisz.

