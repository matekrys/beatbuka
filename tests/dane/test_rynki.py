import json
from pathlib import Path

import pytest

from beatbuka.rozliczenie import W, rozlicz
from beatbuka.rynki import Katalog

KAT = Katalog.wczytaj("config/rynki.toml")
G, A = "Inter Mediolan", "Genoa"


def k(mid, name, code=None, spec=None):
    return {"marketId": mid, "name": name, "code": code, "specifiers": spec}


@pytest.mark.parametrize("kurs,oczek", [
    (k(547, "1", "1"), ("1x2", "1", None)),
    (k(547, "X", "0"), ("1x2", "X", None)),
    (k(531, "X2", "02"), ("podwojna", "X2", None)),
    (k(555, "Genoa", "2"), ("dnb", "2", None)),
    (k(200734, "powyżej 2.5", "0", {"total": "2.5"}), ("ou", "pow", 2.5)),
    (k(535, "poniżej 1.5", "-1", {"total": "1.5"}), ("ou", "pon", 1.5)),
    (k(2528, "tak", "1"), ("ou", "pow", 0.5)),
    (k(200736, "Inter Mediolan (-1.5)", "1", {"hcp": "-1.5"}), ("handicap_azj", "1", -1.5)),
    (k(200736, "Genoa (1.5)", "2", {"hcp": "-1.5"}), ("handicap_azj", "2", 1.5)),
    (k(732, "Genoa (4.5)", None, {"hcp": "-4.5"}), ("handicap_azj", "2", 4.5)),
    (k(546, "Remis (0:1)", "00", {"hcp": "0:1"}), ("handicap_eur", "X", -1.0)),
    (k(546, "Genoa (2:0)", "22", {"hcp": "2:0"}), ("handicap_eur", "2", 2.0)),
    (k(539, "nie", "2"), ("btts", "nie", None)),
    (k(200741, "2:1"), ("dokladny", "2:1", None)),
    (k(543, "parzysta", "2"), ("parzyste", "parz", None)),
    (k(699, "<9"), ("multi", "0-8", None)),
    (k(699, "12+"), ("multi", "12+", None)),
    (k(541, "3"), ("multi", "3-3", None)),
    (k(2365, "X/1", "01"), ("polowa_mecz", "X/1", None)),
    (k(574, "1.Połowa", "1"), ("ktora_polowa", "1p", None)),
    (k(717, "remis", "/0"), ("1x2", "X", None)),
    (k(201586, "Inter Mediolan"), ("1x2", "1", None)),
    (k(200685, "Powyżej 2.5 - nie", None, {"total": "2.5"}), ("kazda_pow", "nie", 2.5)),
    (k(200697, "Tak - 6.5", None, {"total": "6.5"}), ("kazda_pow", "tak", 6.5)),
    (k(690, "powyżej 4.5", ".0+", {"total": "4.5"}), ("ou", "pow", 4.5)),
])
def test_rozpoznaj(kurs, oczek):
    status, zd = KAT.rozpoznaj(kurs, G, A)
    assert status == "ok", zd
    assert (zd.typ, zd.wybor, zd.linia) == oczek


def test_pominiete_i_nieznane():
    assert KAT.rozpoznaj(k(532, "Inter & tak"), G, A) == ("pominiety", "kombinacje")
    assert KAT.rozpoznaj(k(999999, "x", None, {"player_id": "sr:1"}), G, A) == ("pominiety", "zawodnicy")
    assert KAT.rozpoznaj(k(999999, "x"), G, A)[0] == "nieznany"
    assert KAT.rozpoznaj(k(200741, "Inny wynik"), G, A) == ("pominiety", "inny_wynik")
    assert KAT.rozpoznaj(k(200741, "dziwny"), G, A)[0] == "nieznany"


def test_handicap_azj_rozlicza_sie_poprawnie():
    _, zd = KAT.rozpoznaj(k(200736, "Genoa (1.5)", "2", {"hcp": "-1.5"}), G, A)
    assert rozlicz(zd, {"gole_g": 2, "gole_a": 1}) == W


def test_caly_przyklad_z_rozpoznania_ma_malo_nieznanych():
    """Pełna oferta Inter–Genoa z rozpoznania: każdy rynek z tabeli daje się odczytać."""
    p = Path("data/rozpoznanie/superbet-mecz-przyklad.json")
    if not p.exists():
        pytest.skip("brak próbki")
    det = json.loads(p.read_text(encoding="utf-8"))
    g, a = det["matchName"].split("·")
    nieczytelne = []
    for o in det["odds_po_3_na_rynek"]:
        status, info = KAT.rozpoznaj(o, g, a)
        if status == "nieznany" and str(info).startswith("nieczytelny"):
            nieczytelne.append((o["marketId"], o["name"], info))
    assert nieczytelne == []
