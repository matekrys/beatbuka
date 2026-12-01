from datetime import date

import httpx

from beatbuka.dopasowanie import Powiazania
from beatbuka.konfig import Konfig, Liga
from beatbuka.magazyn import Magazyn
from beatbuka.zrodla import apifootball as af

DZIS = date(2026, 12, 6)
K = Konfig([Liga("uefa-lm", "LM", (80794,), None, 2, 7, "api-football", 1),
            Liga("anglia-1", "PL", (106,), "E0", 39, 17, "football-data", 1)])


def fixture(fid, league, d, status, h, a, hid, aid, ft=(2, 1), ht=(1, 0)):
    return {"fixture": {"id": fid, "date": f"{d}T20:00:00+00:00", "status": {"short": status}},
            "league": {"id": league}, "teams": {"home": {"id": hid, "name": h}, "away": {"id": aid, "name": a}},
            "score": {"fulltime": {"home": ft[0], "away": ft[1]}, "halftime": {"home": ht[0], "away": ht[1]}}}


STATS = [
    {"team": {"id": 50}, "statistics": [{"type": "Corner Kicks", "value": 7}, {"type": "Yellow Cards", "value": 2},
                                        {"type": "Ball Possession", "value": "41%"},
                                        {"type": "expected_goals", "value": "1.66"},
                                        {"type": "Nowy typ XYZ", "value": 3},
                                        {"type": "Red Cards", "value": None}, {"type": "Total Shots", "value": 15}],
     "statistics_1h": [{"type": "Corner Kicks", "value": 4}, {"type": "Yellow Cards", "value": 1},
                       {"type": "Red Cards", "value": None}]},
    {"team": {"id": 40}, "statistics": [{"type": "Corner Kicks", "value": 3}, {"type": "Yellow Cards", "value": 3},
                                        {"type": "Ball Possession", "value": "59%"},
                                        {"type": "Red Cards", "value": 1}],
     "statistics_1h": [{"type": "Corner Kicks", "value": 1}, {"type": "Yellow Cards", "value": 0},
                       {"type": "Red Cards", "value": 0}]},
]
EVENTS = [
    {"type": "Card", "detail": "Yellow Card", "team": {"id": 40}, "time": {"elapsed": 50}},
    {"type": "Card", "detail": "Second Yellow card", "team": {"id": 40}, "time": {"elapsed": 70}},
    {"type": "Card", "detail": "Yellow Card", "team": {"id": 50}, "time": {"elapsed": 30}},
]


def test_parsuj_i_kartki():
    d = af.parsuj_statystyki(STATS, gid=50)
    assert (d["rozne_g"], d["rozne_a"], d["rozne_g_1p"], d["czerwone_g"], d["strzaly_g"]) == (7, 3, 4, 0, 15)
    assert d["af_corner_kicks_g"] == 7 and d["af_ball_possession_a"] == 59 and d["af_expected_goals_g"] == 1.66
    assert d["af_nowy_typ_xyz_g"] == 3          # nieznany typ zapisuje się sam
    assert "af_red_cards_g" not in d            # None z API: brak wartości, nie zero
    k = af.kartki_ze_zdarzen(EVENTS, gid=50)
    assert k == {"kartki_sb_g": 1, "kartki_sb_a": 3, "kartki_sb_g_1p": 1, "kartki_sb_a_1p": 0}


def test_uzupelnij_listy_statystyki_magazyn_i_budzet(tmp_path, mock_client):
    calls = []

    def h(req):
        p, q = req.url.path, dict(req.url.params)
        calls.append((p, q))
        if p == "/fixtures" and q.get("date") == "2026-12-05":
            return httpx.Response(200, json={"errors": [], "response": [
                fixture(1, 2, "2026-12-05", "FT", "Bayern Munich", "Arsenal", 50, 40),
                fixture(2, 2, "2026-12-05", "FT", "Inter", "Benfica", 60, 70),
                fixture(3, 999, "2026-12-05", "FT", "X", "Y", 1, 2)]})
        if p == "/fixtures":
            return httpx.Response(200, json={"errors": [], "response": []})
        if p == "/fixtures/statistics":
            return httpx.Response(200, json={"errors": [], "response": STATS})
        if p == "/fixtures/events":
            return httpx.Response(200, json={"errors": [], "response": EVENTS})
        return httpx.Response(404)

    api = af.Api(mock_client(h), "KLUCZ")
    m, stan = Magazyn(tmp_path), {}
    r = af.uzupelnij(api, K, m, stan, DZIS, set(), Powiazania(), budzet=5, log=print)
    # 3 listy + statystyki meczu 1 + zdarzenia (czerwona kartka) = 5; mecz 2 czeka na jutro
    assert api.zapytania == 5
    assert r["kolejka_po"] == {"P2 staty": 1, "P5 sezon": 1}
    (w1,) = [w for w in m.wiersze("uefa-lm", "2627") if w["apif_id"] == "1"]
    assert (w1["gole_g"], w1["rozne_g_1p"], w1["kartki_sb_a"]) == ("2", "4", "3")
    assert len(m.wiersze("uefa-lm", "2627")) == 2      # mecz 2 już z wynikiem, statystyki później
    assert "3" not in stan["mecze"]                     # liga spoza konfiguracji
    assert all("KLUCZ" not in str(c) for c in r["bledy"])
