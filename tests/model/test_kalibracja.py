import json
from datetime import datetime, timezone

import numpy as np
import pytest

from beatbuka.model import historia as H
from beatbuka.model import kalibracja as K


def test_korekta_naprawia_zbyt_pewny_model():
    rng = np.random.default_rng(0)
    prawda = rng.uniform(0.2, 0.8, 50000)
    y = (rng.uniform(size=prawda.size) < prawda).astype(float)
    # model zbyt pewny siebie: rozciąga logit 1,5 raza
    p = K.sigm(1.5 * K.logit(prawda))
    kosze = K.koszyki(p, y, ["rozne"] * p.size)
    kor = K.Korekta(K.dopasuj_korekte(kosze))
    a, b, n = kor.grupy["rozne"]
    assert b == pytest.approx(1 / 1.5, rel=0.08) and abs(a) < 0.05 and n == 50000
    assert kor.zastosuj(K.sigm(1.5 * K.logit(0.7)), "rozne") == pytest.approx(0.7, abs=0.015)
    assert kor.zastosuj(0.7, "obrony") == pytest.approx(0.7)       # brak danych w grupie = bez zmian


def test_grupy():
    assert K.grupa("gole", "1x2") == "wynik" and K.grupa("gole", "ou") == "gole"
    assert K.grupa("czerwone", "ou") == "kartki" and K.grupa("rozne", "1x2") == "rozne"


def test_kosze_zapis_odczyt_i_tabela(tmp_path):
    kosze = K.koszyki(np.array([0.12, 0.13, 0.81]), np.array([0, 1, 1.0]), ["gole", "gole", "wynik"])
    K.zapisz_kosze(kosze, tmp_path / "k.csv")
    k2 = K.wczytaj_kosze(tmp_path / "k.csv")
    assert np.allclose(k2["gole"], kosze["gole"])
    K.tabela(k2, {}, tmp_path / "t.csv", K.Korekta({}))
    t = (tmp_path / "t.csv").read_text(encoding="utf-8").splitlines()
    assert t[0].startswith("zrodlo,grupa,przedzial") and "backtest,gole,10-20%,2,0.125,0.5" in t[1]


def test_migawka_i_rozliczenie(tmp_path, W):
    teraz = datetime(2025, 8, 1, 12, tzinfo=timezone.utc)
    mecz = {"id": 77, "liga": "polska-1", "start_utc": "2025-08-01T18:00:00Z", "gospodarz": "Lech Poznań",
            "gosc": "Legia Warszawa"}
    ids = {"liga": "polska-1", "g": "Lech", "a": "Legia"}
    zd = [[690, "kartki", "mecz", "suma", "ou", "pow", 4.5, 1.9, 0.55, 0.5, None, 0.54, "kartki+rynek"],
          [200741, "gole", "mecz", "suma", "dokladny", "1:0", None, 7.0, 0.12, 0.12, None, 0.12],
          [547, "gole", "mecz", "suma", "1x2", "1", None, 25.0, 0.04, 0.04, None, 0.04]]
    assert K.zapisz_migawke(tmp_path / "oczek", mecz, ids, zd, teraz)
    assert not K.zapisz_migawke(tmp_path / "oczek", dict(mecz, start_utc="2025-08-01T10:00:00Z"), ids, zd, teraz)
    d = json.loads((tmp_path / "oczek/77.json").read_text(encoding="utf-8"))
    assert len(d["zdarzenia"]) == 1        # bez dokładnego wyniku i kursów > 20
    h = H.zbuduj([W("2025-08-01", "polska-1", "Lech", "Legia", 2, 1, zolte_g=3, zolte_a=2, czerwone_g=0,
                    czerwone_a=0)])
    st = K.rozlicz_migawki(h, tmp_path / "oczek", tmp_path / "rozl", datetime(2025, 8, 2, tzinfo=timezone.utc))
    assert st["rozliczone_mecze"] == 1 and st["rozliczone_typy"] == 1
    assert not (tmp_path / "oczek/77.json").exists()
    rows = (tmp_path / "rozl/2025-08.csv").read_text(encoding="utf-8").splitlines()
    assert rows[1].endswith(",W") and len(rows) == 2
    kp = K.kosze_produkcji(tmp_path / "rozl")
    assert kp["kartki+rynek"][:, 0].sum() == 1 and kp["kartki+rynek"][:, 2].sum() == 1


def test_migawka_bez_wyniku_znika_po_10_dniach(tmp_path, W):
    mecz = {"id": 5, "liga": "polska-1", "start_utc": "2025-08-01T18:00:00Z", "gospodarz": "A", "gosc": "B"}
    K.zapisz_migawke(tmp_path, mecz, {"liga": "polska-1", "g": "A", "a": "B"},
                     [[1, "gole", "mecz", "suma", "ou", "pow", 2.5, 1.9, 0.5, 0.5, None, 0.5]],
                     datetime(2025, 7, 30, tzinfo=timezone.utc))
    h = H.zbuduj([W("2025-07-01", "polska-1", "C", "D", 1, 1)])
    assert K.rozlicz_migawki(h, tmp_path, tmp_path / "r", datetime(2025, 8, 5, tzinfo=timezone.utc))["czekaja"] == 1
    assert K.rozlicz_migawki(h, tmp_path, tmp_path / "r", datetime(2025, 8, 20, tzinfo=timezone.utc))[
        "bez_wyniku_usuniete"] == 1
