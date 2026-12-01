<p align="center"><img src="brand/logo.png" alt="BeatBuka" width="420"></p>

# BeatBuka

Przeglądarkowa apka, która przelicza ofertę piłkarską Superbetu, liczy pewność trafienia i value każdego zdarzenia, składa kupony w wybranych przedziałach kursu i rozlicza je po meczach.

**Status:** etap 1 — test źródeł zrobiony, czeka decyzja o planie awaryjnym dla SofaScore.

- Projekt (źródło prawdy): [Claude Docs](https://claude.ai/artifact/2bV1QMVon6khmMWGXwZ4Xz)
- Kopia projektu w repo: [`docs/superpowers/specs/2026-12-01-beatbuka-design.md`](docs/superpowers/specs/2026-12-01-beatbuka-design.md)
- Wygląd: design system „Złota Noc” z [`matekrys/design-system`](https://github.com/matekrys/design-system), tokeny w [`brand/zlota-noc-tokens.css`](brand/zlota-noc-tokens.css)

## Etapy

| Etap | Zakres | Status |
| --- | --- | --- |
| 0 | projekt, nazwa, logo, repo | ✅ |
| 1 | test źródeł danych z GitHub Actions | ✅ |
| 2 | pobieranie danych i mapowanie | — |
| 3 | model: pewność, value, kalibracja | — |
| 4 | strona: Typy, Mecz | — |
| 5 | kupony i betbuilder | — |
| 6 | bramka: kody, limity, zapis, rozliczanie, statystyki | — |

Każdy etap powstaje w osobnej sesji Claude Code.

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

