<p align="center"><img src="brand/logo.png" alt="BeatBuka" width="420"></p>

# BeatBuka

Przeglądarkowa apka, która przelicza ofertę piłkarską Superbetu, liczy pewność trafienia i value każdego zdarzenia, składa kupony w wybranych przedziałach kursu i rozlicza je po meczach.

**Status:** etap 2 — dane zrobione: codziennie o 5:00 i z przycisku pobieramy ofertę Superbetu, historię meczów i poranną migawkę kursów Pinnacle.

- Projekt (źródło prawdy): [Claude Docs](https://claude.ai/artifact/2bV1QMVon6khmMWGXwZ4Xz)
- Kopia projektu w repo: [`docs/superpowers/specs/2026-12-01-beatbuka-design.md`](docs/superpowers/specs/2026-12-01-beatbuka-design.md)
- Wygląd: design system „Złota Noc” z [`matekrys/design-system`](https://github.com/matekrys/design-system), tokeny w [`brand/zlota-noc-tokens.css`](brand/zlota-noc-tokens.css)

## Etapy

| Etap | Zakres | Status |
| --- | --- | --- |
| 0 | projekt, nazwa, logo, repo | ✅ |
| 1 | test źródeł danych z GitHub Actions | ✅ |
| 2 | pobieranie danych i mapowanie | ✅ |
| 3 | model: pewność, value, kalibracja | — |
| 4 | strona: Typy, Mecz | — |
| 5 | kupony i betbuilder | — |
| 6 | bramka: kody, limity, zapis, rozliczanie, statystyki | ✅ (czeka na sekrety i Google Client ID autora) |

Każdy etap powstaje w osobnej sesji Claude Code.

## Etap 6: bramka

A Cloudflare Worker with D1 at https://beatbuka-bramka.matekrys.workers.dev: invite-only accounts with Google login (codes as a fallback), an access-request queue, an activity log, limits (3 refreshes and 30 coupon saves per person per day, plus per-person limits), a refresh button that starts "Pobierz dane", the "worth it / not worth it / ok, worth it after HH:MM" hint, saving and automatic settling of coupons, statistics with a tax mode, an admin panel (API), the app's own coupons and their orders, and API limit usage. Deployment and tests (83) run in the "Bramka — testy i wdrożenie" workflow.

- Description, endpoints and **step-by-step first-time setup on Windows** (3 secrets and the Google Client ID in GitHub): [`gateway/README.md`](gateway/README.md)
- Plan i decyzje: [`docs/superpowers/plans/2026-12-01-etap-6-bramka.md`](docs/superpowers/plans/2026-12-01-etap-6-bramka.md)
- Test SofaScore z Cloudflare (1 grudnia 2026): 403 na `api.sofascore.com` i `www.sofascore.com`, czyli Cloudflare też jest zablokowany.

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

