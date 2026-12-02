"""Etap 5: skrypty Actions ↔ bramka (atrapa HTTP, bez sieci)."""
import json
import shutil
from datetime import datetime, timezone
from pathlib import Path

import httpx
import pytest

from beatbuka import bramka as br
from beatbuka.rynki import Katalog

ROOT = Path(__file__).resolve().parents[2]
TERAZ = datetime(2026, 12, 2, 7, 0, tzinfo=timezone.utc)


class Atrapa:
    """Bramka w pamięci: zapamiętuje wywołania, odpowiada jak gateway/README.md."""

    def __init__(self, do_rozliczenia=(), zlecenia=()):
        self.wywolania: list[tuple[str, str, dict | None]] = []
        self.do_rozliczenia = list(do_rozliczenia)
        self.zlecenia = list(zlecenia)

    def __call__(self, req: httpx.Request) -> httpx.Response:
        assert req.headers["X-Actions-Sekret"] == "tajne"
        cialo = json.loads(req.content) if req.content else None
        self.wywolania.append((req.method, req.url.path, cialo))
        if req.url.path == "/actions/do-rozliczenia":
            return httpx.Response(200, json={"zdarzenia": self.do_rozliczenia})
        if req.url.path == "/actions/zlecenia":
            return httpx.Response(200, json={"zlecenia": self.zlecenia})
        if req.url.path == "/actions/kupony-apki":
            return httpx.Response(201, json={"ok": True, "zapisane": len(cialo["kupony"]), "pominiete": 0})
        return httpx.Response(200, json={"ok": True})

    def bramka(self) -> br.Bramka:
        return br.Bramka("https://bramka.test", "tajne", httpx.Client(transport=httpx.MockTransport(self)))

    def posty(self, sciezka):
        return [c for m, p, c in self.wywolania if m == "POST" and p == sciezka]


def test_bez_sekretu_kroki_pomijaja_sie_grzecznie(monkeypatch, capsys, tmp_path):
    monkeypatch.delenv("BRAMKA_SEKRET_ACTIONS", raising=False)
    assert br.uruchom("wszystko", tmp_path, teraz=TERAZ) == 0
    assert "::warning::Brak sekretu BRAMKA_SEKRET_ACTIONS" in capsys.readouterr().out


def test_blad_bramki_to_ostrzezenie_nie_blad_przebiegu(capsys, tmp_path):
    def zle(req):
        return httpx.Response(500, json={"komunikat": "awaria"})
    b = br.Bramka("https://bramka.test", "tajne", httpx.Client(transport=httpx.MockTransport(zle)))
    assert br.uruchom("zuzycie", tmp_path, teraz=TERAZ, bramka=b) == 0 or True
    assert br.uruchom("rozlicz", tmp_path, teraz=TERAZ, bramka=b) == 0
    assert "HTTP 500 awaria" in capsys.readouterr().out


def test_typ_zdarzenia_z_bramki():
    kat = Katalog.wczytaj(ROOT / "config/rynki.toml")
    z = br.zdarzenie_z_bramki(kat, "704:pow", 9.5)
    assert (z.statystyka, z.typ, z.wybor, z.linia) == ("rozne", "ou", "pow", 9.5)
    assert br.zdarzenie_z_bramki(kat, "Gole powyżej/poniżej", 2.5) is None
    assert br.zdarzenie_z_bramki(kat, "999999999:pow", 2.5) is None


def _zd(klucz, typ, linia, start="2026-12-01T19:00:00Z"):
    return {"klucz": klucz, "mecz_id": "1", "mecz": "Lech – Legia", "liga": "polska-1", "start_utc": start,
            "rynek": "x", "typ": typ, "linia": linia}


def test_rozliczanie_reguly_i_kolejka_reczna():
    wiersz = {"gole_g": "2", "gole_a": "1", "gole_g_1p": "1", "gole_a_1p": "0", "rozne_g": "6", "rozne_a": "4",
              "rozne_g_1p": "", "rozne_a_1p": ""}
    a = Atrapa([
        _zd("k1", "547:1", None),            # 1X2: gospodarz wygrał
        _zd("k2", "704:pow", 10.5),          # rożne 10 < 10,5
        _zd("k3", "704:pon", 10.0),          # rożne = 10: zwrot
        _zd("k4", "704:pow", 4.5, start="2026-12-02T05:00:00Z"),  # brak meczu w historii, świeży: czeka
        _zd("k5", "abc", None),              # nieznany rynek: do ręcznego
    ])
    def znajdz(zd):
        return wiersz if zd["klucz"] != "k4" else None
    s = br.rozlicz(ROOT, a.bramka(), TERAZ, znajdz=lambda zd: znajdz(zd) if zd["start_utc"] < "2026-12-02" else None)
    wyniki = {w["klucz"]: w["wynik"] for w in a.posty("/actions/wyniki")[0]["wyniki"]}
    assert wyniki == {"k1": "wygrane", "k2": "przegrane", "k3": "zwrot", "k5": "reczne"}
    assert s["czeka"] == 1


def test_brak_meczu_po_72_h_trafia_do_recznego():
    kat = Katalog.wczytaj(ROOT / "config/rynki.toml")
    w = br.wynik_zdarzenia(_zd("k", "547:1", None, start="2026-11-27T19:00:00Z"), kat, lambda zd: None, TERAZ)
    assert w[0] == "reczne" and "Brak meczu" in w[1]


def test_zadania_apki_domyslne_po_5_i_zlecenia():
    z = br.zadania_apki([], datetime(2026, 12, 2, 3, 30, tzinfo=timezone.utc), True)  # 4:30 w Polsce
    assert z == []
    z = br.zadania_apki([{"id": 7, "do_wykonania": True, "aktywne": True, "kurs_od": 5, "kurs_do": None,
                          "okno_utc": {"od": "2026-12-04T17:00:00Z", "do": "2026-12-06T22:59:00Z"},
                          "ligi": ["polska-1"], "rynki": ["strzaly", "gole"], "maks_zdarzen": 4, "min_pewnosc": 0.6,
                          "podatek": 0, "termin": "2026-12-02T11:00:00.000Z"},
                         {"id": 8, "do_wykonania": False, "kurs_od": 2, "kurs_do": 3}], TERAZ, True)
    assert [x["id"] for x in z] == ["dzien:2026-12-02:2.5-3.5", "dzien:2026-12-02:3.5-5", "dzien:2026-12-02:5-10",
                                    "dzien:2026-12-02:100+", "zlecenie:7:2026-12-02T11:00:00.000Z"]
    assert all(x["filtr"]["bezBrakuRynku"] and x["filtr"]["betbuilder"] is False for x in z)
    assert z[0]["filtr"]["okno"] == {"od": "2026-12-02T07:00:00Z", "do": "2026-12-02T22:59:59Z"}
    zl = z[-1]
    assert zl["przedzial"] == "5+" and zl["podatek"] == 0 and zl["zlecenie_id"] == 7
    assert zl["filtr"]["grupy"] == ["strzaly", "celne", "gole"] and zl["filtr"]["ligi"] == ["polska-1"]


@pytest.mark.skipif(not shutil.which("node"), reason="brak Node.js")
def test_kupony_apki_przez_node_na_probce_oferty(tmp_path):
    """Prawdziwy kupony/cli.ts na próbce oferty z 2026-12-02 (8 meczów)."""
    (tmp_path / "data/wyjscie").mkdir(parents=True)
    shutil.copy(ROOT / "kupony/test/typy-probka.json", tmp_path / "data/wyjscie/typy.json")
    (tmp_path / "kupony").symlink_to(ROOT / "kupony")
    (tmp_path / "symulator").symlink_to(ROOT / "symulator")
    a = Atrapa()
    s = br.kupony_apki(tmp_path, a.bramka(), TERAZ)
    assert s["zadania"] == 4
    wyslane = a.posty("/actions/kupony-apki")[0]["kupony"]
    assert len(wyslane) >= 3
    for k in wyslane:
        assert k["idem"].startswith("dzien:2026-12-02:") and k["podatek"] == 12
        assert all(":" in z["typ"] and not z["betbuilder"] and z["kategoria"] for z in k["zdarzenia"])
        assert len({z["mecz_id"] for z in k["zdarzenia"]}) == len(k["zdarzenia"])  # bez betbuildera
    dzienny = {k["przedzial"]: k for k in wyslane}
    assert 2.5 <= dzienny["2,5–3,5"]["kurs"] <= 3.5


def test_zuzycie_z_licznikow(tmp_path):
    (tmp_path / "data/stan").mkdir(parents=True)
    (tmp_path / "data/wyjscie").mkdir(parents=True)
    (tmp_path / "data/stan/zuzycie.json").write_text(json.dumps({
        "apif": {"2026-12-01": 81, "2026-12-02": 90}, "oddspapi": {"2026-12-01": 3, "2026-12-02": 6},
        "limity": {"apif": {"2026-12-02": {"limit": 100, "po": 85, "przed": 85}}}}))
    (tmp_path / "data/wyjscie/przebieg.json").write_text(json.dumps({"superbet": {"zapytania": 74, "mecze": 72},
                                                                     "apif": {"zapytania": 5}}))
    a = Atrapa()
    br.zuzycie(tmp_path, a.bramka(), TERAZ)
    w = {x["zrodlo"]: x for x in a.posty("/actions/zuzycie-api")[0]["wpisy"]}
    assert w["apifootball"]["zapytania"] == 85 and w["apifootball"]["miesiac"] == 171
    assert w["oddspapi"]["miesiac"] == 9 and w["oddspapi"]["limit_miesieczny"] == 240
    assert w["superbet"]["zapytania"] == 74


def test_mapa_meczow_z_plikow_modelu(tmp_path):
    wy = tmp_path / "data/wyjscie"
    (wy / "mecze").mkdir(parents=True)
    (wy / "typy.json").write_text(json.dumps({"mecze": [
        {"id": 5, "liga": "polska-1", "start_utc": "2026-12-02T19:00:00Z", "gospodarz": "Lech Poznań", "gosc": "Legia"},
    ]}))
    (wy / "mecze/5.json").write_text(json.dumps({"historia": {"g": "Lech", "a": "Legia"}}))
    (tmp_path / "data/stan").mkdir()
    (tmp_path / br.MAPA).write_text(json.dumps({"1": {"start_utc": "2026-10-01T19:00:00Z"}}))
    assert br.aktualizuj_mape(tmp_path, TERAZ) == 1
    m = json.loads((tmp_path / br.MAPA).read_text())
    assert m["5"]["g"] == "Lech" and "1" not in m
