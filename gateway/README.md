# Bramka BeatBuki (Etap 6)

Cloudflare Worker w TypeScript z bazą D1. Jedyne miejsce z kluczami i jedyna droga do zapisu kuponów oraz do uruchomienia przebiegu „Pobierz dane” z przycisku. Kody i kupony żyją tylko w D1, nigdy w plikach na GitHub Pages.

- **Adres:** https://beatbuka-bramka.matekrys.workers.dev (sprawdzenie: `/zdrowie` → `{"ok":true,...}`)
- **Wdrożenie:** automatycznie po każdej zmianie w `gateway/` na `main` (workflow „Bramka — testy i wdrożenie”). Workflow sam zakłada bazę D1, robi migracje, wdraża Workera, przenosi sekrety i sprawdza, czy SofaScore odpowiada Cloudflare.
- **CORS:** tylko `https://matekrys.github.io` oraz lokalny podgląd `http://localhost:*` i `http://127.0.0.1:*`.
- **Plan i decyzje:** [`docs/superpowers/plans/2026-12-01-etap-6-bramka.md`](../docs/superpowers/plans/2026-12-01-etap-6-bramka.md).

## Pierwsze ustawienie (Windows, robisz raz)

Bramka już działa, ale bez trzech sekretów jest „głucha”: nie ma admina, przycisk odświeżania nie uruchomi GitHuba, a skrypty Actions nie rozliczą kuponów. Sekrety wklejasz **tylko w GitHubie**, nigdy do czatu. Workflow wdrożenia przenosi je do Cloudflare sam.

Sekrety dodaje się zawsze tak samo: repo **beatbuka** na GitHubie → zakładka **Settings** → w lewym menu **Secrets and variables** → **Actions** → zielony przycisk **New repository secret** → wpisz **Name** i **Secret** → **Add secret**.

### 1. Kod admina → sekret `BRAMKA_KOD_ADMINA`

1. Wciśnij **Win**, wpisz `powershell`, Enter.
2. Wklej i Enter:
   ```powershell
   $b = New-Object byte[] 12; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); 'ADMIN-' + (($b | ForEach-Object { $_.ToString('X2') }) -join '')
   ```
3. Zobaczysz coś w stylu `ADMIN-3F9A0C…` (24 znaki po myślniku). To Twój kod admina. Zapisz go w menedżerze haseł albo w notatce na telefonie: będziesz go wpisywał w apce, żeby wejść do panelu admina.
4. Dodaj sekret: **Name** `BRAMKA_KOD_ADMINA`, **Secret** ten kod.

### 2. Token GitHuba do przycisku „Odśwież” → sekret `BRAMKA_GH_TOKEN`

Token pozwala bramce tylko uruchamiać workflow w repo beatbuka. Nic więcej nie zobaczy i niczego nie zmieni w kodzie.

1. GitHub → Twój awatar w prawym górnym rogu → **Settings** → na dole lewego menu **Developer settings** → **Personal access tokens** → **Fine-grained tokens** → **Generate new token**.
2. **Token name:** `BeatBuka bramka`. **Expiration:** najdłuższy dostępny okres (np. 366 dni) i wpisz sobie w kalendarz przypomnienie dzień wcześniej.
3. **Resource owner:** `matekrys`. **Repository access:** **Only select repositories** → wybierz **beatbuka**.
4. **Permissions** → **Repository permissions** (albo przycisk **Add permissions**) → **Actions** → ustaw **Read and write**. „Metadata: Read-only” doda się sam. Niczego więcej nie zaznaczaj.
5. **Generate token** → skopiuj token (zaczyna się od `github_pat_`; GitHub pokaże go tylko raz).
6. Dodaj sekret: **Name** `BRAMKA_GH_TOKEN`, **Secret** token.

Gdy token wygaśnie, przycisk w apce powie „token GitHuba jest nieważny albo wygasł”, a panel admina pokaże ten błąd. Wtedy powtórz kroki 1–6 (ten sam sekret nadpisujesz przez **Update**).

### 3. Wspólny sekret bramki i skryptów Actions → sekret `BRAMKA_SEKRET_ACTIONS`

1. W PowerShellu:
   ```powershell
   $b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); ($b | ForEach-Object { $_.ToString('x2') }) -join ''
   ```
2. Skopiuj wynik (64 znaki) i dodaj sekret: **Name** `BRAMKA_SEKRET_ACTIONS`. Nie musisz go nigdzie zapisywać.

### 4. Wdrożenie z sekretami i sprawdzenie

1. Repo → zakładka **Actions** → po lewej **Bramka — testy i wdrożenie** → po prawej **Run workflow** → **Run workflow**.
2. Po 2–3 minutach przebieg ma zielony znaczek. Kliknij go: w **Summary** jest tabelka „Sekrety Workera” z trzema „tak” i sekcja „Bramka” z wynikiem testu SofaScore.
3. W przeglądarce otwórz https://beatbuka-bramka.matekrys.workers.dev/zdrowie. Powinieneś zobaczyć `{"ok":true,"wersja":"1.0.0"}`.
4. Test kodu admina w PowerShellu (wpisz swój kod zamiast `TWOJ-KOD`):
   ```powershell
   Invoke-RestMethod https://beatbuka-bramka.matekrys.workers.dev/admin/przeglad -Headers @{ Authorization = 'Bearer TWOJ-KOD' }
   ```
   Zobaczysz `sekrety` z trzema `True`. Błąd 401 = literówka w kodzie.
5. Pierwszy kod dla znajomego (do czasu panelu admina na stronie, Etap 4):
   ```powershell
   Invoke-RestMethod https://beatbuka-bramka.matekrys.workers.dev/admin/kody -Method Post -Headers @{ Authorization = 'Bearer TWOJ-KOD' } -ContentType 'application/json' -Body '{"nazwa":"Tomek"}'
   ```
   W odpowiedzi jest `kod` w stylu `TOMEK-7K2Q9M`. Wyślij go Tomkowi od razu: później zobaczysz tylko końcówkę `TOMEK-••••9M`. Zgubiony kod zastępuje „nowy kod” (`POST /admin/kody/ID/nowy-kod`), historia kuponów zostaje.

## Endpointy

Kod w nagłówku `Authorization: Bearer <kod>` (wielkość liter bez znaczenia). Skrypty Actions podają `X-Actions-Sekret: <sekret>`. Odpowiedzi to JSON; błąd ma postać `{"blad": "kod_bledu", "komunikat": "zdanie po polsku"}`.

| Metoda i ścieżka | Kto | Co robi |
| --- | --- | --- |
| `GET /zdrowie` | każdy | `{ok, wersja}` |
| `GET /stan` | każdy, z kodem więcej | świeżość danych, ostatnie odświeżenie (godzina, ile minut temu, nazwa kodu albo „automat”), podpowiedź, z kodem także limity, admin także licznik ręcznych |
| `POST /kod/sprawdz` | kod | nazwa, rola, limity na dziś; do zapamiętania kodu w przeglądarce |
| `POST /odswiez` | kod | `swieze` (bez limitu), `w_toku` (ktoś właśnie uruchomił) albo `uruchomiono` (zużywa 1 z limitu) |
| `POST /kupony` | kod | zapis kuponu (niżej) |
| `PATCH /kupony/:id` | właściciel | poprawka `kurs`, `stawka_j`, `podatek`, `zagrany` do startu pierwszego meczu |
| `GET /kupony` | kod | `zakres` = `moje` (domyślnie), `apka`, `zlecenie:ID`; admin też `wszystkie`, `kod:ID`. Parametry: `podatek` = `jak`/`12`/`0` (bilans w trybie historii), `filtr` = `wszystkie`/`zagrane`/`zapisane`, `status`, `limit` (≤ 200), `przed` (stronicowanie: wartość `dalej`) |
| `GET /statystyki` | kod | `zakres` jak wyżej plus `wszyscy` (zbiorczo i anonimowo); `podatek`; `filtr` (domyślnie `zagrane`, dla apki `wszystkie`) |
| `GET /actions/do-rozliczenia` | Actions | otwarte zdarzenia po starcie meczu, jeden wpis na klucz |
| `POST /actions/wyniki` | Actions | `{"wyniki":[{"klucz","wynik","uwagi"}]}`; `wynik` = `wygrane`/`przegrane`/`zwrot`/`reczne` |
| `GET /actions/zlecenia` | Actions | aktywne zlecenia kuponów apki z `do_wykonania` i `okno_utc` |
| `POST /actions/kupony-apki` | Actions | `{"kupony":[{...kupon, "zlecenie_id", "idem"}], "wykonane_zlecenia":[ID]}` |
| `POST /actions/zuzycie-api` | Actions | `{"wpisy":[{"zrodlo","dzien","zapytania","limit_dzienny","miesiac","limit_miesieczny","szczegoly"}]}` |
| `GET /admin/przeglad` | admin | sekrety ustawione?, konfiguracja, liczniki, ostatnie odświeżenia i błąd GitHuba, zużycie API dziś |
| `GET /admin/kody`, `POST /admin/kody` | admin | lista (bez kodów, tylko końcówki) / nowy kod `{"nazwa"}` |
| `POST /admin/kody/:id/wylacz`, `/wlacz`, `/nowy-kod` | admin | zarządzanie kodem |
| `GET /admin/ustawienia`, `PUT /admin/ustawienia` | admin | limity i progi (niżej) |
| `GET /admin/reczne`, `POST /admin/reczne` | admin | kolejka do ręcznego rozliczenia / rozstrzygnięcie (format jak `/actions/wyniki`, admin może też poprawić już rozliczone) |
| `GET/POST /admin/zlecenia`, `PUT/DELETE /admin/zlecenia/:id` | admin | zlecenia kuponów apki; usunięcie zlecenia z kuponami tylko je wyłącza |
| `GET /admin/zuzycie-api?dni=14` | admin | zużycie limitów API |
| `GET /admin/odswiezenia` | admin | ostatnie 100 odświeżeń z wynikiem |
| `DELETE /admin/kupony/:id`, `POST /admin/kupony/:id/przelicz` | admin | usunięcie / ponowne przeliczenie kuponu |
| `GET /admin/test/sofascore` | admin albo token diagnostyczny wdrożenia | statusy HTTP SofaScore z sieci Cloudflare |

### Ustawienia admina (wartości wyjściowe)

| Klucz | Domyślnie | Znaczenie |
| --- | --- | --- |
| `limit_odswiezen` | 3 | odświeżeń z przycisku na kod dziennie (dzień w czasie polskim) |
| `limit_kuponow` | 30 | zapisów kuponów na kod dziennie |
| `prog_swieze_min` | 30 | dane młodsze = „nie warto”, przycisk wczytuje je bez limitu |
| `prog_warto_h` | 3 | po tylu godzinach od odświeżenia „warto” |
| `prog_sklady_min` | 90 | mecz z listy typów startuje w tym czasie, a składów brak → „warto” |
| `sklady_przed_min` | 60 | składy pojawiają się tyle minut przed meczem (do „warto po HH:MM”) |
| `w_toku_min` | 20 | tak długo po uruchomieniu przebieg uznajemy za trwający |

Admin nie ma limitów.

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
- `podatek`: `12` albo `0` (też `0.12`). Zapisany w kuponie i tak rozliczany.
- `zagrany`: `true` = „zagrałem”, `false` = „tylko zapisuję”.
- `kategoria`: `wynik`, `gole`, `rozne`, `kartki`, `strzaly`, `faule`, `spalone`, `inne` (do statystyk rynków).
- Mecz, który zaczął się ponad 10 min temu, nie wejdzie (żeby nie dało się zapisać kuponu ze znanym wynikiem). Kuponu nie da się usunąć z kodu; poprawki tylko do startu pierwszego meczu.
- Klucz zdarzenia do rozliczenia: `mecz_id|rynek|typ|linia` (np. `16090663|Gole powyżej/poniżej|powyżej|2.5`). Strona musi podawać `rynek` i `typ` dokładnie tak, jak skrypt rozliczający je rozpozna (z tabeli mapowania rynków Etapu 2).

### Rozliczanie

- Kupon jest przegrany od pierwszego przegranego zdarzenia; wygrany, gdy wszystkie są wygrane albo zwrotem; zwrotem, gdy wszystkie są zwrotem; „do ręcznego”, gdy któreś czeka na admina, a żadne nie przegrało.
- Wypłata = stawka × (1 − podatek) × kurs efektywny, gdzie zdarzenie ze zwrotem ma kurs 1,00. Bilans = wypłata − stawka.
- Skrypt Actions nie nadpisuje rozstrzygnięć admina.

## Interfejs z danymi (Etap 2 i 4)

Bramka czyta publiczne pliki z gałęzi `dane` (`DANE_URL` w `wrangler.toml`), z pamięcią 60 s:

1. **`swiezosc.json`** (do dodania w przebiegu „Pobierz dane”), mały plik:
   ```json
   { "format": 1,
     "dane_utc": "2026-12-01T17:42:26Z",
     "migawka_dzien": "2026-12-01",
     "mecze": [ { "id": "16090663", "nazwa": "Lech – Legia", "start_utc": "2026-12-01T19:30:00Z", "sklady": false } ] }
   ```
   `dane_utc` = koniec przebiegu; `migawka_dzien` = dzień (PL) ostatniej migawki OddsPapi; `mecze` = mecze z listy typów startujące w ciągu 24 h, `sklady` = czy składy już pobrano.
2. Zapas, gdy go nie ma: `przebieg.json` (`czas_utc`, `oddspapi.status == "zrobiona"`). Wtedy reguła składów jest pomijana.

Przycisk uruchamia `WORKFLOW_DANYCH` (`pobierz-dane.yml`) na `main` z `inputs.migawka = auto`.

**Zlecenia kuponów apki:** bramka co godzinę (cron Workera, minuta 7) sprawdza zlecenia do wykonania i uruchamia workflow z `WORKFLOW_KUPONOW_APKI` z wejściem `zlecenia: "1,2"`. Dopóki zmienna jest pusta (Etap 5 jeszcze nie ma tego workflow), nic się nie uruchamia, a skrypt może pobierać `GET /actions/zlecenia` sam.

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

W folderze `gateway`: `npm ci`, potem `npx vitest run` (testy w prawdziwym środowisku Workers z D1 w pamięci) i `npx tsc --noEmit`. Podgląd: `npx wrangler d1 migrations apply beatbuka --local`, potem `npx wrangler dev` z plikiem `.dev.vars` (nie trafia do repo) zawierającym np. `ADMIN_KOD=ADMIN-LOKALNY`.
