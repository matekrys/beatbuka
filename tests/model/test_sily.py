import numpy as np
import pytest

from beatbuka.model import historia as H
from beatbuka.model import sily as S


def _liga(W, rng, liga, druzyny, atak, obrona, start, kolejki=4, baza=(1.5, 1.2)):
    wiersze = []
    d0 = np.datetime64(start, "D")
    for k in range(kolejki):
        for i, g in enumerate(druzyny):
            for j, a in enumerate(druzyny):
                if i == j:
                    continue
                dz = str(d0 + np.timedelta64(k * 60 + i, "D"))
                wiersze.append(W(dz, liga, g, a, rng.poisson(baza[0] * atak[i] * obrona[j]),
                                 rng.poisson(baza[1] * atak[j] * obrona[i])))
    return wiersze


def test_odtwarza_sily_z_danych_syntetycznych(W):
    rng = np.random.default_rng(1)
    druz = [f"T{i}" for i in range(8)]
    atak = np.array([1.6, 1.3, 1.1, 1.0, 1.0, 0.9, 0.8, 0.6])
    obr = np.array([0.6, 0.8, 0.9, 1.0, 1.0, 1.1, 1.3, 1.5])
    wiersze = _liga(W, rng, "anglia-1", druz, atak, obr, "2024-08-01", kolejki=6)
    h = H.zbuduj(sorted(wiersze, key=lambda r: r["data"]))
    s = S.dopasuj(h, "gole", np.datetime64("2027-01-01"), c0=2.0, poltrwanie=10000)
    est_a = np.array([s.atak[h.druzyna("anglia-1", d)] for d in druz])
    est_o = np.array([s.obrona[h.druzyna("anglia-1", d)] for d in druz])
    assert np.corrcoef(est_a, atak)[0, 1] > 0.9
    assert np.corrcoef(est_o, obr)[0, 1] > 0.9
    bh, ba = s.baza["anglia-1"]
    assert bh == pytest.approx(1.5, rel=0.15) and ba == pytest.approx(1.2, rel=0.15)


def test_mala_proba_sciaga_do_sredniej(W):
    wiersze = [W(f"2025-0{m}-01", "anglia-1", "X", "Y", 1, 1) for m in range(1, 10)]
    wiersze += [W(f"2025-0{m}-02", "anglia-1", "Y", "X", 1, 1) for m in range(1, 10)]
    wiersze += [W(f"2025-0{m}-03", "anglia-1", "X", "Z", 1, 1) for m in range(1, 10)]
    wiersze += [W(f"2025-0{m}-04", "anglia-1", "Z", "Y", 1, 1) for m in range(1, 10)]
    wiersze += [W("2025-09-20", "anglia-1", "Nowy", "X", 6, 0)]
    h = H.zbuduj(sorted(wiersze, key=lambda r: r["data"]))
    s = S.dopasuj(h, "gole", np.datetime64("2025-10-01"), c0=8.0)
    nowy = h.druzyna("anglia-1", "Nowy")
    assert 1.0 < s.atak[nowy] < 2.5            # 6 goli w 1 meczu przy średniej 1: daleko od 6
    s0 = S.dopasuj(h, "gole", np.datetime64("2025-10-01"), c0=0.01)
    assert s0.atak[nowy] > s.atak[nowy]


def test_bez_przyszlosci(W):
    wiersze = [W("2025-08-01", "anglia-1", "A", "B", 1, 0)] * 40 + [W("2025-12-01", "anglia-1", "A", "B", 9, 0)]
    wiersze = [dict(r, data=f"2025-08-{i % 28 + 1:02d}") for i, r in enumerate(wiersze[:-1])] + [wiersze[-1]]
    h = H.zbuduj(sorted(wiersze, key=lambda r: r["data"]))
    s = S.dopasuj(h, "gole", np.datetime64("2025-12-01"))
    assert s.n_mecze[h.druzyna("anglia-1", "A")] == 40


def test_sila_lig_z_pucharu(W):
    rng = np.random.default_rng(3)
    mocna = [f"M{i}" for i in range(6)]
    slaba = [f"S{i}" for i in range(6)]
    w = _liga(W, rng, "anglia-1", mocna, np.ones(6), np.ones(6), "2024-08-01")
    w += _liga(W, rng, "anglia-2", slaba, np.ones(6), np.ones(6), "2024-08-01")
    # puchar: mocni gromią słabych
    for k in range(30):
        g, a = mocna[k % 6], slaba[(k * 5) % 6]
        w.append(W(f"2025-0{1 + k % 9}-1{k % 9}", "puchar-anglia", g, a, rng.poisson(2.6), rng.poisson(0.6)))
    h = H.zbuduj(sorted(w, key=lambda r: r["data"]))
    s = S.dopasuj(h, "gole", np.datetime64("2026-01-01"))
    assert s.s_atak["anglia-1"] > s.s_atak["anglia-2"]
    assert s.s_obr["anglia-1"] < s.s_obr["anglia-2"]
    mu = s.mu("puchar-anglia", h.druzyna("anglia-1", "M0"), h.druzyna("anglia-2", "S0"))
    assert mu[0] > 1.6 and mu[1] < 1.0
    # mecz ligowy dwóch przeciętnych drużyn tej samej ligi ≈ baza ligi
    mu = s.mu("anglia-2", h.druzyna("anglia-2", "S1"), h.druzyna("anglia-2", "S2"))
    assert mu[0] == pytest.approx(s.baza["anglia-2"][0], rel=0.25)


def test_puchar_dwoch_druzyn_z_ligi_to_mecz_ligowy(W):
    """Regresja 2026-12-02: Como–Cremonese w Pucharze Włoch dostawało 1,6 gola (średnia pucharu i siła lig)."""
    rng = np.random.default_rng(4)
    dr = [f"I{i}" for i in range(6)]
    w = _liga(W, rng, "wlochy-1", dr, np.ones(6), np.ones(6), "2024-08-01")
    w += [W(f"2025-0{1 + k % 9}-2{k % 8}", "puchar-wlochy", dr[k % 6], f"C{k}", 3, 0, rozne_g=9, rozne_a=1)
          for k in range(12)]
    h = H.zbuduj(sorted(w, key=lambda r: r["data"]))
    for stat in ("gole", "rozne"):
        s = S.dopasuj(h, stat, np.datetime64("2026-01-01")) if stat == "gole" else None
        if s is None:
            continue
        g, a = h.druzyna("wlochy-1", "I0"), h.druzyna("wlochy-1", "I1")
        assert s.mu("puchar-wlochy", g, a) == pytest.approx(s.mu("wlochy-1", g, a))
