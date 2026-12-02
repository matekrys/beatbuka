import json
import subprocess
from pathlib import Path

import pytest

from beatbuka.model import porownanie_wersji as PW
from beatbuka.model import wersja_testowa as WT


def _typy(pew, flagi=None, pokr=True):
    t = [547, "1", None, 2.0, 1, pew, None if pew is None else 1 / pew, None if pew is None else pew * 2 - 1,
         None, pew, None, 0.0, flagi or [], [1] * 14 if pokr else None, "Lech: wygrana", ""]
    return {"wygenerowano": "x", "model": {"wersja": "3.1"},
            "mecze": [{"id": 1, "gospodarz": "Lech", "gosc": "Legia", "liga": "polska-1", "start_utc": "s", "typy": [t]}]}


def test_porownanie_zmiany_i_pula():
    p = PW.porownaj(_typy(0.65), _typy(0.78))
    assert p["zmiany_pewnosci"]["ponad_10_pp"] == 1 and p["zmiany_pewnosci"]["w_gore_ponad_2_pp"] == 1
    assert p["pula_kuponowa"]["weszly_liczba"] == 1 and p["pula_kuponowa"]["wypadly_liczba"] == 0
    assert p["najwieksze_zmiany_pewnosci"][0]["zmiana_pp"] == pytest.approx(13.0)
    p2 = PW.porownaj(_typy(0.80), _typy(0.80, ["podejrzane"]))
    assert p2["pula_kuponowa"]["wypadly_liczba"] == 1 and p2["zmiany_pewnosci"]["bez_zmian"] == 1
    assert "Największe zmiany pewności" in PW.markdown(p)


def test_sciezki_modelu():
    assert WT.dotyka_modelu(["beatbuka/model/sily.py", "web/src/a.ts", "data/model/parametry.json",
                             "kupony/kupony.ts", "README.md"]) == ["beatbuka/model/sily.py", "data/model/parametry.json",
                                                                    "kupony/kupony.ts"]


def _git(cwd, *a):
    subprocess.run(["git", *a], cwd=cwd, check=True, capture_output=True)


def test_wybor_galezi_testowej(tmp_path):
    """Lokalne „origin”: gałąź test/* zmieniająca model jest wybierana, a zmieniająca tylko stronę nie."""
    origin = tmp_path / "origin"
    origin.mkdir()
    _git(origin, "init", "-q", "-b", "main")
    _git(origin, "config", "user.email", "t@t")
    _git(origin, "config", "user.name", "t")
    (origin / "README.md").write_text("x")
    _git(origin, "add", ".")
    _git(origin, "commit", "-qm", "start")
    _git(origin, "checkout", "-qb", "test/strona")
    (origin / "web").mkdir()
    (origin / "web/a.ts").write_text("1")
    _git(origin, "add", ".")
    _git(origin, "commit", "-qm", "strona")
    klon = tmp_path / "klon"
    _git(tmp_path, "clone", "-q", str(origin), str(klon))
    assert WT.galaz_testowa(klon) is None
    _git(origin, "checkout", "-q", "main")
    _git(origin, "checkout", "-qb", "test/model")
    (origin / "data/model").mkdir(parents=True)
    (origin / "data/model/parametry.json").write_text("{}")
    _git(origin, "add", ".")
    _git(origin, "commit", "-qm", "model")
    g = WT.galaz_testowa(klon)
    assert g["galaz"] == "test/model" and g["zmienione_pliki"] == ["data/model/parametry.json"]
