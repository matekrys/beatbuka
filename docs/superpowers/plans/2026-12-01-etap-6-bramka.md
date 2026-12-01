# Etap 6: bramka (Cloudflare Worker + D1) — plan

> Wykonanie: ta sama sesja, zadanie po zadaniu, TDD (najpierw test, potem kod), commit po każdym zadaniu. Pracujemy na `main`, przed każdym pushem `git pull --rebase` (równolegle pracuje sesja Etapu 2).

**Cel:** jedyne miejsce z kluczami i jedyna droga do zapisu kuponów oraz do uruchomienia przebiegu „Pobierz dane” z przycisku. Kody zamiast kont, limity, zapis i rozliczanie kuponów, statystyki, panel admina (API), kupony apki i ich zlecenia, zużycie API.

**Zakres plików:** wyłącznie `gateway/` i `.github/workflows/gateway-*.yml` (+ wiersz Etapu 6 i krótka sekcja w `README.md`).

**Technologia:** Cloudflare Worker w TypeScript (bez frameworka, własny mały router), D1 z migracjami SQL, testy `vitest` 4 + `@cloudflare/vitest-pool-workers` (prawdziwe workerd + D1 w pamięci), wdrożenie `wrangler` 4 z GitHub Actions.

## Decyzje (moje, drobne)

1. **Kod = tożsamość.** W D1 trzymamy tylko skrót SHA-256 kodu, końcówkę do podglądu (`TOMEK-••2Q`) i nazwę. Pełny kod widać raz, przy tworzeniu. Zamiast „pokaż kod” jest **„nowy kod”** dla tej samej osoby: stary przestaje działać, historia kuponów zostaje (kupony wiszą na `kod_id`, nie na tekście kodu). Wyciek bazy nie zdradza kodów.
2. **Format kodu:** `NAZWA-XXXXXX` (6 znaków z alfabetu bez 0/O/1/I/L, ~887 mln kombinacji). Spec mówi „w stylu TOMEK-7K2Q”; 4 znaki dałoby się zgadnąć skryptem, więc 6. Do tego blokada zgadywania: 20 błędnych kodów z jednego IP w godzinie → 429 na godzinę.
3. **Kod admina** to sekret Workera `ADMIN_KOD` (porównanie w stałym czasie). Admin ma też wiersz w tabeli kodów (rola `admin`, tworzony przy pierwszym użyciu), więc może zapisywać własne kupony. Admin nie ma limitów.
4. **Konto „Apka”** to wiersz kodu z rolą `apka` bez możliwości logowania. Kupony apki zapisuje tylko Actions.
5. **Brak usuwania kuponów przez kod** i poprawki kursu/stawki/flagi tylko do startu pierwszego meczu w kuponie. Inaczej dałoby się „wyczyścić” przegrane i bilans byłby fałszywy (anty-cel). Admin może usunąć kupon.
6. **Rozliczanie po kluczu zdarzenia** `mecz|rynek|typ|linia`: Actions pobiera listę otwartych zdarzeń (unikalne klucze), oddaje wynik raz na klucz, bramka rozlicza wszystkie kupony z tym kluczem. Kupon: przegrany, gdy jedno zdarzenie przegrane (od razu, jak w Superbecie); wygrany, gdy wszystkie wygrane lub zwrot; zwrot, gdy wszystkie zwrot; „do ręcznego”, gdy któreś jest ręczne i żadne nie jest przegrane.
7. **Wypłata:** `stawka × (1 − podatek) × kurs_efektywny`, gdzie kurs efektywny = kurs łączny ÷ iloczyn kursów zdarzeń ze zwrotem (zwrot = kurs 1,00, spec). Bilans = wypłata − stawka. Tryb historii „jak zagrane / wszystko 12% / wszystko 0%” podmienia tylko podatek.
8. **Dzień limitu** liczony w czasie polskim (`Europe/Warsaw`), reset o północy.
9. **Odświeżenie atomowe:** jedno zapytanie SQL wstawia rezerwację tylko wtedy, gdy w ostatnich 30 min nikt nie uruchomił przebiegu. Dwa kliknięcia naraz nie odpalą dwóch przebiegów. Gdy GitHub odrzuci uruchomienie, limit nie przepada, a admin widzi błąd (np. wygasły token).
10. **Świeżość danych** = późniejsza z dwóch chwil: koniec ostatniego przebiegu (z pliku danych) i ostatnie uruchomienie z przycisku. Przebieg uruchomiony < 20 min temu, a jeszcze bez nowych danych, ma flagę `w_toku`.
11. **Podpowiedź „czy warto” liczy bramka** (jedno źródło reguł dla strony): warto / nie warto / można + „warto po HH:MM (powód)”. Progi w ustawieniach admina.
12. **Statystyki liczone w Workerze** z D1 (kilkaset kuponów miesięcznie to drobiazg dla darmowego planu). Kalibracja z pewności zdarzeń w kuponach; pełna tabela kalibracji modelu i tak leży w repo (spec).
13. **CORS:** `https://matekrys.github.io`, `http://localhost:*`, `http://127.0.0.1:*`. Inne originy nie dostają nagłówków CORS.

## Interfejs z danymi Etapu 2 (plik świeżości)

Bramka czyta publiczny plik z gałęzi `dane` (adres w zmiennej `DANE_URL`, domyślnie `https://raw.githubusercontent.com/matekrys/beatbuka/dane/data/wyjscie/`), z pamięcią podręczną 60 s:

- `swiezosc.json` (nowy, do dodania w Etapie 2/4):
  ```json
  {"format": 1, "dane_utc": "2026-12-01T17:42:26Z", "migawka_dzien": "2026-12-01",
   "mecze": [{"id": "16090663", "nazwa": "Lech – Legia", "start_utc": "2026-12-01T19:30:00Z", "sklady": false}]}
  ```
  `mecze` = mecze z listy typów startujące w ciągu 24 h; `sklady` = czy składy już pobrano; `migawka_dzien` = data (PL) ostatniej migawki OddsPapi.
- Zapas, gdy `swiezosc.json` nie istnieje: `przebieg.json` (`czas_utc`; `oddspapi.status == "zrobiona"` → migawka z dnia przebiegu). Reguły meczów i składów są wtedy pomijane.

Workflow danych (domyślnie `pobierz-dane.yml`, zmienna `WORKFLOW_DANYCH`) uruchamiany jest z `ref: main` i `inputs.migawka = auto`.

## Sekrety i pierwsze ustawienie

Autor dodaje w GitHubie (Settings → Secrets and variables → Actions) trzy sekrety, workflow wdrożenia przenosi je do sekretów Workera (puste są pomijane, nic nie trafia do logów):

| Sekret GitHuba | Sekret Workera | Do czego |
| --- | --- | --- |
| `BRAMKA_KOD_ADMINA` | `ADMIN_KOD` | kod admina wymyślony przez autora |
| `BRAMKA_GH_TOKEN` | `GH_TOKEN` | fine-grained token tylko na `matekrys/beatbuka`, uprawnienie Actions: Read and write |
| `BRAMKA_SEKRET_ACTIONS` | `ACTIONS_SEKRET` | wspólny sekret bramki i skryptów Actions (rozliczanie, kupony apki, zużycie API) |

Test SofaScore: workflow wdrożenia generuje przy każdym przebiegu losowy, maskowany `DIAG_TOKEN`, wgrywa go jako sekret i woła `GET /admin/test/sofascore` (zwraca tylko statusy HTTP). Działa bez udziału autora.

## Schemat D1 (migracja `0001_start.sql`)

`kody`, `ustawienia`, `zuzycie` (kod, dzień, akcja, ile), `odswiezenia`, `kupony`, `zdarzenia`, `zlecenia`, `api_zuzycie`, `bledne_proby`.

## Endpointy

Kod w nagłówku `Authorization: Bearer <kod>`. Sekret Actions w `X-Actions-Sekret`.

| Metoda i ścieżka | Kto | Co |
| --- | --- | --- |
| `GET /zdrowie` | każdy | `{ok, wersja}` |
| `POST /kod/sprawdz` | kod | nazwa, rola, limity i zużycie dziś |
| `GET /stan` | każdy (z kodem więcej) | ostatnie odświeżenie, wiek danych, podpowiedź, limity |
| `POST /odswiez` | kod | świeże → bez limitu; inaczej uruchamia workflow |
| `POST /kupony` | kod | zapis kuponu |
| `PATCH /kupony/:id` | właściciel | poprawka kursu/stawki/flagi do startu 1. meczu |
| `GET /kupony?zakres=` | kod | `moje`, `apka`, `zlecenie:ID`; admin też `wszystkie`, `kod:ID` |
| `GET /statystyki?zakres=&podatek=&filtr=` | kod | `zakres` jak wyżej + `wszyscy` (zbiorczo, anonimowo); `podatek` = `jak`/`12`/`0`; `filtr` = `zagrane`/`zapisane`/`wszystkie` |
| `GET /actions/do-rozliczenia` | Actions | otwarte zdarzenia (unikalne klucze) |
| `POST /actions/wyniki` | Actions | wyniki zdarzeń → rozliczenie kuponów |
| `GET /actions/zlecenia` | Actions | aktywne zlecenia kuponów apki |
| `POST /actions/kupony-apki` | Actions | zapis kuponów apki |
| `POST /actions/zuzycie-api` | Actions | zużycie limitów API |
| `GET/POST /admin/kody`, `POST /admin/kody/:id/{wylacz,wlacz,nowy-kod}` | admin | kody |
| `GET/PUT /admin/ustawienia` | admin | limity i progi |
| `GET /admin/reczne`, `POST /admin/reczne` | admin | kolejka do ręcznego rozliczenia |
| `GET/POST /admin/zlecenia`, `PUT/DELETE /admin/zlecenia/:id` | admin | zlecenia kuponów apki |
| `GET /admin/zuzycie-api`, `GET /admin/odswiezenia`, `GET /admin/przeglad` | admin | podgląd |
| `DELETE /admin/kupony/:id` | admin | usunięcie kuponu |
| `GET /admin/test/sofascore` | admin lub `DIAG_TOKEN` | statusy HTTP SofaScore z Cloudflare |

## Zadania

- [x] 1. Szkielet `gateway/` (package.json, tsconfig, wrangler.toml, vitest), `GET /zdrowie`, CORS. Test: zdrowie, CORS dla dozwolonego i obcego originu, preflight.
- [x] 2. Migracja D1 i moduł ustawień z wartościami domyślnymi. Test: domyślne progi, zapis i odczyt.
- [x] 3. Kody: generowanie, skrót, tworzenie/wyłączanie/nowy kod/lista, autoryzacja (kod, admin, Actions), blokada zgadywania. Testy.
- [x] 4. Limity dzienne (czas PL) i `/kod/sprawdz`. Testy z podmienionym zegarem.
- [x] 5. Świeżość danych i podpowiedź „warto / nie warto / można, warto po HH:MM”. Testy czystej funkcji na wszystkich regułach.
- [x] 6. `/odswiez` z atomową rezerwacją i wywołaniem GitHuba (podmieniony `fetch`). Testy: świeże bez limitu, limit, błąd GitHuba nie zjada limitu, dwa kliknięcia.
- [x] 7. Zapis kuponu, walidacja, poprawka do startu, lista z zakresami i widocznością. Testy.
- [x] 8. Rozliczanie: endpointy Actions, reguły kuponu, kolejka ręczna w adminie. Testy.
- [x] 9. Statystyki i historia z trybem podatku. Testy liczbowe.
- [x] 10. Kupony apki, zlecenia CRUD, zużycie API, przegląd admina, test SofaScore. Testy.
- [x] 11. Workflow `gateway-deploy.yml` (testy → D1 → migracje → deploy → sekrety → test zdrowia i SofaScore) i `gateway-test.yml` na PR/push. Wdrożenie i sprawdzenie.
- [x] 12. README (`gateway/README.md` z instrukcją pod Windows + wiersz w głównym), podsumowanie w Claude Docs, raport do kierownika.

## Wynik wykonania (1 grudnia 2026)

- 87 testów (vitest 4 + `@cloudflare/vitest-plugin`, następca przestarzałego `vitest-pool-workers`), typy bez błędów.
- Wdrożone: https://beatbuka-bramka.matekrys.workers.dev, baza D1 `beatbuka` (region weur) z migracją `0001_start.sql`.
- **Decyzja przy wdrożeniu:** konto Cloudflare nie miało subdomeny workers.dev, więc workflow rejestruje ją przez API. Wybrałem `matekrys` (jak GitHub Pages autora); zmienna repo `CF_SUBDOMENA` pozwala wskazać inną przy pierwszej rejestracji, później zmienia się ją w panelu Cloudflare (Workers & Pages → Subdomain).
- Test SofaScore z Cloudflare: 403 na `api.sofascore.com` i `www.sofascore.com` → zablokowane także z Cloudflare.
- Zależności przypięte na wersjach sprzed ~2 tygodni (wrangler 4.165.0, vitest 4.1.12, `@cloudflare/vitest-plugin` 1.8.5).

## Zmiana w trakcie: konta Google (dokument projektu, rev. 33–41)

Autor zmienił decyzję w trakcie etapu. Wdrożone w tej samej sesji (migracja `0002_konta.sql`, wersja 1.1.0):

- **Osoby zamiast kodów.** Tabela `osoby`: ksywka, e-mail (logowanie Google) i/lub kod (zapas), rola `gracz`/`admin`, własne limity, blokada, ostatnia aktywność. Kody, Apka i kod admina z sekretu działają jak wcześniej. Ścieżki zgodne z planem Etapu 4: `POST /auth/google`, `/admin/osoby`, `/admin/prosby`, `/admin/dziennik`, do tego `GET /auth/ja` i `POST /auth/wyloguj`.
- **Token ID Google sprawdzany w Workerze** (klucze RS256 Google z pamięcią, `aud` = `GOOGLE_CLIENT_ID`, `iss`, `exp`/`iat`/`nbf` ±120 s, `email_verified`). Znany adres dostaje sesję na 30 dni (`bb_s_…`, w bazie tylko SHA-256). Nieznany trafia do kolejki próśb (najwyżej 200); odrzucona prośba ma własny komunikat, admin może ją usunąć.
- **GOOGLE_CLIENT_ID** to zmienna repo (nie sekret, bo jest jawna na stronie), wspólna ze stroną; wdrożenie podaje ją przez `--var`.
- **Pierwszy admin przez Gmail:** sekret `BRAMKA_ADMIN_EMAIL` (prośba kierownika); logowanie Google tym adresem trafia do konta admina. Admin może też podpiąć adres przez `PUT /admin/osoby/:id`.
- **Przebieg w toku z innego źródła** (cron o 5:00, ręczny w Actions): przed uruchomieniem bramka pyta GitHuba o aktywne przebiegi workflow danych; trwający = `w_toku` bez limitu.
- **Budżet API-Football** z `przebieg.json` (`apif.limit_dzienny`, `apif.limit_po`, rezerwa 10, doba UTC): `/stan.api_football`, a przy `dostepne = 0` odświeżenie dostaje kod `aktualizacja_bez_statystyk` i mówi wprost, że będą tylko oferta i kursy. Przycisk nie jest blokowany (Etap 2: rezerwę zostawia każdy przebieg).
- **Kody komunikatów** obok tekstów (`blad`, `kod`, `powody_kody`), żeby strona mogła podstawić własne teksty.
- **Dziennik aktywności**: logowania, wylogowania, odświeżenia, zapisy i poprawki kuponów, prośby, działania admina; 180 dni, sprzątany cronem co godzinę razem z wygasłymi sesjami.
- **Reguła „warto”** (nowe brzmienie): mecz z listy typów startuje w ciągu 90 min, a dane są starsze niż 60 min (żadne darmowe źródło nie daje składów). Podpowiedź „warto po HH:MM” = max(start − 90 min, świeżość + 60 min). Ustawienia `prog_mecz_min` i `prog_dane_przed_meczem_min`.
- **Język komunikatów** według wymagania „Język interfejsu”: oficjalnie, bezosobowo, bez emoji. Szczegóły błędów GitHuba (np. wygasły token) trafiają tylko do panelu admina, nie do graczy.
- **Źródła danych**: `DANE_URL` wskazuje Pages (Etap 4) i gałąź `dane`; wygrywa najświeższy `swiezosc.json`.

## Samoprzegląd

- Kody i kupony nigdy nie trafiają do plików publicznych: bramka tylko czyta z GitHuba, niczego tam nie zapisuje.
- Limit odświeżeń nie zjada się przy błędzie GitHuba ani przy świeżych danych. ✔
- Spec „jeden przebieg dziennie o 5:00” zostaje w Etapie 2 (cron), bramka go nie dubluje. ✔
- „Który kod” w stanie odświeżenia: pokazujemy **nazwę** kodu, a nie kod, i tylko osobom z ważnym kodem. ✔
- Ryzyko: konto Cloudflare bez subdomeny workers.dev → wdrożenie poprosi o rejestrację; obsłużone komunikatem w raporcie.
