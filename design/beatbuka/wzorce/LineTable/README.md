# LineTable

Rynek over/under rozpisany na linie, z pokryciem przy każdej. Odpowiedź na pytanie „która linia naprawdę wchodzi?” bez wychodzenia z kursów.

- Kolumny: linia · pokrycie (pasek + „8/10”) · kurs Poniżej · kurs Powyżej. Pokrycie liczone dla strony **Powyżej**; Poniżej = dopełnienie.
- Wiersz z najlepszą relacją pokrycie/kurs (`is-best`) dostaje obrys `hit` przy wyniku – maksymalnie jeden na rynek.
- Nad tabelą `bb-statline` z kontekstem (średnia z N meczów) – jedna linia, nie akapit.
- Na mobile kolumna pokrycia zostaje (to wyróżnik), zwęża się do samego wyniku „8/10” poniżej 400px.
- Linia zablokowana = kafel `disabled` z kłódką.
