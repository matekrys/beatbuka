# Bramka BeatBuki (Etap 6)

Cloudflare Worker w TypeScript z bazą D1. Jedyne miejsce z kluczami i jedyna droga do logowania, zapisu kuponów oraz uruchomienia przebiegu „Pobierz dane” z przycisku. Konta, kody, adresy e-mail i kupony żyją tylko w D1, nigdy w plikach na GitHub Pages.

- **Adres:** https://beatbuka-bramka.matekrys.workers.dev (sprawdzenie: `/zdrowie` → `{"ok":true,...}`)
- **Wdrożenie:** automatycznie po każdej zmianie w `gateway/` na `main` (workflow „Bramka — testy i wdrożenie”). Workflow sam zakłada bazę D1, robi migracje, wdraża Workera, przenosi sekrety i sprawdza, czy SofaScore odpowiada Cloudflare.
- **CORS:** tylko `https://matekrys.github.io` oraz lokalny podgląd `http://localhost:*` i `http://127.0.0.1:*`.
- **Plan i decyzje:** [`docs/superpowers/plans/2026-12-01-etap-6-bramka.md`](../docs/superpowers/plans/2026-12-01-etap-6-bramka.md).

## Logowanie

- **Google (podstawowe).** Strona pokazuje przycisk Google Identity Services i wysyła otrzymany token do `POST /auth/google`. Bramka sprawdza podpis Google, adresata (`GOOGLE_CLIENT_ID`) i potwierdzony e-mail. Adres z listy osób dostaje sesję na 30 dni (`bb_s_…`). Nieznany adres trafia do kolejki „prosi o dostęp” w panelu admina.
- **Kod (zapas dla osób bez Gmaila).** Kod w stylu `TOMEK-7K2Q9M` nadaje admin. W bazie jest tylko jego skrót SHA-256.
- **Kod admina** z sekretu Workera działa zawsze, także bez Google. Admin może podpiąć swój Gmail do konta admina (`PUT /admin/osoby/:id` z `email`) i logować się już przez Google.
- Sesję albo kod strona wysyła w nagłówku `Authorization: Bearer …`. Wielkość liter w kodzie nie ma znaczenia; w tokenie sesji ma.
- 20 nieudanych prób z jednego adresu IP w godzinie blokuje logowanie z tego adresu do końca godziny.

## Pierwsze ustawienie (Windows, robisz raz)

Bramka już działa, ale bez sekretów jest „głucha”: nie ma admina, przycisk odświeżania nie uruchomi GitHuba, skrypty Actions nie rozliczą kuponów, a logowanie Google jest wyłączone. Sekrety wklejasz **tylko w GitHubie**, nigdy do czatu. Workflow wdrożenia przenosi je do Cloudflare sam.

Sekret dodaje się zawsze tak samo: repo **beatbuka** na GitHubie → zakładka **Settings** → w lewym menu **Secrets and variables** → **Actions** → zakładka **Secrets** → zielony przycisk **New repository secret** → wpisz **Name** i **Secret** → **Add secret**.

### 1. Kod admina → sekret `BRAMKA_KOD_ADMINA`

1. Wciśnij **Win**, wpisz `powershell`, Enter.
2. Wklej i Enter:
   ```powershell
   $b = New-Object byte[] 12; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); 'ADMIN-' + (($b | ForEach-Object { $_.ToString('X2') }) -join '')
   ```
3. Zobaczysz coś w stylu `ADMIN-3F9A0C…` (24 znaki po myślniku). To Twój kod admina. Zapisz go w menedżerze haseł albo w notatce na telefonie.
4. Dodaj sekret: **Name** `BRAMKA_KOD_ADMINA`, **Secret** ten kod.

### 2. Token GitHuba do przycisku „Odśwież” → sekret `BRAMKA_GH_TOKEN`

Token pozwala bramce tylko uruchamiać workflow w repo beatbuka. Nic więcej nie zobaczy i niczego nie zmieni w kodzie.

1. GitHub → Twój awatar w prawym górnym rogu → **Settings** → na dole lewego menu **Developer settings** → **Personal access tokens** → **Fine-grained tokens** → **Generate new token**.
2. **Token name:** `BeatBuka bramka`. **Expiration:** najdłuższy dostępny okres (np. 366 dni); wpisz sobie przypomnienie w kalendarz dzień wcześniej.
3. **Resource owner:** `matekrys`. **Repository access:** **Only select repositories** → wybierz **beatbuka**.
4. **Permissions** → **Repository permissions** (albo przycisk **Add permissions**) → **Actions** → ustaw **Read and write**. „Metadata: Read-only” doda się sam. Niczego więcej nie zaznaczaj.
5. **Generate token** → skopiuj token (zaczyna się od `github_pat_`; GitHub pokaże go tylko raz).
6. Dodaj sekret: **Name** `BRAMKA_GH_TOKEN`, **Secret** token.

Gdy token wygaśnie, przycisk w apce zgłosi błąd aktualizacji, a panel admina (`/admin/przeglad` → `ostatni_blad_github`) pokaże „token GitHuba jest nieważny albo wygasł”. Wtedy powtórz kroki 1–6 (istniejący sekret nadpisujesz przyciskiem **Update**).

### 3. Wspólny sekret bramki i skryptów Actions → sekret `BRAMKA_SEKRET_ACTIONS`

1. W PowerShellu:
   ```powershell
   $b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); ($b | ForEach-Object { $_.ToString('x2') }) -join ''
   ```
2. Skopiuj wynik (64 znaki) i dodaj sekret: **Name** `BRAMKA_SEKRET_ACTIONS`. Nigdzie indziej go nie zapisujesz.

### 4. Logowanie Google → zmienna `GOOGLE_CLIENT_ID`

Client ID nie jest tajny (widać go w kodzie strony), więc to **zmienna**, nie sekret. Korzystają z niej i bramka, i strona.

1. Wejdź na https://console.cloud.google.com i zaloguj się swoim Gmailem.
2. U góry kliknij wybór projektu → **New project** → nazwa `BeatBuka` → **Create**. Upewnij się, że u góry jest wybrany projekt BeatBuka.
3. Menu ☰ → **APIs & Services** → **OAuth consent screen** (w nowym wyglądzie: **Google Auth Platform** → **Branding**) → **Get started**. App name `BeatBuka`, User support email: Twój Gmail → **Next** → Audience: **External** → **Next** → Contact: Twój Gmail → **Next** → zaznacz zgodę → **Create**.
4. **Audience** → przy **Publishing status** kliknij **Publish app** → **Confirm**. (Bez tego zalogować się mogą tylko osoby dopisane jako testerzy. Apka prosi wyłącznie o adres e-mail i imię, czyli zakresy podstawowe, dla których Google zwykle nie wymaga weryfikacji. Jeśli konsola mimo to poprosi o weryfikację, napisz, to obejdziemy to listą testerów.)
5. **Clients** (albo **Credentials** → **Create credentials** → **OAuth client ID**) → **Create client** → Application type **Web application** → Name `BeatBuka strona`.
6. **Authorized JavaScript origins** → **Add URI** → `https://matekrys.github.io`, i drugi → `http://localhost:5173` (podgląd lokalny). **Authorized redirect URIs** zostaw puste → **Create**.
7. Skopiuj **Client ID** (kończy się na `.apps.googleusercontent.com`). Client secret nie jest potrzebny.
8. Repo beatbuka → **Settings** → **Secrets and variables** → **Actions** → zakładka **Variables** → **New repository variable** → **Name** `GOOGLE_CLIENT_ID`, **Value** Client ID → **Add variable**.

### 5. Wdrożenie z sekretami i sprawdzenie

1. Repo → zakładka **Actions** → po lewej **Bramka — testy i wdrożenie** → po prawej **Run workflow** → **Run workflow**.
2. Po 2–3 minutach przebieg ma zielony znaczek. Kliknij go: w **Summary** tabelka „Sekrety Workera” ma cztery „tak”, a sekcja „Bramka” pokazuje wynik testu SofaScore.
3. W przeglądarce otwórz https://beatbuka-bramka.matekrys.workers.dev/zdrowie. Powinieneś zobaczyć `{"ok":true,"wersja":"1.1.0"}`.
4. Test kodu admina w PowerShellu (wpisz swój kod zamiast `TWOJ-KOD`):
   ```powershell
   Invoke-RestMethod https://beatbuka-bramka.matekrys.workers.dev/admin/przeglad -Headers @{ Authorization = 'Bearer TWOJ-KOD' }
   ```
   W `sekrety` zobaczysz cztery `True`. Błąd 401 oznacza literówkę w kodzie.
5. Podepnij swojego Gmaila do konta admina (wtedy zalogujesz się na stronie przyciskiem Google). Najpierw sprawdź id konta admina:
   ```powershell
   $h = @{ Authorization = 'Bearer TWOJ-KOD' }
   (Invoke-RestMethod https://beatbuka-bramka.matekrys.workers.dev/auth/ja -Headers $h).osoba.id
   ```
   Wyjdzie liczba, np. `2`. Potem (z Twoim adresem):
   ```powershell
   Invoke-RestMethod https://beatbuka-bramka.matekrys.workers.dev/admin/osoby/2 -Method Put -Headers $h -ContentType 'application/json' -Body '{"email":"twoj.adres@gmail.com"}'
   ```
   Odpowiedź `ok : True` znaczy, że gotowe.
6. Znajomych dodajesz w panelu admina na stronie (Etap 4). Do tego czasu z PowerShella:
   ```powershell
   Invoke-RestMethod https://beatbuka-bramka.matekrys.workers.dev/admin/osoby -Method Post -Headers $h -ContentType 'application/json' -Body '{"ksywka":"Tomek","email":"tomek@gmail.com"}'
   ```
   Bez `email` bramka wygeneruje kod (pole `kod` w odpowiedzi, widoczne tylko raz, np. `TOMEK-7K2Q9M`).

## Endpointy

Odpowiedzi to JSON; błąd ma postać `{"blad": "kod_bledu", "komunikat": "zdanie po polsku"}`. Komunikaty są w tonie z `docs/jezyk-interfejsu.md` (oficjalnie, bez emoji i wykrzykników), więc strona może je pokazywać wprost.

### Logowanie i stan

| Metoda i ścieżka | Kto | Co robi |
| --- | --- | --- |
| `GET /zdrowie` | każdy | `{ok, wersja}` |
| `POST /auth/google` | każdy | `{"credential": "<token ID z Google>"}` → `{token, wygasa, osoba, limity}`; nieznany adres: 403 `brak_dostepu` z `prosba: true` |
| `POST /kod/sprawdz` | kod | logowanie kodem (zapis w dzienniku) → `{osoba, limity}`; wywoływać raz, przy wpisaniu kodu |
| `GET /auth/ja` | zalogowany | `{osoba, limity}` bez wpisu w dzienniku (do odświeżenia stanu strony) |
| `POST /auth/wyloguj` | zalogowany | usuwa bieżącą sesję Google |
| `GET /stan` | każdy, zalogowany widzi więcej | świeżość danych, ostatnie odświeżenie (godzina, ile minut temu, ksywka albo „automat”), podpowiedź „czy warto”; zalogowany: limity; admin: licznik ręcznych |
| `POST /odswiez` | zalogowany | `swieze` (bez limitu), `w_toku` (ktoś właśnie uruchomił) albo `uruchomiono` (zużywa 1 z limitu) |

`osoba` = `{id, nazwa (ksywka), rola: "gracz" | "admin", limit_odswiezen, limit_kuponow}`. `limity` = `{odswiezenie: {limit, zuzyte, zostalo}, kupon: {…}}` (dla admina `limit: null`).

Podpowiedź: `{ocena: "warto" | "nie_warto" | "mozna", tekst, powody[], warto_po, warto_po_godzina, wiek_min, w_toku}`. Reguły z dokumentu projektu: **warto**, gdy od odświeżenia minęło ponad 3 h, gdy w ciągu 90 min startuje mecz z listy typów, a dane są starsze niż 60 min, gdy po północy dane są z poprzedniego dnia albo gdy po 5:00 nie ma dzisiejszej migawki kursów; **nie warto**, gdy dane mają mniej niż 30 min; w pozostałych **można** z najbliższym dobrym momentem.

### Kupony i statystyki

| Metoda i ścieżka | Kto | Co robi |
| --- | --- | --- |
| `POST /kupony` | zalogowany | zapis kuponu (niżej) |
| `PATCH /kupony/:id` | właściciel | poprawka `kurs`, `stawka_j`, `podatek`, `zagrany` do startu pierwszego meczu |
| `GET /kupony` | zalogowany | `zakres` = `moje` (domyślnie), `apka`, `zlecenie:ID`; admin też `wszystkie`, `osoba:ID`. Parametry: `podatek` = `jak`/`12`/`0`, `filtr` = `wszystkie`/`zagrane`/`zapisane`, `status`, `limit` (≤ 200), `przed` (stronicowanie: wartość `dalej`) |
| `GET /statystyki` | zalogowany | `zakres` jak wyżej plus `wszyscy` (zbiorczo i anonimowo); `podatek`; `filtr` (domyślnie `zagrane`, dla apki `wszystkie`) |

Statystyki: `kupony` (liczba, rozliczone, wygrane, przegrane, zwroty, otwarte, ręczne, skuteczność, stawki, bilans, ROI), `zdarzenia` (skuteczność), `serie`, `bilans_w_czasie` (dzień, bilans dnia, narastająco), `przedzialy`, `rynki`, `ligi`, `kalibracja` (koszyki pewności po 10 punktów: deklarowana i faktyczna).

### Dla skryptów GitHub Actions (nagłówek `X-Actions-Sekret`)

| Metoda i ścieżka | Co robi |
| --- | --- |
| `GET /actions/do-rozliczenia` | otwarte zdarzenia po starcie meczu, jeden wpis na klucz |
| `POST /actions/wyniki` | `{"wyniki":[{"klucz","wynik","uwagi"}]}`; `wynik` = `wygrane`/`przegrane`/`zwrot`/`reczne` |
| `GET /actions/zlecenia` | aktywne zlecenia kuponów apki z `do_wykonania` i `okno_utc` |
| `POST /actions/kupony-apki` | `{"kupony":[{...kupon, "zlecenie_id", "idem"}], "wykonane_zlecenia":[ID]}` |
| `POST /actions/zuzycie-api` | `{"wpisy":[{"zrodlo","dzien","zapytania","limit_dzienny","miesiac","limit_miesieczny","szczegoly"}]}` |

### Admin

| Metoda i ścieżka | Co robi |
| --- | --- |
| `GET /admin/przeglad` | sekrety ustawione?, konfiguracja, liczniki osób i kuponów, prośby czekające, ręczne do rozliczenia, ostatnie odświeżenia i błąd GitHuba, zużycie API dziś |
| `GET /admin/osoby`, `POST /admin/osoby` | lista (ksywka, e-mail, końcówka kodu, rola, status, własne limity, ostatnia aktywność) / nowa osoba `{ksywka, email?, rola?, limit_odswiezen?, limit_kuponow?, kod?}` |
| `GET /admin/osoby/:id` | widok osoby: dane, limity dziś, statystyki, ostatnie 50 wpisów dziennika |
| `PUT /admin/osoby/:id` | zmiana ksywki, e-maila, roli, własnych limitów (`null` = domyślne) |
| `POST /admin/osoby/:id/zablokuj`, `/odblokuj` | blokada (kasuje sesje) / odblokowanie |
| `POST /admin/osoby/:id/reset` | reset dostępu: wylogowanie ze wszystkich urządzeń i nowy kod, jeśli osoba miała kod |
| `POST /admin/osoby/:id/kod`, `DELETE /admin/osoby/:id/kod` | nowy kod (stary przestaje działać) / usunięcie kodu (tylko gdy jest e-mail) |
| `GET /admin/prosby`, `POST /admin/prosby/:id/akceptuj`, `/odrzuc`, `DELETE /admin/prosby/:id` | kolejka „prosi o dostęp”; akceptacja przyjmuje te same pola co nowa osoba |
| `GET /admin/dziennik?osoba=&akcja=&limit=&przed=` | dziennik: logowania, wylogowania, odświeżenia, zapisy i poprawki kuponów, prośby, działania admina (180 dni) |
| `GET /admin/ustawienia`, `PUT /admin/ustawienia` | limity i progi (niżej) |
| `GET /admin/reczne`, `POST /admin/reczne` | kolejka do ręcznego rozliczenia / rozstrzygnięcie (format jak `/actions/wyniki`; admin może też poprawić już rozliczone) |
| `GET/POST /admin/zlecenia`, `PUT/DELETE /admin/zlecenia/:id` | zlecenia kuponów apki; usunięcie zlecenia z kuponami tylko je wyłącza |
| `GET /admin/zuzycie-api?dni=14`, `GET /admin/odswiezenia` | zużycie limitów API, ostatnie 100 odświeżeń |
| `DELETE /admin/kupony/:id`, `POST /admin/kupony/:id/przelicz` | usunięcie / ponowne przeliczenie kuponu |
| `GET /admin/test/sofascore` | statusy HTTP SofaScore z sieci Cloudflare (także z tokenem diagnostycznym wdrożenia) |

### Ustawienia admina (wartości wyjściowe)

| Klucz | Domyślnie | Znaczenie |
| --- | --- | --- |
| `limit_odswiezen` | 3 | odświeżeń z przycisku na osobę dziennie (dzień w czasie polskim) |
| `limit_kuponow` | 30 | zapisów kuponów na osobę dziennie |
| `prog_swieze_min` | 30 | dane młodsze = „nie warto”, przycisk wczytuje je bez limitu |
| `prog_warto_h` | 3 | po tylu godzinach od odświeżenia „warto” |
| `prog_mecz_min` | 90 | mecz z listy typów startuje w tym czasie… |
| `prog_dane_przed_meczem_min` | 60 | …a dane są starsze niż tyle minut → „warto” |
| `w_toku_min` | 20 | tak długo po uruchomieniu przebieg uznajemy za trwający |

Własne limity osoby (`limit_odswiezen`, `limit_kuponow` w `PUT /admin/osoby/:id`) mają pierwszeństwo. Admin nie ma limitów.

### Zapis kuponu (`POST /kupony`)

```json
{
  "kurs": 2.25,
  "stawka_j": 1,
  "podatek": 12,
  "zagrany": true,
  "przedzial": "2,5–3,5",
  "zdarzenia": [
    { "mecz_id": "16090663", "mecz": "Lech – Legia", "liga": "polska-1", "start_utc": "2026-12-05T19:30:00Z",
      "rynek": "Gole powyżej/poniżej", "typ": "powyżej", "linia": 2.5, "kategoria": "gole",
      "kurs": 1.5, "pewnosc": 0.71, "betbuilder": false }
  ]
}
```

- `kurs` to kurs łączny z chwili zapisu, poprawiony przez użytkownika, jeśli Superbet pokazał inny (przyjmuje też `"2,30"`). `kurs_wyliczony` (iloczyn) zapisuje się obok.
- `podatek`: `12` albo `0` (też `0.12`), zapisany w kuponie i tak rozliczany. `zagrany`: `true` = „zagrałem”, `false` = „tylko zapisuję”.
- `kategoria`: `wynik`, `gole`, `rozne`, `kartki`, `strzaly`, `faule`, `spalone`, `inne` (do statystyk rynków).
- Mecz, który zaczął się ponad 10 min temu, nie wejdzie (żeby nie dało się zapisać kuponu ze znanym wynikiem). Kuponu nie da się usunąć z konta gracza; poprawki tylko do startu pierwszego meczu.
- Klucz zdarzenia do rozliczenia: `mecz_id|rynek|typ|linia` (np. `16090663|Gole powyżej/poniżej|powyżej|2.5`). Strona musi podawać `rynek` i `typ` tak, jak skrypt rozliczający je rozpozna (tabela mapowania rynków Etapu 2).

### Rozliczanie

- Kupon jest przegrany od pierwszego przegranego zdarzenia; wygrany, gdy wszystkie są wygrane albo zwrotem; zwrotem, gdy wszystkie są zwrotem; „do ręcznego”, gdy któreś czeka na admina, a żadne nie przegrało.
- Wypłata = stawka × (1 − podatek) × kurs efektywny, gdzie zdarzenie ze zwrotem ma kurs 1,00. Bilans = wypłata − stawka.
- Skrypt Actions nie nadpisuje rozstrzygnięć admina.

## Interfejs z danymi (Etap 2 i 4)

Bramka czyta publiczne pliki spod adresów z `DANE_URL` (`wrangler.toml`): najpierw strona (`https://matekrys.github.io/beatbuka/dane/`, Etap 4), potem gałąź `dane` (Etap 2). Wygrywa najświeższy plik; pamięć podręczna 60 s.

1. **`swiezosc.json`**:
   ```json
   { "format": 1,
     "dane_utc": "2026-12-01T17:42:26Z",
     "migawka_dzien": "2026-12-01",
     "mecze": [ { "id": "16090663", "nazwa": "Lech – Legia", "start_utc": "2026-12-01T19:30:00Z" } ] }
   ```
   `dane_utc` = koniec przebiegu; `migawka_dzien` = dzień (PL) ostatniej migawki OddsPapi; `mecze` = mecze z listy typów startujące w ciągu 24 h. Dodatkowe pola są ignorowane.
2. Zapas, gdy go nie ma: `przebieg.json` (`czas_utc`, `oddspapi.status == "zrobiona"`). Wtedy reguła meczów jest pomijana.

Przycisk uruchamia `WORKFLOW_DANYCH` (`pobierz-dane.yml`) na `main` z `inputs.migawka = auto`.

**Zlecenia kuponów apki:** bramka co godzinę (cron Workera, minuta 7) sprawdza zlecenia do wykonania i uruchamia workflow z `WORKFLOW_KUPONOW_APKI` z wejściem `zlecenia: "1,2"`. Dopóki zmienna jest pusta (Etap 5 jeszcze nie ma tego workflow), nic się nie uruchamia, a skrypt może pobierać `GET /actions/zlecenia` sam. Ten sam cron sprząta wygasłe sesje i dziennik starszy niż 180 dni.

**Z Actions do bramki** (Python, sekret jako zmienna środowiskowa `BRAMKA_SEKRET_ACTIONS`):

```python
import os, httpx
BRAMKA = "https://beatbuka-bramka.matekrys.workers.dev"
H = {"X-Actions-Sekret": os.environ["BRAMKA_SEKRET_ACTIONS"]}
otwarte = httpx.get(f"{BRAMKA}/actions/do-rozliczenia", headers=H).json()["zdarzenia"]
httpx.post(f"{BRAMKA}/actions/wyniki", headers=H, json={"wyniki": [{"klucz": otwarte[0]["klucz"], "wynik": "wygrane"}]})
httpx.post(f"{BRAMKA}/actions/zuzycie-api", headers=H, json={"wpisy": [{"zrodlo": "apifootball", "zapytania": 18, "limit_dzienny": 100}]})
```

## Praca lokalna

W folderze `gateway`: `npm ci`, potem `npx vitest run` (testy w prawdziwym środowisku Workers z D1 w pamięci; tokeny Google podpisuje w teście własny klucz RSA) i `npx tsc --noEmit`. Podgląd: `npx wrangler d1 migrations apply beatbuka --local`, potem `npx wrangler dev` z plikiem `.dev.vars` (nie trafia do repo) zawierającym np. `ADMIN_KOD=ADMIN-LOKALNY`.
