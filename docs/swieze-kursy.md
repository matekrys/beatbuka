# Świeże kursy w dniu meczu

## Dlaczego dane były stare (sprawdzone 2026-12-12)

1. **Cron GitHuba się spóźniał.** Crony były ustawione na 3:02 i 4:02 UTC. Faktyczne starty (`gh run list`):

   | Dzień | Starty (UTC) | Spóźnienie |
   | --- | --- | --- |
   | 2–9.12 | 3:56–6:07 | ok. 1–2 h |
   | 10.12 | 17:57 i 19:11 | ok. 15 h |
   | 11.12 | 19:17 i 20:25 | ok. 16 h |
   | 12.12 | do 15:26 czasu polskiego brak | ponad 10 h |

   GitHub tworzył przebieg dopiero o tej godzinie, a zadanie ruszało kilka sekund później. Nie czekało więc w kolejce
   ani na inny przebieg, a plik workflow nie zmieniał się od 2.12. Opóźnienie powstaje po stronie harmonogramu GitHuba.
   Dlaczego akurat od 10.12, GitHub nie pokazuje: tego nie wiemy.
2. **Superbet wystawia pełną drabinkę linii dopiero blisko meczu**, więc jedno pobranie rano nie wystarcza.

## Kiedy Superbet dokłada linie

Źródła: migawki `data/kalibracja/oczekujace/` z historii repo (1802 migawki, 2–11.12) i jedno pobranie oferty 12.12 o 15:03.
Liczone są linie strzałów (cały mecz: razem, gospodarz, gość); pełna drabinka to ok. 23 linie.

| Rozgrywki | Wcześniej | Pełna drabinka |
| --- | --- | --- |
| Anglia 1, Hiszpania 1, Włochy 1, Niemcy 1, Francja 1, puchary | 5 linii | **12 h przed meczem** (najwcześniej widziana 11,7 h, najpóźniejszy brak 11,9 h) |
| Anglia 2, Hiszpania 2, Włochy 2, Holandia, Portugalia, Szkocja, Turcja | do 9 linii | **24 h przed meczem** (23,9 h i 24,2 h) |
| Polska 1, Grecja, Belgia | 0–3 linie | 11–17 linii, widziane od ok. 11 h przed meczem |
| pozostałe ligi z listy | brak strzałów | brak strzałów |

Stąd godziny (czas polski):

- **5:07 pełny przebieg**: wszystkie źródła; w czołowych ligach pełne linie mają mecze do ok. 17:00,
- **11:07 odświeżenie**: pełne linie mają mecze do ok. 23:00, czyli cały dzień,
- **16:07 odświeżenie**: świeże kursy na wieczór i pełne linie drugich lig na jutro do ok. 16:00.

## Jak to działa

- Cron Workera bramki (co godzinę, minuta 7) uruchamia „Pobierz dane” w trybie `auto`, gdy dane są starsze niż
  ostatni termin (`GODZINY_DANYCH` w `gateway/wrangler.toml`). Crony GitHuba są zapasem.
- O rodzaju przebiegu decyduje `beatbuka/czas.py` na podstawie `data/stan/harmonogram.json`: pełny raz dziennie,
  potem tylko odświeżenia, a gdy oferta jest już z tego terminu, nic. Gdy rano się nie uda, pełny robi następny wyzwalacz.
- Odświeżenie pyta tylko Superbet (ok. 150–180 zapytań o ofertę i drugie tyle o listy BetBuildera, jedno na
  sekundę do każdego z dwóch adresów). API-Football, OddsPapi i football-data:
  zero zapytań. Kursy Pinnacle zostają z porannej migawki. Bez tej migawki odświeżenie się przerywa i zostają poprzednie dane.
- Historia, kolejka i liczniki limitów zostają bez zmian. Migawki kalibracji meczów przed startem nadpisują się jak dotąd
  (liczy się ostatni stan przed meczem). Kupony apki z tego dnia zostają: bramka oddaje listę zapisanych, a brakujące
  kombinacje uzupełnia tylko wtedy, gdy rano w ogóle ich nie zapisano.
- Przycisk „Odśwież dane” działa jak dotąd: pełny przebieg.

## Wdrożenie (po „wdrażamy” autora)

Nie trzeba żadnego nowego sekretu ani ustawienia w Cloudflare.

1. Sprawdzić w **Actions**, że „Pobierz dane” nie trwa. Najlepiej wdrażać co najmniej pół godziny przed 5:07, 11:07 albo 16:07.
2. Scalić `swieze-kursy` do `main` i wypchnąć. Workflow „Bramka — testy i wdrożenie” sam wdroży Workera (2–3 min).
3. Po najbliższym terminie wejść w **Actions** → **Pobierz dane**. Nowy przebieg powinien być z ok. X:07, a w kroku
   „Pobierz dane” wiersz `Decyzja: START — automat…`.
4. Jeśli przebiegu nie ma 10 minut po terminie: **Actions** → „Bramka — testy i wdrożenie” ma być zielony. Jeśli jest, to
   najpewniej wygasł token: `gateway/README.md`, punkt 2 (sekret `BRAMKA_GH_TOKEN`), potem **Run workflow** tego wdrożenia.

**Wycofanie:** `GODZINY_DANYCH = ""` w `gateway/wrangler.toml` na `main` wyłącza wyzwalacz bramki; pełne cofnięcie to
`git revert` scalenia. Baza D1 się nie zmienia.

## BetBuilder: co wchodzi w danym meczu

Przy każdym pobraniu oferty (pełnym i odświeżeniu) pobieramy też listę BetBuildera każdego meczu. Kolumna `combinable`
mówi, czy ten konkretny kurs był na niej aktywny, a pole meczu `betbuilder`, czy listę w ogóle znamy: `true` (znana),
`false` (mecz bez BetBuildera), `null` (nie wiadomo, np. błąd pobrania). Błąd listy nie przerywa przebiegu; po trzech
błędach z rzędu nie pytamy już o resztę meczów. Liczby są w raporcie przebiegu, w wierszu „Superbet, BetBuilder”.

Próba na żywo 2026-12-12 (odświeżenie, 144 mecze, 72 h): listy znane dla 144 meczów, wchodzi 70 851 z 91 016 kursów (78%).
Pobranie oferty razem z listami trwało 168 s, model 244 s (na komputerze autora). Listy dokładają ok. 146 MB do pobrania
(przed kompresją), nie są zapisywane. Limit zadania to 45 minut.

Na stronie korzysta z tego etykieta i filtr „BetBuilder” w Meczach. Przy `null` (albo starych danych bez tego pola) etykiety
nie ma, bo nie wiadomo, czy coś wchodzi. Od 2026-12-13 (test/betbuilder) kupony łączą zdarzenia z jednego meczu tylko z tej listy.

### Czy konkretne zdarzenia wchodzą razem i za ile (test/betbuilder)

Strona Superbetu ma do tego publiczne zapytanie, bez logowania i tokenu (sprawdzone 2026-12-12 na jednym meczu):
`GET https://production-superbet-bmb.freetls.fastly.net/betbuilder/v2/getSgaOddPrice?match_id=…&selected_odds_uuids=uuid1,uuid2&lang=pl-PL&target=SB_PL`

- Da się połączyć: `status: ACTIVE` i łączny kurs w `price`. Przykład: 1,53 i 2,77 dały 3,75, a nie 4,24 z mnożenia.
- Nie da się: `status: BLOCKED`, `statusReason: CONFLICTING_LEGS`, `price: 1` (tej jedynki nie wolno brać za kurs).
- Jedno zapytanie to jeden zestaw zdarzeń, więc nadaje się do sprawdzania gotowych kuponów, nie wszystkich kombinacji.
- Potrzebny jest `uuid` kursu. „Pobierz dane” zapisuje go dla zdarzeń z listy w `data/wyjscie/laczone/<mecz>.json`
  (`{"format": 1, "zdarzenia": {"704|pow|8.5": "uuid"}}`). Identyfikator nie zmienia się razem z kursem (4 mecze, ok. 3000 kursów).
- Zdarzenie spoza listy: błąd 404 `ODD_NOT_FOUND`. Przy `BLOCKED` pole `price` bywa też przypadkową liczbą (raz 900).

Strona nie pyta bukmachera, tylko bramkę: `POST /kursy/laczne` (opis w `gateway/README.md`). Bramka zamienia zdarzenia na
identyfikatory, pyta najwyżej 60 razy na minutę i pamięta wynik 10 minut. Wyniki badania: `reports/porownania/test-betbuilder.md`.
