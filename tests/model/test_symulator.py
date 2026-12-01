import json
import shutil
import subprocess
from pathlib import Path

import numpy as np
import pytest

from beatbuka.model import rozklady as R
from beatbuka.model import symulator as S
from beatbuka.rozliczenie import Zdarzenie as Z

ROOT = Path(__file__).resolve().parents[2]
MECZ = {"gole": {"g": 1.7, "a": 1.0, "k": None, "phi": None, "p1": 0.44},
        "rozne": {"g": 6.0, "a": 4.0, "k": 70.0, "phi": 12.0, "p1": 0.48}}


def test_marginesy_symulacji_zgodne_z_rozkladami():
    pr = S.symuluj(MECZ, S.wspolne_domyslne(), 40000, np.random.default_rng(1))
    for s, z in (("gole", Z("gole", "mecz", "suma", "ou", "pow", 2.5)), ("rozne", Z("rozne", "mecz", "g", "ou", "pow", 5.5)),
                 ("rozne", Z("rozne", "1p", "suma", "ou", "pow", 4.5))):
        p = MECZ[s]
        dok = R.szanse(z, R.macierze(s, R.Rozklad(p["g"], p["a"], p["k"], p["p1"], 0.0, p["phi"])))[0]
        sym = (S.wyniki(z, pr) == 1).mean()
        assert sym == pytest.approx(dok, abs=0.012)


def test_wspolczynnik_zaleznosci():
    wsp = S.wspolne_domyslne()
    # te same zdarzenia: pow 1,5 i pow 0,5 -> razem = pow 1,5, współczynnik = 1/P(pow 0,5) > 1
    zd = [(Z("gole", "mecz", "suma", "ou", "pow", 1.5), 0.7), (Z("gole", "mecz", "suma", "ou", "pow", 0.5), 0.9)]
    w = S.szansa_laczna(zd, MECZ, wsp, 20000, np.random.default_rng(2))
    assert w["wspolczynnik"] > 1 and w["szansa"] <= 0.7
    # wykluczające się: pow 2,5 i pon 1,5 -> 0
    zd = [(Z("gole", "mecz", "suma", "ou", "pow", 2.5), 0.5), (Z("gole", "mecz", "suma", "ou", "pon", 1.5), 0.3)]
    assert S.szansa_laczna(zd, MECZ, wsp, 5000, np.random.default_rng(3))["szansa"] == 0


@pytest.mark.skipif(shutil.which("node") is None, reason="brak Node")
def test_symulator_ts():
    r = subprocess.run(["node", "--experimental-strip-types", "--test", "symulator/symulator.test.ts"], cwd=ROOT,
                       capture_output=True, text=True, timeout=300)
    assert r.returncode == 0, r.stdout[-3000:] + r.stderr[-2000:]
