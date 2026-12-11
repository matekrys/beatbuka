# Tematy na później

Skrzynka na pomysły do projektu BeatBuka. Nic stąd nie jest w realizacji, dopóki kierownik projektu tego nie podejmie.

Format wpisu: data · tytuł · opis · kto zgłosił · rozmiar · zależność.

---

### 1. API-Football Pro
- **Data:** 2026-12-02
- **Opis:** Płatny plan API-Football (~19 USD/mies.): pełna historia, statystyki zawodników, składy, kursy wielu buków. Rozważyć, gdy będzie z czego ocenić model.
- **Zgłosił:** Claude
- **Rozmiar:** średni
- **Zależność:** po 2–4 tygodniach rozliczeń

### 2. Rynki zawodników
- **Data:** 2026-12-02
- **Opis:** Typy na zawodników: strzały, strzały celne, kartki zawodnika.
- **Zgłosił:** Claude
- **Rozmiar:** duży
- **Zależność:** statystyki zawodników z płatnego API (temat 1)

### 3. Reguła „warto odświeżyć, bo są składy”
- **Data:** 2026-12-02
- **Opis:** Podpowiedź w apce, że przed meczem warto przeliczyć typy, bo pojawiły się oficjalne składy.
- **Zgłosił:** Claude
- **Rozmiar:** mały
- **Zależność:** źródło składów (temat 1)

### 4. Prawdziwy kurs betbuildera Superbetu
- **Data:** 2026-12-02
- **Opis:** Podejrzeć w F12 na superbet.pl, z jakiego adresu betbuilder pobiera kurs, i podpiąć go zamiast wyliczanego.
- **Zgłosił:** Claude
- **Rozmiar:** mały
- **Zależność:** brak

### 5. Podatek od wygranej powyżej 2280 zł
- **Data:** 2026-12-02
- **Opis:** Uwzględnić podatek od wygranej powyżej 2280 zł w rozliczeniach kuponów o kursie 100+.
- **Zgłosił:** Claude
- **Rozmiar:** mały
- **Zależność:** brak

### 6. Powiadomienia o kuponach (np. Telegram)
- **Data:** 2026-12-02
- **Opis:** Apka wysyła powiadomienia o nowych kuponach / wynikach. Pomysł ze starej apki autora.
- **Zgłosił:** Claude
- **Rozmiar:** średni
- **Zależność:** brak

### 7. Skala globalna
- **Data:** 2026-12-02
- **Opis:** Rozszerzenie na wiele lig i rynków; koszty i ryzyka opisane w sekcji „Skala globalna (później)” w dokumencie projektu.
- **Zgłosił:** Claude
- **Rozmiar:** duży
- **Zależność:** brak

### 8. Własna nazwa subdomeny bramki na Cloudflare
- **Data:** 2026-12-02
- **Opis:** Zmienić subdomenę bramki na Cloudflare z „matekrys” na nazwę projektu.
- **Zgłosił:** Claude
- **Rozmiar:** mały
- **Zależność:** brak

### 9. Przegląd wag modelu i ponowny backtest
- **Data:** 2026-12-02
- **Opis:** Co kilka miesięcy sprawdzić wagi modelu (rynek 0,8 / 0,7) i powtórzyć backtest.
- **Zgłosił:** Claude
- **Rozmiar:** mały
- **Zależność:** cyklicznie, co kilka miesięcy

### 10. Inne sporty
- **Data:** 2026-12-02
- **Opis:** Tenis, koszykówka, siatkówka — cel z pierwotnego pomysłu autora.
- **Zgłosił:** Claude
- **Rozmiar:** duży
- **Zależność:** brak

### 11. Wdrożenie gałęzi test/konta (czeka na decyzję autora)
- **Data:** 2026-12-11
- **Opis:** Na gałęzi test/konta czeka gotowy pakiet: logowanie samym Google, „Zapisz”, panel admina (użytkownicy, rozliczenia ręczne), 24 kupony apki dziennie z zestawieniem kombinacji, nowa karta kuponu, poprawka algorytmu (luźniejszy filtr nie daje gorszego kuponu), progi pewności w Kuponach 70–90%, BetBuilder do 2 zdarzeń, kupony bez zdarzeń bez kontroli rynkiem. Podgląd: /beatbuka/test/. Do czasu wdrożenia: strona z main pokazuje graczom przycisk „Odśwież dane”, który kończy się komunikatem „tylko admin” (bramka 1.3.0 już działa), a kupony apki idą po staremu (4 dziennie).
- **Zgłosił:** autor (decyzja odłożona)
- **Rozmiar:** mały (scalenie gotowej gałęzi, sprawdzenie, że main jest jej przodkiem)
- **Zależność:** decyzja autora

### 12. Filtry kuponów na telefonie pod przyciskiem „Filtry”
- **Data:** 2026-12-11
- **Opis:** Na 390 px filtry zajmują cały pierwszy ekran, a „Bez BetBuildera” jest ucięty. Propozycja: na telefonie na wierzchu tylko przedział kursu i model, reszta pod przyciskiem „Filtry (N)” z liczbą zmienionych.
- **Zgłosił:** Claude
- **Rozmiar:** mały
- **Zależność:** najlepiej po wdrożeniu tematu 11

### 13. Kurs BetBuildera bliżej Superbetu
- **Data:** 2026-12-11
- **Opis:** Kurs orientacyjny BetBuildera jest wyższy niż w Superbecie (jedno porównanie: 2,15 u nas, 2,05 u buka). Zebrać 3–4 kolejne porównania od autora i dodać stałą poprawkę albo pobierać prawdziwy kurs (temat 4).
- **Zgłosił:** Claude
- **Rozmiar:** mały
- **Zależność:** porównania od autora

### 14. Powrót zdarzeń bez kontroli rynkiem do kuponów
- **Data:** 2026-12-11
- **Opis:** Strzały, celne, faule i obrony wypadły z kuponów (kalibracja 2–8.12: zapowiedź 80–90%, weszło 71%). Wracają przez kupony/bez-rynku.json, gdy dana statystyka ma ≥ 500 rozliczonych typów bez rynku i trafia w zapowiedź z dokładnością ±3 pp. Sprawdzać co tydzień w data/kalibracja/rozliczone/.
- **Zgłosił:** Claude
- **Rozmiar:** mały
- **Zależność:** wdrożenie tematu 11, dane z kilku tygodni
