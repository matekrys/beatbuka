# StakeInput

Pole kwoty z sufiksem waluty. Wysokość 48px, tekst 16px (iOS nie zoomuje), `inputmode="decimal"`, przecinek jako separator.

- Etykieta nad polem zawsze widoczna (nie tylko placeholder).
- Błąd: `is-error` na `bb-input` (obrys `miss`) + komunikat `bb-help is-error` powiązany `aria-describedby`. Komunikat mówi, co zrobić, nie tylko co jest źle.
- Pod polem w stanie domyślnym – podgląd możliwej wygranej.
