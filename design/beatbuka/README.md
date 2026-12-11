# Design system BeatBuka

Źródło prawdy wyglądu aplikacji. Wersja limonkowa, zatwierdzona przez autora 2026-12-11.
Podgląd wszystkich elementów (kolory, typografia, komponenty, logo): https://claude.ai/artifact/RPD1hj4DNTNPh9t4DUbi6Z

| Katalog | Co jest w środku |
| --- | --- |
| `tokens/tokens.json` | tokeny w formacie W3C Design Tokens: kolory (ciemny i jasny motyw), typografia, odstępy, promienie, cienie, czasy animacji |
| `tokens/tokens.css` | to samo jako zmienne CSS (`--bg`, `--brand`, `--hit`…); motyw `[data-theme="dark"]` (domyślny) i `[data-theme="light"]` |
| `tokens/tokens.flat.json` | płaska lista `nazwa → wartość` (np. dla skryptów i wykresów) |
| `css/beatbuka-components.css` | wzorcowe komponenty w czystym CSS, prefiks `bb-` (przyciski, kafle kursów, chipy, zakładki, karty meczu, kupon, paski pokrycia…) |
| `logo/` | logo poziome i pionowe na ciemne i jasne tło, sam znak (4 warianty), wordmark, ikona aplikacji (SVG + PNG 1024) i favicon 64 px |
| `podglad-logo.png` | wszystkie warianty logo na jednym obrazku |

## Najważniejsze zasady

- **Motyw ciemny jest domyślny.** Jasny jest pełnoprawny: w stronie przełącznik w pasku i w menu konta (od wersji testowej test/nowy-wyglad).
- **Limonka `--brand` (#C6F432)** to jedyny akcent: główna akcja, zaznaczenie, value. Tekst na limonce zawsze ciemny (`--on-brand`).
- **Trafienie / średnio / pudło:** `--hit` (mięta), `--mid` (bursztyn), `--miss` (koral). Kolor nigdy nie jest jedynym nośnikiem informacji: liczba („8/10”) zostaje obok.
- **Fonty:** Archivo 800 w szerokości 112% (nagłówki, logo, duże liczby) i Inter (cały interfejs, kursy z `tabular-nums`).
- **Logo:** litera B z dwóch pasków statystyk i pionowa „linia bukmachera”; dolny pasek ją przekracza. Nie przerysowywać, nie zmieniać kolorów, brać pliki z `logo/`.

## Jak to jest podpięte w stronie (web/)

- `web/src/styl/tokeny.css` = kopia `tokens/tokens.css` (bez `@import` Google Fonts) + warstwa aliasów dla starych nazw z `app.css`.
  Test `web/scripts/tokeny.test.mjs` pada, gdy kopia rozjedzie się ze źródłem albo gdy w `app.css` pojawi się kolor wpisany na sztywno.
- Fonty są hostowane razem ze stroną: `@fontsource-variable/archivo` (oś szerokości) i `@fontsource-variable/inter`, import w `web/src/main.tsx`.
- Wykresy (canvas uPlot) biorą kolory z tokenów przez `web/src/styl/kolory.ts`.
- Komponenty `bb-*` z `css/beatbuka-components.css` są w stronie jako `web/src/styl/bb.css` (kopia z kolorami wzorca zamienionymi
  na tokeny; test pilnuje kompletu klas). Starsze ekrany mają jeszcze własne klasy (`przycisk`, `chip`, `segment`…), przemalowane tokenami DS.

## Zmiana design systemu

1. Zmieniasz `tokens/tokens.json`, potem `tokens/tokens.css` i `tokens/tokens.flat.json` (te same wartości).
2. Przenosisz zmianę do `web/src/styl/tokeny.css` i odpalasz `cd web && npm test`.
3. Zmiana wyglądu strony idzie jak każda inna przez wersję testową (`docs/wersje-testowe.md`).
