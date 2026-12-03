# Model pokryć kontra model statystyczny (sezon 2025/26)

Te same mecze lig z football-data i te same 162 938 zdarzenia (1X2, podwójna szansa, gole 1,5/2,5/3,5, BTTS, rożne 8,5–10,5, kartki 3,5/4,5, celne drużyny poniżej 4,5). Bez wycieku przyszłości. Model statystyczny bez rynku i bez korekty kalibracji, Model pokryć: średnia pokryć z okien f5, f10, dw5, dw10, H2H (od 3 meczów), górna połowa.

## Kalibracja: zapowiadana pewność kontra skuteczność

| Przedział | Statystyczny: typów | zapowiedź | skuteczność | Pokryć: typów | zapowiedź | skuteczność |
| --- | --- | --- | --- | --- | --- | --- |
| 0–10% | 298 | 7,8% | 5,0% | 834 | 6,9% | 18,2% |
| 10–20% | 4803 | 16,7% | 18,1% | 6826 | 15,7% | 23,2% |
| 20–30% | 19406 | 25,7% | 26,5% | 16507 | 25,1% | 29,2% |
| 30–40% | 22931 | 35,2% | 36,0% | 23867 | 34,8% | 36,7% |
| 40–50% | 31322 | 45,2% | 45,6% | 29249 | 44,8% | 46,0% |
| 50–60% | 32258 | 54,8% | 54,6% | 30856 | 54,6% | 53,7% |
| 60–70% | 24959 | 64,8% | 64,3% | 26824 | 64,5% | 63,0% |
| 70–80% | 21299 | 74,3% | 73,4% | 18875 | 74,2% | 70,5% |
| 80–90% | 5354 | 83,4% | 81,7% | 7996 | 83,5% | 76,3% |
| 90–100% | 308 | 92,1% | 94,8% | 1104 | 92,4% | 80,7% |

Brier: statystyczny 0.2217, pokryć 0.2279. Log-loss: statystyczny 0.6338, pokryć 0.6493 (pokrycia dają czasem 0% albo 100%, co log-loss mocno karze). Mniej = lepiej.

Pewność ≥ 70%: statystyczny 26961 typów, skuteczność 75,3%; pokryć 27975 typów, skuteczność 72,6%.

## Kupony (algorytm strony, kursy średnie rynku z football-data, 1X2 i gole 2,5, podatek 12%)

| Model | Przedział | Kuponów | Trafione | Skuteczność | Śr. zapowiedź | Bilans (j) |
| --- | --- | --- | --- | --- | --- | --- |
| Pokryć | 2,5–3,5 | 243 | 75 | 30,9% | 52,2% | -54,5 |
| Pokryć | 3,5–5 | 233 | 52 | 22,3% | 45,6% | -56,5 |
| Pokryć | 5–10 | 236 | 36 | 15,3% | 38,1% | -54,2 |
| Pokryć | 100+ | 214 | 2 | 0,9% | 7,6% | -23,5 |
| Statystyczny | 2,5–3,5 | 237 | 73 | 30,8% | 45,0% | -63,9 |
| Statystyczny | 3,5–5 | 235 | 53 | 22,6% | 35,4% | -59,1 |
| Statystyczny | 5–10 | 233 | 29 | 12,4% | 27,9% | -96,8 |
| Statystyczny | 100+ | 210 | 0 | 0,0% | 2,9% | -210,0 |
| Statystyczny + rynek | 2,5–3,5 | 112 | 33 | 29,5% | 37,4% | -35,3 |
| Statystyczny + rynek | 3,5–5 | 111 | 26 | 23,4% | 27,3% | -26,4 |
| Statystyczny + rynek | 5–10 | 111 | 20 | 18,0% | 19,4% | -20,0 |
| Statystyczny + rynek | 100+ | 97 | 0 | 0,0% | 1,1% | -97,0 |


