from datetime import datetime, timedelta, timezone

import pytest

from beatbuka.dopasowanie import Kandydat, Powiazania, dopasuj_mecz, przypisz_druzyny

T = datetime(2026, 12, 6, 19, 45, tzinfo=timezone.utc)
BRAK = Powiazania()


def test_mecz_pewny_w_tym_terminie():
    k = [Kandydat("1", "Inter", "Genoa", T), Kandydat("2", "Milan", "Lazio", T)]
    w = dopasuj_mecz("Inter Mediolan", "Genoa", T, k, "api_football", BRAK)
    assert w.id == "1" and w.pewnosc >= 0.8


def test_mecz_w_innym_terminie_odrzucony():
    k = [Kandydat("1", "Inter", "Genoa", T + timedelta(days=3))]
    w = dopasuj_mecz("Inter Mediolan", "Genoa", T, k, "api_football", BRAK)
    assert w.id is None and "terminie" in w.powod


def test_mecz_tylko_z_data():
    k = [Kandydat("1", "Lech Poznan", "Legia Warsaw", None, "2026-12-06")]
    assert dopasuj_mecz("Lech Poznań", "Legia Warszawa", T, k, "football_data", BRAK).id == "1"


def test_rezerwy_nie_pasuja():
    k = [Kandydat("1", "Real Madrid", "Sevilla", T)]
    w = dopasuj_mecz("Real Madryt II", "Sewilla II", T, k, "api_football", BRAK)
    assert w.id is None


def test_reczne_powiazanie_wygrywa():
    p = Powiazania([{"superbet": "Atlético Madryt", "api_football": "Atletico Madrid"}])
    k = [Kandydat("1", "Atletico Madrid", "Getafe", T)]
    assert dopasuj_mecz("Atlético Madryt", "Getafe", T, k, "api_football", p).pewnosc == 1.0


def test_reczne_powiazanie_blokuje_inna_druzyne():
    p = Powiazania([{"superbet": "Inter", "api_football": "Inter Turku"}])
    k = [Kandydat("1", "Inter", "Genoa", T)]
    assert dopasuj_mecz("Inter", "Genoa", T, k, "api_football", p).id is None


def test_przypisanie_w_lidze_z_trudnymi_skrotami():
    sb = ["Manchester City", "Manchester United", "Atlético Madryt", "Athletic Bilbao", "Real Madryt",
          "Nottingham Forest", "Wolverhampton"]
    fd = ["Man City", "Man United", "Ath Madrid", "Ath Bilbao", "Real Madrid", "Nott'm Forest", "Wolves"]
    wynik, braki = przypisz_druzyny(sb, fd, "superbet", "football_data", BRAK)
    assert wynik["Manchester City"] == "Man City"
    assert wynik["Manchester United"] == "Man United"
    assert wynik["Athletic Bilbao"] == "Ath Bilbao"
    assert wynik["Atlético Madryt"] == "Ath Madrid"
    assert wynik["Real Madryt"] == "Real Madrid"
    # Wolves nie przypomina Wolverhampton wystarczająco: lepiej brak niż zgadywanie
    assert "Wolverhampton" in braki or wynik.get("Wolverhampton") == "Wolves"


def test_wczytaj_powiazania(tmp_path):
    f = tmp_path / "d.toml"
    f.write_text('[[druzyna]]\nsuperbet = "Wilki"\nfootball_data = "Wolves"\n', encoding="utf-8")
    p = Powiazania.wczytaj(f)
    assert p.sprawdz("superbet", "Wilki", "football_data", "Wolves") == 1.0
    f.write_text('[[druzyna]]\nsofascore = "x"\n', encoding="utf-8")
    with pytest.raises(ValueError):
        Powiazania.wczytaj(f)


def test_jedna_strona_pewna_wskazuje_mecz():
    k = [Kandydat("1", "Bayern München", "Hertha BSC", T), Kandydat("2", "RB Leipzig", "Mainz", T)]
    assert dopasuj_mecz("Bayern Monachium", "Hertha Berlin", T, k, "api_football", BRAK).id == "1"
    k = [Kandydat("1", "Tychy 71", "Chrobry Głogów", T)]
    assert dopasuj_mecz("GKS Tychy", "Chrobry Głogów", T, k, "api_football", BRAK).id == "1"
    # obie strony słabe: nie
    k = [Kandydat("1", "Reddis", "Getafe", T)]
    assert dopasuj_mecz("Reus FCR", "Sevilla", T, k, "api_football", BRAK).id is None


def test_glosowanie_po_meczach():
    from beatbuka.dopasowanie import glosuj_druzyny
    pary = [("Cracovia Krakow", "Korona Kielce", "Cracovia", "Korona Kielce"),
            ("Wisla Krakow", "Cracovia Krakow", "Wisla", "Cracovia"),
            ("Korona Kielce", "Zaglebie Lubin", "Korona Kielce", "Piast"),
            ("Lech Poznan", "Legia Warszawa", "Lech Poznan", "Legia"),
            ("Legia Warszawa", "Lech Poznan", "Legia", "Lech Poznan")]
    m = glosuj_druzyny(pary)
    assert m["Cracovia Krakow"] == "Cracovia" and m["Legia Warszawa"] == "Legia"
    assert m["Korona Kielce"] == "Korona Kielce"
    assert "Zaglebie Lubin" not in m and "Wisla Krakow" in m   # 1 głos: Wisla/Wisla Krakow podobne, Zaglebie/Piast nie
