from datetime import date

from beatbuka.magazyn import Magazyn, sezon_z_daty


def test_sezon():
    assert sezon_z_daty(date(2026, 12, 1)) == "2627"
    assert sezon_z_daty(date(2027, 3, 1)) == "2627"
    assert sezon_z_daty(date(2026, 7, 1)) == "2627"
    assert sezon_z_daty(date(2026, 6, 30)) == "2526"


def test_dopisz_scala_i_nie_duplikuje(tmp_path):
    m = Magazyn(tmp_path)
    fd = {"data": "2026-11-29", "gospodarz": "Arsenal", "gosc": "Chelsea", "zrodlo": "fd", "gole_g": 2,
          "gole_a": 1, "rozne_g": 7, "kurs_1": 1.95}
    assert m.dopisz("anglia-1", "2627", [fd]) == (1, 0)
    assert m.dopisz("anglia-1", "2627", [fd]) == (0, 0)
    apif = {"data": "2026-11-29", "gospodarz": "Arsenal", "gosc": "Chelsea", "zrodlo": "apif", "gole_g": 2,
            "gole_a": 1, "rozne_g": 8, "rozne_g_1p": 4, "apif_id": 123}
    assert m.dopisz("anglia-1", "2627", [apif]) == (0, 1)
    m.zapisz()
    m2 = Magazyn(tmp_path)
    (r,) = m2.wiersze("anglia-1", "2627")
    assert r["rozne_g"] == "7"            # nie nadpisujemy wartości z football-data
    assert r["rozne_g_1p"] == "4" and r["apif_id"] == "123"
    assert r["zrodlo"] == "fd+apif" and r["kurs_1"] == "1.95"
    assert (tmp_path / "anglia-1" / "2627.csv").read_bytes().startswith(b"\xef\xbb\xbf")
    assert m2.ma("anglia-1", "2627", "2026-11-29", "Arsenal", "Chelsea")
    assert m2.druzyny("anglia-1", "2627") == {"Arsenal", "Chelsea"}


def test_zapis_tylko_zmienionych(tmp_path):
    m = Magazyn(tmp_path)
    m.dopisz("x", "2627", [{"data": "2026-01-01", "gospodarz": "A", "gosc": "B"}])
    assert len(m.zapisz()) == 1
    assert m.zapisz() == []


def test_schemat_otwarty(tmp_path):
    m = Magazyn(tmp_path)
    m.dopisz("x", "2627", [{"data": "2026-01-01", "gospodarz": "A", "gosc": "B", "af_passes_g": 400}])
    m.dopisz("x", "2627", [{"data": "2026-01-01", "gospodarz": "A", "gosc": "B", "fd_B365H": "2.1"}])
    m.zapisz()
    (r,) = Magazyn(tmp_path).wiersze("x", "2627")
    assert r["af_passes_g"] == "400" and r["fd_B365H"] == "2.1"
    head = (tmp_path / "x" / "2627.csv").read_text(encoding="utf-8-sig").splitlines()[0]
    assert head.endswith("af_passes_g,fd_B365H")
