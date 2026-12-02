import numpy as np
import pytest

from beatbuka.model import historia as H
from beatbuka.model import porownanie as PO
from beatbuka.rozliczenie import Zdarzenie as Z


def test_v1_najslabsze_ogniwo_i_laplace(W):
    w = []
    # gospodarz A: 10 meczów, w każdym 3 gole (pow 2,5 zawsze); gość B: 10 meczów, 1 gol (nigdy)
    for k in range(10):
        w.append(W(f"2025-09-{k + 1:02d}", "anglia-1", "A", f"X{k}", 2, 1))
        w.append(W(f"2025-09-{k + 1:02d}", "anglia-1", f"Y{k}", "B", 1, 0))
    w.append(W("2025-10-01", "anglia-1", "A", "B", 0, 0))
    h = H.zbuduj(sorted(w, key=lambda r: (r["data"], r["gospodarz"])))
    i = h.n - 1
    o = PO.okna(h, i)
    z = Z("gole", "mecz", "suma", "ou", "pow", 2.5)
    # okna B: 0/5 i 0/10 -> min = (0+1)/(10+2)
    assert PO.pewnosc_v1(z, o) == pytest.approx(1 / 12)
    zp = Z("gole", "mecz", "suma", "ou", "pon", 2.5)
    # okna A: 0/5 -> 1/7, 0/10 -> 1/12: minimum 1/12
    assert PO.pewnosc_v1(zp, o) == pytest.approx(1 / 12)
    # remis (pon 0,5 dla gospodarza nie ma sensu) -> pow 0,5: A zawsze strzela, B nigdy nie traci... okna B 10/10
    assert PO.pewnosc_v1(Z("gole", "mecz", "suma", "ou", "pow", 0.5), o) == pytest.approx(6 / 7)


def test_v1_bez_formy_to_zero(W):
    h = H.zbuduj([W("2025-10-01", "anglia-1", "A", "B", 0, 0)])
    assert PO.pewnosc_v1(Z("gole", "mecz", "suma", "ou", "pon", 2.5), PO.okna(h, 0)) == 0.0


def test_beam_w_przedziale_jedno_na_mecz():
    kand = [{"mecz": 1, "kurs": 1.5, "p": 0.8}, {"mecz": 1, "kurs": 1.6, "p": 0.79},
            {"mecz": 2, "kurs": 1.8, "p": 0.7}, {"mecz": 3, "kurs": 2.2, "p": 0.6}]
    k = PO.beam(kand, 2.5, 3.5, "p")
    assert {c["mecz"] for c in k} == {1, 2} and len(k) == 2
    kurs = np.prod([c["kurs"] for c in k])
    assert 2.5 <= kurs <= 3.5
