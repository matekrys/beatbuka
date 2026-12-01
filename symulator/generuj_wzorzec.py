"""Generuje symulator/wzorzec.json: szanse liczone w Pythonie (dokładnie i symulacją) do testu wersji TS.

Uruchom z katalogu repo: python symulator/generuj_wzorzec.py
"""
import json
from pathlib import Path

import numpy as np

from beatbuka.model import rozklady as R
from beatbuka.model import symulator as S
from beatbuka.rozliczenie import Zdarzenie as Z

MECZ = {
    "gole": {"g": 1.9, "a": 0.95, "k": None, "phi": None, "p1": 0.44, "rho": 0.0},
    "rozne": {"g": 6.4, "a": 3.9, "k": 72.0, "phi": 12.4, "p1": 0.48},
    "kartki": {"g": 1.8, "a": 2.3, "k": 15.0, "phi": None, "p1": 0.40},
    "strzaly": {"g": 16.5, "a": 9.8, "k": 72.0, "phi": 24.7, "p1": 0.47},
    "celne": {"g": 5.6, "a": 3.2, "k": 47.0, "phi": 50.0, "p1": 0.47},
}
POJEDYNCZE = [
    Z("gole", "mecz", "suma", "1x2", "1"), Z("gole", "mecz", "suma", "ou", "pow", 2.5),
    Z("gole", "1p", "suma", "ou", "pow", 0.5), Z("gole", "mecz", "suma", "btts", "tak"),
    Z("rozne", "mecz", "suma", "ou", "pow", 9.5), Z("rozne", "mecz", "g", "ou", "pow", 5.5),
    Z("rozne", "mecz", "suma", "1x2", "1"), Z("rozne", "1p", "suma", "ou", "pow", 4.5),
    Z("kartki", "mecz", "suma", "ou", "pow", 3.5), Z("strzaly", "mecz", "a", "ou", "pow", 9.5),
    Z("celne", "mecz", "suma", "ou", "pow", 8.5), Z("gole", "mecz", "suma", "handicap_azj", "1", -0.75),
]
LACZNE = [
    [Z("gole", "mecz", "suma", "1x2", "1"), Z("rozne", "mecz", "g", "ou", "pow", 5.5)],
    [Z("gole", "mecz", "suma", "ou", "pow", 2.5), Z("celne", "mecz", "suma", "ou", "pow", 8.5)],
    [Z("gole", "mecz", "suma", "1x2", "1"), Z("gole", "mecz", "suma", "ou", "pow", 2.5),
     Z("kartki", "mecz", "suma", "ou", "pow", 3.5)],
]


def main():
    root = Path(__file__).resolve().parents[1]
    wsp_p = root / "data/model/symulator.json"
    wsp = json.loads(wsp_p.read_text(encoding="utf-8")) if wsp_p.exists() else S.wspolne_domyslne()
    poj = []
    for z in POJEDYNCZE:
        p = MECZ[z.statystyka]
        r = R.Rozklad(p["g"], p["a"], p["k"], p["p1"], 0.0, p["phi"])
        poj.append({"zdarzenie": z.__dict__, "p": R.pewnosc_i_zwrot(R.szanse(z, R.macierze(z.statystyka, r)))[0]})
    rng = np.random.default_rng(1)
    probka = S.symuluj(MECZ, wsp, 200000, rng)
    lacz = []
    for zs in LACZNE:
        traf = [S.wyniki(z, probka) >= 0.75 for z in zs]
        lacz.append({"zdarzenia": [z.__dict__ for z in zs], "p_razem": float(np.logical_and.reduce(traf).mean()),
                     "p_kazde": [float(t.mean()) for t in traf]})
    out = {"mecz": MECZ, "wspolne": wsp, "pojedyncze": poj, "laczne": lacz}
    (root / "symulator/wzorzec.json").write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
