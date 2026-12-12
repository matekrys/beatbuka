# BeatBuka: zasady dla Claude

Autor pisze po polsku i nie jest programistą: odpowiadaj po polsku, prostym językiem, konkretnie.
Opis projektu: `README.md`. Proces zmian: `docs/wersje-testowe.md` i skill `/testy` (`.claude/skills/testy/SKILL.md`).
Teksty w interfejsie: `docs/jezyk-interfejsu.md`.

## Stack

- **Strona (`web/`):** Preact 10 + `@preact/signals`, TypeScript, Vite 7, czysty CSS (`web/src/styl/`), wykresy uPlot, testy Vitest. Hostowana na GitHub Pages.
- **Dane i model (`beatbuka/`, `probe/`):** Python 3.12, odpalane z GitHub Actions; wyniki na gałęzi `dane`.
- **Kupony i symulator (`kupony/`, `symulator/`):** TypeScript wspólny dla strony i Node.
- **Bramka (`gateway/`):** Cloudflare Worker (TypeScript) + D1.

## Wygląd: tylko design system BeatBuka

Źródło prawdy: **`design/beatbuka/`** (opis w `design/beatbuka/README.md`, podgląd: https://claude.ai/artifact/RPD1hj4DNTNPh9t4DUbi6Z).

1. **Kolory wyłącznie z tokenów.** W CSS używasz zmiennych z `web/src/styl/tokeny.css`: w nowym kodzie nazw DS (`--bg`, `--surface-1/2/3`,
   `--line`, `--ink`, `--ink-muted`, `--ink-faint`, `--brand`, `--on-brand`, `--hit`, `--mid`, `--miss`…). Zero `#hex` i `rgba()` w stylach
   i komponentach; przezroczystość przez `color-mix(in srgb, var(--token) 20%, transparent)`. Na canvasie (uPlot) kolory z `web/src/styl/kolory.ts`.
   Jedyny wyjątek: przycisk „Zaloguj przez Google” (kolory marki Google).
2. **Nie wymyślaj nowych kolorów, fontów, promieni ani cieni.** Brakuje tokenu? Zapytaj autora, a po zgodzie dodaj go najpierw do
   `design/beatbuka/tokens/` (json + css + flat.json), potem do `web/src/styl/tokeny.css`.
3. **Limonka `--brand`** = główna akcja, zaznaczenie, value. Tekst na niej zawsze `--on-brand` (ciemny). Nie używaj limonki do „trafione”: od tego jest `--hit`.
4. **Progi kolorów pokryć i pewności są w `web/src/logika/progi.ts`** (decyzja autora 2026-12-11: ≥ 80% `--hit`, 60–79% `--mid`, < 60% `--miss`)
   i mają pierwszeństwo przed przykładowymi progami z design systemu (70/40). Kolor nigdy nie jest jedynym nośnikiem informacji.
5. **Fonty:** Archivo 800, `font-stretch: 112%` (`var(--font-display)`) do nagłówków i dużych liczb; Inter (`var(--font-sans)`) do reszty;
   liczby z `font-variant-numeric: tabular-nums`. Fonty idą z `@fontsource-variable`, bez Google Fonts.
6. **Komponenty:** klasy `bb-*` z `design/beatbuka/css/beatbuka-components.css` są w stronie (`web/src/styl/bb.css`, kolory z tokenów);
   nowy element budujesz na nich (przycisk, chip, zakładki, kafel kursu, pasek pokrycia, kupon), układ w `web/src/styl/szkielet.css`.
   Stare klasy z `app.css` tylko na ekranach jeszcze nieprzebudowanych.
7. **Logo:** tylko pliki z `design/beatbuka/logo/` (w stronie znak jest w `Logo()` w `web/src/komponenty/Ikona.tsx`). Nie przerysowuj.
8. **Dostępność:** kontrast tekstu min. 4,5:1, cele dotykowe min. 44 px (`--tap-min`), widoczny fokus.
9. **Stare nazwy** (`--color-bg`, `--color-accent`, `--color-win`…) to tylko aliasy dla istniejącego `app.css`. W nowym kodzie ich nie używaj.
10. **Każda zmiana wyglądu** idzie najpierw jako wersja testowa (`test/*`, `docs/wersje-testowe.md`), ze zrzutami stara vs nowa w 1440 i 390 px.
    Nie przerabiaj istniejących ekranów bez prośby autora.

Pilnuje tego test `web/scripts/tokeny.test.mjs` (zgodność tokenów ze źródłem, brak kolorów na sztywno w `app.css`). Przed commitem: `cd web && npm test && npx tsc --noEmit`.
