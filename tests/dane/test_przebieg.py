import json
import shutil
from datetime import datetime, timedelta, timezone
from pathlib import Path

import httpx

from beatbuka import przebieg

TERAZ = datetime(2026, 12, 6, 4, 0, tzinfo=timezone.utc)   # 5:00 w Polsce
FD = ("Div,Date,Time,HomeTeam,AwayTeam,FTHG,FTAG,HTHG,HTAG,HS,AS,HST,AST,HF,AF,HC,AC,HY,AY,HR,AR,AvgCH,AvgCD,AvgCA\n"
      "I1,29/11/2026,20:45,Inter,Genoa,2,0,1,0,15,8,6,2,10,12,7,3,2,3,0,0,1.3,5,9\n"
      "I1,30/11/2026,20:45,Milan,Lazio,1,1,0,0,12,9,4,3,11,13,5,4,1,2,0,0,2,3.4,3.8\n")


def det(eid, name, utc, br, odds):
    return {"eventId": eid, "tournamentId": 104, "sportId": 5, "utcDate": utc, "matchName": name,
            "betradarId": br, "odds": odds}


ODDS = [{"marketId": 547, "name": "1", "code": "1", "price": 1.4, "status": "active", "tags": "Combinable"},
        {"marketId": 704, "name": "powyżej 9.5", "code": "/0+", "price": 1.8, "specifiers": {"total": "9.5"}, "uuid": "u704",
         "status": "active", "tags": "Combinable"},
        {"marketId": 888888, "marketName": "Inter Mediolan - nowy rynek", "name": "x", "price": 2.0,
         "status": "active"}]
EVENTS = [det(1, "Inter Mediolan·Genoa", "2026-12-06T19:45:00Z", "111", ODDS),
          det(2, "AC Milan·Lazio Rzym", "2026-12-07T19:45:00Z", "222", ODDS)]


def handler(calls):
    def h(req):
        u, host = req.url, req.url.host
        calls.append(f"{host}{u.path}?{u.query.decode()}")
        if "superbet" in host:
            if u.path.endswith("getBetbuilderEvents"):
                return httpx.Response(200, json={"events": ["1"]})
            if u.path.endswith("getBetbuilderMarketsForMatch"):
                return httpx.Response(200, json={"markets": [{"odds": [{"uuid": "u704", "status": "ACTIVE"}]}]})
            if "by-date" in u.path:
                return httpx.Response(200, json={"data": EVENTS})
            eid = int(u.path.rsplit("/", 1)[1])
            return httpx.Response(200, json={"data": [e for e in EVENTS if e["eventId"] == eid]})
        if "football-data" in host:
            if req.headers.get("if-none-match") == '"v1"':
                return httpx.Response(304)
            if "2627/I1" in u.path:
                return httpx.Response(200, text=FD, headers={"ETag": '"v1"'})
            return httpx.Response(404)
        if "api-sports" in host:
            if u.path == "/status":
                return httpx.Response(200, json={"errors": [], "response": {
                    "account": {"email": "ktos@example.com"}, "requests": {"current": 10, "limit_day": 100}}})
            if u.path == "/fixtures" and u.params.get("date") == "2026-12-06":
                return httpx.Response(200, json={"errors": [], "response": [{
                    "fixture": {"id": 77, "date": "2026-12-06T19:45:00+00:00", "status": {"short": "NS"}},
                    "league": {"id": 135}, "teams": {"home": {"id": 505, "name": "Inter"},
                                                     "away": {"id": 495, "name": "Genoa"}},
                    "score": {"fulltime": {"home": None, "away": None}, "halftime": {"home": None, "away": None}}}]})
            return httpx.Response(200, json={"errors": [], "response": []})
        if "oddspapi" in host:
            if u.path.endswith("/fixtures"):
                return httpx.Response(200, json=[{"fixtureId": "idA", "tournamentId": 23,
                                                  "externalProviders": {"betradarId": 111}}])
            return httpx.Response(200, json=[{"fixtureId": "idA", "bookmakerOdds": {}}])
        return httpx.Response(404)
    return h


def przygotuj(tmp_path: Path) -> Path:
    for p in ("config/ligi.toml", "config/rynki.toml", "config/druzyny.toml", "data/rozpoznanie/oddspapi-rynki.json"):
        (tmp_path / p).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(p, tmp_path / p)
    return tmp_path


def test_pelny_przebieg_i_przyrostowosc(tmp_path, mock_client):
    root = przygotuj(tmp_path)
    calls = []
    env = {"APIFOOTBALL_KEY": "AFKEY", "ODDSPAPI_KEY": "OPKEY"}
    kod = przebieg.uruchom(root, "schedule", "auto", env, TERAZ, mock_client(handler(calls)))
    assert kod == 0
    oferta = json.loads((root / "data/wyjscie/oferta.json").read_text(encoding="utf-8"))
    assert [m["sb_id"] for m in oferta["mecze"]] == [1, 2]
    m1 = oferta["mecze"][0]
    assert m1["dopasowania"]["fd"] == {"gospodarz": "Inter", "gosc": "Genoa"}
    assert m1["dopasowania"]["apif"]["id"] == "77" and m1["dopasowania"]["oddspapi"] == "idA"
    assert oferta["mecze"][1]["dopasowania"]["fd"] == {"gospodarz": "Milan", "gosc": "Lazio"}
    assert m1["kursy"][0][4] == 0 and m1["kursy"][1] == [704, "pow", 9.5, 1.8, 1]
    assert m1["betbuilder"] is True and oferta["mecze"][1]["betbuilder"] is False
    # identyfikatory do sprawdzania łącznego kursu: osobny plik meczu z listą, nie w ofercie
    assert json.loads((root / "data/wyjscie/laczone/1.json").read_text(encoding="utf-8")) == {
        "format": 1, "zdarzenia": {"704|pow|9.5": "u704"}}
    assert not (root / "data/wyjscie/laczone/2.json").exists() and "laczone" not in m1
    assert (root / "data/historia/wlochy-1/2627.csv").exists()
    raporty = list((root / "reports/dane").glob("*.md"))
    md = raporty[0].read_text(encoding="utf-8")
    assert "888888" in md and "Gospodarz - nowy rynek" in md
    assert "## Rynki Superbetu bez statystyki w źródłach" in md
    assert "mecze z listą 1, bez BetBuildera 1, nie wiadomo 0; 1 z 4 rozpoznanych" in md
    # prywatność: żadnych kluczy ani danych konta w plikach
    for p in root.rglob("*"):
        if p.is_file() and p.suffix in (".json", ".md", ".csv"):
            t = p.read_text(encoding="utf-8")
            assert "AFKEY" not in t and "OPKEY" not in t and "ktos@example.com" not in t, p

    # drugi przebieg tego samego dnia z przycisku: bez migawki OddsPapi, football-data 304, Superbet od nowa
    calls.clear()
    przebieg.uruchom(root, "workflow_dispatch", "auto", env, TERAZ, mock_client(handler(calls)))
    assert not any("oddspapi" in c for c in calls)
    assert not any("mmz4281" in c and "/2627/" not in c for c in calls)   # zakończone sezony: nigdy więcej
    # harmonogram tego samego dnia: pominięty
    calls.clear()
    przebieg.uruchom(root, "schedule", "auto", env, TERAZ, mock_client(handler(calls)))
    assert calls == []


ENV = {"APIFOOTBALL_KEY": "AFKEY", "ODDSPAPI_KEY": "OPKEY"}


def stan_plikow(root: Path, *foldery: str) -> dict[str, bytes]:
    return {str(p.relative_to(root)): p.read_bytes() for f in foldery for p in (root / f).rglob("*")
            if p.is_file() and p.name != "harmonogram.json"}


def test_odswiezenie_tylko_superbet_i_bez_zmian_stanu(tmp_path, mock_client):
    root = przygotuj(tmp_path)
    calls = []
    przebieg.uruchom(root, "workflow_dispatch", "auto", ENV, TERAZ, mock_client(handler(calls)), tryb="auto")
    assert any("api-sports" in c for c in calls) and any("oddspapi" in c for c in calls)
    przed = stan_plikow(root, "data/stan", "data/historia")
    migawka = (root / "data/wyjscie/migawka-kursow.json").read_bytes()

    calls.clear()
    teraz = TERAZ + timedelta(hours=6)
    kod = przebieg.uruchom(root, "workflow_dispatch", "auto", ENV, teraz, mock_client(handler(calls)), tryb="auto")
    assert kod == 0
    assert calls and all("superbet" in c for c in calls)          # zero zapytań do źródeł z limitem
    assert stan_plikow(root, "data/stan", "data/historia") == przed
    assert (root / "data/wyjscie/migawka-kursow.json").read_bytes() == migawka
    oferta = json.loads((root / "data/wyjscie/oferta.json").read_text(encoding="utf-8"))
    assert oferta["wygenerowano"] == teraz.isoformat()
    assert oferta["mecze"][0]["dopasowania"]["apif"]["id"] == "77"     # dopasowania z porannego stanu
    assert oferta["mecze"][0]["dopasowania"]["oddspapi"] == "idA"
    p = json.loads((root / "data/wyjscie/przebieg.json").read_text(encoding="utf-8"))
    assert p["tryb"] == "odswiezenie" and p["apif"]["limit_po"] == 10 and p["apif"]["limit_dzienny"] == 100
    md = sorted((root / "reports/dane").glob("*.md"))[-1].read_text(encoding="utf-8")
    assert "odświeżenie samej oferty" in md

    # zapasowy cron GitHuba pół godziny później: nic do zrobienia
    calls.clear()
    przebieg.uruchom(root, "schedule", "auto", ENV, teraz + timedelta(minutes=30), mock_client(handler(calls)))
    assert calls == []


def test_dwa_wyzwalacze_jeden_pelny_przebieg(tmp_path, mock_client):
    root = przygotuj(tmp_path)
    for pierwszy, drugi in (("schedule", "workflow_dispatch"), ("workflow_dispatch", "schedule")):
        shutil.rmtree(root / "data/stan", ignore_errors=True)
        calls = []
        przebieg.uruchom(root, pierwszy, "auto", ENV, TERAZ, mock_client(handler(calls)), tryb="auto")
        assert any("api-sports" in c for c in calls)
        calls.clear()
        przebieg.uruchom(root, drugi, "auto", ENV, TERAZ + timedelta(minutes=20), mock_client(handler(calls)), tryb="auto")
        assert calls == []


def test_przebieg_bez_oferty_nie_liczy_sie_jako_dzienny(tmp_path, mock_client):
    root = przygotuj(tmp_path)
    kod = przebieg.uruchom(root, "schedule", "auto", {}, TERAZ, mock_client(lambda req: httpx.Response(404)))
    assert kod == 1
    calls = []
    przebieg.uruchom(root, "schedule", "auto", ENV, TERAZ + timedelta(hours=1), mock_client(handler(calls)))
    assert any("api-sports" in c for c in calls)                  # następny wyzwalacz robi pełny przebieg


def test_odswiezenie_bez_migawki_zostawia_poprzednie_dane(tmp_path, mock_client):
    root = przygotuj(tmp_path)
    calls = []
    kod = przebieg.uruchom(root, "workflow_dispatch", "auto", ENV, TERAZ, mock_client(handler(calls)), tryb="odswiezenie")
    assert kod == 1 and calls == [] and not (root / "data/wyjscie/przebieg.json").exists()
