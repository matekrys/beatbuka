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
  przełącznik motywu, „Zaloguj” albo awatar z menu konta (Administracja, motyw, wyloguj). Na telefonie
  nagłówek ze znakiem i lupą oraz `bb-tabbar` **Mecze · Pokrycia · Kupon · Konto** (Konto: logowanie, Historia,
  Administracja, motyw). „Na żywo”, „Społeczność”, „Wpłać” i saldo celowo pominięte (decyzja autora).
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

### Etap 1, poprawki autora (2026-12-11 wieczorem): wirtualny kupon, generator, opisy, terminarz

Zrzuty: `docs/zrzuty/test-nowy-wyglad/poprawki1/` (ciemny, 1440 i 390 px).

- **Wirtualny kupon (wzorzec BetSlip, rdzeń etapu 3 zrobiony teraz).** Przycisk „Dodaj do kuponu” (ikona +, po dodaniu
  limonka z ptaszkiem, `aria-pressed`, drugi klik usuwa) przy każdym zdarzeniu na Pokryciach (tabela i karty) i na ekranie
  meczu; na liście meczów klik w kafel 1X2 dodaje albo usuwa zdarzenie. Kupon: na Meczach kolumna od 1024 px, na Pokryciach
  i ekranie meczu od 1280 px (tabele są szerokie); węziej pasek „Kupon (N) · @ kurs” (nad tabbarem na telefonie, w rogu
  na tablecie), który otwiera arkusz od dołu (radius-xl, shadow-sheet, scrim). Kropka z liczbą w tabbarze; „Kupon”
  w tabbarze z pozycjami otwiera arkusz, pusty prowadzi do gotowych kuponów.
- Pozycja: zdarzenie, mecz · zakres (Mecz, 1. połowa, 2. połowa), kurs, X, pokrycie Forma 5 („Pokrycie 8/10”) i pewność
  z paskiem w kolorach progów. Kilka zdarzeń z jednego meczu = BetBuilder (limonkowy pasek, łączna szansa i kurs
  orientacyjny „≈”). Na dole: pewność kuponu (iloczyn, BetBuilder z korektą zależności z symulacji meczu jak w Kuponach,
  w modelu „Siła drużyn” korekta kalibracyjna kuponu 0,883), łączny kurs, stawka (pole 16 px, szybkie kwoty 5/10/20/50, j),
  możliwa wygrana (stawka × 0,88 × kurs) i „Zapisz” (`bramka.zapiszKupon`, przedział „Własny”; niezalogowany dostaje okno
  logowania; w wersji testowej zapis zalogowanego zablokowany), „Wyczyść”.
- **Sprzeczności:** zdarzenie z tej samej rodziny rynku w meczu (1 i 2, powyżej i poniżej tej samej linii, BTTS tak i nie)
  nie wchodzi od razu; inne pary z jednego meczu po wczytaniu rozkładów meczu sprawdza symulacja (prawie nigdy razem = nie
  wchodzi). Komunikat mówi, z czym się kłóci. Najwyżej 20 pozycji.
- Kupon w pamięci przeglądarki (`bb.kupon.v1`, w wersji testowej `bb.test.kupon.v1`, każdy odczyt i zapis w try/catch);
  mecze, które się zaczęły, wypadają przy odczycie i co minutę. Logika: `web/src/logika/kupon.ts` (testy `kupon.test.ts`),
  widok: `web/src/komponenty/Kupon.tsx`.
- **Generator kuponów: znowu najlepsze pewności.** Limit „najwyżej 2 zdarzenia z jednej statystyki” zdjęty (`kupony/`,
  kupony apki w `beatbuka/bramka.py`). Na ofercie z 11.12 model „Siła drużyn” składa kupony z samych rożnych (decyzja
  autora: „jak będą różne, to będą same różne”).
- **Modele:** „Siła drużyn i rynek” → **„Siła drużyn”** (plakietka Zalecany zostaje). Opis tylko w dymku (i) przy
  przełączniku, z przykładem na prawdziwym meczu (Cracovia – Lech, powyżej 2,5 gola: pokrycia 75%, model 58%).
  Bez wzmianek o Pinnacle w interfejsie (opis modelu, pasek świeżości, stopka, podpowiedź „czy warto”).
- **Bez opisów małym drukiem:** podtytuły ekranów, „Piłka nożna”, objaśnienie tolerancji celu, „Value bez podatku…”,
  „Domyślnie: …”, „wkrótce”, opisy paneli w Historii i Administracji, opisy pod wykresami. Zostają: pasek 18+ (jedno
  zdanie), pasek „Wersja testowa”, jedna linia „Aktualizacja: dziś 16:33” (reszta w dymku).
- **Terminarz na Meczach:** przełącznik „Ligi / Godziny” (wybór i kierunek w pamięci przeglądarki, `bb.mecze.widok`).
  „Godziny” = jedna lista chronologiczna z nagłówkami dni („Dziś”, „Jutro”, „Niedz., 13 gru”), godzina i liga w wierszu,
  przycisk „Godzina ↑/↓” odwraca kolejność. Zakładki dni mają „Wszystkie dni”. Liga z menu bocznego (`#/liga/<id>`)
  pokazuje mecze tej ligi chronologicznie.
- Kursy z kropką także w celach kuponu („~2.5 · ~3.5 · ~5”) i w Historii; w bramce zapis „~2,5” zostaje (klucz kombinacji).

### Etap 1, poprawki autora 2 (2026-12-12): lista meczu, dymek modeli, pewność w kuponie, BetBuilder „Dowolnie”

Zrzuty: `docs/zrzuty/test-nowy-wyglad/poprawki2/` (ciemny, 1440 i 390 px). „Stara” = poprzednia wersja testowa (b69fa16),
na tych samych danych: `mecz-lista`, `mecz-dymek-sila`, `mecz-dymek-pokrycia`, `kupon-pewnosc` (1440 kolumna, 390 arkusz),
`kupony-ustawienia`.

- **Ekran meczu, zakładka Typy:** jedna lista wszystkich zdarzeń meczu bez tabel per grupa rynków, domyślnie po pewności
  malejąco. Sortowanie po kolumnach jak na Pokryciach (drugi klik odwraca kierunek, strzałka ↑/↓), chipy rynków
  (Wszystkie rynki / Wynik / Gole / Rożne / Kartki / Strzały / Inne, z licznikami, można wybrać kilka), jedno „Pokaż
  wszystkie (N)” (12 wierszy na start), kursy poniżej 1,15 dalej pod przyciskiem. Ustawienia listy wracają do domyślnych
  przy przejściu na inny mecz (wcześniej sortowanie „po kursie” przechodziło z meczu na mecz i na górze lądował
  „Dokładny wynik, kurs 300”). Logika: `web/src/logika/zdarzeniaMeczu.ts` (testy obok). Na telefonie etykieta „Value”
  stoi nad liczbą (wcześniej „Value ★ +0,4%” nachodziło na pewność).
- **Dymek (i) przy przełączniku modeli:** krótkie opisy prostym językiem, bez przykładu Cracovia – Lech i bez liczb typu
  „średnio 3,0 gola”. „Siła drużyn” kończy się zdaniem o sprawdzeniu na sezonie 2025/26 (backtest), a nie o rozliczeniach
  na żywo. Na telefonie dymek otwiera się w lewo (wcześniej wychodził poza ekran).
- **Wirtualny kupon:** bez „Pokrycie x/10” i paska pod pozycją. Zostaje pewność zdarzenia („85% ⌄”), która rozwija linię
  pokryć (Forma 5, Forma 10, D/W 5, D/W 10, H2H, Górna ½). To ten sam komponent co na kartach w Kuponach
  (`PewnoscZPokryciami` w `web/src/komponenty/PaskiPokryc.tsx`). Pozycja zapamiętuje okna pokryć (`okna`, `oknaGosp`);
  kupon zapisany w przeglądarce przez starszą stronę pokazuje samą pewność bez rozwijania.
- **Kupony → Więcej ustawień → „Zdarzeń w BetBuilderze”:** nowa opcja „BetBuilder: dowolnie”, domyślna. W algorytmie
  `maksBB: 0` (`BB_DOWOLNIE` w `kupony/kupony.ts`) = tyle zdarzeń z meczu, ile przepuszczą wykluczenia (jedna linia
  rodziny rynku, sprzeczności w symulacji) i limit zdarzeń kuponu. Brak pola dalej oznacza 2, więc kupony apki
  (`beatbuka/bramka.py`, `maksBB: 2`) i ich kombinacje w bramce bez zmian. Monotoniczność: przy „Dowolnie” liczone są
  przebiegi bez limitu oraz do 4, 3 i 2, więc wynik nie jest gorszy niż przy żadnej opcji z listy. Migracja pamięci
  przeglądarki: filtry dostają `wersja: 2`; zapis bez wersji z „do 2” (dawne domyślne) przechodzi na „Dowolnie”, a „do 3”
  i „do 4” zostają.

### Etap 1, poprawki autora 3 (2026-12-12): mniejsza skala, wspólne filtry, kolory i słupki w statystykach

Zrzuty: `docs/zrzuty/test-nowy-wyglad/poprawki3/` (1440×900 i 390×844; „stara” = fe9a0b1, te same dane i ta sama godzina):
`pokrycia`, `mecze`, `mecz-typy`, `statystyki` (cały ekran, ciemny i jasny), `kupony`, `historia` oraz `*-filtry-rozwiniete` na telefonie.

- **Mniejsza skala całej strony** (komputer ok. 15%, telefon ok. 10%), przez prawdziwe rozmiary: tokeny `--text-*`, `--space-*`,
  `--control-h-sm`, `--row-h`, `--odds-h`, `--topbar-h`, `--slip-w`. Źródło: `design/beatbuka/tokens/`, kopia w `tokeny.css`;
  wartości telefonu w bloku `@media (max-width: 767px), (pointer: coarse)`. `--tap-min` zostaje 44 px: mniejsze chipy i przyciski
  mają na telefonie pole dotyku powiększone przez `::after`. Pola wpisywania na telefonie 16 px, żaden tekst poniżej 11 px.
- Wiersze widoczne w całości bez przewijania (stara → nowa):

  | Ekran | 1440×900 | 390×844 |
  |---|---|---|
  | Pokrycia | 3 → 8 | 0 → 2 |
  | Mecze | 2 → 3 | 1 → 1 |
  | Mecz, lista zdarzeń | 1 → 6 | 0 → 1 |

- **Wspólny pasek filtrów** (`web/src/komponenty/PasekFiltrow.tsx`) na Pokryciach, w Meczach i na ekranie meczu. Na telefonie widać
  model, szukajkę i przycisk „Filtry” z liczbą zmienionych; reszta się rozwija. Każdy ekran ma własne filtry
  (od poprawek 6 bez zapisu w przeglądarce). W Meczach „Dziś / 24 h / 72 h” zastępuje zakładki dni; gdy są mecze dalej niż 72 h, dochodzi
  „Wszystkie” i przycisk „Pokaż mecze po 72 h (N)”. Mecz zostaje, gdy co najmniej jedno jego zdarzenie spełnia wszystkie filtry,
  a „Najlepsze pokrycie” wybierane jest z tych zdarzeń. Przy filtrach domyślnych widać też mecze bez zdarzeń. W widoku jednej
  ligi filtr lig nie działa. Ekran meczu: bez okresu i lig, „Min. kurs” zamiast przycisku „Kursy poniżej 1,15”.
- Lista Meczów filtruje po rankingu z `indeks.json` (do 40 najlepszych zdarzeń meczu na model), tak jak Pokrycia, a nie po pełnej ofercie.
- **Średnie z ostatnich 10 meczów:** zdobyte `--brand`, stracone `--ink-muted`, średnia ligi jako kreska `--ink` z obwódką.
- **Ostatnie 10 meczów:** wszystkie statystyki jedna pod drugą, po dwa wykresy słupkowe (`WykresSlupkowy.tsx`, logika `srednie.ts`).
  Słupek = wartość drużyny w meczu, `--hit` gdy równa średniej lub wyższa, `--miss` gdy niższa, licznik „7/10” tylko z meczów
  z danymi. Zero = niski słupek z „0”, brak danych = przerywana ramka z kreską.
- Jedna lista „do jakiej średniej”: ligi (domyślna; gospodarz do średniej gospodarzy, gość do średniej gości), drużyny (10 meczów),
  u siebie / na wyjeździe (5), tego, co traci rywal (10). Gdy liga ma mniej niż 20 meczów z daną statystyką (np. rożne
  w Ekstraklasie), wykres używa średniej drużyny i tak ją podpisuje. Średnie w danych mają 2 miejsca po przecinku i z taką
  wartością porównywane są słupki.

### Etap 1, poprawki autora 4 (2026-12-12): wspólna średnia ligi, domyślnie średnia drużyny, wybór ligi na telefonie

Zrzuty: `docs/zrzuty/test-nowy-wyglad/poprawki4/` (1440 i 390 px, ciemny i jasny; „stara” = 47a06e5, te same dane): `statystyki`,
`mecze`, a na 390 px też `lista-lig` (otwarte okno) i `liga` (widok jednej ligi).

- **Jedna średnia ligi** zamiast osobnej dla gospodarzy i gości: średnia z obu liczb w pliku meczu (pochodzą z tych samych meczów),
  podpis „średnia ligi”. Ta sama liczba jest na słupkach i jako kreska w „Średnich z ostatnich 10 meczów”, przy „zdobyte”
  i „stracone” (`sredniaLigi` w `web/src/logika/srednie.ts`). Próg 20 meczów i zastępcza średnia drużyny bez zmian.
- **Słupki domyślnie do średniej drużyny** (ostatnie 10 meczów); ta opcja jest pierwsza na liście.
- **Wybór ligi w Meczach poniżej 1200 px:** przycisk obok tytułu z nazwą ligi albo „Wszystkie ligi”. Otwiera okno ze wszystkimi ligami
  według krajów, z liczbą meczów; „Wszystkie mecze” w tym oknie wraca do całej listy. Zastępuje chip „Ligi” z końca
  przewijanego rzędu. Lista lig w „Filtrach” (kilka lig naraz) zostaje w Meczach tylko od 1200 px, obok bocznego menu; na węższym
  ekranie wcześniej zapisany wybór lig nie działa, żeby nie zawężał listy po cichu. W Pokryciach filtr lig bez zmian.

### Etap 1, poprawki autora 5 (2026-12-12): strona bez nazwy bukmachera

Decyzja autora: na stronie nie ma żadnej informacji, z oferty którego bukmachera są kursy. Zrzuty: `docs/zrzuty/test-nowy-wyglad/poprawki5/`
(1440 i 390 px, „stara” = 7778126, te same dane): `stopka`, `kupony-betbuilder-dymek`, `zapis-kuponu`, `admin-api`, `admin-rozliczenia`.

- **Teksty** (`web/src/teksty.ts`, opis strony w `web/index.html`): „bukmacher”, „oferta bukmachera”, „kurs u bukmachera”.
- **Administracja → Zużycie API:** źródło z ofertą ma na ekranie nazwę „Oferta” (`nazwaZrodla` w `web/src/logika/zrodlo.ts`). Bramka bez zmian.
- **Pliki danych:** `przygotuj-dane.mjs` zapisuje `zrodlo_kursu: "oferta"`, a nazwę w pozostałych tekstach (np. błędy pobierania) zamienia na
  „bukmacher”. Kontrakt modelu (`typy.json`) bez zmian.
- **Kontrola:** `npm run build` kończy się skryptem `web/scripts/sprawdz-paczke.mjs`, który przerywa budowanie, gdy nazwa jest w `web/dist`.
  Wyjątek na pole kodu z `kupony/` zniknął 2026-12-13 (test/betbuilder).
- **Bez linku „Instrukcja”** w stopce i w menu konta (decyzja autora 2026-12-12): prowadził do README, w którym jest nazwa bukmachera.

### Etap 1, poprawki autora 6 (2026-12-12): filtry pod przyciskiem „Filtry” także na komputerze

Autor: filtry na komputerze mają być ukryte tak jak na telefonie, z domyślnymi ustawieniami. Zrzuty: `docs/zrzuty/test-nowy-wyglad/poprawki6/`
(1440 i 390 px, „stara” = a4e95af, te same dane): `mecze`, `pokrycia`, `mecz` w stanach `zwiniete`, `rozwiniete` i `zmienione`
(dwa filtry zmienione, panel zwinięty). Stara wersja na 1440 px nie miała zwijania, więc ma po jednym zrzucie.

- **Na każdej szerokości** pasek pokazuje przełącznik modelu, szukajkę i przycisk „Filtry”. Okres, ligi, pewność, min. kurs, value i rynki
  rozwija kliknięcie. Dotyczy Meczów, Pokryć i ekranu meczu; Kupony bez zmian.
- **Zmienione filtry widać przy zwiniętym panelu:** liczba na przycisku „Filtry”, a obok „Wyczyść filtry” (przy małej ilości miejsca sam
  krzyżyk). Po wyczyszczeniu fokus wraca na „Filtry”.
- **Start z domyślnych:** filtry tych trzech ekranów nie są już zapisywane w przeglądarce (dawne klucze `filtry`, `filtry.mecze`,
  `filtry.mecz` są pomijane). Wybór trwa do końca wizyty, odświeżenie strony go kasuje. Filtry kuponów, wybór modelu, widok
  „Ligi / Godziny”, motyw i ustawienia zapamiętują się jak dotąd.
- **Sortowanie Pokryć na telefonie** (poniżej 1024 px, gdzie zamiast tabeli są karty): pole „Sortuj” i przycisk kierunku ↑/↓, widoczne bez
  otwierania „Filtrów”. Kolumny pochodzą z tej samej definicji co nagłówki tabeli (`KOLUMNY` w `web/src/logika/kolumnyTypow.ts`), stan też
  jest wspólny. Nie liczy się do licznika filtrów, „Wyczyść filtry” go nie zmienia, a po odświeżeniu wraca pewność malejąco.
  Zrzuty 390 px: `sortowanie-stara`, `sortowanie-domyslne-nowa`, `sortowanie-kurs-nowa`.

## test/betbuilder: BetBuilder, który da się złożyć, i prawdziwy łączny kurs (2026-12-13)

Liczby i porównanie kuponów: [`reports/porownania/test-betbuilder.md`](../reports/porownania/test-betbuilder.md). Zrzuty:
`docs/zrzuty/test-betbuilder/` (1440 i 390 px, „stara” = `main`, te same dane).

- **Reguła:** dwa i więcej zdarzeń z jednego meczu tylko wtedy, gdy wszystkie są na liście BetBuildera tego meczu. Gdy mecz nie ma listy
  albo jej nie znamy, z meczu wchodzi najwyżej jedno zdarzenie. Strona i kupony apki (`mozeLaczyc` w `kupony/kupony.ts`).
- **Łączny kurs w Kuponach:** strona składa kupony, sprawdza ich grupy przez bramkę i składa jeszcze raz (do 3 rund, `kupony/sprawdzanie.ts`).
  Zestaw, którego nie da się złożyć, odpada, a na jego miejsce wchodzi następny. Kupon bez sprawdzonego kursu ma „≈” i dopisek „kurs orientacyjny”.
- **Własny kupon:** pod zdarzeniami z meczu jest ostrzeżenie „Nie da się połączyć w BetBuilderze: „…”. Zagraj osobno.” albo „Nie wiadomo, czy te
  zdarzenia da się połączyć.” (brak listy, kupon zapisany przed zmianą). To samo mówi komunikat przy dodawaniu. Kurs sprawdza się chwilę
  po zmianie kuponu i odświeża co kilka minut.
- **Bez bramki:** gdy trasy nie ma albo nie odpowiada, strona na 5 minut przestaje pytać i działa z kursem orientacyjnym.
- **Przed sprawdzeniem prawdziwego kursu na `/test/`** trzeba wdrożyć: zmiany w Pythonie na `main` z jednym przebiegiem „Pobierz dane”
  (pliki `laczone/`), potem bramkę 1.4.0 z migracją `0005_laczne_kursy.sql`. Dopóki ich nie ma, `/test/` pokazuje kurs orientacyjny.
- **Nazwa w kodzie:** pole filtra kuponów nazywa się teraz `rodzaj`, a `sprawdz-paczke.mjs` nie ma już żadnego wyjątku. Zapisane filtry
  zostają, bo przeglądarka trzymała je pod tą nazwą już wcześniej.
