# Bramka BeatBuki (Etap 6)

Cloudflare Worker w TypeScript z bazą D1. Jedyne miejsce z kluczami i jedyna droga do logowania, zapisu kuponów oraz uruchomienia przebiegu „Pobierz dane” z przycisku. Konta, kody, adresy e-mail i kupony żyją tylko w D1, nigdy w plikach na GitHub Pages.

- **Adres:** https://beatbuka-bramka.matekrys.workers.dev (sprawdzenie: `/zdrowie` → `{"ok":true,...}`)
- **Wdrożenie:** automatycznie po każdej zmianie w `gateway/` na `main` (workflow „Bramka — testy i wdrożenie”). Workflow sam zakłada bazę D1, robi migracje, wdraża Workera, przenosi sekrety i sprawdza, czy SofaScore odpowiada Cloudflare.
- **CORS:** tylko `https://matekrys.github.io` oraz lokalny podgląd `http://localhost:*` i `http://127.0.0.1:*`.
- **Plan i decyzje:** [`docs/superpowers/plans/2026-12-01-etap-6-bramka.md`](../docs/superpowers/plans/2026-12-01-etap-6-bramka.md).

## Logowanie

- **Google (jedyna droga w interfejsie).** Strona pokazuje przycisk Google Identity Services i wysyła otrzymany token do `POST /auth/google`. Bramka sprawdza podpis Google, adresata (`GOOGLE_CLIENT_ID`) i potwierdzony e-mail, a potem daje sesję na 30 dni (`bb_s_…`).
- **Konta otwarte (od 2026-12-04).** Bez zaproszeń: nieznany adres przy pierwszym logowaniu od razu dostaje konto roli `gracz`. Ksywka powstaje z imienia w Google (`given_name`, samo imię, bez nazwiska); gdy jest zajęta, dostaje kolejny numer („Paweł 2”), a bez imienia „Gracz”. Użytkownik zmienia ją sam (`PUT /auth/ja`). Dawne prośby o dostęp (także odrzucone) nie blokują logowania i znikają z kolejki przy założeniu konta. Ochrona przed masowym zakładaniem kont: najwyżej 30 nowych kont na godzinę (łącznie), potem 503 `rejestracja_wstrzymana`. Zablokowane konto (`/admin/osoby/:id/zablokuj`) nie wchodzi, dopóki admin go nie odblokuje.
- **Kod (zapas dla admina, bez przycisku na stronie).** Kod w stylu `TOMEK-7K2Q9M` nadaje admin z PowerShella (`POST /admin/osoby` bez e-maila albo `POST /admin/osoby/:id/kod`). W bazie jest tylko jego skrót SHA-256. Okno logowania na stronie ma od 2026-12-04 wyłącznie przycisk Google.
- **Admin.** Gmail autora z sekretu `BRAMKA_ADMIN_EMAIL` loguje przez Google prosto do konta admina (adres nie trafia do repo). Kod admina z sekretu `BRAMKA_KOD_ADMINA` działa zawsze, także bez Google. Kolejnych adminów nadaje się rolą `admin` w `/admin/osoby`.
- **Adresy e-mail** są tylko w D1 i w odpowiedziach `/admin/*`; nie trafiają do logów, dziennika ani statystyk. Na zewnątrz widać ksywkę.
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

### 1a. Twój Gmail jako admin → sekret `BRAMKA_ADMIN_EMAIL`

Dodaj sekret: **Name** `BRAMKA_ADMIN_EMAIL`, **Secret** adres Gmail, którym będziesz się logować na stronie (np. `jan.kowalski@gmail.com`). Po wdrożeniu przycisk „Zaloguj przez Google” zaloguje Cię od razu jako admina.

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
3. Menu ☰ → **Google Auth Platform** (w starszym wyglądzie: **APIs & Services** → **OAuth consent screen**) → **Get started**. App name `BeatBuka`, User support email: Twój Gmail → **Next** → Audience: **External** → **Next** → Contact: Twój Gmail → **Next** → zaznacz zgodę → **Create**.
4. **Data Access** (albo **Scopes**): **nie dodawaj żadnych zakresów**. Logowanie Google Identity Services korzysta tylko z podstawowych `openid`, `email` i `profile`, które są „non-sensitive”.
5. **Branding** → uzupełnij wymagane pola, bo bez nich Google nie pozwoli opublikować aplikacji: **App homepage** `https://matekrys.github.io/beatbuka/`, **Application privacy policy link** `https://matekrys.github.io/beatbuka/prywatnosc.html`, a w **Authorized domains** dodaj `matekrys.github.io` → **Save**. Strona z polityką prywatności jest w repo (`web/public/prywatnosc.html`).
5a. **Audience** → przy **Publishing status: Testing** kliknij **Publish app** → **Confirm**. Status zmieni się na **In production**. Nie dopisuj nikogo do „Test users”: konta są otwarte, a blokadę konta ustawia admin w panelu.
6. **Weryfikacja.** Przy samych zakresach podstawowych Google nie wymaga weryfikacji aplikacji, a znajomi nie zobaczą ekranu „Google nie zweryfikował tej aplikacji” (ten pojawia się dla zakresów wrażliwych). Na ekranie logowania zobaczą zwykłe okno „Zaloguj się w BeatBuka przez Google”. Sprawdzenie: **Verification Center** pokazuje, że weryfikacja nie jest wymagana. Jeśli pokaże coś innego, napisz, zanim cokolwiek tam klikniesz.
7. **Clients** (albo **Credentials** → **Create credentials** → **OAuth client ID**) → **Create client** → Application type **Web application** → Name `BeatBuka strona`.
8. **Authorized JavaScript origins** → **Add URI** → `https://matekrys.github.io`, i drugi → `http://localhost:5173` (podgląd lokalny). **Authorized redirect URIs** zostaw puste → **Create**.
9. Skopiuj **Client ID** (kończy się na `.apps.googleusercontent.com`). Client secret nie jest potrzebny.
10. Repo beatbuka → **Settings** → **Secrets and variables** → **Actions** → zakładka **Variables** → **New repository variable** → **Name** `GOOGLE_CLIENT_ID`, **Value** Client ID → **Add variable**.

### 5. Wdrożenie z sekretami i sprawdzenie

1. Repo → zakładka **Actions** → po lewej **Bramka — testy i wdrożenie** → po prawej **Run workflow** → **Run workflow**.
2. Po 2–3 minutach przebieg ma zielony znaczek. Kliknij go: w **Summary** tabelka „Sekrety Workera” ma pięć „tak”, a sekcja „Bramka” pokazuje wynik testu SofaScore.
3. W przeglądarce otwórz https://beatbuka-bramka.matekrys.workers.dev/zdrowie. Powinieneś zobaczyć `{"ok":true,"wersja":"1.3.0"}`.
4. Test kodu admina w PowerShellu (wpisz swój kod zamiast `TWOJ-KOD`):
   ```powershell
   Invoke-RestMethod https://beatbuka-bramka.matekrys.workers.dev/admin/przeglad -Headers @{ Authorization = 'Bearer TWOJ-KOD' }
   ```
   W `sekrety` zobaczysz pięć `True`. Błąd 401 oznacza literówkę w kodzie.
5. Znajomych nie trzeba dodawać: logują się przyciskiem Google i od razu mają konto gracza. Zapas dla osoby bez Gmaila (tylko z PowerShella, na stronie nie ma pola kodu):
   ```powershell
   $h = @{ Authorization = 'Bearer TWOJ-KOD' }
   Invoke-RestMethod https://beatbuka-bramka.matekrys.workers.dev/admin/osoby -Method Post -Headers $h -ContentType 'application/json' -Body '{"ksywka":"Tomek"}'
   ```
   Bramka wygeneruje kod (pole `kod` w odpowiedzi, widoczne tylko raz, np. `TOMEK-7K2Q9M`). Logowanie kodem z PowerShella (sprawdzenie): `Invoke-RestMethod https://beatbuka-bramka.matekrys.workers.dev/kod/sprawdz -Method Post -Headers @{ Authorization = 'Bearer TOMEK-7K2Q9M' }`.

## Endpointy

Odpowiedzi to JSON; błąd ma postać `{"blad": "kod_bledu", "komunikat": "zdanie po polsku"}`. Każdy komunikat ma stały kod (`blad`, `kod` w odświeżeniu, `kod` i `powody_kody` w podpowiedzi), który strona może zamienić na własny tekst z `docs/jezyk-interfejsu.md`. Teksty bramki są w tym samym tonie (oficjalnie, bez emoji i wykrzykników), więc można je też pokazać wprost.

### Logowanie i stan

| Metoda i ścieżka | Kto | Co robi |
| --- | --- | --- |
| `GET /zdrowie` | każdy | `{ok, wersja}` |
| `POST /auth/google` | każdy | `{"credential": "<token ID z Google>"}` → `{token, wygasa, osoba, limity}`; nieznany adres dostaje nowe konto gracza; zablokowany: 403 `konto_zablokowane` |
| `POST /kod/sprawdz` | kod | logowanie kodem (zapis w dzienniku) → `{osoba, limity}`; wywoływać raz, przy wpisaniu kodu |
| `GET /auth/ja` | zalogowany | `{osoba, limity}` bez wpisu w dzienniku (do odświeżenia stanu strony) |
| `PUT /auth/ja` | zalogowany | `{"ksywka": "…"}` zmiana własnej ksywki (1–40 znaków, unikalna bez względu na wielkość liter; 409 `ksywka_zajeta`) → `{osoba, limity}` |
| `POST /auth/wyloguj` | zalogowany | usuwa bieżącą sesję Google |
| `GET /stan` | każdy, zalogowany widzi więcej | świeżość danych, ostatnie odświeżenie (godzina, ile minut temu, ksywka albo „automat”), podpowiedź „czy warto”; zalogowany: limity; admin: licznik ręcznych |
| `POST /odswiez` | admin | gracz: 403 `odswiezanie_tylko_admin` („Odświeżanie danych jest dostępne wyłącznie dla administratora…”). `wynik`: `swieze` (bez limitu), `w_toku` (przebieg już trwa: z przycisku, o 5:00 albo ręczny w Actions; bramka pyta GitHuba) albo `uruchomiono` (zużywa 1 z limitu); `kod`: `dane_aktualne`, `aktualizacja_w_toku`, `aktualizacja_uruchomiona`, `aktualizacja_bez_statystyk` (budżet API-Football wyczerpany: odświeży się tylko oferta i kursy) |
| `POST /kursy/laczne` | każdy | prawdziwy łączny kurs BetBuildera (niżej) |

`osoba` = `{id, nazwa (ksywka), rola: "gracz" | "admin", limit_odswiezen, limit_kuponow}`. `limity` = `{odswiezenie: {limit, zuzyte, zostalo}, kupon: {…}}` (dla admina `limit: null`).

`/stan` zawiera też `api_football` = `{zuzyte, limit, rezerwa: 10, dostepne}` z ostatniego `przebieg.json` (licznik zeruje się o północy UTC; `dostepne: 0` = następny przebieg bez nowych statystyk).

Podpowiedź: `{ocena: "warto" | "nie_warto" | "mozna", kod, tekst, powody[], powody_kody[], warto_po, warto_po_godzina, wiek_min, w_toku}`. Kody: `dane_aktualne`, `aktualizacja_w_toku`, `zalecane`, `mozliwe`, `mozliwe_bez_zmian`; powody: `brak_danych`, `ponad_prog_h`, `dane_z_wczoraj`, `brak_migawki`, `mecz_wkrotce`. Reguły z dokumentu projektu: **warto**, gdy od odświeżenia minęło ponad 3 h, gdy w ciągu 90 min startuje mecz z listy typów, a dane są starsze niż 60 min, gdy po północy dane są z poprzedniego dnia albo gdy po 5:00 nie ma dzisiejszej migawki kursów; **nie warto**, gdy dane mają mniej niż 30 min; w pozostałych **można** z najbliższym dobrym momentem.

### Kupony i statystyki

| Metoda i ścieżka | Kto | Co robi |
| --- | --- | --- |
| `POST /kupony` | zalogowany | zapis kuponu (niżej). Od 2026-12-04 strona nie rozróżnia „zagrany / zapisany”: zapisuje `zagrany: true` i liczy statystyki z `filtr=wszystkie`; pole zostaje dla zgodności i starych kuponów |
| `PATCH /kupony/:id` | właściciel | poprawka `kurs`, `stawka_j`, `podatek`, `zagrany` do startu pierwszego meczu |
| `GET /kupony` | zalogowany | `zakres` = `moje` (domyślnie), `apka`, `zlecenie:ID`; admin też `wszystkie`, `osoba:ID`. Parametry: `podatek` = `jak`/`12`/`0`, `filtr` = `wszystkie`/`zagrane`/`zapisane`, `status`, `limit` (≤ 200), `przed` (stronicowanie: wartość `dalej`), filtr kombinacji: `przedzial` (np. `~2,5`, do 2026-12-10 `2,5–3,5`), `model` (`stat`/`pokrycia`), `prog` (`70`/`75`/`80`/`85`/`90` albo `0.7`…), `wariant` (`dowolny`/`tylko`/`bez`, od 2026-12-11), `miejsce` (`0` najlepszy, `1`/`2` alternatywy; stare kupony apki bez miejsca liczą się jako `0`) |
| `GET /statystyki` | zalogowany | `zakres` jak wyżej plus `wszyscy` (zbiorczo i anonimowo); `podatek`; `filtr` (domyślnie `zagrane`, dla apki `wszystkie`); filtr kombinacji jak w `/kupony`. Zakres `apka` ma też `braki` (ile kombinacji dało „brak kuponu”) |
| `GET /statystyki/kombinacje` | zalogowany | zestawienie kuponów apki po kombinacjach: 90 wierszy od 2026-12-11 (3 cele `~2,5`/`~3,5`/`~5` × 2 modele × 5 progów × 3 warianty BetBuildera, także puste) i wiersze kombinacji sprzed tej daty, które mają kupony albo „brak kuponu” (`wariant_bb` = `null`); miejsca (najlepszy i alternatywy) sumują się, `miejsce=0|1|2` zawęża `{przedzial, model, prog, wariant_bb, kupony, rozliczone, wygrane, przegrane, zwroty, otwarte, braki, skutecznosc, stawki, bilans, roi, sredni_kurs, szansa_zapowiedziana, szansa_faktyczna}` i `bez_kombinacji` (starsze kupony apki); `podatek` |

Każdy kupon w odpowiedzi ma też `model`, `prog`, `szansa`, `wariant_bb`, `miejsce` (kombinacja kuponu apki, `null` u graczy), `status_reczny` i `uwagi` (ręczne rozliczenie całego kuponu), a każde zdarzenie `rozliczyl` (`actions` = automat, `admin`, `null` = otwarte).

Statystyki: `kupony` (liczba, rozliczone, wygrane, przegrane, zwroty, otwarte, ręczne, skuteczność, stawki, bilans, ROI), `zdarzenia` (skuteczność), `serie`, `bilans_w_czasie` (dzień, bilans dnia, narastająco), `przedzialy`, `rynki`, `ligi`, `kalibracja` (koszyki pewności po 10 punktów: deklarowana i faktyczna).

### Dla skryptów GitHub Actions (nagłówek `X-Actions-Sekret`)

| Metoda i ścieżka | Co robi |
| --- | --- |
| `GET /actions/do-rozliczenia` | otwarte zdarzenia po starcie meczu, jeden wpis na klucz |
| `POST /actions/wyniki` | `{"wyniki":[{"klucz","wynik","uwagi"}]}`; `wynik` = `wygrane`/`przegrane`/`zwrot`/`reczne` |
| `GET /actions/zlecenia` | aktywne zlecenia kuponów apki z `do_wykonania` i `okno_utc` |
| `GET /actions/kupony-dnia?dzien=RRRR-MM-DD` | `idem` kombinacji dnia już zapisanych (kupon albo „brak kuponu”); skrypt liczy tylko brakujące |
| `POST /actions/kupony-apki` | `{"kupony":[{...kupon, "zlecenie_id", "idem", "model", "prog", "szansa", "wariant_bb", "miejsce"}], "braki":[{"idem","dzien","przedzial","model","prog","wariant_bb","zdarzen"}], "wykonane_zlecenia":[ID]}` → `{zapisane, pominiete, braki}`. `wariant_bb` i `miejsce` są opcjonalne (stary skrypt działa bez nich); do 100 kuponów naraz, skrypt wysyła paczki po 8. Zapis apki nie przechodzi przez limity antybotowe (500 na dobę, 15 na minutę), te dotyczą tylko `POST /kupony` graczy. Kupon i brak z tym samym `idem` wykluczają się (pierwszy zapis dnia wygrywa). BetBuilder z kursem orientacyjnym dozwolony (rodzaj „Dowolny”) |
| `POST /actions/zuzycie-api` | `{"wpisy":[{"zrodlo","dzien","zapytania","limit_dzienny","miesiac","limit_miesieczny","szczegoly"}]}` |

### Admin

| Metoda i ścieżka | Co robi |
| --- | --- |
| `GET /admin/przeglad` | sekrety ustawione?, konfiguracja, liczniki osób i kuponów, prośby czekające, ręczne do rozliczenia, ostatnie odświeżenia i błąd GitHuba, zużycie API dziś |
| `GET /admin/osoby`, `POST /admin/osoby` | lista (ksywka, e-mail, końcówka kodu, rola, status, własne limity, data dołączenia `utworzono`, ostatnia aktywność, `kupony`, a ze wszystkich zapisanych kuponów: `bilans` (podatek jak w kuponie), `skutecznosc`; `zagrane` = liczba kuponów, pole zostaje dla zgodności) / nowa osoba `{ksywka, email?, rola?, limit_odswiezen?, limit_kuponow?, kod?}` |
| `GET /admin/osoby/:id` | widok osoby: dane, limity dziś, statystyki, ostatnie 50 wpisów dziennika |
| `PUT /admin/osoby/:id` | zmiana ksywki, e-maila, roli, własnych limitów (`null` = domyślne) |
| `POST /admin/osoby/:id/zablokuj`, `/odblokuj` | blokada (kasuje sesje) / odblokowanie |
| `POST /admin/osoby/:id/reset` | reset dostępu: wylogowanie ze wszystkich urządzeń i nowy kod, jeśli osoba miała kod |
| `POST /admin/osoby/:id/kod`, `DELETE /admin/osoby/:id/kod` | nowy kod (stary przestaje działać) / usunięcie kodu (tylko gdy jest e-mail) |
| `GET /admin/prosby`, `POST /admin/prosby/:id/akceptuj`, `/odrzuc`, `DELETE /admin/prosby/:id` | dawna kolejka „prosi o dostęp” (konta są otwarte, nowe prośby nie powstają; strona jej nie pokazuje) |
| `GET /admin/dziennik?osoba=&akcja=&limit=&przed=` | dziennik: logowania, wylogowania, odświeżenia, zapisy i poprawki kuponów, prośby, działania admina (180 dni) |
| `GET /admin/ustawienia`, `PUT /admin/ustawienia` | limity i progi (niżej) |
| `GET /admin/reczne`, `POST /admin/reczne` | lista „Do ręcznego rozliczenia”: zdarzenia oznaczone przez automat (`stan: reczne`) i otwarte ponad 72 h po starcie meczu (`stan: zalegle`) / rozstrzygnięcie zdarzenia (format jak `/actions/wyniki`, z `uwagi`); admin może też poprawić wynik automatu, a `wynik: "otwarte"` cofa jego decyzję (zdarzenie wraca do automatu) |
| `POST /admin/kupony/:id/rozlicz` | `{"wynik": "wygrany" | "przegrany" | "zwrot" | "auto", "uwagi": "…"}`: ręczny wynik całego kuponu (np. Superbet unieważnił kupon), ma pierwszeństwo przed zdarzeniami; `auto` cofa → `{status, kupon}` |
| `GET /admin/rozliczenia?limit=&przed=` | dziennik ręcznych rozliczeń (zdarzenia i kupony): kto, kiedy, opis, `z_wyniku` (z dopiskiem „automat” albo „admin”), `na_wynik`, uwagi; bez sprzątania |
| `GET/POST /admin/zlecenia`, `PUT/DELETE /admin/zlecenia/:id` | zlecenia kuponów apki; usunięcie zlecenia z kuponami tylko je wyłącza |
| `GET /admin/zuzycie-api?dni=14`, `GET /admin/odswiezenia` | zużycie limitów API, ostatnie 100 odświeżeń |
| `DELETE /admin/kupony/:id`, `POST /admin/kupony/:id/przelicz` | usunięcie / ponowne przeliczenie kuponu |
| `GET /admin/test/sofascore` | statusy HTTP SofaScore z sieci Cloudflare (także z tokenem diagnostycznym wdrożenia) |

### Ustawienia admina (wartości wyjściowe)

| Klucz | Domyślnie | Znaczenie |
| --- | --- | --- |
| `limit_odswiezen` | 3 | odświeżeń z przycisku na osobę dziennie (dzień w czasie polskim) |
| `limit_kuponow` | 500 | techniczna ochrona przed botami: zapisów kuponów na osobę na dobę (dzień w czasie polskim) |
| `prog_swieze_min` | 30 | dane młodsze = „nie warto”, przycisk wczytuje je bez limitu |
| `prog_warto_h` | 3 | po tylu godzinach od odświeżenia „warto” |
| `prog_mecz_min` | 90 | mecz z listy typów startuje w tym czasie… |
| `prog_dane_przed_meczem_min` | 60 | …a dane są starsze niż tyle minut → „warto” |
| `w_toku_min` | 20 | tak długo po uruchomieniu przebieg uznajemy za trwający |

Własne limity osoby (`limit_odswiezen`, `limit_kuponow` w `PUT /admin/osoby/:id`) mają pierwszeństwo. Admin nie ma limitów. Od 2026-12-04 odświeża tylko admin, więc `limit_odswiezen` nie ma praktycznego znaczenia.

### Ochrona przed botami (zapis kuponów)

Decyzja autora z 2026-12-04: bez dziennego limitu zapisów dla ludzi, im więcej danych do analizy, tym lepiej. Zostaje ochrona techniczna, której normalny użytkownik nie zauważy:

- **dobowo:** 500 zapisów na konto (`limit_kuponow`, migracja `0003` podniosła starą wartość 30 do 500), po przekroczeniu 429 `limit_kuponow`;
- **tempo:** najwyżej 15 zapisów na minutę na konto (stała `TEMPO_KUPONOW_NA_MINUTE` w `src/limity.ts`), po przekroczeniu 429 `za_szybko` „Zbyt wiele zapisów w krótkim czasie. Spróbuj ponownie za minutę.”;
- **nowe konta:** najwyżej 30 na godzinę łącznie (`MAKS_NOWYCH_KONT_NA_GODZINE` w `src/osoby.ts`);
- **logowanie:** 20 nieudanych prób z jednego IP na godzinę (bez zmian).

Admin nie ma żadnego z tych ograniczeń poza logowaniem. Nadużycie widać w panelu (lista użytkowników, dziennik), a konto blokuje się przyciskiem **Zablokuj**.

### Łączny kurs BetBuildera (`POST /kursy/laczne`, od 1.4.0)

```jsonc
// zapytanie: 1–15 zestawów, w każdym 2–20 zdarzeń z jednego meczu jako "rynek|wybór|linia" (linia pusta, gdy jej nie ma)
{ "grupy": [{ "mecz": "16090663", "zdarzenia": ["704|pow|8.5", "547|1|"] }] }
// odpowiedź w tej samej kolejności
{ "kursy": [{ "mecz": "16090663", "zdarzenia": ["704|pow|8.5", "547|1|"], "stan": "dostepny", "kurs": 3.75 }] }
```

- `stan`: `dostepny` (jest `kurs`), `niedostepny` (nie da się połączyć, `kurs: null`), `nieznany` (nie udało się sprawdzić: limit, awaria,
  brak danych meczu). Awaria bukmachera nie jest błędem trasy: odpowiedź ma status 200. Złe zapytanie: 400 `zle_zestawy`.
- Identyfikatory zdarzeń czyta z `LACZONE_URL` (`wrangler.toml`), czyli z plików `laczone/<mecz>.json` na gałęzi `dane`.
- Wynik pamięta 10 minut (tabela `laczne_kursy`, migracja `0005_laczne_kursy.sql`), „nieznany” nie jest zapamiętywany.
- Limity: 60 zapytań do bukmachera na minutę łącznie i 40 z jednego adresu IP (adres tylko w pamięci, nie w bazie). Po 2 błędach z rzędu
  minuta przerwy.
- Wdrożenie: najpierw migracja, potem Worker. Dane muszą mieć pliki `laczone/` (przebieg „Pobierz dane” po zmianie z test/betbuilder).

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
- Klucz zdarzenia do rozliczenia: `mecz_id|rynek|typ|linia`. Format strony i kuponów apki (Etap 5): `rynek` = etykieta zdarzenia z modelu (np. `Rożne: powyżej 8,5`, to widzi Historia i admin), `typ` = `<marketId>:<wybór>` z kontraktu Etapu 3 (np. `704:pow`), `linia` = linia z kontraktu (`8.5`, `null` bez linii). Skrypt rozliczający (`python -m beatbuka bramka rozlicz`) bierze z `typ` rynek i wybór, a regułę z `config/rynki.toml`. Zdarzenie z innym `typ` trafia do ręcznego rozliczenia.
- `kurs_orientacyjny: true` przy zdarzeniu oznacza betbuilder z kursem wyliczonym przez stronę (sprawdzony łączny kurs go nie ma); kupony apki go nie mają.

### Rozliczanie

- Kupon jest przegrany od pierwszego przegranego zdarzenia; wygrany, gdy wszystkie są wygrane albo zwrotem; zwrotem, gdy wszystkie są zwrotem; „do ręcznego”, gdy któreś czeka na admina, a żadne nie przegrało.
- Wypłata = stawka × (1 − podatek) × kurs efektywny, gdzie zdarzenie ze zwrotem ma kurs 1,00. Bilans = wypłata − stawka.
- Skrypt Actions nie nadpisuje rozstrzygnięć admina (zdarzenia z `rozliczyl = admin`, kupony ze `status_reczny`). Ręczny wynik kuponu ma pierwszeństwo przed wynikami zdarzeń. Każda ręczna zmiana trafia do `rozliczenia_reczne` (`GET /admin/rozliczenia`).
- Zdarzenie otwarte ponad 72 h po starcie meczu trafia na listę „Do ręcznego rozliczenia” także wtedy, gdy automat go nie oznaczył.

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

**Automatyczne pobieranie danych:** ten sam cron (co godzinę, minuta 7) uruchamia `WORKFLOW_DANYCH` z `inputs.tryb = auto`, gdy dane są starsze niż ostatnia godzina z `GODZINY_DANYCH` (`5,11,16` czasu polskiego) i żaden przebieg nie trwa. Nieudane uruchomienie ponawia godzinę i dwie godziny później. Pełny przebieg czy samo odświeżenie oferty, decyduje workflow (`beatbuka/czas.py`). Pusta `GODZINY_DANYCH` wyłącza ten wyzwalacz; zostają zapasowe crony GitHuba. Opis: [`docs/swieze-kursy.md`](../docs/swieze-kursy.md).

**Zlecenia kuponów apki:** bramka co godzinę (cron Workera, minuta 7) sprawdza zlecenia do wykonania i uruchamia workflow z `WORKFLOW_KUPONOW_APKI` (`kupony-apki.yml`, Etap 5) z wejściem `zlecenia: "1,2"`. Ten workflow bierze `typy.json` z gałęzi `dane` i składa kupony tym samym algorytmem co strona. Dodatkowo każdy przebieg „Pobierz dane” sam pyta `GET /actions/zlecenia` i wykonuje zaległe zlecenia, a po 5:00 zapisuje kupony dzienne apki. Od 2026-12-11: 3 cele kursu (~2,5 / ~3,5 / ~5) × 2 modele (`stat` = „Siła drużyn i rynek”, `pokrycia` = „Same pokrycia”) × 5 progów pewności (70, 75, 80, 85, 90%) × 3 warianty BetBuildera (`dowolny` / `tylko` / `bez`) = 90 kombinacji, z każdej najlepszy kupon i 2 alternatywy (do 270 kuponów dziennie), `idem` = `dzien:RRRR-MM-DD:<cel>:<model>:<próg>:<wariant>:<miejsce>`. Kombinacja bez kuponu zapisuje się jako „brak kuponu” z miejscem `0`. Wymaga migracji `0004_kupony_apki_cele.sql` (nowe kolumny `wariant_bb`, `miejsce`), więc bramkę trzeba wdrożyć przed skryptem. Od 2026-12-04 do 2026-12-10: 4 przedziały (2,5–3,5 / 3,5–5 / 5–10 / 100+) × 2 modele × 3 progi = 24 kombinacje, `idem` = `dzien:RRRR-MM-DD:<przedział>:<model>:<próg>`. Skrypt pyta najpierw `GET /actions/kupony-dnia` i liczy tylko kombinacje, których jeszcze nie ma (kolejne przebiegi tego dnia niczego nie dublują). Do 2026-12-04 były 4 kupony dziennie z `idem` = `dzien:RRRR-MM-DD:<przedział>` (bez kombinacji, w zestawieniu jako `bez_kombinacji`). Ten sam cron sprząta wygasłe sesje i dziennik starszy niż 180 dni.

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
