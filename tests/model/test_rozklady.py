import numpy as np
import pytest

from beatbuka.model import rozklady as R
from beatbuka.rozliczenie import Zdarzenie, rozlicz

Z = Zdarzenie


def p(z, m):
    return R.szanse(z, m)


def test_rynki_sumuja_sie_do_jedynki():
    m = R.macierze("gole", R.Rozklad(1.7, 1.1, None, 0.44, -0.08))
    assert m.mecz.sum() == pytest.approx(1)
    assert m.p1.sum() == pytest.approx(1) and m.p2.sum() == pytest.approx(1)
    assert m.polowy.sum() == pytest.approx(1, abs=1e-6)
    x12 = sum(p(Z("gole", "mecz", "suma", "1x2", w), m)[0] for w in "1X2")
    assert x12 == pytest.approx(1)
    ou = p(Z("gole", "mecz", "suma", "ou", "pow", 2.5), m)[0] + p(Z("gole", "mecz", "suma", "ou", "pon", 2.5), m)[0]
    assert ou == pytest.approx(1)
    dok = sum(p(Z("gole", "mecz", "suma", "dokladny", f"{g}:{a}"), m)[0] for g in range(16) for a in range(16))
    assert dok == pytest.approx(1, abs=1e-6)
    hm = sum(p(Z("gole", "mecz", "suma", "polowa_mecz", f"{x}/{y}"), m)[0] for x in "1X2" for y in "1X2")
    assert hm == pytest.approx(1, abs=1e-6)
    kp = sum(p(Z("gole", "mecz", "suma", "ktora_polowa", w), m)[0] for w in ("1p", "2p", "X"))
    assert kp == pytest.approx(1, abs=1e-6)


def test_polowy_przerzedzanie():
    m = R.macierze("rozne", R.Rozklad(6.0, 4.0, 12.0, 0.45))
    i = np.arange(m.mecz.shape[0])
    assert m.p1.sum(axis=1) @ i == pytest.approx(6.0 * 0.45, rel=1e-3)
    assert m.p2.sum(axis=0) @ i == pytest.approx(4.0 * 0.55, rel=1e-3)
    assert R.oczekiwane(m) == pytest.approx((6.0, 4.0), rel=1e-3)
    g = R.macierze("gole", R.Rozklad(1.5, 1.0, None, 0.4))
    i = np.arange(g.mecz.shape[0])
    assert g.p1.sum(axis=1) @ i == pytest.approx(0.6, rel=1e-3)


def test_ujemny_dwumianowy_bardziej_rozrzucony():
    poi = R.macierze("rozne", R.Rozklad(5.5, 4.5, None))
    nb = R.macierze("rozne", R.Rozklad(5.5, 4.5, 8.0))
    z = Z("rozne", "mecz", "suma", "ou", "pow", 13.5)
    assert p(z, nb)[0] > p(z, poi)[0]


@pytest.mark.parametrize("stat,r,zdarzenia", [
    ("gole", R.Rozklad(1.6, 1.2, None, 0.44, -0.1), [
        Z("gole", "mecz", "suma", "1x2", "X"), Z("gole", "mecz", "suma", "btts", "tak"),
        Z("gole", "mecz", "suma", "handicap_azj", "1", -0.75), Z("gole", "mecz", "suma", "handicap_azj", "2", 0.0),
        Z("gole", "1p", "suma", "ou", "pow", 0.5), Z("gole", "2p", "g", "ou", "pow", 0.5),
        Z("gole", "mecz", "suma", "handicap_eur", "X", -1.0), Z("gole", "mecz", "suma", "multi", "2-3"),
        Z("gole", "mecz", "suma", "polowa_mecz", "X/1"), Z("gole", "mecz", "g", "ktora_polowa", "2p"),
        Z("gole", "mecz", "a", "parzyste", "parz"), Z("gole", "mecz", "suma", "ou", "pow", 2.25)]),
    ("rozne", R.Rozklad(5.8, 4.2, 10.0, 0.47), [
        Z("rozne", "mecz", "suma", "ou", "pow", 9.5), Z("rozne", "mecz", "suma", "1x2", "2"),
        Z("rozne", "mecz", "suma", "kazda_pow", "tak", 3.5), Z("rozne", "1p", "a", "ou", "pon", 2.5),
        Z("rozne", "mecz", "suma", "handicap_azj", "1", -1.5)]),
    ("kartki", R.Rozklad(2.1, 2.4, 9.0, 0.4), [
        Z("kartki", "mecz", "suma", "ou", "pow", 4.5), Z("kartki", "mecz", "suma", "1x2", "X")]),
])
def test_zgodnosc_z_rozliczeniem_monte_carlo(stat, r, zdarzenia):
    """Losujemy mecze z macierzy i rozliczamy je `rozlicz`: częstości = szanse z macierzy."""
    rng = np.random.default_rng(7)
    m = R.macierze(stat, r)
    n = 40000
    kg, ka = R._KOL_ROZL[stat]
    if m.polowy is not None:
        t = m.polowy / m.polowy.sum()
        k = rng.choice(t.size, size=n, p=t.ravel())
        g1, a1, g2, a2 = np.unravel_index(k, t.shape)
        mecze = [{kg: int(x + z), ka: int(y + w), f"{kg}_1p": int(x), f"{ka}_1p": int(y)}
                 for x, y, z, w in zip(g1, a1, g2, a2)]
    else:
        # cały mecz z macierzy, potem połowa z losowania dwumianowego (połowy są zależne)
        k = rng.choice(m.mecz.size, size=n, p=(m.mecz / m.mecz.sum()).ravel())
        g, a = np.unravel_index(k, m.mecz.shape)
        g1, a1 = rng.binomial(g, r.p1), rng.binomial(a, r.p1)
        g2, a2 = g - g1, a - a1
        mecze = [{kg: int(x + z), ka: int(y + w), f"{kg}_1p": int(x), f"{ka}_1p": int(y)}
                 for x, y, z, w in zip(g1, a1, g2, a2)]
    for z in zdarzenia:
        wyniki = [rozlicz(z, s) for s in mecze]
        oczek = R.szanse(z, m)
        for i, w in enumerate(R.WYNIKI):
            frac = sum(1 for x in wyniki if x == w) / n
            assert frac == pytest.approx(oczek[i], abs=0.012), (z, w)


def test_pewnosc_przy_zwrocie_i_cwiartkach():
    # handicap 0: wygrana 0,5, zwrot 0,2, przegrana 0,3 -> pewność 0,5/0,8
    pew, zw = R.pewnosc_i_zwrot(np.array([0.5, 0, 0.2, 0, 0.3]))
    assert pew == pytest.approx(0.625) and zw == pytest.approx(0.2)
    # ćwiartka: W 0,4, PW 0,2, P 0,4 -> wygrana 0,5, przegrana 0,4
    pew, zw = R.pewnosc_i_zwrot(np.array([0.4, 0.2, 0, 0, 0.4]))
    assert pew == pytest.approx(0.5 / 0.9) and zw == pytest.approx(0.1)
    # uczciwy kurs = 1/pewność daje zerowy zysk oczekiwany
    w, pw, z, pp, pr = 0.4, 0.2, 0.0, 0.1, 0.3
    pew, _ = R.pewnosc_i_zwrot(np.array([w, pw, z, pp, pr]))
    k = 1 / pew
    ev = w * (k - 1) + pw * (k - 1) / 2 - pp / 2 - pr
    assert ev == pytest.approx(0, abs=1e-12)


def test_suma_podzial_zachowuje_srednie_i_daje_ujemna_korelacje():
    m = R.suma_podzial(6.0, 4.0, None, 10.0, 32)
    i = np.arange(32)
    eg, ea = m.sum(1) @ i, m.sum(0) @ i
    assert (eg, ea) == pytest.approx((6.0, 4.0), rel=1e-3)
    cov = (m * np.outer(i, i)).sum() - eg * ea
    assert cov < 0
    poi = R.suma_podzial(6.0, 4.0, None, None, 32)
    assert np.allclose(poi, np.outer(R.pmf(6.0, None, 32), R.pmf(4.0, None, 32)), atol=1e-6)


def test_rozproszenie_odtwarza_parametry():
    from beatbuka.model.sily import rozproszenie
    rng = np.random.default_rng(5)
    n = 60000
    mg = rng.uniform(3, 8, n)
    ma = rng.uniform(3, 8, n)
    mt = mg + ma
    k, phi = 12.0, 9.0
    t = rng.negative_binomial(k, k / (k + mt))
    pi = rng.beta(mg / mt * phi, ma / mt * phi)
    xg = rng.binomial(t, pi)
    ke, phie = rozproszenie(xg.astype(float), (t - xg).astype(float), mg, ma)
    assert ke == pytest.approx(k, rel=0.15) and phie == pytest.approx(phi, rel=0.2)
    xg2, xa2 = rng.poisson(mg), rng.poisson(ma)
    ke2, phie2 = rozproszenie(xg2.astype(float), xa2.astype(float), mg, ma)
    assert (ke2 is None or ke2 > 200) and (phie2 is None or phie2 > 200)
