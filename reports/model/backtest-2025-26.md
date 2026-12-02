# Backtest modelu: sezon 2025/26

Prognozy co tydzień z meczów sprzed poniedziałku (bez wycieku przyszłości), ligi z football-data. Parametry dobrane na sezonie 2024/25, ocena na 2025-08-01..2026-05-31: **470 476 typów**.

## Trafność i porównanie ze średnią ligi

Log-loss: im mniej, tym lepiej. „Średnia ligi” to ten sam rozkład bez sił drużyn (każdy mecz jak mecz dwóch przeciętnych drużyn tej ligi). Zysk modelu = o ile log-loss spada względem średniej ligi.

| Grupa | Typów | Śr. pewność | Skuteczność | Log-loss | Średnia ligi | Zysk | Po korekcie |
| --- | --- | --- | --- | --- | --- | --- | --- |
| celne | 41195 | 53.7% | 53.9% | 0.5855 | 0.6081 | +3.7% | 0.5855 |
| faule | 17655 | 55.3% | 55.0% | 0.5510 | 0.5817 | +5.3% | 0.5495 |
| gole (O/U, BTTS) | 94536 | 48.2% | 48.8% | 0.5430 | 0.5527 | +1.8% | 0.5429 |
| kartki | 53768 | 55.4% | 50.8% | 0.5485 | 0.5524 | +0.7% | 0.5413 |
| rożne | 117700 | 44.3% | 44.4% | 0.5964 | 0.6152 | +3.1% | 0.5964 |
| strzały | 58850 | 47.6% | 48.6% | 0.5567 | 0.5979 | +6.9% | 0.5564 |
| wynik (1X2, DC, AH) | 86772 | 48.2% | 48.2% | 0.5741 | 0.6022 | +4.7% | 0.5740 |

## Kalibracja (deklarowana pewność kontra skuteczność)

| Grupa | 0–10% | 10–20% | 20–30% | 30–40% | 40–50% | 50–60% | 60–70% | 70–80% | 80–90% | 90–100% |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| celne | 11% (147) | 17% (2505) | 26% (4850) | 35% (5530) | 45% (5363) | 55% (4901) | 66% (5930) | 75% (6474) | 84% (4445) | 95% (1050) |
| faule | 5% (156) | 13% (1153) | 22% (1732) | 31% (2004) | 44% (2202) | 54% (2472) | 66% (2532) | 77% (2414) | 88% (2002) | 95% (988) |
| gole (O/U, BTTS) | 9% (5263) | 15% (11825) | 25% (11348) | 36% (11840) | 45% (9861) | 56% (9154) | 67% (11162) | 75% (11982) | 86% (6360) | 94% (5741) |
| kartki | 5% (575) | 9% (3442) | 18% (5567) | 27% (6743) | 38% (6626) | 49% (6888) | 61% (6598) | 72% (6128) | 85% (8190) | 92% (3011) |
| rożne | 9% (5270) | 15% (10737) | 25% (16888) | 35% (18960) | 45% (18071) | 55% (17421) | 65% (15343) | 74% (11293) | 84% (3480) | 94% (237) |
| strzały | 7% (2854) | 15% (6734) | 26% (7708) | 36% (7261) | 47% (7155) | 56% (6872) | 66% (6829) | 76% (6582) | 85% (4995) | 94% (1860) |
| wynik (1X2, DC, AH) | 6% (883) | 15% (6147) | 25% (17487) | 35% (13511) | 44% (12389) | 56% (6976) | 66% (8091) | 74% (12601) | 86% (5889) | 94% (2798) |

W komórce: faktyczna skuteczność typów z tego przedziału pewności (liczba typów). Idealnie skuteczność mieści się w przedziale. Korekta skali (logit p' = a + b·logit p):

| Grupa | a | b | Typów |
| --- | --- | --- | --- |
| celne | +0.010 | 0.997 | 41195 |
| faule | -0.038 | 1.135 | 17655 |
| gole (O/U, BTTS) | +0.035 | 1.007 | 94536 |
| kartki | -0.274 | 1.142 | 53768 |
| rożne | +0.001 | 0.997 | 117700 |
| strzały | +0.056 | 1.013 | 58850 |
| wynik (1X2, DC, AH) | +0.004 | 1.037 | 86772 |

b < 1 oznacza, że model był zbyt pewny siebie i korekta ściąga pewności do środka.

## ROI na kursach zamknięcia (sam model, bez rynku)

Zakład 1j na każde zdarzenie z value powyżej progu, liczone na kursach zamknięcia z football-data (średnia rynku albo Pinnacle). Kursy zamknięcia to najtrudniejszy możliwy przeciwnik: model, który ich nie bije, nie musi być bezużyteczny przy kursach Superbetu, ale nie jest „maszynką do value”.

| Rynek | Kursy | Próg value | Zakładów | ROI |
| --- | --- | --- | --- | --- |
| 1X2 | pinnacle | 0% | 3464 | -11.1% |
| 1X2 | pinnacle | 5% | 2542 | -12.8% |
| 1X2 | pinnacle | 10% | 1882 | -15.5% |
| 1X2 | srednia | 0% | 6710 | -15.6% |
| 1X2 | srednia | 5% | 4749 | -17.3% |
| 1X2 | srednia | 10% | 3420 | -16.9% |
| AH | srednia | 0% | 4073 | -6.3% |
| AH | srednia | 5% | 2806 | -5.7% |
| AH | srednia | 10% | 1843 | -4.1% |
| O/U 2,5 | srednia | 0% | 3406 | -8.4% |
| O/U 2,5 | srednia | 5% | 1908 | -8.8% |
| O/U 2,5 | srednia | 10% | 1032 | -8.0% |

## Parametry wybrane na 2024/25

```
historia: 32965 meczów, 1423 drużyn
rozproszenie rozne: k=71.9, φ=12.4
rozproszenie kartki: k=14.9, φ=None
rozproszenie strzaly: k=72.0, φ=24.7
rozproszenie celne: k=46.9, φ=49.9
rozproszenie faule: k=110.8, φ=427.7
siły gole: c0=6.0, półtrwanie=240.0 dni (log-loss 0.5427)
siły rozne: c0=12.0, półtrwanie=240.0 dni (log-loss 0.5929)
siły kartki: c0=12.0, półtrwanie=240.0 dni (log-loss 0.5551)
siły strzaly: c0=3.0, półtrwanie=120.0 dni (log-loss 0.5546)
siły celne: c0=6.0, półtrwanie=240.0 dni (log-loss 0.5794)
siły faule: c0=6.0, półtrwanie=120.0 dni (log-loss 0.5673)
ρ Dixona–Colesa: -0.08
kartki log-loss: ujemny dwumianowy 0.5551, Poisson 0.5591
```
