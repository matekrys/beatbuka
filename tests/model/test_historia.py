import math

import numpy as np

from beatbuka.dopasowanie import Powiazania
from beatbuka.model import historia as H


def test_kraj_i_puchar():
    assert H.kraj("anglia-1") == "anglia"
    assert H.kraj("puchar-hiszpania") == "hiszpania"
    assert H.kraj("uefa-lm") is None
    assert H.czy_puchar("uefa-le") and H.czy_puchar("puchar-polska") and not H.czy_puchar("polska-1")


def test_kartki_superbet(W):
    r = W("2025-08-01", "anglia-1", "A", "B", 1, 0, zolte_g=3, zolte_a=1, czerwone_g=1, czerwone_a=0)
    assert H.wartosci_wiersza(r)["kartki"] == (5.0, 1.0)
    r["kartki_sb_g"], r["kartki_sb_a"] = "4", "1"
    assert H.wartosci_wiersza(r)["kartki"] == (4.0, 1.0)
    r2 = W("2025-08-01", "anglia-1", "A", "B", 1, 0)
    assert all(math.isnan(x) for x in H.wartosci_wiersza(r2)["kartki"])


def test_tozsamosc_druzyn_miedzy_liga_pucharem_i_uefa(W):
    wiersze = [
        W("2025-08-10", "hiszpania-1", "Ath Madrid", "Levante", 2, 0),
        W("2025-08-17", "hiszpania-1", "Levante", "Ath Madrid", 1, 1),
        W("2025-10-01", "puchar-hiszpania", "Atletico Madrid", "Antequera", 3, 0, apif_gid=530, apif_aid=9001),
        W("2025-10-08", "uefa-lm", "Atletico Madrid", "Celtic", 1, 0, apif_gid=530, apif_aid=247),
        W("2025-10-08", "szkocja-1", "Celtic", "Rangers", 1, 0),
        W("2025-10-15", "puchar-hiszpania", "Levante", "Antequera", 1, 0, apif_gid=539, apif_aid=9001),
    ]
    pw = Powiazania([{"api_football": "Atletico Madrid", "football_data": "Ath Madrid"}])
    h = H.zbuduj(sorted(wiersze, key=lambda r: r["data"]), {}, pw)
    atl = h.druzyna("hiszpania-1", "Ath Madrid")
    assert h.druzyna("puchar-hiszpania", "Atletico Madrid") == atl
    assert h.druzyna("uefa-lm", apif_id=530) == atl
    assert h.druzyna("puchar-hiszpania", "Levante") == h.druzyna("hiszpania-1", "Levante")
    assert h.druzyna("uefa-lm", "Celtic") == h.druzyna("szkocja-1", "Celtic")
    ant = h.druzyna("puchar-hiszpania", apif_id=9001)
    assert ant not in (atl, h.druzyna("hiszpania-1", "Levante"))
    assert h.grupa[atl] == "hiszpania-1" and h.grupa[ant] == "puchar-hiszpania"
    assert h.druzyny[atl] == "Ath Madrid"
    assert list(h.mecze_druzyny(atl)) == [0, 1, 2, 3]
    assert list(h.mecze_druzyny(atl, przed=np.datetime64("2025-10-01"))) == [0, 1]


def test_rezerwy_to_inna_druzyna(W):
    wiersze = [W("2025-08-10", "hiszpania-2", "Levante", "Huesca", 1, 0),
               W("2025-10-01", "puchar-hiszpania", "Levante II", "Huesca", 0, 2, apif_gid=1, apif_aid=2)]
    h = H.zbuduj(wiersze)
    assert h.druzyna("puchar-hiszpania", "Levante II") != h.druzyna("hiszpania-2", "Levante")
    assert h.druzyna("puchar-hiszpania", "Huesca") == h.druzyna("hiszpania-2", "Huesca")


def test_perspektywa_zamienia_strony(W):
    r = W("2025-08-01", "anglia-1", "A", "B", 2, 1, rozne_g=7, rozne_a=3, rozne_g_1p=4, rozne_a_1p=1,
          kartki_sb_g=2, kartki_sb_a=5)
    o = H.z_perspektywy(r, True)
    assert (o["gospodarz"], o["gosc"]) == ("B", "A")
    assert (o["gole_g"], o["gole_a"], o["rozne_g_1p"], o["rozne_a_1p"]) == ("1", "2", "1", "4")
    assert (o["kartki_sb_g"], o["kartki_sb_a"]) == ("5", "2")
    assert H.z_perspektywy(r, False) == r
