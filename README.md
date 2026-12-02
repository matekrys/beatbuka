<p align="center"><img src="brand/logo.png" alt="BeatBuka" width="420"></p>

# BeatBuka

Przeglądarkowa apka, która przelicza ofertę piłkarską Superbetu, liczy pewność trafienia i value każdego zdarzenia, składa kupony w wybranych przedziałach kursu i rozlicza je po meczach.

**Status:** etapy 2, 3, 4 i 6 zrobione: dane, model, strona i bramka. Strona: https://matekrys.github.io/beatbuka/ (po włączeniu GitHub Pages).

- Projekt (źródło prawdy): [Claude Docs](https://claude.ai/artifact/2bV1QMVon6khmMWGXwZ4Xz)
- Kopia projektu w repo: [`docs/superpowers/specs/2026-12-01-beatbuka-design.md`](docs/superpowers/specs/2026-12-01-beatbuka-design.md)
- Wygląd: design system „Złota Noc” z [`matekrys/design-system`](https://github.com/matekrys/design-system), tokeny w [`brand/zlota-noc-tokens.css`](brand/zlota-noc-tokens.css)

## Etapy

| Etap | Zakres | Status |
| --- | --- | --- |
| 0 | projekt, nazwa, logo, repo | ✅ |
| 1 | test źródeł danych z GitHub Actions | ✅ |
| 2 | pobieranie danych i mapowanie | ✅ |
| 3 | model: pewność, value, kalibracja, symulator betbuildera | ✅ |
| 4 | strona: Typy, Mecz, szkielety Kupony, Historia, Admin | ✅ (czeka na włączenie Pages) |
| 5 | kupony i betbuilder | — |
| 6 | bramka: kody, limity, zapis, rozliczanie, statystyki | ✅ (czeka na sekrety i Google Client ID autora) |

Każdy etap powstaje w osobnej sesji Claude Code.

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

## Etap 6: bramka

Cloudflare Worker + D1 pod adresem https://beatbuka-bramka.matekrys.workers.dev: konta na zaproszenie z logowaniem Google (kody jako zapas), kolejka „prosi o dostęp”, dziennik aktywności, limity (3 odświeżenia i 30 zapisów kuponów dziennie na osobę, plus limity własne), przycisk odświeżania uruchamiający „Pobierz dane”, podpowiedź „warto / nie warto / można, warto po HH:MM”, zapis i automatyczne rozliczanie kuponów, statystyki z trybem podatku, panel admina (API), kupony apki i ich zlecenia, zużycie limitów API. Wdrożenie i testy (87) w workflow „Bramka — testy i wdrożenie”.

- Opis, endpointy i **pierwsze ustawienie krok po kroku pod Windows** (4 sekrety i Google Client ID w GitHubie): [`gateway/README.md`](gateway/README.md)
- Plan i decyzje: [`docs/superpowers/plans/2026-12-01-etap-6-bramka.md`](docs/superpowers/plans/2026-12-01-etap-6-bramka.md)
- Test SofaScore z Cloudflare (1 grudnia 2026): 403 na `api.sofascore.com` i `www.sofascore.com`, czyli Cloudflare też jest zablokowany.

## Etap 4: strona

**Adres:** https://matekrys.github.io/beatbuka/ (działa po włączeniu GitHub Pages, instrukcja niżej). Kod: [`web/`](web/), plan: [`docs/superpowers/plans/2026-12-01-etap-4-strona.md`](docs/superpowers/plans/2026-12-01-etap-4-strona.md), zrzuty ekranów: [`docs/zrzuty/`](docs/zrzuty/), język interfejsu: [`docs/jezyk-interfejsu.md`](docs/jezyk-interfejsu.md).

<p><img src="docs/zrzuty/typy-1440.webp" alt="Ekran Typy na komputerze" width="640"> <img src="docs/zrzuty/mecz-typy-390.webp" alt="Ekran Mecz na telefonie" width="180"></p>

| Ekran | Co pokazuje | Dane |
| --- | --- | --- |
| Typy (start) | pasek aktualności z „Odśwież dane” i oknem „czy warto”, filtry (okres, ligi, rynki, min. pewność, tylko z value), ranking: tabela na komputerze, karty na telefonie | prawdziwe (model Etapu 3) |
| Mecz | nagłówek z kursami 1X2, zakładki Typy / Forma / Statystyki (średnie na tle ligi, prognoza, wykres) / H2H | prawdziwe (model Etapu 3) |
| Kupony | przedziały kursu, przełącznik podatku 12% / 0%, podgląd karty kuponu | szkielet, logika w Etapie 5 |
| Historia | kafelki, bilans w czasie, kalibracja, przedziały, rynki, lista kuponów, tryb podatku | bramka (Etap 6) albo atrapa |
| Administracja | użytkownicy, prośby o dostęp, limity, zużycie API, rozliczenia ręczne, kupony aplikacji, ligi, dziennik | bramka albo atrapa |

**Jak to działa.** Workflow **Strona** ([`.github/workflows/strona.yml`](.github/workflows/strona.yml)) rusza po każdym zakończonym przebiegu **Pobierz dane**, po zmianie w `web/` i z przycisku. Pobiera gałąź `dane`, odchudza pliki modelu do `indeks.json` i `mecz/<id>.json` ([`web/scripts/przygotuj-dane.mjs`](web/scripts/przygotuj-dane.mjs)), testuje, buduje i publikuje na Pages. Strona łączy się z bramką https://beatbuka-bramka.matekrys.workers.dev (logowanie Google lub kodem, limity, historia, admin). Bez adresu bramki, czyli lokalnie, działa tryb demonstracyjny z danymi przykładowymi.

**Włączenie Pages (raz, autor):** repo → **Settings** → po lewej **Pages** → **Build and deployment** → **Source: GitHub Actions**. Potem **Actions** → **Strona** → **Run workflow**. Po ok. 2 min przebieg ma zielony znaczek, a pod adresem strony widać ekran Typy. Logowanie Google wymaga zmiennej repo `GOOGLE_CLIENT_ID` (Settings → Secrets and variables → Actions → zakładka **Variables**), tej samej co w bramce.

**Podgląd u siebie (Windows):**

1. Zainstaluj Node.js 22 LTS z [nodejs.org](https://nodejs.org/) (instalator, wszystko domyślnie).
2. W folderze repo otwórz `cmd` (pasek adresu Eksploratora → `cmd` → Enter) i wpisz: `git worktree add _dane origin/dane`, potem `cd web` i `npm ci`.
3. `node scripts/przygotuj-dane.mjs --wejscie ../_dane/data/wyjscie`, potem `npm run dev`.
4. Otwórz w przeglądarce adres z okna (`http://localhost:5173/beatbuka/`). Widzisz ekran Typy z dzisiejszą ofertą i znacznik „Tryb demonstracyjny” w menu. Żeby lokalnie użyć prawdziwej bramki, przed `npm run dev` wpisz `set VITE_BRAMKA_URL=https://beatbuka-bramka.matekrys.workers.dev`.

Testy: `npm test` (formatowanie liczb i czasu, filtry, „czy warto”, statystyki, przygotowanie danych, adapter bramki). Zrzuty: `npm run build`, potem `node scripts/zrzuty.mjs`.

## Etap 2: dane

Workflow **Pobierz dane** ([`.github/workflows/pobierz-dane.yml`](.github/workflows/pobierz-dane.yml)) rusza codziennie o 5:00 czasu polskiego (dwa crony w UTC, decyduje [`beatbuka/czas.py`](beatbuka/czas.py)) i z przycisku. Plan: [`docs/superpowers/plans/2026-12-01-etap-2-dane.md`](docs/superpowers/plans/2026-12-01-etap-2-dane.md). Ostatni raport: [`reports/dane/`](reports/dane/).

| Źródło | Co bierzemy | Jak oszczędzamy |
| --- | --- | --- |
| Superbet | oferta na 72 h dla lig z listy, wszystkie rynki, linie, kursy, tag `Combinable` | 1 zapytanie na sekundę |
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

