# BetSlip

Kupon. Na web stała kolumna `slip-w` (340px) po prawej od `bp-desktop`; na mobile bottom sheet (`radius-xl` u góry, `shadow-sheet`, `scrim` pod spodem) wysuwany z paska „Kupon (3) · @ 5.37”.

- Każda pozycja ma swój pasek pokrycia – użytkownik widzi najsłabsze ogniwo kuponu przed postawieniem.
- Pokrycie kuponu = średnia pozycji; podpisz je jako średnie, to nie jest prawdopodobieństwo wygranej.
- Stawka: input 16px (bez zoomu na iOS), szybkie kwoty 5/10/20/50, waluta „PLN” jako sufiks.
- Kwoty pieniędzy po polsku: przecinek i „zł” (53,70 zł). Kursy z kropką (5.37).
- Puste: `EmptyState` z tekstem „Kupon jest pusty. Kliknij w kurs, aby dodać typ.”
- Błąd stawki: `is-error` na inpucie + `bb-help is-error` pod spodem („Minimalna stawka to 2,00 zł”).
