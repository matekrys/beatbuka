import pytest

from beatbuka.rozliczenie import P, PP, PW, RECZNIE, W, Z, Zdarzenie, kurs_po_rozliczeniu, rozlicz

# Inter 2:1 Genoa, do przerwy 1:1; rożne 7:3 (1p 4:1); kartki ż 2:3, cz 0:1
STAT = {"gole_g": 2, "gole_a": 1, "gole_g_1p": 1, "gole_a_1p": 1, "rozne_g": 7, "rozne_a": 3,
        "rozne_g_1p": 4, "rozne_a_1p": 1, "zolte_g": 2, "zolte_a": 3, "czerwone_g": 0, "czerwone_a": 1,
        "strzaly_g": 15, "strzaly_a": 8, "celne_g": 6, "celne_a": 2}


def z(stat, zakres, podmiot, typ, wybor, linia=None):
    return Zdarzenie(stat, zakres, podmiot, typ, wybor, linia)


@pytest.mark.parametrize("zd,wynik", [
    (z("gole", "mecz", "suma", "1x2", "1"), W),
    (z("gole", "mecz", "suma", "1x2", "X"), P),
    (z("gole", "1p", "suma", "1x2", "X"), W),
    (z("gole", "2p", "suma", "1x2", "1"), W),            # 2. połowa 1:0
    (z("gole", "mecz", "suma", "podwojna", "1X"), W),
    (z("gole", "mecz", "suma", "podwojna", "X2"), P),
    (z("gole", "mecz", "suma", "podwojna", "12"), W),
    (z("gole", "mecz", "suma", "ou", "pow", 2.5), W),
    (z("gole", "mecz", "suma", "ou", "pon", 2.5), P),
    (z("gole", "mecz", "suma", "ou", "pow", 3.0), Z),
    (z("gole", "mecz", "suma", "ou", "pow", 2.75), PW),  # 3 gole: 2.5 wygrana, 3.0 zwrot
    (z("gole", "mecz", "suma", "ou", "pow", 3.25), PP),  # 3.0 zwrot, 3.5 przegrana
    (z("gole", "mecz", "g", "ou", "pow", 1.5), W),
    (z("gole", "mecz", "suma", "btts", "tak"), W),
    (z("gole", "1p", "suma", "btts", "tak"), W),
    (z("gole", "2p", "suma", "btts", "tak"), P),
    (z("gole", "mecz", "suma", "dokladny", "2:1"), W),
    (z("gole", "mecz", "suma", "handicap_eur", "X", -1), W),   # 2-1 : 1 = remis
    (z("gole", "mecz", "suma", "handicap_azj", "1", -1.0), Z),
    (z("gole", "mecz", "suma", "handicap_azj", "1", -0.75), PW),
    (z("gole", "mecz", "suma", "handicap_azj", "2", 0.75), PP),
    (z("gole", "mecz", "suma", "handicap_azj", "2", 1.5), W),
    (z("gole", "mecz", "suma", "dnb", "2"), P),
    (z("gole", "mecz", "suma", "parzyste", "nieparz"), W),
    (z("gole", "mecz", "suma", "multi", "2-3"), W),
    (z("gole", "mecz", "suma", "multi", "4+"), P),
    (z("gole", "mecz", "g", "czyste_konto", "nie"), W),
    (z("gole", "mecz", "g", "wygra_do_zera", "tak"), P),
    (z("gole", "mecz", "suma", "polowa_mecz", "X/1"), W),
    (z("gole", "mecz", "suma", "ktora_polowa", "1p"), W),   # 2 gole w 1p, 1 w 2p
    (z("rozne", "mecz", "suma", "ou", "pow", 9.5), W),
    (z("rozne", "1p", "suma", "ou", "pow", 4.5), W),
    (z("rozne", "2p", "suma", "ou", "pow", 4.5), W),         # 2. połowa: 10 − 5 = 5 rożnych
    (z("rozne", "mecz", "suma", "1x2", "1"), W),
    (z("rozne", "mecz", "suma", "handicap_azj", "1", -3.5), W),
    (z("kartki", "mecz", "suma", "ou", "pow", 5.5), RECZNIE),  # czerwona bez zdarzeń: nie zgadujemy
    (z("rozne", "mecz", "suma", "kazda_pow", "tak", 2.5), W),
    (z("rozne", "mecz", "suma", "kazda_pow", "tak", 3.5), P),
    (z("celne", "mecz", "a", "ou", "pon", 2.5), W),
    (z("faule", "mecz", "suma", "ou", "pow", 20.5), RECZNIE),  # brak fauli w statystykach
    (z("kartki", "1p", "suma", "ou", "pow", 1.5), RECZNIE),    # brak kartek z 1. połowy
])
def test_reguly(zd, wynik):
    assert rozlicz(zd, STAT) == wynik


def test_kurs_po_rozliczeniu():
    assert kurs_po_rozliczeniu(PW, 1.9) == pytest.approx(1.45)
    assert kurs_po_rozliczeniu(PP, 1.9) == 0.5
    assert kurs_po_rozliczeniu(Z, 1.9) == 1.0


def test_kartki_superbet():
    bez_czerwonych = {"zolte_g": 2, "zolte_a": 3, "czerwone_g": 0, "czerwone_a": 0}
    assert rozlicz(z("kartki", "mecz", "suma", "ou", "pow", 4.5), bez_czerwonych) == W
    assert rozlicz(z("kartki", "mecz", "a", "ou", "pon", 3.5), bez_czerwonych) == W
    # ze zdarzeń: gość 1 żółta + czerwona po dwóch żółtych (3) = 4 kartki
    dokladne = {**STAT, "kartki_sb_g": 2, "kartki_sb_a": 4}
    assert rozlicz(z("kartki", "mecz", "suma", "ou", "pow", 5.5), dokladne) == W
    assert rozlicz(z("kartki", "mecz", "suma", "handicap_azj", "1", 1.5), dokladne) == P
