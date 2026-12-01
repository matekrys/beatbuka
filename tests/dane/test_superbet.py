from datetime import datetime, timezone

import httpx

from beatbuka.konfig import Konfig, Liga
from beatbuka.rynki import Katalog
from beatbuka.zrodla import superbet as sb

TERAZ = datetime(2026, 12, 1, 4, 0, tzinfo=timezone.utc)
K = Konfig([Liga("wlochy-1", "Serie A", (104,), "I1", 135, 23, "football-data", 1)])
KAT = Katalog.wczytaj("config/rynki.toml")


def ev(eid, t, sport=5, utc="2026-12-02T19:45:00Z", name="Inter Mediolan·Genoa"):
    return {"eventId": eid, "tournamentId": t, "sportId": sport, "utcDate": utc, "matchName": name,
            "betradarId": "74748304"}


def test_wybierz_mecze_okno_72h_liga_i_sport():
    zd = [ev(1, 104), ev(2, 999), ev(3, 104, sport=4), ev(4, 104, utc="2026-12-04T05:00:00Z"),
          ev(5, 104, utc="2026-12-01T03:59:00Z"), ev(1, 104)]
    assert [e["eventId"] for e in sb.wybierz_mecze(zd, K, TERAZ)] == [1]


def test_normalizuj_mecz_liczy_rozpoznane_pominiete_nieznane():
    det = {**ev(1, 104), "odds": [
        {"marketId": 547, "name": "1", "code": "1", "price": 1.4, "status": "active", "tags": "Combinable,v2",
         "outcomeId": 1470},
        {"marketId": 704, "name": "powyżej 9.5", "code": "/0+", "price": 1.8, "specifiers": {"total": "9.5"},
         "status": "active", "tags": "Corners (BLENDED),Combinable"},
        {"marketId": 532, "name": "Inter Mediolan & tak", "price": 2.5, "status": "active"},
        {"marketId": 777777, "marketName": "Inter Mediolan - coś nowego", "name": "x", "price": 3.0,
         "status": "active"},
        {"marketId": 547, "name": "X", "code": "0", "price": 4.0, "status": "suspended"},
    ]}
    nieznane = {}
    m = sb.normalizuj_mecz(det, "wlochy-1", KAT, nieznane)
    assert m["liczniki"] == {"kursy": 4, "rozpoznane": 2, "pominiete": 1, "nieznane": 1}
    assert m["kursy"][1] | {} == {"rynek": 704, "stat": "rozne", "zakres": "mecz", "podmiot": "suma", "typ": "ou",
                                  "wybor": "pow", "linia": 9.5, "kurs": 1.8, "combinable": True, "outcome": None}
    assert nieznane[777777]["nazwa"] == "Gospodarz - coś nowego"
    assert m["gospodarz"] == "Inter Mediolan" and m["betradar"] == "74748304"


def test_pobierz_oferte(mock_client):
    def h(req):
        if "by-date" in str(req.url):
            return httpx.Response(200, json={"data": [ev(1, 104)]})
        return httpx.Response(200, json={"data": [{**ev(1, 104), "odds": [
            {"marketId": 547, "name": "1", "code": "1", "price": 1.4, "status": "active", "tags": "Combinable"}]}]})

    mecze, r = sb.pobierz_oferte(mock_client(h), K, KAT, TERAZ)
    assert len(mecze) == 1 and r["zapytania"] == 3 and r["po_lidze"] == {"wlochy-1": 1}
