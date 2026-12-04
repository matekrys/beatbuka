import numpy as np
import pytest

from beatbuka.model import historia as H
from beatbuka.model import pokrycia as PK
from beatbuka.model.etykiety import etykieta, liczba
from beatbuka.rozliczenie import Zdarzenie as Z


def _h(W):
    w = [
        # Lech (dzisiejszy gospodarz) na wyjeździe: Lech 6 rożnych, rywal 2
        W("2025-08-01", "polska-1", "Rakow", "Lech", 0, 1, rozne_g=2, rozne_a=6),
        # Lech u siebie: 3 rożne
        W("2025-08-08", "polska-1", "Lech", "Piast", 2, 2, rozne_g=3, rozne_a=5),
        # Legia (dzisiejszy gość) u siebie: Legia 7, rywal 1 -> dla Legii to mecz domowy
        W("2025-08-02", "polska-1", "Legia", "Piast", 3, 0, rozne_g=7, rozne_a=1),
        # Legia na wyjeździe: Legia 2, Rakow 8
        W("2025-08-09", "polska-1", "Rakow", "Legia", 1, 1, rozne_g=8, rozne_a=2),
        # H2H: Legia u siebie z Lechem 1:0, rożne Legia 4, Lech 5
        W("2025-08-15", "polska-1", "Legia", "Lech", 1, 0, rozne_g=4, rozne_a=5),
    ]
    return H.zbuduj(sorted(w, key=lambda r: r["data"]))


def test_perspektywa_pokryc(W):
    h = _h(W)
    lech, legia = h.druzyna("polska-1", "Lech"), h.druzyna("polska-1", "Legia")
    k = PK.konteksty(h, lech, legia, np.datetime64("2025-09-01"))
    # „gospodarz powyżej 4,5 rożnego”: Lech 6 (wyjazd, traf), 3 (dom, pudło), 5 (H2H wyjazd, traf)
    p = PK.pokrycia(Z("rozne", "mecz", "g", "ou", "pow", 4.5), k)
    assert p[0:6] == [2, 3, 2, 3, 0, 1]
    # zdarzenie mówi o gospodarzu, więc w meczach Legii liczymy rożne jej rywali: 1, 8, 5 (Lech w H2H)
    assert p[6:12] == [2, 3, 2, 3, 1, 1]
    assert p[12:14] == [1, 1]
    # „gość powyżej 4,5”: Legia sama 7, 2, 4 -> 1/3, na wyjeździe 2 -> 0/1;
    # u Lecha liczymy rożne jego rywali: 2, 5 (dom), 4 -> 1/3, dom 1/1
    p2 = PK.pokrycia(Z("rozne", "mecz", "a", "ou", "pow", 4.5), k)
    assert p2[6:12] == [1, 3, 1, 3, 0, 1]
    # H2H z perspektywy dzisiejszego gospodarza (Lech): Lech 5, Legia 4 -> gość (Legia) 4 < 4,5
    assert p2[12:14] == [0, 1]
    # 1X2 „1” z perspektywy Lecha: wygrana na wyjeździe, remis u siebie, porażka w H2H
    p3 = PK.pokrycia(Z("gole", "mecz", "suma", "1x2", "1"), k)
    assert p3[0:2] == [1, 3]
    opis = PK.opis(p2, Z("rozne", "mecz", "a", "ou", "pow", 4.5), 4.34)
    assert opis == "Gospodarz 1/3 (u siebie 1/1) · Gość 1/3 (na wyjeździe 0/1) · H2H 0/1 · średnio 4,3"


def test_brak_statystyki_to_none(W):
    h = H.zbuduj([W("2025-08-01", "polska-2", "A", "B", 1, 0)])
    k = PK.konteksty(h, h.druzyna("polska-2", "A"), h.druzyna("polska-2", "B"), np.datetime64("2025-09-01"))
    assert PK.pokrycia(Z("rozne", "mecz", "suma", "ou", "pow", 8.5), k) is None
    assert PK.opis(None, Z("rozne", "mecz", "suma", "ou", "pow", 8.5), None) == "Brak statystyk w historii"


def test_forma_h2h_i_srednie(W):
    h = _h(W)
    lech, legia = h.druzyna("polska-1", "Lech"), h.druzyna("polska-1", "Legia")
    f = PK.forma(h, lech, np.datetime64("2025-09-01"))
    assert [x["wynik"] for x in f] == ["P", "R", "W"]
    assert f[0]["rozne"] == [5, 4] and f[0]["dom"] is False and f[0]["rywal"] == "Legia"
    hh = PK.h2h(h, lech, legia, np.datetime64("2025-09-01"))
    assert len(hh) == 1 and hh[0]["gospodarz"] == "Legia" and hh[0]["rozne"] == [4, 5]
    s = PK.srednie_druzyny(h, legia, "rozne", np.datetime64("2025-09-01"), "a")
    assert s["za"] == round((4 + 2 + 7) / 3, 2) and s["za_wyj"] == 2.0 and s["n_wyj"] == 1
    lg = PK.srednia_ligi(h, "polska-1", "rozne", np.datetime64("2025-09-01"))
    assert lg["n"] == 5 and lg["gospodarz"] == round((2 + 3 + 7 + 8 + 4) / 5, 2)


def test_etykiety():
    assert etykieta(Z("gole", "mecz", "suma", "1x2", "2"), "Lech", "Legia") == "Legia: wygrana"
    assert etykieta(Z("rozne", "mecz", "suma", "ou", "pow", 8.5), "Lech", "Legia") == "Rożne: powyżej 8,5"
    assert etykieta(Z("gole", "1p", "g", "ou", "pon", 0.5), "Lech", "Legia") == "1. połowa: Lech: gole poniżej 0,5"
    assert etykieta(Z("gole", "mecz", "suma", "handicap_azj", "1", -1.25), "Lech", "Legia") == "Handicap: Lech (−1,25)"
    assert etykieta(Z("gole", "mecz", "suma", "handicap_eur", "X", -1.0), "Lech", "Legia") == "Handicap 1X2 (0:1): remis"
    assert etykieta(Z("gole", "mecz", "suma", "multi", "3+"), "Lech", "Legia") == "Gole: 3 i więcej"
    assert etykieta(Z("gole", "mecz", "suma", "multi", "1-4"), "Lech", "Legia") == "Gole: 1–4"
    assert etykieta(Z("gole", "mecz", "g", "ou", "pon", 2.5), "GKS Tychy", "X") == "GKS Tychy: gole poniżej 2,5"
    assert etykieta(Z("rozne", "mecz", "a", "ou", "pon", 4.5), "Ceuta", "Cadiz") == "Cadiz: rożne poniżej 4,5"
    assert etykieta(Z("gole", "2p", "suma", "ou", "pon", 2.5), "A", "B") == "2. połowa: gole poniżej 2,5"
    assert etykieta(Z("kartki", "mecz", "suma", "podwojna", "X2"), "Lech", "Legia") == "Remis lub Legia"
    assert liczba(10.8) == "10,8" and liczba(3.0) == "3"


def test_gorna_polowa_i_okna(W):
    # 4 drużyny: A wygrywa wszystko, D przegrywa wszystko -> po 1. kolejce A i B w górnej połowie
    w = [W("2025-08-01", "polska-1", "A", "D", 3, 0, rozne_g=8, rozne_a=2), W("2025-08-01", "polska-1", "B", "C", 1, 0, rozne_g=6, rozne_a=3),
         W("2025-08-08", "polska-1", "C", "A", 0, 2, rozne_g=3, rozne_a=7), W("2025-08-08", "polska-1", "D", "B", 0, 1, rozne_g=2, rozne_a=5),
         W("2025-08-15", "puchar-polska", "A", "B", 1, 1, apif_gid=1, apif_aid=2)]
    h = H.zbuduj(sorted(w, key=lambda r: (r["data"], r["gospodarz"])))
    gg, ga = H.gorna_polowa(h)
    i = next(k for k, r in enumerate(h.wiersze) if r["gospodarz"] == "C" and r["data"] == "2025-08-08")
    assert np.isnan(ga[i]) and np.isnan(gg[i])           # przed 2. kolejką drużyny mają po 1 meczu: tabela nieznana
    assert np.isnan(gg[-1])                               # puchar: brak tabeli
    A, B = h.druzyna("polska-1", "A"), h.druzyna("polska-1", "B")
    k = PK.konteksty(h, A, B, np.datetime64("2025-09-01"))
    okn, sr, wart = PK.okna(Z("rozne", "mecz", "g", "ou", "pow", 5.5), k)
    # gospodarz A: 8 i 7 rożnych (2/2); gość B w meczach z perspektywy „gospodarz = rywal B”: rywale 3 i 2 (0/2)
    assert okn[0:2] == [2, 4] and okn[2:4] == [2, 4]
    assert okn[4:6] == [1, 2]                             # dw: A u siebie 8 (1/1), B na wyjeździe: rywal D 2 (0/1)
    assert okn[10:12] == [0, 0]                           # górna połowa: brak meczów z rywalem o znanej pozycji
    assert sr == pytest.approx((2 / 4 + 2 / 4 + 1 / 2) / 3)
    assert wart == pytest.approx((8 + 7 + 3 + 2) / 4)
    # rozbicie na drużyny (2026-12-04): f5/f10/dw5 z `pokrycia`, dw10 i górna z okna_gospodarza; gość = suma − gospodarz
    z = Z("rozne", "mecz", "g", "ou", "pow", 5.5)
    pk, gosp = PK.pokrycia(z, k), PK.okna_gospodarza(z, k)
    assert pk[0:2] == [2, 2] and pk[6:8] == [0, 2]        # f5: gospodarz A 2/2, gość B 0/2 → okno 2/4
    assert gosp == [1, 1, 0, 0]                           # dw10: A u siebie 1/1 (gość B: 1/2 − 1/1 = 0/1); górna: brak
    assert [okn[6] - gosp[0], okn[7] - gosp[1]] == [0, 1]


def test_gorna_polowa_po_trzech_kolejkach(W):
    w = []
    druz = ["A", "B", "C", "D"]
    pary = [("A", "D"), ("B", "C"), ("C", "A"), ("D", "B"), ("A", "B"), ("C", "D"), ("D", "A")]
    for k, (g, a) in enumerate(pary):
        gg_, ga_ = (2, 0) if g in "AB" and a in "CD" else (0, 2) if a in "AB" and g in "CD" else (1, 1)
        w.append(W(f"2025-08-{k * 7 // 2 + 1:02d}", "polska-1", g, a, gg_, ga_))
    h = H.zbuduj(sorted(w, key=lambda r: (r["data"], r["gospodarz"])))
    gg, ga = H.gorna_polowa(h)
    ost = len(h.wiersze) - 1                            # D – A: obie po 3 meczach, A w górnej połowie, D nie
    assert h.wiersze[ost]["gospodarz"] == "D" and gg[ost] == 0 and ga[ost] == 1
