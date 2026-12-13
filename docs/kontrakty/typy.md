# Kontrakt: typy.json i mecze/&lt;id&gt;.json (Etap 3 → Etap 4 i 5)

Wersja formatu: **1**. Schematy JSON: [`typy.schema.json`](typy.schema.json), [`mecz.schema.json`](mecz.schema.json).
Przykłady: [`przyklad/typy.json`](przyklad/typy.json), [`przyklad/mecze/14828560.json`](przyklad/mecze/14828560.json).

Pliki generuje Etap 3 (`python -m beatbuka model`) w workflow **Pobierz dane**, zaraz po pobraniu danych,
i publikuje na gałęzi `dane` obok `oferta.json`:

```
data/wyjscie/typy.json              wszystkie mecze z oferty i wszystkie zdarzenia z pewnością (ekran Typy, Kupony)
data/wyjscie/mecze/<id>.json        szczegóły jednego meczu: forma, H2H, średnie (ekran Mecz)
data/wyjscie/laczone/<id>.json      identyfikatory zdarzeń z listy BetBuildera meczu (tylko bramka, POST /kursy/laczne)
```

`<id>` to `sb_id` Superbetu, to samo co `mecze[].id` w `typy.json`.

## Zasady wspólne

- Kodowanie UTF-8, JSON bez komentarzy. Liczby z kropką (przecinek dopiero przy wyświetlaniu).
- Prawdopodobieństwa jako ułamek 0..1 (`0.712` = 71,2%), nie procenty.
- Kursy **bez podatku**, tak jak w Superbecie. Podatek 12% stosuje strona: kurs × 0,88.
- Czas zawsze UTC w ISO 8601 (`2026-12-01T18:00:00Z`). Strefę polską dolicza strona.
- `null` znaczy „brak danych” i strona ma to pokazać jako brak, nie jako zero.
- Nowe pola mogą dojść bez zmiany `format`. Strona ma ignorować pola, których nie zna.
  Usunięcie lub zmiana znaczenia pola podnosi `format` o 1.

## typy.json

```jsonc
{
  "format": 1,
  "wygenerowano": "2026-12-01T18:05:12Z",        // koniec liczenia modelu
  "oferta_z": "2026-12-01T17:51:21Z",            // kiedy pobrano ofertę Superbetu
  "rynek_z": {"data": "2026-12-01", "buk": "pinnacle"},   // migawka kontroli rynkiem; null gdy jej nie ma
  "podatek": 0.12,
  "model": {"wersja": "3.1", "kalibracja": {...}},        // opis kalibracji, niżej
  "ligi": {"anglia-1": {"nazwa": "Anglia – Premier League", "statystyki": true}},
  "rynki": {"704": {"nazwa": "Liczba rzutów rożnych", "grupa": "rozne", "stat": "rozne",
                    "zakres": "mecz", "podmiot": "suma", "typ": "ou"}},
  "kolumny_typu": ["rynek", "wybor", "linia", "kurs", "combinable", "pewnosc", "uczciwy", "value",
                   "value_12", "p_model", "p_rynek", "zwrot", "flagi", "pokrycia", "etykieta", "opis"],
  "symulator": {...},                             // wspólne parametry symulatora betbuildera, niżej
  "mecze": [ {...} ]
}
```

### `ligi`

Klucz to `klucz` ligi z `config/ligi.toml`. `statystyki: false` oznacza ligę bez statystyk meczowych
(na dziś 1. liga PL, Puchar Polski, Czechy, Austria, Szwajcaria, Dania, puchary krajowe i europejskie
z wyjątkiem drużyn, które mają statystyki z własnej ligi). Strona pokazuje przy nich etykietę „brak statystyk”.

### `rynki`

Słownik rynków, które występują w pliku. Klucz to `marketId` Superbetu (tekst).

| Pole | Znaczenie |
| --- | --- |
| `nazwa` | nazwa rynku z `config/rynki.toml`, bez nazw drużyn |
| `grupa` | do filtra „rynki” i statystyk: `wynik`, `gole`, `rozne`, `kartki`, `strzaly`, `celne`, `faule`, `spalone`, `obrony` |
| `stat`, `zakres`, `podmiot`, `typ` | jak w `config/rynki.toml` i `beatbuka/rozliczenie.py` (zakres `mecz`/`1p`/`2p`, podmiot `suma`/`g`/`a`) |

`grupa` = `wynik` dla rynków goli typu 1X2, podwójna szansa, DNB, handicapy, dokładny wynik, połowa/mecz,
która połowa. Pozostałe rynki goli (liczba goli, BTTS, parzyste, przedziały) mają grupę `gole`.
Czerwone kartki mają grupę `kartki`.

### `mecze[]`

```jsonc
{
  "id": 16090663,                  // sb_id
  "betradar": "77107434",
  "liga": "puchar-hiszpania",
  "start_utc": "2026-12-01T18:00:00Z",
  "gospodarz": "Antequera", "gosc": "Levante",       // nazwy z Superbetu
  "betbuilder": true,              // true = znamy listę BetBuildera meczu; false = Superbet nie ma go dla tego meczu;
                                   // null albo brak pola = nie wiadomo (błąd pobrania, stare dane): nie czytaj `combinable`
  "dane": {
    "statystyki": "pelne",          // pelne | tylko_gole | brak (brak = nawet goli za mało: same kursy rynku)
    "rynek": true,                  // czy była migawka Pinnacle dla tego meczu
    "mecze_g": 38, "mecze_a": 41,   // ile meczów historii obu drużyn widział model (z wagą czasu > 0)
    "uwagi": ["Antequera: brak w historii lig, siła z meczów pucharowych"]
  },
  "oczekiwane": {                   // oczekiwane wartości końcowe (model + rynek), [gospodarz, gość]
    "gole": [0.82, 1.61], "gole_1p": [0.36, 0.71], "rozne": [4.1, 5.9], "kartki": [2.3, 1.9],
    "strzaly": [9.8, 14.2], "celne": [3.1, 5.0], "faule": [12.4, 11.1]
  },
  "symulator": {...},               // parametry rozkładów meczu dla betbuildera, niżej
  "typy": [ [...], [...] ]          // jedno zdarzenie = jedna lista wg kolumny_typu
}
```

`druzyny` (to samo pole jest też w `mecze/<id>.json`) mówi, skąd są statystyki drużyn i jak liczony jest mecz.
Najważniejsze w pucharach krajowych i europejskich, gdzie drużyny są z różnych lig:

```jsonc
"druzyny": {
  "g": {"w_historii": true, "grupa": {"id": "niemcy-2", "nazwa": "Niemcy – 2. Bundesliga"},
        "zrodla": [{"id": "niemcy-2", "nazwa": "Niemcy – 2. Bundesliga", "mecze": 98, "mecze_ze_statystykami": 98},
                   {"id": "puchar-niemcy", "nazwa": "Niemcy – Puchar Niemiec", "mecze": 5, "mecze_ze_statystykami": 0}]},
  "a": {"w_historii": true, "grupa": {"id": "niemcy-1", "nazwa": "Niemcy – Bundesliga"}, "zrodla": [...]},
  "liczony_jak": {"id": "niemcy-2", "nazwa": "Niemcy – 2. Bundesliga"},
  "korekta_sily_lig": true,
  "opis": "Mecz liczony jak ligowy: Niemcy – 2. Bundesliga; korekta siły lig dla goli: tak"
}
```

- `grupa`: liga bazowa drużyny, czyli liga jej ostatniego meczu ligowego. Drużyna spoza naszych lig ma
  grupę `puchar-<kraj>` albo `uefa` (nazwa „Drużyny spoza naszych lig (…)”).
- `zrodla`: rozgrywki, z których model wziął mecze drużyny (ostatnie 3 lata, z wagą malejącą z wiekiem), od
  najliczniejszych. `mecze_ze_statystykami` to mecze z rożnymi, kartkami i strzałami; puchary ich zwykle nie mają,
  więc statystyki inne niż gole pochodzą z ligi.
- `w_historii: false`: drużyny nie ma w historii; siła = przeciętna drużyna grupy, `zrodla` puste.
- `liczony_jak`: liga, w której liczony jest mecz (puchar: liga gospodarza, a gdy gospodarz jest spoza naszych lig,
  liga gościa; `null`, gdy obie drużyny są spoza naszych lig).
- `korekta_sily_lig`: czy gole są poprawione o różnicę siły lig (drużyny z różnych lig). Rożne, kartki i reszta
  statystyk są zawsze liczone względem własnej ligi drużyny, bez tej korekty.

`oczekiwane` zawiera tylko statystyki, które model liczy dla tego meczu. Mecze są posortowane po `start_utc`.

### Zdarzenie (`typy[]`, kolejność pól wg `kolumny_typu`)

| # | Pole | Typ | Znaczenie |
| --- | --- | --- | --- |
| 0 | `rynek` | int | `marketId`, klucz do `rynki` |
| 1 | `wybor` | str | kod wyniku z Etapu 2: `1`, `X`, `2`, `1X`, `X2`, `12`, `pow`, `pon`, `tak`, `nie`, `2:1`, `parz`, `nieparz`, `1/X`, `2-3`, `3+`, `1p`, `2p` |
| 2 | `linia` | float/null | linia (2.5, −1, 9.5); przy handicapie to handicap wskazanej drużyny |
| 3 | `kurs` | float | kurs Superbetu bez podatku |
| 4 | `combinable` | 0/1 | 1 = ten kurs był przy pobraniu oferty aktywny na liście BetBuildera tego meczu. 0 = nie wchodzi, ale tylko gdy `betbuilder` meczu nie jest `null`. Do 2026-12-12 był tu tag „Combinable” z oferty, który tego nie mówił |
| 5 | `pewnosc` | float/null | **szansa wejścia**, skalibrowana, po kontroli rynkiem. `null` = model nie umie tego policzyć (brak statystyk), wtedy pola 6–9 też są `null` |
| 6 | `uczciwy` | float/null | uczciwy kurs = 1 / `pewnosc` |
| 7 | `value` | float/null | `pewnosc × kurs − 1` (podatek 0%) |
| 8 | `value_12` | float/null | `pewnosc × kurs × 0,88 − 1` (podatek 12%) |
| 9 | `p_model` | float/null | szansa z samego modelu statystycznego, przed rynkiem i kalibracją |
| 10 | `p_rynek` | float/null | szansa z kursu Pinnacle po zdjęciu marży, gdy Pinnacle ma dokładnie to zdarzenie |
| 11 | `zwrot` | float | szansa zwrotu stawki (linie całkowite i ćwiartkowe), zwykle 0 |
| 12 | `flagi` | str[] | ostrzeżenia, niżej; zwykle pusta lista |
| 13 | `pokrycia` | int[14]/null | surowe trafienia w historii, niżej |
| 14 | `etykieta` | str | gotowy opis zdarzenia po polsku, np. „Rożne: powyżej 8,5”, „Levante: powyżej 1,5 gola” |
| 15 | `opis` | str | pokrycia w czytelnej postaci, np. „G 7/10 (dom 4/5) · A 6/10 (wyj. 3/5) · H2H 2/3 · śr. 10,8” |

**Model pokryć (pola 16–24, dodane 2026-12-03, wersja testowa; na stronie „Same pokrycia”, model statystyczny to „Siła drużyn i rynek”).** Drugi model obok statystycznego: pewność =
średnia pokryć, bez modelu i bez rynku. Strona i kupony mogą przełączać `pewnosc`/`value` ↔ `pewnosc_pokrycia`/`value_pokrycia`.

| # | Pole | Typ | Znaczenie |
| --- | --- | --- | --- |
| 16 | `pokrycia_okna` | int[12]/null | `[traf, mecze]` dla okien z `okna_pokryc` (na poziomie pliku): `f5`, `f10` (ostatnie 5/10 meczów), `dw5`, `dw10` (gospodarz u siebie, gość na wyjeździe), `h2h` (do 5 meczów z 5 lat), `gorna` (do 10 ostatnich meczów z rywalem z górnej połowy tabeli ligi w dniu meczu; pozycja znana od 3. meczu drużyny w sezonie) |
| 17 | `srednia_pokryc` | float/null | średnia z odsetków trafień okien, które mają ≥ 1 mecz; H2H wchodzi do niej od 3 meczów (w `pokrycia_okna` jest zawsze) |
| 18 | `kurs_z_pokryc` | float/null | 1 ÷ `srednia_pokryc` (null przy 0) |
| 19 | `pewnosc_pokrycia` | float/null | pewność Modelu pokryć = `srednia_pokryc` |
| 20 | `value_pokrycia` | float/null | `pewnosc_pokrycia × kurs − 1` |
| 21 | `value_12_pokrycia` | float/null | `pewnosc_pokrycia × kurs × 0,88 − 1` |
| 22 | `srednia_wartosc` | float/null | przeciętna wartość statystyki zdarzenia w ostatnich 10 meczach obu drużyn (np. 4,2 rożne gospodarza); tylko linie i przedziały |
| 23 | `kurs_porownawczy` | float | kurs do porównania z `kurs_z_pokryc`: kurs Superbetu (każde zdarzenie pochodzi z oferty Superbetu) |
| 24 | `zrodlo_kursu` | str | `superbet` |
| 25 | `pokrycia_gosp` | int[4]/null | część **gospodarza** w oknach `dw10` i `gorna`: `[traf, mecze, traf, mecze]` (dodane 2026-12-04, wersja testowa; `null`, gdy `pokrycia_okna` jest `null`). Do podpowiedzi „rozbicie na drużyny” na stronie: f5, f10 i dw5 każdej drużyny są w `pokrycia` (pole 13), część gościa w każdym oknie = `pokrycia_okna` − część gospodarza. H2H nie ma rozbicia (wspólne mecze) |

**Łączenie drużyn w oknach** (jak w starych pokryciach): w każdym oknie trafienia i mecze obu drużyn się sumują.
Gospodarz wnosi swoje mecze, gość swoje, zawsze z perspektywy dzisiejszej roli: zdarzenie „gospodarz poniżej 4,5
celnego” liczy u gospodarza jego celne strzały, a u gościa celne strzały jego rywali. Przykład: f10 = 7/10 + 6/10 →
`[13, 20]`.

**Jedno zdarzenie = jeden wiersz (od 2026-12-04).** Superbet wystawia niektóre zdarzenia w dwóch rynkach, np.
„Gospodarz – liczba goli” z linią 0,5 i „Gospodarz strzeli gola” (także w połowach). Po mapowaniu to te same gole
drużyny powyżej/poniżej 0,5, więc model zostawia jedną linię: z lepszym kursem (przy równym pierwszą z oferty).

**Mała próba (od 2026-12-03, wersja testowa):** zdarzenia z flagą `mala_proba` nie trafiają do `typy.json`
(wewnętrznie liczą się do kalibracji). Flaga zostaje w schemacie na wypadek powrotu.

**Pewność przy zwrocie.** Gdy zdarzenie może skończyć się zwrotem (handicap 0, linia 9,0, ćwiartki),
`pewnosc` to szansa wygranej **pod warunkiem, że nie ma zwrotu** (połowa wygranej liczy się za pół).
Dzięki temu `uczciwy = 1 / pewnosc` jest dokładnym kursem bez straty i bez zysku, a znak `value`
mówi prawdę. Oczekiwany zysk na 1j to `(1 − zwrot) × value`. Przy liniach x,5 `zwrot = 0`.

**Value i ukrywanie.** Projekt mówi: zdarzenia z value poniżej −5% są ukryte z kuponów, widoczne w meczu.
Próg liczy strona z `value` albo `value_12`, zależnie od przełącznika podatku.

**Flagi** (stała lista, strona może dostać nową wartość i ma ją wtedy pokazać jako tekst):

| Flaga | Znaczenie |
| --- | --- |
| `brak_rynku` | brak kontroli rynkiem: Pinnacle nie wycenia tej statystyki w tym meczu (pewność z samego modelu) |
| `rozbieznosc` | model i rynek mocno się różnią (ponad 10 pp. na głównej linii); pewność jest bliżej rynku, ale typ wymaga ostrożności |
| `brak_statystyk` | liga lub drużyna bez statystyk tej kategorii: `pewnosc = null` albo pewność oparta wyłącznie na rynku |
| `mala_proba` | mało danych: mniej niż 8 meczów jednej z drużyn w ostatnim roku (pewność mocno ściągnięta do średniej ligi) albo rynek połowy statystyki, dla której nie mamy danych z połów ani kursów rynku na połowę |
| `podejrzane` | value (podatek 0%) powyżej +25%, którego nie potwierdza szansa Pinnacle (brak jej albo jej value < +10%): typ do sprawdzenia, nie trafia do kuponów apki |
| `kurs_spadl` | rezerwa na przyszłość (zmiana kursu między przebiegami) |

**Bezpieczniki pewności** (anty-cel projektu: fałszywa pewność). Bez kontroli rynkiem (`brak_rynku`) pewność
jest obcięta do 0,85. Przy `rozbieznosc` pewność nie przekracza `p_rynek` + 0,05 (bez kursu Pinnacle tego
zdarzenia: 0,85). Pole `p_model` zostaje bez obcięcia, żeby było widać, co mówił sam model.

**Kupony apki** (decyzja z 2026-12-02): biorą wyłącznie zdarzenia z kontrolą rynkiem, czyli bez flag
`brak_rynku`, `brak_statystyk` i `podejrzane`.

**Pokrycia** (`int[14]` albo `null`, gdy brak statystyki w historii):

```
[g5_traf, g5_n, g10_traf, g10_n, g_dom_traf, g_dom_n,      gospodarz: ostatnie 5, ostatnie 10, ostatnie 5 u siebie
 a5_traf, a5_n, a10_traf, a10_n, a_wyj_traf, a_wyj_n,      gość: ostatnie 5, ostatnie 10, ostatnie 5 na wyjeździe
 h2h_traf, h2h_n]                                           mecze bezpośrednie z 5 lat
```

Trafienie liczymy tak, jakby to zdarzenie było zagrane w tamtym meczu, z perspektywy drużyny:
zdarzenie „gospodarz powyżej 4,5 rożnego” w meczu wyjazdowym gospodarza liczy jego własne rożne,
a dla gościa liczy rożne, które gość oddał rywalom. Zwrot nie wlicza się do `n`, połowa wygranej jest trafieniem.
`n` może być mniejsze niż 5/10, gdy historia jest krótsza.

### `model.kalibracja`

```jsonc
{"zrodlo": "backtest 2025/26 + rozliczone migawki", "typow": 184220, "od": "2025-08-01", "do": "2026-11-30",
 "grupy": {"gole": {"a": 0.02, "b": 0.97, "typow": 50210}, ...}}   // korekta logit(p') = a + b·logit(p)
```

Grupa z dopiskiem `+rynek` (np. `gole+rynek`) to zdarzenia z kontrolą rynkiem. Ich korektę liczymy wyłącznie
z rozliczonych migawek produkcyjnych, bo backtest historii nie ma kursów Pinnacle na rożne i kartki; do czasu
zebrania ~300 rozliczonych typów w grupie korekty dla niej nie ma (`a = 0`, `b = 1`).

Pełna tabela kalibracji (przedziały pewności i faktyczna skuteczność) jest w repo:
`data/kalibracja/tabela.csv`. Strona może pokazać wykres kalibracji z tego pliku (Etap 6 robi własny z kuponów).

### `symulator` (betbuilder, Etap 5)

Łączna szansa kilku zdarzeń z jednego meczu liczona jest symulacją. Model meczu, ten sam co dla
pojedynczych zdarzeń:

- **gole**: dwa rozkłady Poissona (gospodarz, gość) z poprawką Dixona–Colesa dla niskich wyników,
- **pozostałe statystyki: suma + podział.** Suma obu drużyn ma rozkład ujemny dwumianowy (`k`), a podział sumy
  między drużyny jest beta-dwumianowy ze średnią `g/(g+a)` i koncentracją `phi`. Dane pokazują, że rożne
  i strzały drużyn są skorelowane ujemnie (jedna dominuje), a kartki dodatnio (sędzia); ten model łapie oba,
  a niezależne rozkłady drużyn nie,
- **połowy**: każda jednostka (gol, rożny, kartka) trafia do 1. połowy z szansą `p1` (losowanie dwumianowe),
- **zależność między statystykami** (np. przewaga w strzałach ↔ przewaga w rożnych, więcej strzałów ↔ więcej
  goli): kopuła gaussowska na dwóch zmiennych na statystykę: `<stat>_suma` (ile się działo) i `<stat>_udzial`
  (kto dominował), z macierzą korelacji zmierzoną na resztach modelu w historii.

Wspólne dla pliku:

```jsonc
"symulator": {
  "wersja": 1,
  "losowania": 20000,
  "zmienne": ["gole_suma", "gole_udzial", "rozne_suma", "rozne_udzial", "kartki_suma", "kartki_udzial",
              "strzaly_suma", "strzaly_udzial", "celne_suma", "celne_udzial", "faule_suma", "faule_udzial"],
  "korelacje": [[1, 0.02, ...], ...]       // macierz korelacji kopuły, wiersze i kolumny wg "zmienne"
}
```

Na mecz (`mecze[].symulator`), tylko statystyki, które ten mecz ma:

```jsonc
"symulator": {
  "gole":    {"g": 0.82, "a": 1.61, "k": null, "phi": null, "p1": 0.44, "rho": -0.06},
  "rozne":   {"g": 4.1,  "a": 5.9,  "k": 95.0, "phi": 14.3, "p1": 0.49},
  "kartki":  {"g": 2.3,  "a": 1.9,  "k": 16.6, "phi": null, "p1": 0.40}
}
```

- `g`, `a`: średnia na mecz (90 min z doliczonym) gospodarza i gościa,
- `k`: rozproszenie sumy (ujemny dwumianowy, wariancja = μ + μ²/k); `null` = Poisson,
- `phi`: koncentracja podziału sumy (beta-dwumianowy); `null` = zwykły dwumianowy. Gole: zawsze `null`
  (gole losujemy z Poissona gospodarza i gościa osobno, z poprawką `rho`),
- `p1`: udział pierwszej połowy,
- `rho`: poprawka Dixona–Colesa (tylko gole).

**Jak Etap 5 ma liczyć łączną szansę betbuildera.** Gotowa implementacja w TypeScript jest w
[`symulator/`](../../symulator/) (bez zależności, działa w przeglądarce):
`szansaLaczna(zdarzenia, mecz, wspolne)` losuje `losowania` meczów, rozlicza każde zdarzenie tymi samymi
regułami co `beatbuka/rozliczenie.py` i zwraca

```
szansa = Π pewnosc_i × [ P_sym(wszystkie wchodzą) / Π P_sym(zdarzenie_i) ]
```

czyli pewności z `typy` (skalibrowane, z rynkiem) poprawione o zależność zmierzoną w symulacji, obcięte do
`min(pewnosc_i)`. Dla zdarzeń z różnych meczów zależność wynosi 1, więc to zwykły iloczyn.
Zdarzenie z `pewnosc = null` nie może wejść do kuponu.

**API `symulator/symulator.ts`** (TypeScript, bez zależności; test zgodności z Pythonem:
`node --experimental-strip-types --test symulator/symulator.test.ts`):

| Funkcja | Co robi |
| --- | --- |
| `zdarzenieZTypu(rynki, typ)` | wiersz `typy[]` + słownik `rynki` → `Zdarzenie` (`statystyka`, `zakres`, `podmiot`, `typ`, `wybor`, `linia`) |
| `szansaLaczna(zdarzenia, mecz.symulator, typy.symulator, {losowania?, ziarno?})` | `zdarzenia`: `[{zdarzenie, pewnosc}]` z jednego meczu → `{szansa, wspolczynnik, pSymRazem, pSymKazde}` |
| `symuluj(mecz.symulator, typy.symulator, n, ziarno)` | `n` wylosowanych meczów jako obiekty statystyk (`gole_g`, `gole_g_1p`, `rozne_a`, `kartki_sb_g`…) |
| `rozlicz(zdarzenie, statystyki)` | `W` / `P` / `Z` / `PW` / `PP` / `RECZNIE`, te same reguły co `beatbuka/rozliczenie.py` |

- `wspolczynnik` > 1: zdarzenia się wspierają (np. 1 i powyżej 5,5 rożnego gospodarza), < 1: wykluczają.
  Kurs orientacyjny betbuildera dla strony: iloczyn kursów × (1 / `wspolczynnik`), gdy bramka nie poda prawdziwego.
- Losowanie jest deterministyczne (`ziarno`, domyślnie 1), więc ten sam kupon ma zawsze tę samą szansę.
- Wydajność: 20 000 losowań to około 100–300 ms. Przy przeszukiwaniu wielu kombinacji jednego meczu losuj próbkę
  raz (`symuluj`) i rozliczaj na niej (`rozlicz`), zamiast wołać `szansaLaczna` dla każdej kombinacji.

## mecze/&lt;id&gt;.json (ekran Mecz)

```jsonc
{
  "format": 1, "id": 16090663, "liga": "puchar-hiszpania", "start_utc": "...",
  "gospodarz": "Antequera", "gosc": "Levante",
  "historia": {"g": "Antequera", "a": "Levante"},        // nazwy drużyn w historii (football-data / API-Football)
  "druzyny": {...},                                       // jak w typy.json: ligi źródłowe drużyn, liga liczenia meczu
  "forma": {
    "g": [ {"data": "2026-11-28", "liga": "hiszpania-3", "dom": true, "rywal": "Ceuta", "wynik": "W",
            "gole": [2, 1], "gole_1p": [1, 0], "rozne": [6, 3], "kartki": [2, 3], "strzaly": [14, 8],
            "celne": [5, 2], "faule": [11, 14], "spalone": null, "obrony": null} ],   // do 10 meczów, najnowsze pierwsze
    "a": [ ... ]
  },
  "h2h": [ {"data": "2024-01-07", "liga": "hiszpania-2", "gospodarz": "Levante", "gosc": "Antequera",
            "gole": [1, 1], "gole_1p": [0, 1], "rozne": [7, 4], "kartki": [3, 2], ...} ],     // 5 lat, najnowsze pierwsze
  "statystyki": {
    "rozne": {
      "g":    {"za": 5.4, "przeciw": 4.6, "za_dom": 6.1, "przeciw_dom": 4.0, "n": 10, "n_dom": 5},
      "a":    {"za": 5.0, "przeciw": 4.9, "za_wyj": 4.4, "przeciw_wyj": 5.6, "n": 10, "n_wyj": 5},
      "liga": {"gospodarz": 5.3, "gosc": 4.5, "n": 380},
      "model":  [4.4, 5.2],          // oczekiwane z samego modelu
      "rynek":  [4.0, 6.1],          // oczekiwane z kursów Pinnacle; null gdy brak
      "koncowe": [4.1, 5.9]          // to samo co typy.json: oczekiwane
    }
  }
}
```

- `forma.*[].wynik`: `W` / `R` / `P` z perspektywy drużyny; `gole`, `rozne` itd. jako `[drużyna, rywal]`
  (z perspektywy drużyny, nie gospodarza tamtego meczu), `dom`: czy grała u siebie.
- `h2h[]`: pary `[gospodarz, gość]` tamtego meczu, jak w historii.
- `statystyki`: średnie z ostatnich 10 meczów (`za`, `przeciw`), z ostatnich 5 u siebie / na wyjeździe
  oraz średnia ligi z bieżącego i poprzedniego sezonu. Kartki liczone jak w Superbecie (żółta 1, czerwona 2).
- Brak statystyki w lidze: pole statystyki ma `null`, a klucza statystyki może nie być w `statystyki`.

## Rozmiar (pomiar na ofercie z 2026-12-01: 79 meczów, 42 tys. zdarzeń)

`typy.json` ma około 530 zdarzeń na mecz: ~7,5 MB surowego JSON i ~1,1 MB po gzip. To plik dla skryptu
budującego stronę (Etap 4 robi z niego własne, odchudzone pliki), a nie do pobierania wprost na telefonie.
Pliki `mecze/<id>.json` mają po 5–10 kB. Precyzja: pewności 4 miejsca po przecinku, value i szanse 3,
uczciwy kurs 2.
