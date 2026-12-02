# Kontrakt: wersja testowa modelu (data/wyjscie-test/ na gałęzi `dane`)

Wersja testowa = model z ostatnio zmienionej gałęzi `test/*`, która zmienia model, kupony albo konfigurację rynków
(ścieżki w `beatbuka/model/wersja_testowa.py`, `SCIEZKI_MODELU`). Liczona na tym samym wejściu co wersja główna
(oferta, migawka kursów, historia, kalibracja produkcyjna z tego samego przebiegu), bez zapisu kalibracji i bez bramki.
Powstaje w „Pobierz dane” po modelu głównym oraz w workflow „Model testowy” (push na `test/**`, usunięcie gałęzi,
przycisk). Gdy gałęzi testowej nie ma albo nie zmienia modelu, katalogu `data/wyjscie-test/` nie ma.

```
data/wyjscie-test/typy.json        ten sam format co data/wyjscie/typy.json (docs/kontrakty/typy.md)
data/wyjscie-test/mecze/<id>.json  jak data/wyjscie/mecze/
data/wyjscie-test/model.json       raport przebiegu modelu testowego
data/wyjscie-test/galaz.json       skąd jest wersja testowa
data/wyjscie-test/porownanie.json  porównanie z wersją główną (ekran „Porównanie”)
data/wyjscie-test/porownanie.md    to samo dla ludzi
data/wyjscie-test/backtest.md      opcjonalnie: backtest stara vs nowa (z reports/porownania/<galaz>.md na gałęzi)
```

## galaz.json

```jsonc
{"format": 1, "galaz": "test/model-demo", "commit": "<pełny sha>", "czas_commita": "2026-12-02T20:02:53+00:00",
 "wygenerowano": "2026-12-02T20:05:12+00:00", "z_przebiegu": "<czas_utc z data/wyjscie/przebieg.json>",
 "zmienione_pliki": ["data/model/parametry.json"],
 "uruchomiono": "2026-12-02T20:05:10+00:00",
 "wejscie": {"main": "73d9784…", "oferta_z": "2026-12-02T19:42:56+00:00", "typy_glowne_z": "2026-12-02T19:45:43+00:00"},
 "backtest": "backtest.md"}          // tylko gdy jest raport backtestu
```

Pliki wejścia (oferta.json, przebieg.json, migawka-kursow.json) nie są kopiowane: są te same co w data/wyjscie/.
Strona bierze wyjście testowe, gdy `galaz` = budowana gałąź test/* i `commit` = jej HEAD. Workflow „Model testowy”
po publikacji uruchamia workflow „Strona”; po „Pobierz dane” Strona rusza sama.

## porownanie.json (format 1)

```jsonc
{
  "format": 1, "wygenerowano": "…",
  "glowna":  {"mecze": 136, "typy": 69754, "z_pewnoscia": 64112, "w_puli": 2771, "podejrzane": 862, "wygenerowano": "…", "model": "3.1"},
  "testowa": {… to samo …},
  "tylko_w_glownej": 0, "tylko_w_testowej": 0,              // zdarzenia obecne tylko w jednej wersji
  "zmiany_pewnosci": {"ponad_2_pp": 1477, "ponad_5_pp": 314, "ponad_10_pp": 59, "w_gore_ponad_2_pp": 697,
                      "w_dol_ponad_2_pp": 780, "bez_zmian": 25723, "pewnosc_znikla": 0, "pewnosc_doszla": 0},
  "najwieksze_zmiany_pewnosci": [Zmiana, …],                // 20, malejąco po |zmiana_pp|
  "najwieksze_zmiany_value":    [Zmiana, …],                // 20, malejąco po |zmiana_value_pp|
  "pula_kuponowa": {"prog": 0.7, "weszly_liczba": 12, "wypadly_liczba": 12, "weszly": [Typ, …], "wypadly": [Typ, …]},
  "kupony": {"przedzialy": ["2,5–3,5", "3,5–5", "5–10", "100+"],
             "glowna":  {"2,5–3,5": Kupon | null, …},
             "testowa": {"2,5–3,5": Kupon | null, …},
             "blad": "…"}                                    // tylko gdy kuponów nie dało się policzyć
}
```

- **Typ**: `{mecz_id, mecz, liga, etykieta, kurs, pewnosc, value, flagi}` (wartości z wersji, w której typ jest w puli).
- **Zmiana**: Typ z wersji testowej + `pewnosc_stara`, `pewnosc_nowa`, `value_stare`, `value_nowe` (ułamki),
  `zmiana_pp`, `zmiana_value_pp` (punkty procentowe), `flagi_stare`, `flagi_nowe`.
- **Kupon**: `{kurs, szansa, value, zdarzenia: [{mecz, rynek, kurs, pewnosc}]}`. Najlepszy kupon dzienny apki w
  przedziale, liczony kodem kuponów danej wersji (`kupony/cli.ts`), z tymi samymi zadaniami co bramka.
- **Pula kuponowa** (reguły Etapu 5): pewność ≥ 0,70, pokrycia obu drużyn, bez flag `brak_rynku`,
  `brak_statystyk`, `podejrzane`, `mala_proba`. Listy `weszly` i `wypadly` mają do 50 pozycji (liczby są pełne).

Ręcznie: `python -m beatbuka model --wersja-testowa` (u siebie, po `git fetch`) albo
`python -m beatbuka model --porownaj-z <katalog z typy.json innej wersji>`.
