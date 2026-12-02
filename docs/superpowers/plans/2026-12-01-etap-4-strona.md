# Etap 4: strona (Typy, Mecz, szkielety reszty) — plan

> Wykonanie: ta sama sesja, zadanie po zadaniu, TDD dla czystej logiki (formatowanie, filtry, „czy warto”, pokrycia, podatek), commit po każdym zadaniu na `main`, przed każdym pushem `git pull --rebase`. Równolegle pracują Etap 3 (model) i Etap 6 (bramka).
>
> Skille `frontend-design` i `superpowers:*` nie były dostępne w tej sesji, więc plan i przegląd wyglądu są robione ręcznie w ich duchu: najpierw kierunek wizualny, potem zrzuty 390 px i 1440 px po każdym ekranie i poprawki, aż jest równo.

**Cel:** strona BeatBuki na GitHub Pages (`https://matekrys.github.io/beatbuka/`) w Złotej Nocy: ekran Typy (start) i Mecz na prawdziwych danych z Etapu 2, szkielety Kupony, Historia i Admin na atrapie bramki, logowanie Google (atrapa), pasek świeżości z „Odśwież” i oknem „czy warto”.

**Zakres plików:** wyłącznie `web/`, `.github/workflows/strona.yml`, `docs/zrzuty/`, ten plan, wiersz i sekcja Etapu 4 w `README.md`. Nie ruszam `beatbuka/`, `data/`, `config/`, `gateway/`.

**Technologia:** TypeScript 5, Vite 7, Preact 10 + `@preact/signals`, uPlot 1.6, testy `vitest` 4, fonty Inter Tight i Inter z `@fontsource-variable` (hostowane razem ze stroną, bez Google Fonts: zero zapytań do obcych serwerów). Zrzuty: Playwright z preinstalowanym Chromium.

## Kierunek wizualny

Złota Noc to tablica wyników na stadionie nocą: głęboka czerń, jeden złoty akcent, liczby duże i równe jak na tablicy. Z tego wynikają reguły:

- **Liczby są bohaterem.** Pewność, kurs, value: Inter Tight 800, `tabular-nums`, przecinek. Etykiety małe, w kolorze `mute`, wersalikami z rozstrzeleniem tylko w nagłówkach sekcji.
- **Jeden złoty element na wiersz:** gwiazdka value (★ +12%). Złote są też akcje (przycisk „Odśwież”, „Zaloguj”), nic więcej. Pasek pewności jest biały na `surface2`, nie złoty.
- **Zaznaczony kurs biały** (`selected`), jak w specyfikacji.
- **Zielony/czerwony tylko wygrane/przegrane** (forma W/P, status kuponu, bilans). Remis szary (`draw`). Seria na wykresach: błękit `#4DA3FF`, średnia ligi: przerywana linia `mute`.
- **Głębia bez cieni:** powierzchnie `surface` / `surface2`, linie `line` 1 px, złota poświata `--effects-glow` tylko w nagłówku meczu i na pasku świeżości.
- **Ruch oszczędny:** 150 ms na hover i rozwinięcia, szkielety ładowania z delikatnym pulsowaniem, `prefers-reduced-motion` wyłącza animacje.

## Decyzje (moje, drobne)

1. **Dane kopiowane do Pages przy buildzie, nie czytane z raw.githubusercontent.** Workflow `strona.yml` robi checkout `main` i gałęzi `dane`, skrypt `web/scripts/przygotuj-dane.mjs` z `oferta.json`, `migawka-kursow.json`, `przebieg.json` i `data/historia/` składa odchudzone pliki w `web/public/dane/`:
   - `indeks.json`: lista meczów, ligi, kursy 1X2, ranking typów (najlepsze na mecz), świeżość, źródło typów,
   - `mecz/<sb_id>.json`: wszystkie rynki meczu z typami, forma obu drużyn (ostatnie 10 + dom/wyjazd), średnie na tle ligi, H2H z 5 lat,
   - `swiezosc.json`: format z planu Etapu 6 (bramka może czytać go z Pages).
   Dlaczego: 1 MB oferty i 5,5 MB historii to za dużo na telefon; Pages kompresuje i trzyma pliki obok strony (spec: „pliki JSON publikowane razem ze stroną”). Pages przebudowuje się po każdym zakończonym przebiegu „Pobierz dane” (`workflow_run`), po pushu `web/**` i z przycisku. Strona po „Odśwież” pobiera `indeks.json` z pominięciem pamięci podręcznej.
2. **Typy przed Etapem 3: pewność rynkowa.** Dopóki na gałęzi `dane` nie ma pliku typów modelu, pewność = kurs Superbetu bez marży (dla rynków dwu- i trzydrogowych dzielimy 1/kurs przez sumę 1/kurs wszystkich wyborów), uczciwy kurs = 1/pewność, value = pewność × kurs × (1 − podatek) − 1, czyli zawsze ujemne. Strona mówi to wprost: znacznik „pewność z rynku, model w drodze”. Pokrycia (8/10, 4/5 u siebie, 3/3 H2H, średnia) liczymy naprawdę z historii. Gdy pojawi się kontrakt Etapu 3 (`docs/kontrakty/typy.md`), skrypt przygotowania czyta typy modelu i znacznik znika.
3. **Tożsamość drużyny w historii:** id API-Football (`apif_gid`/`apif_aid`), gdy jest, inaczej para (liga, nazwa football-data) z `dopasowania.fd`. Dzięki temu mecze pucharowe łapią historię z ligi.
4. **Ranking w indeksie:** zdarzenia z kursem 1,15–15,00, do 40 na mecz, posortowane po pewności. Pełna lista rynków jest w pliku meczu.
5. **Routing na hashu** (`#/mecz/16090663`): GitHub Pages nie ma przekierowania SPA, a hash działa bez sztuczek z `404.html`.
6. **Bramka przez interfejs `Bramka`** z dwiema implementacjami: `atrapa` (w pamięci + `localStorage`, opóźnienia sieci, przykładowe kupony i statystyki) i `http` (adres z `VITE_BRAMKA_URL`, nagłówek `Authorization: Bearer`). Bez zmiennej działa atrapa, a na stronie widać mały znacznik „atrapa bramki”. Ścieżki według planu Etapu 6, plus `POST /auth/google` (token Google → sesja) i `/admin/osoby`, `/admin/prosby`, `/admin/dziennik` dla kont.
7. **„Czy warto” liczy bramka** (plan Etapu 6, decyzja 11); atrapa używa tej samej czystej funkcji `czyWarto()` w `web/src/logika/czyWarto.ts`, napisanej testami. Jeśli bramka nie odpowie, strona liczy podpowiedź lokalnie z `swiezosc.json`.
8. **Podatek:** przełącznik 12% / 0% w Kuponach i trzypozycyjny (jak zagrane / 12% / 0%) w Historii, zapamiętany w `localStorage`. Na ekranie Typy value liczone według ustawienia z Kuponów (jedno źródło: `ustawienia.podatek`).
9. **Kod admina i konto Google w atrapie:** przycisk „Zaloguj przez Google” w atrapie loguje jako „Autor (atrapa)” z rolą admin; „Mam kod” przyjmuje dowolny kod `NAZWA-XXXXXX`, a `ADMIN-` daje rolę admin. W prawdziwej bramce przycisk użyje Google Identity Services (client id w `VITE_GOOGLE_CLIENT_ID`, jawny z natury).
10. **Czas zawsze polski** (`Europe/Warsaw`) przez `Intl`, niezależnie od strefy urządzenia.
11. **Pusty, ładowanie, błąd** na każdym ekranie przez wspólne komponenty `Stan` (pusty), `Szkielet` (ładowanie) i `Blad` (z przyciskiem „Spróbuj ponownie”).
12. **Dostępność:** kontrast min. 4,5:1 dla tekstu (mute #9B9BA5 na #0A0A0B = 7,3:1), cele dotykowe 44 px, pełna obsługa klawiaturą, widoczny `:focus-visible` (złota obwódka), `aria-current` w nawigacji, `role="tablist"` w zakładkach meczu ze strzałkami, okna `<dialog>` z pułapką fokusu i Esc.

## Zadania

- [x] 1. Szkielet `web/` (Vite, Preact, TS, vitest, fonty, tokeny), układ: boczne menu ≥ 1024 px, dolny pasek < 1024 px, logo. Workflow `strona.yml` (test → przygotuj dane → build → Pages).
- [x] 2. `format.ts` (TDD): kurs `2,10`, procent `86%`, value `+12,5%`, czas względny „12 min temu”, data „dziś 20:30 / jutro 18:00 / pt 21:00”, nazwy rynków po polsku z mapy `rynki` (stat × zakres × podmiot × typ + wybór + linia).
- [x] 3. `przygotuj-dane.mjs` (TDD na małych danych): indeks, pliki meczów, forma, średnie, H2H, pokrycia, pewność rynkowa, swiezosc.json.
- [x] 4. Warstwa danych i bramki: `dane.ts` (fetch, pamięć, odśwież bez cache), `bramka/` (interfejs, atrapa, http), sygnały sesji i ustawień.
- [x] 5. `filtry.ts` (TDD): okno czasu (dziś / 24 h / 72 h), ligi, grupy rynków, min. pewność, tylko value; sortowanie.
- [x] 6. `czyWarto.ts` (TDD): wszystkie reguły ze specyfikacji i progi z ustawień.
- [x] 7. Pasek świeżości + okno „czy warto” + logowanie (Google atrapa + kod).
- [x] 8. Ekran Typy: filtry, tabela (komputer), karty (telefon), stany.
- [x] 9. Ekran Mecz: nagłówek z 1X2, zakładki Typy / Forma / Statystyki / H2H, wykres uPlot.
- [x] 10. Szkielety: Kupony (przedziały, podatek, karta „Etap 5”), Historia (kafelki, wykres bilansu, kalibracja, lista; atrapa), Admin (osoby, prośby, limity, zużycie API, ręczne, ligi, zlecenia, dziennik; atrapa).
- [x] 11. Zrzuty Playwright 390 i 1440 px (`web/scripts/zrzuty.mjs`), poprawki, zapis do `docs/zrzuty/`.
- [x] 12. Wdrożenie Pages, README, podsumowanie w Claude Docs, raport do kierownika.

## Samoprzegląd

- Żadnych kluczy: strona czyta tylko pliki publiczne, a do bramki idzie wyłącznie kod lub token Google użytkownika. ✔
- Dane pod kodem nie trafiają do plików Pages (kupony i historia tylko przez bramkę). ✔
- Pewność rynkowa nie udaje modelu: znacznik na ekranie i w pliku (`zrodlo_typow: "rynek"`). ✔ To odpowiedź na anty-cel „pewność bez pokrycia”.
- Ryzyko: Etap 3 opublikuje typy w innym kształcie niż zakładam → cały odczyt typów jest w jednym miejscu skryptu przygotowania, podmiana nie dotyka komponentów.
- Ryzyko: Pages musi być włączone na „GitHub Actions” w ustawieniach repo; jeśli nie jest, workflow spróbuje włączyć je sam (`actions/configure-pages` z `enablement: true`), a gdy brak uprawnień, instrukcja trafia do README.

## Wynik wykonania (2026-12-02)

Zmiany w trakcie (uzgodnione z kierownikiem):

- **Dane z kontraktu Etapu 3.** Formę, H2H, średnie, pokrycia i pewność liczy Etap 3 (`typy.json`, `mecze/<id>.json`). Skrypt `przygotuj-dane.mjs` tylko odchudza pliki; zapas bez modelu = pewność z kursu bez marży, bez historii. Moje liczenie z `data/historia` zostało tylko w `web/scripts/dev/dane-podgladu.mjs` (podgląd lokalny, nieużywany w workflow).
- **Język interfejsu oficjalny**: wszystkie teksty w `web/src/teksty.ts`, zasady w `docs/jezyk-interfejsu.md`.
- **Prawdziwa bramka**: adapter `web/src/bramka/http.ts` do Workera z `gateway/` (testy na kształtach odpowiedzi), w buildzie Pages domyślnie https://beatbuka-bramka.matekrys.workers.dev. Atrapa zostaje do podglądu lokalnego.
- **Średnia ligi z próby < 20 meczów** (puchary) nie jest pokazywana: to szum.
- **Flagi modelu** w rankingu jako ikona z opisem (`mala_proba` ma co trzeci typ), na ekranie meczu pełny tekst.
- Zrzuty w WebP (2,8 MB zamiast 9,6 MB PNG).

Testy: 48 zielonych (`npm test`). Blokada: GitHub Pages nie jest włączone w repo (krok autora w README).
