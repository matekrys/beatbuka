import pytest

from beatbuka.nazwy import norm, podobienstwo

PEWNE = 0.80


@pytest.mark.parametrize("a,b", [
    ("Inter Mediolan", "Inter"),
    ("Inter Mediolan", "Inter Milan"),
    ("Bayern Monachium", "Bayern Munich"),
    ("1. FC Köln", "Kolonia"),
    ("FC Koln", "1. FC Köln"),
    ("Legia Warszawa", "Legia Warsaw"),
    ("Legia Warszawa", "Legia"),
    ("Borussia Dortmund", "Dortmund"),
    ("Lech Poznań", "Lech Poznan"),
    ("Górnik Zabrze", "Gornik Zabrze"),
    ("Manchester City", "Man City"),
])
def test_pewne_pary(a, b):
    assert podobienstwo(a, b) >= PEWNE, (a, b, podobienstwo(a, b))


@pytest.mark.parametrize("a,b", [
    ("Real Madryt II", "Real Madrid"),
    ("Legia Warszawa U19", "Legia Warszawa"),
    ("Arsenal (K)", "Arsenal"),
    ("Arsenal", "Chelsea"),
    ("Lech Poznań", "Legia Warszawa"),
])
def test_rozne_druzyny(a, b):
    assert podobienstwo(a, b) < PEWNE, (a, b, podobienstwo(a, b))


def test_norm():
    assert norm("SSC Neapol") == "napoli"
    assert norm("Wisła Kraków") == "wisla krakow"
