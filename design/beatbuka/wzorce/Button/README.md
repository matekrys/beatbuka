# Button

Przycisk akcji: jeden **primary** (limonka, ciemny tekst) na widok, dla tej jednej rzeczy, po którą użytkownik przyszedł.

- `bb-btn--primary` – „Dodaj do kuponu”, „Postaw zakład”. Maksymalnie jeden w karcie i jeden w kuponie.
- `bb-btn--secondary` – akcja obok primary („Otwórz”, „Obserwuj”). Obrys `line-strong`.
- `bb-btn` (domyślny, wypełnienie `surface-3`) – akcje neutralne w kartach („Skopiuj”).
- `bb-btn--ghost` – linki akcji w nagłówkach sekcji („Wszystkie”). Tekst `brand-ink`.
- `bb-btn--sm` (36px) tylko na web i w gęstych listach; na mobile cel dotyku min. `tap-min` 44px.
- `bb-iconbtn` – okrągły przycisk z samą ikoną, zawsze z `aria-label`.

Treść: czasownik + obiekt, zdaniem, bez wykrzykników. „Dodaj do kuponu”, nie „DODAJ!”. Disabled zawsze z wyjaśnieniem obok (np. „Wpisz stawkę”).
