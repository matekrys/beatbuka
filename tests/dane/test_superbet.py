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
                                  "wybor": "pow", "linia": 9.5, "kurs": 1.8, "combinable": False, "uuid": None, "outcome": None}
    assert nieznane[777777]["nazwa"] == "Gospodarz - coś nowego"
    assert m["gospodarz"] == "Inter Mediolan" and m["betradar"] == "74748304"


def test_pobierz_oferte(mock_client):
    def h(req):
        if "betbuilder" in str(req.url):
            return httpx.Response(404)
        if "by-date" in str(req.url):
            return httpx.Response(200, json={"data": [ev(1, 104)]})
        return httpx.Response(200, json={"data": [{**ev(1, 104), "odds": [
            {"marketId": 547, "name": "1", "code": "1", "price": 1.4, "status": "active", "tags": "Combinable"}]}]})

    mecze, r = sb.pobierz_oferte(mock_client(h), K, KAT, TERAZ)
    assert len(mecze) == 1 and r["zapytania"] == 3 and r["po_lidze"] == {"wlochy-1": 1}


# ---------------- BetBuilder

def kurs(mid, nazwa, uuid, **kw):
    return {"marketId": mid, "name": nazwa, "code": nazwa, "price": 1.5, "status": "active", "uuid": uuid, **kw}


def oferta_bb(mock_client, rynki, lista=lambda: httpx.Response(200, json={"events": ["1", "2"]}), mecze=(1, 2, 3)):
    """Mecze z kursami 1, X, 2 (uuid a<id>, b<id>, c<id>). rynki(id) = odpowiedź z listą BetBuildera meczu."""
    pytane = []

    def h(req):
        u = req.url
        if u.path.endswith("getBetbuilderEvents"):
            assert u.params["target"] == "SB_PL"
            return lista()
        if u.path.endswith("getBetbuilderMarketsForMatch"):
            pytane.append(int(u.params["match_id"]))
            return rynki(pytane[-1])
        if "by-date" in u.path:
            return httpx.Response(200, json={"data": [ev(i, 104) for i in mecze]})
        i = int(u.path.rsplit("/", 1)[1])
        return httpx.Response(200, json={"data": [{**ev(i, 104), "odds": [
            kurs(547, "1", f"a{i}", tags="Combinable"), kurs(547, "X", f"b{i}"), kurs(547, "2", f"c{i}")]}]})

    m, r = sb.pobierz_oferte(mock_client(h), K, KAT, TERAZ)
    return {x["sb_id"]: (x["betbuilder"], [k["combinable"] for k in x["kursy"]]) for x in m}, r, pytane, m


def lista_meczu(i, **statusy):
    return httpx.Response(200, json={"matchId": str(i), "markets": [{"id": "547", "odds": [
        {"uuid": f"{u}{i}", "status": s} for u, s in statusy.items()]}]})


def test_betbuilder_konkretny_aktywny_kurs_a_nie_tag(mock_client):
    w, r, pytane, m = oferta_bb(mock_client, lambda i: lista_meczu(i, b="ACTIVE", c="BLOCKED"))
    assert w[1] == (True, [False, True, False])       # a: tag Combinable, ale nie ma na liście; c: zablokowany
    assert w[3] == (False, [False, False, False]) and pytane == [1, 2]   # poza listą meczów: na pewno nie wchodzi
    bb = r["betbuilder"]
    assert (bb["mecze_z_lista"], bb["mecze_bez"], bb["mecze_nie_wiadomo"], bb["kursy"]) == (2, 1, 0, 2)
    assert bb["zapytania"] == 3 and bb["bledy"] == []
    assert "uuid" not in m[0]["kursy"][0]
    assert m[0]["laczone"] == {"547|X|": "b1"} and m[2]["laczone"] == {}


def test_klucz_zdarzenia_jak_w_kuponach():
    for linia, tekst in ((None, ""), (8.5, "8.5"), (2.0, "2"), (-1.0, "-1"), (-0.25, "-0.25"), (12.5, "12.5")):
        assert sb.klucz_zdarzenia({"rynek": 704, "wybor": "pow", "linia": linia}) == f"704|pow|{tekst}"


def test_betbuilder_blad_to_nie_wiadomo(mock_client):
    w, r, _, _ = oferta_bb(mock_client, lambda i: httpx.Response(404) if i == 1 else lista_meczu(i, a="ACTIVE"))
    assert w[1] == (None, [False, False, False]) and w[2] == (True, [True, False, False])
    assert r["betbuilder"]["mecze_nie_wiadomo"] == 1 and len(r["betbuilder"]["bledy"]) == 1 and r["bledy"] == []


def test_betbuilder_bez_listy_meczow_pyta_o_kazdy(mock_client):
    for lista in (lambda: httpx.Response(404), lambda: httpx.Response(200, json={"events": []}),
                  lambda: httpx.Response(200, json=[])):
        w, r, pytane, _ = oferta_bb(mock_client, lambda i: lista_meczu(i, a="ACTIVE"), lista)
        assert pytane == [1, 2, 3] and all(x[0] is True for x in w.values()) and r["betbuilder"]["bledy"]


def test_betbuilder_zly_format_albo_obce_uuid_to_nie_wiadomo(mock_client):
    for zla in (httpx.Response(200, json={"markets": None}), httpx.Response(200, json=[]),
                httpx.Response(200, json={"markets": [{"odds": [{"status": "ACTIVE"}]}]}),
                httpx.Response(200, text="<html>"), lista_meczu(99, a="ACTIVE")):
        w, r, _, _ = oferta_bb(mock_client, lambda i, z=zla: z)
        assert w[1][0] is None and w[2][0] is None and r["betbuilder"]["mecze_nie_wiadomo"] == 2


def test_betbuilder_host_nie_dziala_przebieg_idzie_dalej(mock_client):
    def padl(*_):
        raise httpx.ConnectError("x")
    w, r, pytane, _ = oferta_bb(mock_client, padl, padl, mecze=tuple(range(1, 9)))
    assert len(w) == 8 and all(x[0] is None for x in w.values())
    assert r["betbuilder"]["zapytania"] == sb.MAKS_BLEDOW_BB and len(set(pytane)) == 2   # bez czekania na każdy mecz
    assert r["mecze"] == 8 and r["bledy"] == []
