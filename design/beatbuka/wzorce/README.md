# Wzorce komponentów i ekranów (design system BeatBuka)

Kopia komponentów z podglądu design systemu (https://claude.ai/artifact/RPD1hj4DNTNPh9t4DUbi6Z), stan na 2026-12-11.
Każdy katalog ma `README.md` (zasady) i `preview.html` (struktura HTML na klasach `bb-*` z `../css/beatbuka-components.css`).
`ScreenWeb` i `ScreenMobile` to wzorcowe ekrany całej aplikacji. Zasady marki: `ZASADY-MARKI.md`.
Obrazki `/_blob/...` w podglądach to logo: w stronie bierz pliki z `../logo/`.

## Decyzje autora, które mają pierwszeństwo przed wzorcami (2026-12-11)

- BeatBuka nie przyjmuje zakładów ani pieniędzy: zamiast „Postaw zakład” jest **„Zapisz”**. Bez „Wpłać” i bez salda.
- Sekcje **„Na żywo”** i **„Społeczność”** (CouponCard w feedzie, obserwowanie, lajki, komentarze) **nie teraz**: osobne etapy później.
- Progi kolorów pokrycia i pewności: **≥ 80% `hit`, 60–79% `mid` (bursztyn), < 60% `miss`** (zamiast 70/40 z wzorców).
- Główna liczba zdarzenia to **pewność modelu (%)**, a pokrycie „8/10” stoi obok jako dowód.
