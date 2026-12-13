# Język interfejsu BeatBuki

Wszystkie teksty strony są w jednym pliku: [`web/src/teksty.ts`](../web/src/teksty.ts). Bramka (Etap 6) i model (Etap 3) używają tych samych zasad w komunikatach i etykietach, które trafiają na ekran.

## Zasady

1. **Ton oficjalny i rzeczowy**, jak w aplikacji bukmachera albo banku. Krótkie etykiety i komunikaty: „Odśwież dane”, „Ostatnia aktualizacja: 14:32”, „Brak meczów w wybranym okresie”, „Zapisz kupon”.
2. **Bez emoji, wykrzykników i entuzjazmu.** Nie piszemy „Świetnie!”, „Oto Twoje typy”, „Gotowe do akcji”, „Niestety…”. Bez metafor, żartów i opisów „AI”, „inteligentny”.
3. **Zwrot do użytkownika** bezosobowy albo na „Ty” w trybie rozkazującym: „Wybierz przedział kursu”, „Zaloguj się, aby zobaczyć historię”. Nie „Możesz teraz wybrać…”.
4. **Komunikat błędu mówi, co się stało i co zrobić**: „Nie udało się pobrać danych. Spróbuj ponownie za kilka minut.”
5. **Liczby po polsku**: kurs bukmachera z kropką `2.10` (zawsze dwa miejsca, jak w design systemie; decyzja autora 2026-12-11, wersja testowa test/nowy-wyglad), także cel kursu kuponu na ekranie „~2.5 · ~3.5 · ~5” (w bramce i kuponach apki zapis „~2,5” zostaje jako klucz kombinacji; `celNaEkranie` w `web/src/logika/format.ts`), pewność `86%`, value `+12,5%` i `−1,0%` (minus typograficzny), stawka i bilans w jednostkach `1 j`, `+3,42 j`. Czas zawsze polski: „dziś 20:30”, „jutro 18:00”, „czw 19:00”.
6. **Bez długich myślników jako ozdobnika.** Półpauza (–) tylko między drużynami („Lech – Legia”) i w przedziałach („2,5–3,5”). Separator w wierszu informacji: kropka środkowa „·”.
7. **Wielka litera** tylko na początku etykiety i w nazwach własnych. Bez kropki na końcu etykiet i przycisków; kropka na końcu pełnych zdań w komunikatach.
8. **Wartość nieznana** to „—” albo jawny komunikat („Brak statystyk”), nigdy zero.

9. **Bez opisów małym drukiem** (decyzja autora 2026-12-11: „wyjeb wszędzie te zbędne opisy małym drukiem co, czym jest”). Bez podtytułów ekranów, objaśnień pod polami i dopisków „wkrótce”. Liczby i dane zostają (np. „z pokryć 1.07”, liczba zdarzeń). Objaśnienia tylko w dymku ikony (i) albo w `title`. Na stałe zostają: pasek 18+ (jedno zdanie), pasek „Wersja testowa” i jedna linia świeżości danych.
10. **W interfejsie nie podajemy nazwy bukmachera** (decyzja autora 2026-12-12). Piszemy „bukmacher”, „oferta bukmachera”, „kurs u bukmachera”, a źródło
    kursów w Administracji to „Oferta”. Dotyczy wszystkiego, co dostaje przeglądarka: tekstów, `index.html`, kodu i plików danych. Nie wpisujemy też
    innego bukmachera ani nieprawdziwego źródła. Pilnuje tego `web/scripts/sprawdz-paczke.mjs` na końcu `npm run build`.

## Słowniczek

| Termin | Znaczenie | Nie piszemy |
| --- | --- | --- |
| zdarzenie | jeden zakład w meczu (np. „Rożne: powyżej 8,5”) | typ (w treści komunikatów), pick |
| typy | ekran z rankingiem zdarzeń | propozycje AI |
| kupon | zestaw zdarzeń z kursem łącznym | slip, zakład łączony |
| betbuilder | kilka zdarzeń z jednego meczu na jednym kuponie; w interfejsie **BetBuilder** (plakietka, filtr „Rodzaj kuponu: Dowolny · Tylko BetBuilder · Bez BetBuildera”, odmiana: BetBuildera, BetBuilderze), w kodzie i dokumentacji „betbuilder” | bet builder, SuperBets, Superbets |
| Siła drużyn (Zalecany) / Same pokrycia | przełącznik modelu pewności na ekranach Pokrycia, Mecz i Kupony (w kodzie: model statystyczny / Model pokryć). Opis tylko w dymku (i) przy przełączniku, prostym językiem, 3–4 krótkie zdania bez liczb typu „średnio 3,0 gola” (decyzja autora 2026-12-11): „Same pokrycia” = jak często zdarzenie wchodziło (8 na 10 = ok. 80%), „Siła drużyn” = też z kim drużyny grały (przykład z poprawką na rywala, 9/10 → np. 60%). Od 2026-12-11 bez „i rynek” i bez wzmianek o Pinnacle w interfejsie | Siła drużyn i rynek, model AI, Model statystyczny, Pinnacle |
| pokrycia | okna Forma 5 · Forma 10 · D/W 5 · D/W 10 · H2H · Górna ½ · Średnia, zapis „x/y” | hit rate |
| średnia ligi / drużyny / u siebie / na wyjeździe / średnio traci rywal | średnia, do której odnoszą się słupki w Statystykach meczu; podpis wykresu zawsze nazywa średnią faktycznie użytą | benchmark, średnia referencyjna |
| kurs | kurs bukmachera bez podatku | cena, mnożnik |
| kurs uczciwy | 1 / pewność | fair odds |
| pewność | szansa wejścia zdarzenia, w procentach | prawdopodobieństwo AI |
| value | pewność × kurs × (1 − podatek) − 1 | przewaga, okazja |
| stawka | kwota w jednostkach (1 j) przed podatkiem | wkład |
| możliwa wygrana | stawka × (1 − podatek) × kurs łączny | zysk |
| rozliczenie | ustalenie wyniku zdarzenia i kuponu | |
| wygrany / przegrany / zwrot | status zdarzenia i kuponu | trafiony, przewalony |
| w grze | kupon z nierozliczonymi zdarzeniami | otwarty (w interfejsie) |
| do rozliczenia | czeka na rozliczenie ręczne przez administratora | do ręcznego |
| aktualizacja danych | przebieg pobierania oferty, statystyk i kursów | przebieg, odpalenie |
| kod dostępu | logowanie zapasowe administratora (tylko PowerShell, bez pola na stronie) | hasło |
| kombinacja | kupon dzienny aplikacji: cel kursu × model × próg pewności × rodzaj BetBuildera, np. „~2.5 · Siła drużyn · od 80% · Tylko BB” (do 10.12: przedział × model × próg) | wariant, konfiguracja |
| kupon (wirtualny) | kupon składany przyciskiem „Dodaj do kuponu” (ikona +) przy zdarzeniu albo klikiem w kurs 1X2; na komputerze kolumna „Kupon”, na telefonie pasek „Kupon (N) · @ kurs” i arkusz od dołu; „Pewność kuponu”, „Łączny kurs”, „Stawka”, „Możliwa wygrana”, „Zapisz”, „Wyczyść” | koszyk, slip, zakład |
| pewność kuponu | łączna szansa zdarzeń kuponu (z korektą BetBuildera i, w modelu „Siła drużyn”, z korektą kalibracyjną kuponu) | szansa wygranej |
| cel kursu | kurs łączny, do którego algorytm dobiera kupon: „~2.5”, „~3.5”, „~5”, „Własny”; kupon od celu do celu +15%, a gdy tam nic nie ma, do 15% poniżej | przedział (od 11.12) |
| kurs orientacyjny | łączny kurs BetBuildera wyliczony przez stronę, gdy prawdziwego nie udało się sprawdzić; zawsze ze znakiem „≈” i opisem | kurs szacowany, kurs przybliżony |
| nie da się połączyć | ostrzeżenie na własnym kuponie: zdarzenia nie wchodzą razem do BetBuildera; podaje, które, i radzi zagrać osobno | zablokowane, niedozwolone |
| pewność automatyczna | najwyższy próg pewności zdarzeń (90 → 70%), przy którym da się złożyć kupon o wybranym kursie; próg widać na karcie kuponu | auto, smart |
| brak kuponu | kombinacja dnia, która nie dała kuponu (bez stawki) | pusty kupon |
| rozliczone ręcznie | wynik ustawiony przez administratora, ma pierwszeństwo przed automatem | ręczniak |
| tryb demonstracyjny | strona działa na danych przykładowych bramki | atrapa (w interfejsie) |

## Przykłady

| Sytuacja | Tekst |
| --- | --- |
| przycisk odświeżania | „Odśwież dane” |
| pasek świeżości | jedna linia „Aktualizacja: dziś 18:51” (ile minut temu i kto odświeżył: w dymku) |
| okno „czy warto” | „Aktualizacja zalecana” / „Aktualizacja możliwa” / „Aktualizacja niepotrzebna” |
| powód | „Od ostatniej aktualizacji minęło 3 h 30 min (próg: 3 h).” |
| zalecany termin | „Zalecany termin: po 19:30 (składy: Lech – Legia).” |
| limit | „Wykorzystano dzienny limit odświeżeń (3). Limit odnowi się o północy.” |
| pusty filtr | „Brak zdarzeń dla wybranych filtrów” + „Zmień okres, ligi lub minimalną pewność.” |
| błąd sieci | „Brak połączenia z internetem. Sprawdź połączenie i spróbuj ponownie.” |
| logowanie | „Zaloguj przez Google” · „Przy pierwszym logowaniu konto zostanie utworzone automatycznie.” |
| zapis kuponu | przycisk „Zapisz” (bez rozróżnienia „zagrany / zapisany”); tryb podatku w Historii: „Jak zapisane · Podatek 12% · Bez podatku” |
| zapis bez logowania | „Zapis kuponu wymaga zalogowania kontem Google. Konto zostanie utworzone przy pierwszym logowaniu.” |
| odświeżanie przez gracza (bramka) | „Odświeżanie danych jest dostępne wyłącznie dla administratora. Dane aktualizują się automatycznie.” |
| zbyt szybkie zapisy (bramka) | „Zbyt wiele zapisów w krótkim czasie. Spróbuj ponownie za minutę.” |

## Etykiety zdarzeń (Etap 3)

Model dostarcza pole `etykieta` w postaci „Kategoria: wybór”, np. „Rożne: powyżej 8,5”, „Liverpool: wygrana”, „Handicap: Liverpool (−1)”, „1. połowa: gole: poniżej 1,5”. Strona używa jej bez zmian; gdy jej brak, buduje etykietę w tym samym stylu (`nazwaZdarzenia` w `web/src/logika/format.ts`). Pokrycia strona pokazuje z liczb (`pokrycia`, 14 pól), a pole `opis` trafia do podpowiedzi.
