import json

import httpx
import pytest

from probe.sources import SOURCES, apifootball, oddspapi, sofascore, superbet
from tests.conftest import mock_client

ENV = {"APIFOOTBALL_KEY": "AFKEY", "ODDSPAPI_KEY": "OPKEY"}


class Router:
    """MockTransport: odpowiedź zależna od fragmentu ścieżki; zapisuje wysłane zapytania."""

    def __init__(self, routes):
        self.routes = routes
        self.requests: list[httpx.Request] = []

    def __call__(self, request):
        self.requests.append(request)
        for fragment, reply in self.routes:
            if fragment in str(request.url):
                if isinstance(reply, httpx.Response):
                    return reply
                return httpx.Response(200, json=reply)
        return httpx.Response(404, json={"error": "brak trasy w mocku"})

    def client(self):
        return mock_client(self)


SOFA_OK = [
    ("/scheduled-events/", {"events": [{"id": 100, "homeTeam": {"id": 7, "name": "Lech"}, "awayTeam": {"id": 8, "name": "Legia"}}]}),
    ("/team/7/events/last/0", {"events": [
        {"id": 55, "status": {"type": "finished"}},
        {"id": 56, "status": {"type": "finished"}},
        {"id": 57, "status": {"type": "postponed"}},
    ]}),
    ("/event/56/statistics", {"statistics": [{"period": "ALL", "groups": [{"statisticsItems": [
        {"name": "Corner kicks", "key": "cornerKicks", "home": "5", "away": "3"},
        {"name": "Yellow cards", "key": "yellowCards", "home": "2", "away": "1"},
    ]}]}]}),
]

SUPERBET_OK = [
    ("/events/by-date", {"data": [
        {"eventId": 9001, "matchName": "Lech·Legia", "sportId": 5},
        {"eventId": 9002, "matchName": "Tenis A·B", "sportId": 4},
    ]}),
    ("/events/9001", {"data": [{"eventId": 9001, "odds": [
        {"marketId": 1, "marketName": "1X2", "price": 2.1},
        {"marketId": 1, "marketName": "1X2", "price": 3.4},
        {"marketId": 77, "marketName": "Rzuty rożne – suma", "price": 1.8},
        {"marketId": 88, "marketName": "Kartki – suma", "price": 1.9},
    ]}]}),
]

AF_OK = [
    ("/status", {"errors": [], "response": {
        "account": {"firstname": "Jan", "lastname": "Kowalski-Testowy", "email": "jan.k@example.com"},
        "requests": {"current": 3, "limit_day": 100}}}),
    ("/fixtures/statistics", {"errors": [], "response": [{"team": {"id": 1}, "statistics": [
        {"type": "Corner Kicks", "value": 4}, {"type": "Yellow Cards", "value": 2}]}]}),
    ("/fixtures", {"errors": [], "response": [
        {"fixture": {"id": 11, "status": {"short": "FT"}}},
        {"fixture": {"id": 12, "status": {"short": "NS"}}},
    ]}),
    ("/odds", {"errors": [], "response": [{"bookmakers": [{"name": "Pinnacle", "bets": [
        {"name": "Corners Over Under"}, {"name": "Cards Over/Under"}]}]}]}),
]

OP_OK = [
    ("/v4/bookmakers", [{"slug": "pinnacle"}, {"slug": "superbet"}]),
    ("/v4/fixtures", [{"fixtureId": "id1", "hasOdds": True, "participant1Name": "A", "participant2Name": "B"}]),
    ("/v4/odds", {"fixtureId": "id1", "bookmakerOdds": {"pinnacle": {"markets": {"101": {}, "1010": {}}}}}),
]


def test_sofascore_chain():
    r = Router(SOFA_OK)
    results = sofascore.run(r.client(), ENV)
    assert [x.verdict for x in results] == ["OK", "OK", "OK"]
    paths = [q.url.path for q in r.requests]
    assert "/api/v1/team/7/events/last/0" in paths
    assert "/api/v1/event/56/statistics" in paths
    assert "rożne: tak" in results[2].note and "kartki: tak" in results[2].note


def test_sofascore_stats_without_corners_reported():
    routes = SOFA_OK[:2] + [("/event/56/statistics", {"statistics": [{"period": "ALL", "groups": [{"statisticsItems": [
        {"name": "Ball possession", "key": "ballPossession"}]}]}]})]
    results = sofascore.run(Router(routes).client(), ENV)
    assert "rożne: NIE" in results[2].note and "kartki: NIE" in results[2].note


def test_empty_schedule_skips_rest():
    r = Router([("/scheduled-events/", {"events": []})])
    results = sofascore.run(r.client(), ENV)
    assert results[0].verdict == "OK"
    assert all(x.verdict == "POMINIĘTE" and "brak meczu do sprawdzenia" in x.note for x in results[1:])
    assert len(results) == 3
    assert len(r.requests) == 1


def test_superbet_empty_offer_skips_rest():
    r = Router([("/events/by-date", {"data": []})])
    results = superbet.run(r.client(), ENV)
    assert results[0].verdict == "OK"
    assert results[1].verdict == "POMINIĘTE" and "brak meczu do sprawdzenia" in results[1].note
    assert len(r.requests) == 1


@pytest.mark.parametrize("module", [apifootball, oddspapi])
def test_missing_key_skips(module):
    r = Router([])
    results = module.run(r.client(), {})
    assert len(results) == 1
    assert results[0].verdict == "POMINIĘTE"
    assert "brak klucza" in results[0].note
    assert len(r.requests) == 0


def test_apifootball_errors_field_is_limit():
    r = Router([("/status", {"errors": {"requests": "You have reached the request limit for the day"}, "response": []})])
    results = apifootball.run(r.client(), ENV)
    assert results[0].verdict == "ZABLOKOWANE"
    assert "limit" in results[0].note
    assert all(x.verdict == "POMINIĘTE" for x in results[1:])


def test_apifootball_plan_error_is_error_not_ok():
    routes = [AF_OK[0], ("/fixtures", {"errors": {"plan": "Free plans do not have access to this season"}, "response": []})]
    results = apifootball.run(Router(routes).client(), ENV)
    assert results[1].verdict == "BŁĄD"
    assert "Free plans" in results[1].note


def test_apifootball_key_in_header_not_leaked():
    r = Router(AF_OK)
    results = apifootball.run(r.client(), ENV)
    assert r.requests[0].headers["x-apisports-key"] == "AFKEY"
    assert all("AFKEY" not in x.url + x.sample + x.note for x in results)
    assert "3/100" in results[0].note


def test_apifootball_chain_facts():
    results = apifootball.run(Router(AF_OK).client(), ENV)
    assert [x.verdict for x in results] == ["OK"] * 4
    assert "rożne: tak" in results[2].note
    assert "Pinnacle: tak" in results[3].note


def test_oddspapi_key_masked_and_pinnacle():
    r = Router(OP_OK)
    results = oddspapi.run(r.client(), ENV)
    assert [x.verdict for x in results] == ["OK"] * 3
    assert r.requests[0].url.params["apiKey"] == "OPKEY"
    assert all("OPKEY" not in x.url + x.sample + x.note for x in results)
    assert "Pinnacle: tak" in results[0].note
    assert "Pinnacle: tak" in results[2].note


def test_oddspapi_no_fixture_with_odds():
    routes = [OP_OK[0], ("/v4/fixtures", [])]
    results = oddspapi.run(Router(routes).client(), ENV)
    assert results[2].verdict == "POMINIĘTE"


def test_budget():
    limits = {superbet: (SUPERBET_OK, 6), sofascore: (SOFA_OK, 6), apifootball: (AF_OK, 4), oddspapi: (OP_OK, 3)}
    for module, (routes, limit) in limits.items():
        r = Router(routes)
        module.run(r.client(), ENV)
        assert 0 < len(r.requests) <= limit, module.NAME


def test_blocked_first_step_stops_chain():
    r = Router([("/events/by-date", httpx.Response(403, text="Forbidden"))])
    results = superbet.run(r.client(), ENV)
    assert results[0].verdict == "ZABLOKOWANE"
    assert all(x.verdict == "POMINIĘTE" for x in results[1:])
    assert len(r.requests) == 1


def test_superbet_markets_and_betbuilder():
    results = superbet.run(Router(SUPERBET_OK).client(), ENV)
    assert results[0].verdict == "OK" and "piłka: 1" in results[0].note
    assert "rynki: 3" in results[1].note
    assert "rożne: tak" in results[1].note and "kartki: tak" in results[1].note
    assert results[2].name == "betbuilder"
    assert results[2].verdict == "POMINIĘTE" and "nie znaleziono endpointu" in results[2].note


def test_sources_order():
    assert [m.NAME for m in SOURCES] == ["superbet", "sofascore", "apifootball", "oddspapi"]


def test_apifootball_status_personal_data_removed():
    results = apifootball.run(Router(AF_OK).client(), ENV)
    sample = results[0].sample
    for leaked in ("Jan", "Kowalski", "jan.k@example.com", "example.com"):
        assert leaked not in sample
    assert json.loads(sample) == {"requests": {"current": 3, "limit_day": 100}}


def test_sofascore_second_host_after_block():
    routes = [("api.sofascore.com", httpx.Response(403, json={"error": {"code": 403}}))] + SOFA_OK
    r = Router(routes)
    results = sofascore.run(r.client(), ENV)
    assert [x.verdict for x in results] == ["ZABLOKOWANE", "OK", "OK", "OK"]
    assert "www.sofascore.com" in results[1].name
    assert all(q.url.host == "www.sofascore.com" for q in r.requests[1:])
    assert len(r.requests) <= 6


def test_sofascore_both_hosts_blocked():
    r = Router([("sofascore.com", httpx.Response(403, json={}))])
    results = sofascore.run(r.client(), ENV)
    assert [x.verdict for x in results] == ["ZABLOKOWANE", "ZABLOKOWANE", "POMINIĘTE", "POMINIĘTE"]
    assert len(r.requests) == 2


def test_superbet_picks_richest_match():
    routes = [("/events/by-date", {"data": [
        {"eventId": 1, "sportId": 5, "marketCount": 14},
        {"eventId": 2, "sportId": 5, "marketCount": 240},
    ]}), ("/events/2", {"data": [{"odds": [{"marketId": 1, "marketName": "Mecz", "tags": "Combinable,BetBuilder"}]}]})]
    r = Router(routes)
    results = superbet.run(r.client(), ENV)
    assert r.requests[1].url.path.endswith("/events/2")
    assert "BetBuilder" in results[1].note and "Combinable: 1/1" in results[1].note


def test_oddspapi_prefers_pinnacle_fixture():
    routes = [OP_OK[0], ("/v4/fixtures", [
        {"fixtureId": "bez", "hasOdds": True, "externalProviders": {"pinnacleId": None}},
        {"fixtureId": "zpin", "hasOdds": True, "externalProviders": {"pinnacleId": 123}},
    ]), OP_OK[2]]
    r = Router(routes)
    results = oddspapi.run(r.client(), ENV)
    assert r.requests[2].url.params["fixtureId"] == "zpin"
    assert "nieustalone" in results[2].note
