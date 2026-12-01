from datetime import date

import httpx

from beatbuka.limity import Liczniki
from beatbuka.zrodla import oddspapi as op

DZIS = date(2026, 12, 6)
RYNKI = {
    1010: {"marketId": 1010, "marketName": "Corners - Over Under Full Time", "marketType": "totals-corners",
           "period": "fulltime", "handicap": 9.5,
           "outcomes": [{"outcomeId": 1010, "outcomeName": "Over"}, {"outcomeId": 1011, "outcomeName": "Under"}]},
}
FX = [{"fixtureId": "id1", "tournamentId": 17, "externalProviders": {"betradarId": 111}},
      {"fixtureId": "id2", "tournamentId": 999, "externalProviders": {"betradarId": 222}}]
ODDS = [{"fixtureId": "id1", "bookmakerOdds": {"pinnacle": {"markets": {"1010": {"marketActive": True, "outcomes": {
    "1010": {"players": {"0": {"price": 1.9, "mainLine": True, "active": True}}},
    "1011": {"players": {"0": {"price": 1.95, "mainLine": True, "active": True}}}}}}}}}]


def handler(calls):
    def h(req):
        calls.append(str(req.url))
        if req.url.path.endswith("/fixtures"):
            return httpx.Response(200, json=FX)
        return httpx.Response(200, json=ODDS)
    return h


def test_migawka_raz_dziennie_i_limity(tmp_path, mock_client):
    calls, stan = [], {}
    lic = Liczniki(tmp_path / "z.json")
    mecze = [{"sb_id": 5, "betradar": "111"}, {"sb_id": 6, "betradar": "333"}]
    w, r = op.migawka(mock_client(handler(calls)), "TAJNE", mecze, lic, stan, DZIS, rynki=RYNKI)
    assert r["status"] == "zrobiona" and r["zapytania"] == 2 and r["dopasowane"] == 1
    assert w["mecze"]["5"]["kursy"][0] == {"rynek": "Corners - Over Under Full Time", "typ": "totals-corners",
                                           "okres": "mecz", "linia": 9.5, "wynik": "Over", "kurs": 1.9,
                                           "glowna": True}
    assert "tournamentIds=17" in calls[1] and "999" not in calls[1]
    w2, r2 = op.migawka(mock_client(handler(calls)), "TAJNE", mecze, lic, stan, DZIS, rynki=RYNKI)
    assert w2 is None and "już jest" in r2["status"]
    lic.dodaj("oddspapi", DZIS, 6)
    w3, r3 = op.migawka(mock_client(handler(calls)), "TAJNE", mecze, lic, stan, DZIS, tryb="tak", rynki=RYNKI)
    assert w3 is None and "limit" in r3["status"]
