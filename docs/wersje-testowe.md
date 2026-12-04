# Wersje testowe strony

Każda zmiana wyglądu strony (układ, kolory, teksty, nowe elementy, zachowanie ekranów) najpierw powstaje jako **wersja testowa**. Autor ogląda ją obok wersji głównej, na tych samych danych z tego samego przebiegu, i decyduje o wdrożeniu.

| Wersja | Adres | Skąd |
| --- | --- | --- |
| główna | https://matekrys.github.io/beatbuka/ | gałąź `main` |
| testowa | https://matekrys.github.io/beatbuka/test/ | najświeższa gałąź `test/*` (gdy żadnej nie ma, adres nie istnieje) |

## Jak powstaje

1. Sesja robi zmianę na gałęzi `test/<krótki-opis>`, np. `test/kolory-pokryc`, i ją wypycha.
2. Workflow **Strona – podgląd testowy** ([`.github/workflows/strona-test.yml`](../.github/workflows/strona-test.yml)) uruchamia workflow **Strona** na `main`. Wdrożenie zawsze idzie z `main`, bo środowisko `github-pages` przyjmuje deploy tylko z gałęzi domyślnej.
3. **Strona** ([`.github/workflows/strona.yml`](../.github/workflows/strona.yml)) buduje dwie wersje w jednym artefakcie Pages: `main` do `dist/` i gałąź testową do `dist/test/` (ścieżka `/beatbuka/test/`). Gdy gałąź testowa nie przejdzie testów albo buildu, wersja główna i tak się wdraża, a w podsumowaniu przebiegu jest ostrzeżenie.
4. Strona przebudowuje się też po każdym przebiegu **Pobierz dane**, więc obie wersje zawsze mają dane z tego samego przebiegu.

## Dane wersji testowej

- Gdy na gałęzi `dane` istnieje `data/wyjscie-test/galaz.json`, a gałąź i commit w tym pliku zgadzają się z budowaną gałęzią testową, `/test/` dostaje wyjście testowe modelu (zmiany Etapu 3). Brakujące pliki uzupełnia `data/wyjscie/`.
- W przeciwnym razie `/test/` dostaje zwykłe `data/wyjscie/`, czyli zmienia się tylko wygląd.
- Wybór robi [`web/scripts/dane-testowe.mjs`](../web/scripts/dane-testowe.mjs). Pasek u góry wersji testowej mówi, które dane są użyte.

Plik `galaz.json` (zapisuje Etap 3):

```json
{"format": 1, "galaz": "test/xyz", "commit": "<sha gałęzi testowej>", "wygenerowano": "2026-12-02T20:00:00Z", "z_przebiegu": "<czas_utc z przebieg.json>"}
```

## Co działa w wersji testowej

- U góry stały pasek „Wersja testowa” z nazwą gałęzi i linkiem „Wersja główna”. W wersji głównej, gdy wersja testowa istnieje, w menu (komputer: na dole bocznego menu, telefon: „Więcej”) jest link „Wersja testowa (gałąź)”.
- **Zapisy do bramki są wyłączone**: „Zagraj / zapisz”, poprawka kuponu, zmiana ksywki, „Odśwież dane” (uruchamia prawdziwy przebieg) i akcje panelu administracji (blokada konta, ręczne rozliczenia). Przyciski są widoczne, ale nieaktywne, z podpowiedzią „W wersji testowej zapis jest wyłączony.”
- Blokada działa w adapterze bramki ([`web/src/bramka/testowa.ts`](../web/src/bramka/testowa.ts)), nie tylko w przyciskach. Każda nowa metoda zapisu w interfejsie `Bramka` musi trafić do listy `METODY_ZAPISU` (zmiana ksywki też), a metoda zapisu panelu administracji (`bramka.admin`: blokada konta, ręczne rozliczenia) do `METODY_ZAPISU_ADMINA`; pilnuje tego test `testowa.test.ts`.
- Niezalogowany może kliknąć „Zagraj / zapisz”: zamiast zapisu dostaje okno logowania (tak samo jak w wersji głównej).
- Odczyty działają: logowanie, Historia, statystyki, lista w panelu administracji.

## Jak się wdraża

1. Autor porównuje `/` i `/test/` w dwóch kartach i pisze „wdrażamy test/xyz”.
2. Kierownik scala gałąź z `main` i usuwa gałąź `test/xyz`.
3. Usunięcie gałęzi uruchamia przebudowę: wersja główna ma już zmianę, a `/test/` znika (albo pokazuje kolejną gałąź `test/*`, jeśli jest).

Poprawki błędów bez zmiany wyglądu idą od razu na `main` i są zgłaszane kierownikowi.
