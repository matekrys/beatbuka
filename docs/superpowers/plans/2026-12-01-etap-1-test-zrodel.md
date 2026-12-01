# Etap 1 — test źródeł danych: plan wdrożenia

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Jednorazowo uruchamiany w GitHub Actions skrypt `probe`, który sprawdza, czy Superbet, SofaScore, API-Football i OddsPapi odpowiadają z serwerów GitHuba, i zapisuje raport z werdyktem dla każdego źródła.

**Architecture:** Pakiet Pythona `probe/` z jednym modułem na źródło (każdy robi kilka zapytań po kolei, np. terminarz → id meczu → statystyki), wspólnym rdzeniem do zapytań (pomiar czasu, wykrywanie blokady, maskowanie kluczy, przycinanie próbek) i generatorem raportu Markdown + JSON. Workflow `probe.yml` uruchamiany ręcznie (`workflow_dispatch`) odpala `python -m probe`, wrzuca raport do podsumowania przebiegu i commituje go do `reports/`. Ten sam skrypt da się uruchomić na Windowsie autora, co od razu sprawdza plan awaryjny.

**Tech Stack:** Python 3.12, httpx (klient HTTP z wbudowanym `MockTransport` do testów), pytest, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-01-beatbuka-design.md` — sekcje „Ograniczenia → Źródła danych i budżet zapytań” oraz „Ryzyka, test na start”. Projekt źródłowy: https://claude.ai/artifact/2bV1QMVon6khmMWGXwZ4Xz

## Global Constraints

- Python 3.12; zależności tylko `httpx` (runtime) i `pytest` (testy), w `pyproject.toml`.
- Klucze wyłącznie ze zmiennych środowiskowych `ODDSPAPI_KEY` i `APIFOOTBALL_KEY` (w Actions z sekretów repo). Nigdy w kodzie, raporcie, logach ani commicie: każdy URL i nagłówek w raporcie przechodzi przez maskowanie.
- Budżet zapytań na jeden przebieg: API-Football najwyżej 4 zapytania (limit 100/dzień), OddsPapi najwyżej 3 (limit ok. 250/miesiąc), Superbet i SofaScore najwyżej 6 każde. Odstęp między zapytaniami do tego samego hosta co najmniej 1 s.
- Limit czasu pojedynczego zapytania: 20 s. Przebieg nie może się wyłożyć na żadnym błędzie sieci: błąd to wynik w raporcie, nie wyjątek.
- Próbka odpowiedzi w raporcie: najwyżej 2000 znaków na zapytanie.
- Brak klucza = źródło „POMINIĘTE (brak klucza)”, a nie błąd.
- Raport po polsku. Werdykty dokładnie: `OK`, `ZABLOKOWANE`, `BŁĄD`, `POMINIĘTE`.
- Adresy endpointów to stałe na górze modułu źródła. Adresy Superbetu i SofaScore są nieoficjalne: przed implementacją sprawdź je w sieci (dokumentacja, projekty open source, narzędzia deweloperskie przeglądarki opisane w sieci). Adresy API-Football i OddsPapi weź z ich oficjalnej dokumentacji. Jeśli adres z tego planu jest nieaktualny, użyj aktualnego i dopisz źródło w komentarzu.

## Review Focus

- **Blokada udająca sukces:** 200 OK ze stroną HTML (captcha, „Just a moment…”, Cloudflare) zamiast JSON. Ma dać `ZABLOKOWANE`, nie `OK`. Test w Task 1.
- **Wyciek klucza:** klucz w query stringu (OddsPapi `apiKey=`) lub nagłówku (API-Football `x-apisports-key`) w raporcie. Ma być zastąpiony `***`. Test w Task 1 i Task 3.
- **Pusta oferta:** terminarz bez meczów, np. w nocy albo w przerwie reprezentacyjnej. Kolejne kroki źródła to wtedy `POMINIĘTE (brak meczu do sprawdzenia)`, bez wyjątku. Test w Task 2.
- **Brak klucza w sekretach:** `POMINIĘTE (brak klucza)` i zero zapytań do tego źródła. Test w Task 2.
- **Przekroczony limit API (429 albo `errors` w treści API-Football):** werdykt `ZABLOKOWANE` z dopiskiem „limit”, a nie `BŁĄD`. Test w Task 1.

---

## Struktura plików

```
pyproject.toml
probe/__init__.py
probe/core.py              # CheckResult, fetch(), wykrywanie blokady, maskowanie, przycinanie
probe/sources/__init__.py  # SOURCES = [superbet, sofascore, apifootball, oddspapi]
probe/sources/superbet.py
probe/sources/sofascore.py
probe/sources/apifootball.py
probe/sources/oddspapi.py
probe/report.py            # build_report() -> (markdown, dict)
probe/__main__.py          # CLI: python -m probe --out reports
tests/test_core.py
tests/test_sources.py
tests/test_report.py
tests/test_cli.py
.github/workflows/probe.yml
reports/.gitkeep
```

---

### Task 1: Rdzeń zapytań

**Files:**
- Create: `pyproject.toml`, `probe/__init__.py`, `probe/core.py`
- Test: `tests/test_core.py`

**Interfaces:**
- Produces:
  - `@dataclass CheckResult(source: str, name: str, url: str, status: int | None, ms: int | None, verdict: str, note: str, sample: str)`
  - `def fetch(client: httpx.Client, source: str, name: str, url: str, *, headers: dict[str, str] | None = None, params: dict[str, str] | None = None, secrets: list[str] = []) -> tuple[CheckResult, Any | None]`: zwraca wynik i sparsowany JSON (albo `None`, gdy to nie JSON lub błąd).
  - `def classify(status: int | None, content_type: str, body: str) -> tuple[str, str]`: zwraca `(verdict, note)`.
  - `def mask(text: str, secrets: list[str]) -> str`
  - `def make_client() -> httpx.Client`: timeout 20 s, User-Agent przeglądarki z Windows, `Accept: application/json`.
  - `PoliteClock`: `wait(host: str) -> None` pilnuje odstępu 1 s na host. `fetch` używa wspólnej instancji modułu. Testy podmieniają ją na wersję bez czekania.

- [ ] **Step 1: Napisz testy, które nie przechodzą** (`tests/test_core.py`, `httpx.MockTransport`):
  - `test_ok_json`: 200, `application/json`, `{"a":1}` → `verdict == "OK"`, `status == 200`, `ms` jest int ≥ 0, zwrócony JSON == `{"a": 1}`.
  - `test_html_challenge_is_blocked`: 200, `text/html`, treść z `"Just a moment"` → `verdict == "ZABLOKOWANE"`, `"HTML zamiast JSON"` w `note`.
  - `test_403_blocked` → `ZABLOKOWANE`. `test_429_limit` → `ZABLOKOWANE` i `"limit"` w `note`.
  - `test_500_error` → `BŁĄD`. `test_network_error`: transport rzuca `httpx.ConnectError` → `verdict == "BŁĄD"`, `status is None`, brak wyjątku.
  - `test_secret_masked`: `fetch(..., params={"apiKey": "SEKRET123"}, secrets=["SEKRET123"])` z odpowiedzią zawierającą `SEKRET123` → ani `url`, ani `sample` nie zawiera `SEKRET123`, zawiera `***`.
  - `test_sample_truncated`: odpowiedź 10 000 znaków → `len(sample) <= 2000`.
- [ ] **Step 2:** `pip install -e ".[test]" && pytest tests/test_core.py -v` → FAIL (brak modułu).
- [ ] **Step 3:** Zaimplementuj `probe/core.py` według Interfaces. `classify`: 401/403 → ZABLOKOWANE; 429 → ZABLOKOWANE + „limit”; ≥500 lub inny ≥400 → BŁĄD; 2xx z content-type bez `json` albo treścią zaczynającą się od `<` → ZABLOKOWANE + „HTML zamiast JSON”; inaczej OK.
- [ ] **Step 4:** `pytest tests/test_core.py -v` → PASS.
- [ ] **Step 5:** Commit: `git add pyproject.toml probe tests && git commit -m "Etap 1: rdzeń zapytań probe"`

### Task 2: Moduły źródeł

**Files:**
- Create: `probe/sources/__init__.py`, `superbet.py`, `sofascore.py`, `apifootball.py`, `oddspapi.py`
- Test: `tests/test_sources.py`

**Interfaces:**
- Consumes: `fetch`, `CheckResult`, `make_client` z Task 1.
- Produces: w każdym module `NAME: str` i `def run(client: httpx.Client, env: Mapping[str, str]) -> list[CheckResult]`; `probe.sources.SOURCES: list[ModuleType]` w kolejności superbet, sofascore, apifootball, oddspapi.

Sekwencje zapytań (adresy do weryfikacji, patrz Global Constraints):

| Źródło | Kroki (`name` w CheckResult) | Punkt wyjścia do weryfikacji |
| --- | --- | --- |
| superbet | `oferta-dzis` (lista meczów piłkarskich na dziś i jutro) → `rynki-meczu` (pełny zestaw rynków pierwszego meczu) → `betbuilder` (czy istnieje endpoint wyceny betbuildera; jeśli nie znaleziono adresu, wynik `POMINIĘTE (nie znaleziono endpointu)` z opisem, czego szukano) | `https://production-superbet-offer-pl.freetls.fastly.net/v2/pl-PL/events/by-date` |
| sofascore | `terminarz` (mecze na dziś) → `ostatnie-mecze-druzyny` (gospodarz pierwszego meczu) → `statystyki-meczu` (ostatni zakończony mecz tej drużyny: muszą być rożne i kartki) | `https://api.sofascore.com/api/v1/sport/football/scheduled-events/{data}`, `/team/{id}/events/last/0`, `/event/{id}/statistics` |
| apifootball | `status` (nie zużywa limitu, zwraca zużycie) → `mecze-dzis` → `statystyki-meczu` → `kursy-meczu` | `https://v3.football.api-sports.io`, nagłówek `x-apisports-key` |
| oddspapi | `bukmacherzy` → `kursy-meczu` (jeden mecz piłkarski: czy są Pinnacle, rożne, kartki) | oficjalna dokumentacja OddsPapi v4 |

Wynik kroku dopisuje do `note` fakty potrzebne Etapowi 2: liczbę meczów, liczbę rynków, czy znaleziono rynki rożnych i kartek, czy jest Pinnacle, zużycie limitu z `status`.

- [ ] **Step 1: Napisz testy, które nie przechodzą** (`tests/test_sources.py`, `MockTransport` zwracający JSON zależnie od ścieżki):
  - `test_sofascore_chain`: terminarz z jednym meczem (gospodarz id 7) → moduł pyta o `/team/7/events/last/0`, potem o statystyki zwróconego meczu → 3 wyniki, wszystkie `OK`.
  - `test_empty_schedule_skips_rest`: pusty terminarz SofaScore → pierwszy wynik `OK`, kolejne `POMINIĘTE` z `"brak meczu do sprawdzenia"`, dokładnie 1 zapytanie wysłane.
  - `test_missing_key_skips`: `apifootball.run(client, {})` → jeden wynik `POMINIĘTE (brak klucza)`, 0 zapytań. To samo dla `oddspapi`.
  - `test_apifootball_errors_field_is_limit`: odpowiedź 200 z `{"errors": {"requests": "You have reached the request limit"}}` → `ZABLOKOWANE`, `"limit"` w `note`.
  - `test_budget`: pełny przebieg każdego modułu na mockach sukcesu → liczba zapytań: apifootball ≤ 4, oddspapi ≤ 3, superbet ≤ 6, sofascore ≤ 6.
  - `test_blocked_first_step_stops_chain`: 403 na pierwszym kroku Superbetu → kolejne kroki `POMINIĘTE`, bez dalszych zapytań.
- [ ] **Step 2:** `pytest tests/test_sources.py -v` → FAIL.
- [ ] **Step 3:** Zaimplementuj 4 moduły i `SOURCES`. Klucze przekazuj do `fetch(..., secrets=[klucz])`.
- [ ] **Step 4:** `pytest -v` → PASS (wszystkie testy).
- [ ] **Step 5:** Commit: `git add probe/sources tests/test_sources.py && git commit -m "Etap 1: moduły źródeł"`

### Task 3: Raport

**Files:**
- Create: `probe/report.py`
- Test: `tests/test_report.py`

**Interfaces:**
- Consumes: `CheckResult`.
- Produces: `def build_report(results: list[CheckResult], meta: dict[str, str]) -> tuple[str, dict]`. `meta` zawiera `where` (np. „GitHub Actions” albo „Windows autora”), `started_at` (ISO, Europe/Warsaw) i `runner_ip_hint` (opcjonalnie).

Zawartość Markdown: nagłówek z datą i miejscem przebiegu; tabela werdyktów na źródło (werdykt źródła = najgorszy z jego kroków w kolejności ZABLOKOWANE > BŁĄD > OK, POMINIĘTE pomijane, chyba że wszystkie kroki są POMINIĘTE); tabela kroków (źródło, krok, status HTTP, czas ms, werdykt, uwagi); sekcja „Decyzja” z dokładnie jednym zdaniem: `Plan A działa: wszystkie źródła odpowiadają z tego miejsca.` albo `Potrzebny plan awaryjny dla: <lista źródeł ZABLOKOWANE>.`; na końcu próbki odpowiedzi w zwijanych blokach `<details>`. Słownik JSON ma te same dane.

- [ ] **Step 1: Napisz testy, które nie przechodzą:**
  - `test_decision_plan_a`: same `OK` → `"Plan A działa"` w markdown, `data["decision"] == "plan_a"`.
  - `test_decision_fallback`: SofaScore z jednym krokiem `ZABLOKOWANE` → `"Potrzebny plan awaryjny dla: sofascore."` w markdown, `data["blocked_sources"] == ["sofascore"]`.
  - `test_skipped_only_not_blocking`: oddspapi tylko `POMINIĘTE` → nie ma go w `blocked_sources`, a werdykt źródła to `POMINIĘTE`.
  - `test_no_secret_in_report`: wynik, którego `url` zawiera `***` → raport go nie odmaskowuje. Dodatkowo `build_report` nie przyjmuje kluczy w żadnym argumencie (sprawdź sygnaturą).
- [ ] **Step 2:** `pytest tests/test_report.py -v` → FAIL.
- [ ] **Step 3:** Zaimplementuj `build_report`.
- [ ] **Step 4:** `pytest -v` → PASS.
- [ ] **Step 5:** Commit: `git add probe/report.py tests/test_report.py && git commit -m "Etap 1: raport probe"`

### Task 4: CLI i workflow

**Files:**
- Create: `probe/__main__.py`, `.github/workflows/probe.yml`, `reports/.gitkeep`
- Test: `tests/test_cli.py`

**Interfaces:**
- Consumes: `SOURCES`, `make_client`, `build_report`.
- Produces: `def main(argv: list[str] | None = None) -> int`. Opcje: `--out <katalog>` (domyślnie `reports`) i `--where <tekst>` (domyślnie `GitHub Actions`, gdy ustawione jest `GITHUB_ACTIONS`, inaczej `komputer lokalny`). Zapisuje `reports/probe-<YYYY-MM-DD-HHMM>.md` i `.json`. Gdy istnieje `GITHUB_STEP_SUMMARY`, dopisuje do niego markdown. Zwraca 0 zawsze, bo zablokowane źródło to wynik testu, a nie awaria.

Workflow `probe.yml`: nazwa „Test źródeł danych”; wyzwalacz tylko `workflow_dispatch`; `permissions: contents: write`; `ubuntu-latest`; kroki: checkout, `actions/setup-python` (3.12), `pip install .`, `python -m probe` z `env:` `ODDSPAPI_KEY: ${{ secrets.ODDSPAPI_KEY }}`, `APIFOOTBALL_KEY: ${{ secrets.APIFOOTBALL_KEY }}`, potem commit `reports/` jako `github-actions[bot]` z komunikatem `Raport testu źródeł` i push. Bez kroku, który wypisuje zmienne środowiskowe.

- [ ] **Step 1: Napisz test, który nie przechodzi:** `test_main_writes_reports(tmp_path, monkeypatch)`. Podmień `SOURCES` na jeden sztuczny moduł zwracający jeden `OK`, wywołaj `main(["--out", str(tmp_path), "--where", "test"])` → zwraca 0, w `tmp_path` jest dokładnie jeden `.md` i jeden `.json`, a w `.md` jest słowo `test`.
- [ ] **Step 2:** `pytest tests/test_cli.py -v` → FAIL.
- [ ] **Step 3:** Zaimplementuj `__main__.py` i workflow.
- [ ] **Step 4:** `pytest -v` → PASS. Dodatkowo `python -c "import yaml,sys; yaml.safe_load(open('.github/workflows/probe.yml'))"` bez błędu (pyyaml tylko lokalnie do sprawdzenia, nie do zależności).
- [ ] **Step 5:** Commit i push na `main`: `git add -A && git commit -m "Etap 1: CLI i workflow testu źródeł" && git push`.

### Task 5: Przebieg na GitHubie i wnioski

**Files:**
- Modify: `README.md` (status etapu 1), `reports/` (commit z Actions)

- [ ] **Step 1: Sekrety.** Poproś autora o dodanie sekretów repo `ODDSPAPI_KEY` i `APIFOOTBALL_KEY`. Daj instrukcję pod Windows: github.com/matekrys/beatbuka → Settings → Secrets and variables → Actions → New repository secret → Name `ODDSPAPI_KEY`, Secret: wklej klucz z pliku w folderze `Apka_kupny` → Add secret; to samo dla `APIFOOTBALL_KEY`. Po dodaniu oba sekrety widać na liście, a wartości nie. Klucze nigdy nie trafiają do czatu. Jeśli autor jeszcze nie dodał sekretów, uruchom przebieg mimo to: te dwa źródła wyjdą jako POMINIĘTE.
- [ ] **Step 2: Uruchom workflow:** `gh api -X POST repos/matekrys/beatbuka/actions/workflows/probe.yml/dispatches -f ref=main`. Jeśli sesja nie ma do tego uprawnień, poproś autora: zakładka Actions → „Test źródeł danych” → Run workflow → Run workflow.
- [ ] **Step 3: Poczekaj na koniec:** `gh api repos/matekrys/beatbuka/actions/runs?per_page=1` aż `status == "completed"`, potem `git pull` i przeczytaj najnowszy `reports/probe-*.md`. Oczekiwane: plik istnieje, a sekcja „Decyzja” ma jedno zdanie.
- [ ] **Step 4: Test lokalny planu awaryjnego.** Jeśli jakieś źródło jest `ZABLOKOWANE`, daj autorowi instrukcję uruchomienia na Windowsie: zainstaluj Python 3.12 z python.org (zaznacz „Add python.exe to PATH”); w `C:\Projekty\beatbuka` kliknij pasek adresu Eksploratora, wpisz `cmd`, Enter; wpisz `pip install .` i `python -m probe --where "Windows autora"`; wynik to nowy plik w `reports\`. Autor wrzuca go przez GitHub Desktop: Commit to main → Push origin.
- [ ] **Step 5: Wnioski.** W `README.md` ustaw Etap 1 na ✅ i dopisz jedno zdanie decyzji z raportu. W projekcie Claude Docs (https://claude.ai/artifact/2bV1QMVon6khmMWGXwZ4Xz) dopisz na końcu sekcji „Etapy i sesje” krótkie podsumowanie Etapu 1: werdykty źródeł, czy jest endpoint betbuildera, czy SofaScore ma rożne i kartki, zużycie limitów, wybrany plan. Commit i push: `git commit -am "Etap 1: wyniki testu źródeł" && git push`.
