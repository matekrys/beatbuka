# StatPick

Karta typu zbudowanego ze statystyk – odpowiednik „hot” kuponów, ale z dowodem. Używana w karuzeli „Najlepsze pokrycia dziś” i w feedzie.

Kolejność treści jest stała: mecz → rynek → **duża liczba pokrycia** (`stat-xl`, kolor wg progu) → segmenty ostatnich meczów → dwa źródła (drużyna A / drużyna B) → kurs i „Dodaj”.

- Duża liczba zawsze jako ułamek („8/10”), nie procent.
- `bb-split` pokazuje, skąd bierze się pokrycie (np. atak gospodarza vs obrona gościa).
- Badge „Typ dnia” max. raz na ekran.
- Na mobile karta ma 85% szerokości ekranu w poziomej karuzeli ze scroll-snap.
