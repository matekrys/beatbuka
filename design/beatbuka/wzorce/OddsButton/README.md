# OddsButton

Kafel kursu – podstawowa cegiełka zakładu. Klik dodaje/usuwa typ z kuponu (`aria-pressed`).

Stany:
- domyślny `surface-2`, hover `surface-3`;
- **zaznaczony** `aria-pressed="true"` – pełny `brand`, tekst `on-brand`;
- **kurs w górę / w dół** `is-up` / `is-down` – obrys i strzałka `odds-up` / `odds-down` przez 3 s po zmianie (`motion-slow` na wejście), potem wraca do domyślnego;
- **zawieszony** `disabled` – kłódka zamiast kursu, bez hover.

Warianty: `bb-odds--stack` (etykieta nad kursem, siatka 3 kolumn na mobile), `bb-odds--compact` (36px, tabele na desktopie). Opcjonalny `bb-odds__cov` – 3px pasek pokrycia tej linii w ostatnich meczach; kolor wg progu (`hit` ≥70%, `mid` 40–69%, `miss` <40%).

Kurs zawsze z kropką dziesiętną i dwoma miejscami (1.97, 37.00), `tabular-nums`, nigdy przecinkiem – to standard kursów, nie kwot.
