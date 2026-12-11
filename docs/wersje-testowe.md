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
- **Zapisy do bramki są wyłączone**: „Zapisz”, poprawka kuponu, zmiana ksywki, „Odśwież dane” (uruchamia prawdziwy przebieg) i akcje panelu administracji (blokada konta, ręczne rozliczenia). Przyciski są widoczne, ale nieaktywne, z podpowiedzią „W wersji testowej zapis jest wyłączony.”
- Blokada działa w adapterze bramki ([`web/src/bramka/testowa.ts`](../web/src/bramka/testowa.ts)), nie tylko w przyciskach. Każda nowa metoda zapisu w interfejsie `Bramka` musi trafić do listy `METODY_ZAPISU` (zmiana ksywki też), a metoda zapisu panelu administracji (`bramka.admin`: blokada konta, ręczne rozliczenia) do `METODY_ZAPISU_ADMINA`; pilnuje tego test `testowa.test.ts`.
- Niezalogowany może kliknąć „Zapisz”: zamiast zapisu dostaje okno logowania (tak samo jak w wersji głównej).
- Odczyty działają: logowanie, Historia, statystyki, lista w panelu administracji.

## Jak się wdraża

1. Autor porównuje `/` i `/test/` w dwóch kartach i pisze „wdrażamy test/xyz”.
2. Kierownik scala gałąź z `main` i usuwa gałąź `test/xyz`.
3. Usunięcie gałęzi uruchamia przebudowę: wersja główna ma już zmianę, a `/test/` znika (albo pokazuje kolejną gałąź `test/*`, jeśli jest).

Poprawki błędów bez zmiany wyglądu idą od razu na `main` i są zgłaszane kierownikowi.

## test/nowy-wyglad: przebudowa według wzorców design systemu

Cel autora: cała apka wygląda i działa jak ekrany `ScreenWeb` i `ScreenMobile` z `design/beatbuka/wzorce/`. Cztery etapy:
1. szkielet + Mecze, 2. ekran meczu, 3. kupon składany z kursów + gotowe kupony + Historia/Konto/admin, 4. Pokrycia + Typ dnia.
Zrzuty stara vs nowa: `docs/zrzuty/test-nowy-wyglad/<etap>/` (`<ekran>-stara-<szer>`, `<ekran>-nowa-ciemny-<szer>`, `<ekran>-nowa-jasny-<szer>`).

### Etap 1: szkielet i ekran Mecze (2026-12-11)

- **Nawigacja** (wzorzec Navigation): na komputerze i tablecie pasek `bb-topbar` z logo z `design/beatbuka/logo/`,
  sekcje **Mecze · Pokrycia · Kupony · Historia**, lupa (wyszukiwarka meczów: drużyna albo liga, strzałki i Enter),
  przełącznik motywu, „Zaloguj” albo awatar z menu konta (Administracja, motyw, instrukcja, wyloguj). Na telefonie
  nagłówek ze znakiem i lupą oraz `bb-tabbar` **Mecze · Pokrycia · Kupon · Konto** (Konto: logowanie, Historia,
  Administracja, motyw, instrukcja). „Na żywo”, „Społeczność”, „Wpłać” i saldo celowo pominięte (decyzja autora).
- **Mecze = nowa strona startowa** (`#/`, liga: `#/liga/<id>`): nagłówek „Piłka nożna / kraj” + nazwa ligi albo
  „Wszystkie mecze” (Archivo), zakładki dni (Dziś · Jutro · Niedz., 13 gru z liczbą meczów), chipy **Wszystko ·
  Pokrycie ≥ 80% · BetBuilder** (z licznikami; poniżej 1200 px także „Ligi” z oknem wyboru), lista pogrupowana po
  lidze. Wiersz meczu (`bb-match`): godzina, plakietka BetBuilder (mecz ma zdarzenia łączone), drużyny (klik otwiera
  ekran meczu), kafle 1X2 z kursami Superbetu, „+N” zdarzeń, insight **Najlepsze pokrycie**: zdarzenie z najwyższą
  pewnością modelu (z kontrolą rynkiem, z historią obu drużyn, bez zwrotu, kurs od 1.15), pewność w kolorze progu,
  pokrycie Forma 5 („8/10”) i kurs; bez insightu, gdy najlepsze ma pewność poniżej 80%. Chip „Pokrycie ≥ 80%” =
  mecze, w których to zdarzenie ma pokrycie od 8/10.
- **Kafle kursów** zaznaczają się (jeden wybór 1X2 na mecz). Od 1024 px po prawej kolumna **Kupon** (wzorzec BetSlip)
  z wybranymi typami, pewnością 1X2 i kursem łącznym; na telefonie pasek „Kupon · N typów · @ kurs” nad tabbarem
  i okno. Zapisu jeszcze nie ma (etap 3), kupon odsyła do gotowych kuponów.
- Od 1200 px po lewej **menu lig** (`bb-side`): Wszystkie mecze, Najlepsze pokrycia (ranking), kraje z ligami
  i liczbą meczów.
- **Pusty stan** (wzorzec EmptyState: brak meczów, pusty filtr, liga bez meczów, błąd danych) i **pasek 18+**
  (ResponsibleGaming) w kuponie i w stopce każdego ekranu.
- **Motyw jasny** pełnoprawny: przełącznik w pasku i w menu konta, zapamiętany w przeglądarce (`bb.motyw`,
  w wersji testowej `bb.test.motyw`), ustawiany przed pierwszym malowaniem (bez mignięcia).
- **Progi kolorów pokrycia i pewności** w całej apce: ≥ 80% `--hit`, 60–79% `--mid` (bursztyn), < 60% `--miss`
  (`web/src/logika/progi.ts`; wcześniej średni = zwykły tekst, słaby = szary, pewność 70/80).
- **Kursy z kropką** („1.97”) jak w design systemie, kwoty i jednostki dalej po polsku („2,21 j”). Pola wpisywania
  (min. kurs, cel kuponu „~2,5”) zostały z przecinkiem do przebudowy w etapie 3.
- **Klasy `bb-*`** z design systemu są w stronie (`web/src/styl/bb.css`, kopia wzorca z kolorami z tokenów),
  szkielet i Mecze w `web/src/styl/szkielet.css`; stare klasy układu (sidebar, dolne menu) usunięte. Test
  `web/scripts/tokeny.test.mjs` pilnuje braku kolorów na sztywno we wszystkich stylach i kompletu klas wzorca.
- Pokrycia (dawne Typy, `#/pokrycia`, stary adres `#/typy` działa), Kupony, Historia, Mecz i panel administracji
  działają po staremu w nowym szkielecie; ich przebudowa to etapy 2–4.
