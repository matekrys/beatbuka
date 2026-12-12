# BeatBuka

BeatBuka to aplikacja (web + iOS/Android) do obstawiania meczów na podstawie statystyk. Każdy kurs może mieć obok siebie **pokrycie** – w ilu z ostatnich N meczów dana linia by weszła. Marka mówi jak analityk przy barze: konkretnie, liczbami, z przymrużeniem oka, bez obietnic.

Ten system obejmuje: tokeny (kolory w motywie ciemnym i jasnym, typografia, odstępy, promienie, cienie, rozmiary, breakpointy, czasy animacji), 16 komponentów z podglądem na żywo, dwa wzorcowe ekrany (mobile 390 px i desktop 1280 px) oraz logo we wszystkich wariantach.

## Zasady marki

1. **Dowód przy kursie.** Jeśli mamy statystykę dla rynku, pokazujemy ją w tym samym miejscu co kurs – nie w osobnej zakładce. Wzorzec: `LineTable`, `MatchRow` (insight), `BetSlip` (pokrycie każdej pozycji).
2. **Ułamek, nie obietnica.** „8/10” zamiast „80% szans”. Pokrycie opisuje przeszłość; nigdy nie piszemy „pewniak”, „gwarantowane”, „nie może nie wejść”.
3. **Jedna limonka na raz.** `brand` oznacza „to wybrałeś / to jest główna akcja”. Zaznaczony kurs i jeden przycisk primary na widok. Wszystko inne neutralne.
4. **Ciemno domyślnie.** Motyw `dark` jest pierwszy i domyślny (oglądanie meczów wieczorem); `light` jest pełnoprawny, ten sam układ.

## Głos i treść

- Na „ty”, krótko, zdaniami. Bez wykrzykników i bez WERSALIKÓW (wyjątek: „LIVE”).
- Czasownik na przycisku: „Dodaj do kuponu”, „Postaw zakład”, „Skopiuj”, „Obserwuj”.
- Liczby: kursy z kropką i dwoma miejscami (`1.97`, `37.00`); kwoty po polsku z przecinkiem i „zł” (`53,70 zł`); w polu stawki sufiks „PLN”. Pokrycie: `8/10`, procent tylko obok paska (`80%`).
- Daty: „Dzisiaj, 18:00”, „Jutro, 17:30”, dalej „Sob., 13 gru, 15:00”.
- Forma drużyny: Z / R / P (zwycięstwo, remis, porażka), najnowszy mecz po prawej.
- Błędy mówią, co zrobić: „Minimalna stawka to 2,00 zł”, nie „Błędna wartość”.
- Każdy ekran z zakładem ma dostęp do komunikatu gry odpowiedzialnej (`ResponsibleGaming`).

Przykłady: „Najlepsze pokrycie: Raków – powyżej 0.5 gola w 1. poł. 9/10 · @ 1.62” · „Kupon jest pusty. Kliknij w kurs, aby dodać typ.” · „Mała próba – mniej niż 5 meczów.”

## Kolor

Paleta jest zbudowana wokół dwóch kolorów z logo: **limonka** `brand` (#C6F432 w dark, #B8E62A w light) i **mięta** `hit` (#2BD99A w dark, #087A54 w light) – linia, którą trzeba pobić. Na limonce zawsze ciemny tekst (`on-brand`); jako tekst na jasnym tle limonka jest nieczytelna, dlatego `brand-ink` w motywie jasnym to oliwka #4A6600. Zaznaczony kurs w motywie jasnym dostaje dodatkowo obrys `brand-ink`.

- Tła warstwami: `bg` → `surface-1` (karty) → `surface-2` (kafle, pola) → `surface-3` (hover). Podziały `line`, obrysy kontrolek `line-strong`.
- Tekst: `ink` (główny), `ink-muted` (meta, min. 4.5:1 na surface-1/2), `ink-faint` tylko ikony i disabled.
- Semantyka pokrycia i wyniku: `hit` ≥ 70% / trafione / kurs w górę; `mid` 40–69% / w trakcie; `miss` < 40% / pudło / kurs w dół / błąd. Każdy ma wersję `-soft` na tło pastylki. `live`, `odds-up`, `odds-down` to aliasy.
- Kolor nigdy nie jest jedynym nośnikiem: segmenty pokrycia różnią się też wysokością, zmiany kursu mają strzałki, statusy mają słowa.
- Kontrasty sprawdzone w obu motywach: tekst ≥ 4.5:1 na swoich tłach, obrysy kontrolek i focus ≥ 3:1.

## Typografia

- **Archivo** (Google Fonts, oś szerokości ustawiona na 112%, waga 800) – nagłówki stron i duże liczby pokrycia (`display-*`, `stat-xl`). Szeroki, sportowy, odróżnia się od wąskich kondensów typowych dla bukmacherów.
- **Inter** – cały interfejs. Kursy i kwoty zawsze `font-variant-numeric: tabular-nums`, żeby kolumny się nie „tańczyły” przy zmianie kursu.
- Skala: display-xl 40 / display-l 28 / display-m 20 · title 16 · body 15 · body-s 13 · label 13 · caption 12 (tylko liczniki) · odds 15 · odds-l 22 · stat-xl 34.
- Ładowanie: `@import url('https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@100..125,500..900&family=Inter:wght@400..800&display=swap');` (jest na początku `components/bundle.css`). W aplikacjach natywnych dołącz pliki TTF z Google Fonts (licencja OFL).

## Odstępy, promienie, układ

- Siatka 4 px: `space-1` 4 … `space-12` 48. Gutter mobile `space-4`, web `space-6`. Padding karty: `space-4` mobile, `space-5` web.
- Promienie: `radius-sm` 8 (kafle, chipy, inputy), `radius-md` 12 (przyciski, panele w karcie), `radius-lg` 16 (karty), `radius-xl` 24 (bottom sheet), `radius-pill`.
- Breakpointy: < 768 mobile (jedna kolumna, `bb-tabbar`, kupon jako bottom sheet) · `bp-tablet` 768 · `bp-desktop` 1200 (menu sportów + lista + stały kupon `slip-w` 340 px).
- Cele dotyku min. `tap-min` 44 px; kafel kursu `odds-h` 44 px (na desktopie w tabelach `odds-h-compact` 36 px).
- Ruch: `motion-fast` 120 ms (hover, zaznaczenie), `motion-base` 200 ms (zakładki, rozwijanie), `motion-slow` 320 ms (bottom sheet, błysk zmiany kursu). Przy `prefers-reduced-motion` wszystko wyłączone.

## Ikony

Styl liniowy 24 px, obrys 1.9, zaokrąglone końce – zgodny z biblioteką **Lucide** (open source, ISC); w podglądach ikony są rysowane inline w tym stylu. Ikona zawsze z etykietą albo `aria-label`. Bez emoji w interfejsie. Ikony sportów, gdy Lucide czegoś nie ma, rysuj w tej samej siatce i grubości.

## Logo

Znak to B z dwóch pasków statystyk i pionowej linii bukmachera – dolny pasek ją przekracza. Warianty, pole ochronne i zakazy: grupa zasobów **Logo**.

## Jak używać komponentów

Komponenty są czystym CSS (prefiks `bb-`) w `components/bundle.css`, bez frameworka – łatwo przenieść do Reacta, Vue, Fluttera czy SwiftUI. Do strony dołącz `tokens.css`, potem `bundle.css`, a motyw ustaw atrybutem `data-theme="dark"` lub `"light"` na `<html>`. Struktura HTML każdego komponentu jest w jego podglądzie; zasady w jego README.

Stany interaktywne opieraj na atrybutach dostępności, nie na klasach: `aria-pressed` (kafel kursu, chip), `aria-selected` (zakładka), `aria-current="page"` (nawigacja), `disabled`, `aria-invalid`.

## Czego nie robimy

- Nie kopiujemy wyglądu żadnego bukmachera: własny kolor, krój, nazwy funkcji („Pokrycia”, „Typ dnia”).
- Żadnych gradientów fioletowo-niebieskich, neonów, emoji w kartach, kolorowych pasków z lewej strony kart.
- Nie sugerujemy pewnej wygranej i nie pokazujemy pokrycia bez liczby meczów.
