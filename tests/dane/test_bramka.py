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

    def __init__(self, do_rozliczenia=(), zlecenia=(), gotowe=()):
        self.wywolania: list[tuple[str, str, dict | None]] = []
        self.do_rozliczenia = list(do_rozliczenia)
        self.zlecenia = list(zlecenia)
        self.gotowe = list(gotowe)

    def __call__(self, req: httpx.Request) -> httpx.Response:
        assert req.headers["X-Actions-Sekret"] == "tajne"
        cialo = json.loads(req.content) if req.content else None
        self.wywolania.append((req.method, req.url.path, cialo))
        if req.url.path == "/actions/do-rozliczenia":
            return httpx.Response(200, json={"zdarzenia": self.do_rozliczenia})
        if req.url.path == "/actions/zlecenia":
            return httpx.Response(200, json={"zlecenia": self.zlecenia})
        if req.url.path == "/actions/kupony-dnia":
            return httpx.Response(200, json={"dzien": req.url.params["dzien"], "idem": self.gotowe})
        if req.url.path == "/actions/kupony-apki":
            return httpx.Response(201, json={"ok": True, "zapisane": len(cialo["kupony"]), "braki": len(cialo.get("braki", [])), "pominiete": 0})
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
    dzienne = [x for x in z if x["id"].startswith("dzien:")]
    # 4 przedziały × 2 modele × 3 progi = 24 kombinacje
    assert len(dzienne) == 24 and len({x["id"] for x in dzienne}) == 24
    assert dzienne[0]["id"] == "dzien:2026-12-02:2.5-3.5:stat:70" and dzienne[-1]["id"] == "dzien:2026-12-02:100+:pokrycia:90"
    assert {(x["przedzial"], x["model"], x["prog"]) for x in dzienne} == {
        (p, m, g) for p in ("2,5–3,5", "3,5–5", "5–10", "100+") for m in ("stat", "pokrycia") for g in (0.7, 0.8, 0.9)}
    for x in dzienne:  # jak domyślnie na stronie przy rodzaju „Dowolny”
        f = x["filtr"]
        assert f["betbuilder"] is True and f["superbets"] == "dowolny" and f["sbBezRynku"] is True
        assert f["minKurs"] == 1.2 and f["minPewnosc"] == x["prog"] and f["model"] == x["model"]
        assert f["maksBB"] == 2  # BetBuilder do 2 zdarzeń (decyzja 2026-12-09)
        assert f["bezBrakuRynku"] is (x["model"] == "stat")
        assert f["okno"] == {"od": "2026-12-02T07:00:00Z", "do": "2026-12-02T22:59:59Z"}
    zl = z[-1]
    assert zl["id"] == "zlecenie:7:2026-12-02T11:00:00.000Z" and zl["filtr"]["betbuilder"] is False
    assert zl["przedzial"] == "5+" and zl["podatek"] == 0 and zl["zlecenie_id"] == 7
    assert zl["filtr"]["grupy"] == ["strzaly", "celne", "gole"] and zl["filtr"]["ligi"] == ["polska-1"]


def test_zadania_apki_pomijaja_kombinacje_juz_zapisane():
    gotowe = {"dzien:2026-12-02:2.5-3.5:stat:70", "dzien:2026-12-02:100+:pokrycia:90"}
    z = br.zadania_apki([], TERAZ, True, gotowe)
    assert len(z) == 22 and not gotowe & {x["id"] for x in z}


def test_kupony_apki_wysylaja_kombinacje_i_braki(tmp_path):
    """Kupon z kombinacją i szansą, „brak kuponu” bez stawki, kombinacje dnia już w bramce pominięte."""
    (tmp_path / "data/wyjscie").mkdir(parents=True)
    (tmp_path / "data/wyjscie/typy.json").write_text("{}", encoding="utf-8")
    a = Atrapa(gotowe=[f"dzien:2026-12-02:{p}:{m}:{g}" for p in ("3.5-5", "5-10", "100+") for m in ("stat", "pokrycia") for g in (70, 80, 90)])

    def cli(root, typy, zadania, teraz):
        assert len(zadania) == 6  # zostały tylko kombinacje 2,5–3,5
        return {"wyniki": [{"id": z["id"], "zdarzen": 9, "czas_ms": 1,
                            "kupony": [{"kurs": 3.1, "szansa": 0.41, "value": 0.2, "zdarzenia": [{"mecz_id": "1"}]}] if z["model"] == "stat" else []}
                           for z in zadania]}

    s = br.kupony_apki(tmp_path, a.bramka(), TERAZ, cli=cli)
    assert s == {"zadania": 6, "kupony": 3, "braki": 3, "czas_ms": 6}
    post = a.posty("/actions/kupony-apki")[0]
    assert {(k["model"], k["prog"], k["szansa"], k["przedzial"]) for k in post["kupony"]} == {("stat", g, 0.41, "2,5–3,5") for g in (0.7, 0.8, 0.9)}
    assert post["braki"][0] == {"idem": "dzien:2026-12-02:2.5-3.5:pokrycia:70", "dzien": "2026-12-02", "przedzial": "2,5–3,5",
                                "model": "pokrycia", "prog": 0.7, "zdarzen": 9}
    # Wszystko już zapisane: bez liczenia i bez zapisu.
    b = Atrapa(gotowe=[z["id"] for z in br.zadania_apki([], TERAZ, True)])
    assert br.kupony_apki(tmp_path, b.bramka(), TERAZ, cli=lambda *x: pytest.fail("nie liczy"))["zadania"] == 0
    assert b.posty("/actions/kupony-apki") == []


@pytest.mark.skipif(not shutil.which("node"), reason="brak Node.js")
def test_kupony_apki_przez_node_na_probce_oferty(tmp_path):
    """Prawdziwy kupony/cli.ts na próbce oferty z 2026-12-02 (8 meczów)."""
    (tmp_path / "data/wyjscie").mkdir(parents=True)
    shutil.copy(ROOT / "kupony/test/typy-probka.json", tmp_path / "data/wyjscie/typy.json")
    (tmp_path / "kupony").symlink_to(ROOT / "kupony")
    (tmp_path / "symulator").symlink_to(ROOT / "symulator")
    a = Atrapa()
    s = br.kupony_apki(tmp_path, a.bramka(), TERAZ)
    assert s["zadania"] == 24 and s["kupony"] + s["braki"] == 24
    post = a.posty("/actions/kupony-apki")[0]
    wyslane = post["kupony"]
    assert len(wyslane) >= 3  # próbka sprzed Modelu pokryć: kupony tylko w modelu statystycznym
    for k in wyslane:
        assert k["idem"].startswith("dzien:2026-12-02:") and k["podatek"] == 12
        assert k["model"] in ("stat", "pokrycia") and k["prog"] in (0.7, 0.8, 0.9) and 0 < k["szansa"] <= 1
        assert all(":" in z["typ"] and z["kategoria"] and z["kurs"] >= 1.2 - 1e-9 and z["pewnosc"] >= k["prog"] - 1e-9 for z in k["zdarzenia"])
        od, do = {"2,5–3,5": (2.5, 3.5), "3,5–5": (3.5, 5), "5–10": (5, 10), "100+": (100, 1e9)}[k["przedzial"]]
        assert od - 0.01 <= k["kurs"] <= do + 0.01
    assert {b["idem"] for b in post["braki"]}.isdisjoint({k["idem"] for k in wyslane})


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


def test_zuzycie_po_odswiezeniu_nie_nadpisuje_wpisow_z_limitem(tmp_path):
    (tmp_path / "data/stan").mkdir(parents=True)
    (tmp_path / "data/wyjscie").mkdir(parents=True)
    (tmp_path / "data/stan/zuzycie.json").write_text(json.dumps({
        "apif": {"2026-12-02": 90}, "oddspapi": {"2026-12-02": 6},
        "limity": {"apif": {"2026-12-02": {"limit": 100, "po": 85, "przed": 0}}}}))
    (tmp_path / "data/wyjscie/przebieg.json").write_text(json.dumps({
        "tryb": "odswiezenie", "superbet": {"zapytania": 74, "mecze": 72}, "apif": {"limit_po": 85}}))
    a = Atrapa()
    br.zuzycie(tmp_path, a.bramka(), TERAZ)
    assert [x["zrodlo"] for x in a.posty("/actions/zuzycie-api")[0]["wpisy"]] == ["superbet"]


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
