import pytest

from beatbuka.magazyn import KOLUMNY


def wiersz(data, liga, g, a, gg, ga, **kw):
    r = {k: "" for k in KOLUMNY}
    r.update({"data": data, "liga": liga, "sezon": "2526", "gospodarz": g, "gosc": a,
              "gole_g": str(gg), "gole_a": str(ga), "zrodlo": "fd"})
    r.update({k: str(v) for k, v in kw.items()})
    return r


@pytest.fixture
def W():
    return wiersz
