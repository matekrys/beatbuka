import pytest

from beatbuka.model import rozklady as R
from beatbuka.model import rynek as RY
from beatbuka.rozliczenie import Zdarzenie as Z


def _kursy_z_modelu(stat_typ, r, linie, okres="mecz", marza=1.05):
    """Syntetyczna migawka Pinnacle z zadanego rozkładu (z marżą)."""
    stat = {"totals": "gole", "totals-corners": "rozne"}[stat_typ]
    m = R.macierze(stat, r)
    out = []
    for l in linie:
        p = R.pewnosc_i_zwrot(R.szanse(Z(stat, okres, "suma", "ou", "pow", l), m))[0]
        out += [{"typ": stat_typ, "okres": okres, "linia": l, "wynik": "Over", "kurs": 1 / (p * marza)},
                {"typ": stat_typ, "okres": okres, "linia": l, "wynik": "Under", "kurs": 1 / ((1 - p) * marza)}]
    return out


def test_mapowanie_wynikow_pinnacle():
    assert RY.zdarzenie({"typ": "1x2", "okres": "mecz", "wynik": "X", "linia": 0}) == Z("gole", "mecz", "suma", "1x2", "X")
    assert RY.zdarzenie({"typ": "spreads", "okres": "mecz", "wynik": "2", "linia": 0.5}) == \
        Z("gole", "mecz", "suma", "handicap_azj", "2", -0.5)
    assert RY.zdarzenie({"typ": "spreads", "okres": "1p", "wynik": "1", "linia": -0.25}) == \
        Z("gole", "1p", "suma", "handicap_azj", "1", -0.25)
    assert RY.zdarzenie({"typ": "teamtotals-corners-team2", "okres": "mecz", "wynik": "Under", "linia": 4.5}) == \
        Z("rozne", "mecz", "a", "ou", "pon", 4.5)
    assert RY.zdarzenie({"typ": "toscore-team1", "okres": "1p", "wynik": "Yes", "linia": 0}) == \
        Z("gole", "1p", "g", "ou", "pow", 0.5)
    assert RY.zdarzenie({"typ": "doublechance", "okres": "mecz", "wynik": "2X", "linia": 0}).wybor == "X2"
    assert RY.zdarzenie({"typ": "exactscore", "okres": "mecz", "wynik": "4+", "linia": 0}).wybor == "4+"
    assert RY.zdarzenie({"typ": "firstgoal", "okres": "mecz", "wynik": "1", "linia": 0}) is None


def test_bez_marzy_sumuje_do_jedynki():
    k = [{"typ": "1x2", "okres": "mecz", "linia": 0, "wynik": w, "kurs": x} for w, x in (("1", 2.0), ("X", 3.4), ("2", 3.9))]
    p = RY.bez_marzy(k)
    assert sum(p.values()) == pytest.approx(1)
    assert p[Z("gole", "mecz", "suma", "1x2", "1")] == pytest.approx((1 / 2.0) / (1 / 2.0 + 1 / 3.4 + 1 / 3.9))


def test_parametry_z_rynku_odtwarzaja_rozklad():
    prawda = R.Rozklad(1.9, 0.8, None, 0.44, -0.05)
    kursy = _kursy_z_modelu("totals", prawda, [1.5, 2.5, 3.5])
    m = R.macierze("gole", prawda)
    for w in "1X2":
        p = R.szanse(Z("gole", "mecz", "suma", "1x2", w), m)[0]
        kursy.append({"typ": "1x2", "okres": "mecz", "linia": 0, "wynik": w, "kurs": 1 / (p * 1.04)})
    kursy += _kursy_z_modelu("totals", prawda, [0.5, 1.5], okres="1p")
    start = R.Rozklad(1.3, 1.3, None, 0.5, -0.05)
    r, n = RY.dopasuj_parametry("gole", start, RY.bez_marzy(kursy))
    assert r.g == pytest.approx(1.9, rel=0.05) and r.a == pytest.approx(0.8, rel=0.07)
    assert r.p1 == pytest.approx(0.44, abs=0.02)
    assert n >= 5


def test_parametry_rozne_i_laczenie():
    prawda = R.Rozklad(6.5, 3.5, 60.0, 0.48, 0.0, 14.0)
    kursy = _kursy_z_modelu("totals-corners", prawda, [8.5, 9.5, 10.5, 11.5])
    for l in (2.5, 3.5, 4.5):
        m = R.macierze("rozne", prawda)
        p = R.szanse(Z("rozne", "mecz", "a", "ou", "pow", l), m)[0]
        kursy += [{"typ": "teamtotals-corners-team2", "okres": "mecz", "linia": l, "wynik": "Over", "kurs": 1 / p},
                  {"typ": "teamtotals-corners-team2", "okres": "mecz", "linia": l, "wynik": "Under", "kurs": 1 / (1 - p)}]
    start = R.Rozklad(5.0, 5.0, 60.0, 0.48, 0.0, 14.0)
    r, _ = RY.dopasuj_parametry("rozne", start, RY.bez_marzy(kursy))
    assert r.g + r.a == pytest.approx(10.0, rel=0.04)
    assert r.a == pytest.approx(3.5, rel=0.1)
    pol = RY.polacz(start, r, 0.7)
    assert start.a > pol.a > r.a
    assert RY.polacz(start, None, 0.7) == start
    assert RY.rozbieznosc("rozne", start, r) > 0.05
    assert RY.dopasuj_parametry("kartki", start, RY.bez_marzy(kursy)) is None


def test_podwojna_szansa_sumuje_sie_do_dwoch():
    """Regresja 2026-12-02: „Sporting lub remis” @1,02 miało p_rynek 0,47 (normalizacja do 1 zamiast 2)."""
    k = [{"typ": "doublechance", "okres": "mecz", "linia": 0, "wynik": w, "kurs": x}
         for w, x in (("1X", 1.02), ("12", 1.08), ("2X", 4.5))]
    p = RY.bez_marzy(k)
    assert sum(p.values()) == pytest.approx(2)
    assert p[Z("gole", "mecz", "suma", "podwojna", "1X")] == pytest.approx(0.94, abs=0.02)
