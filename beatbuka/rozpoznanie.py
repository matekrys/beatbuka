"""Jednorazowe rozpoznanie źródeł z GitHub Actions (Etap 2, Task 1).

Sesja budująca nie ma dostępu sieciowego do źródeł, więc fakty (nazwy turniejów Superbetu,
katalog rynków, pokrycie kolumn football-data, dostęp do sezonów w API-Football, endpointy
OddsPapi) ustalamy jednym przebiegiem i zapisujemy w data/rozpoznanie/.
Zapisujemy tylko dane publiczne: bez kluczy i bez danych konta (z /status tylko liczby limitu).
Budżet: API-Football ≤ 6 zapytań, OddsPapi ≤ 6.
"""
from __future__ import annotations

import csv
import io
import json
import os
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Iterable

import httpx

from beatbuka.siec import Odpowiedz, klient, pobierz

SB_BASE = "https://production-superbet-offer-pl.freetls.fastly.net/v2/pl-PL"
SB_HEADERS = {"Origin": "https://superbet.pl", "Referer": "https://superbet.pl/", "Accept": "application/json"}
FD_BASE = "https://www.football-data.co.uk"
FD_MAIN = ["E0", "E1", "E2", "E3", "EC", "SC0", "SC1", "SC2", "SC3", "D1", "D2", "I1", "I2",
           "SP1", "SP2", "F1", "F2", "N1", "B1", "P1", "T1", "G1"]
FD_NEW = ["POL", "AUT", "SWZ", "DNK", "NOR", "SWE", "ROU", "RUS", "USA", "BRA", "ARG", "MEX", "JPN",
          "CHN", "FIN", "IRL"]
FD_SEASONS = ["2627", "2526", "2122"]
AF_BASE = "https://v3.football.api-sports.io"
OP_BASE = "https://api.oddspapi.io/v4"
LIMIT_WORDS = ("ratelimit", "rate-limit", "quota", "remaining", "x-requests", "limit")


def pokrycie_kolumn(tekst: str) -> tuple[list[str], int, dict[str, float]]:
    """Nagłówki, liczba wierszy i odsetek niepustych wartości w każdej kolumnie CSV."""
    tekst = tekst.lstrip("﻿")
    reader = csv.reader(io.StringIO(tekst))
    rows = [r for r in reader if any(c.strip() for c in r)]
    if not rows:
        return [], 0, {}
    head, body = rows[0], rows[1:]
    filled = Counter()
    for r in body:
        for i, h in enumerate(head):
            if i < len(r) and r[i].strip():
                filled[h] += 1
    n = len(body)
    return head, n, {h: round(filled[h] / n, 3) if n else 0.0 for h in head if h}


def _limit_headers(odp: Odpowiedz) -> dict[str, str]:
    return {k: v for k, v in odp.naglowki.items() if any(w in k for w in LIMIT_WORDS)}


def _zapisz(out: Path, nazwa: str, dane: Any) -> None:
    out.mkdir(parents=True, exist_ok=True)
    (out / nazwa).write_text(json.dumps(dane, ensure_ascii=False, indent=1, sort_keys=False) + "\n", encoding="utf-8")


def _events(dane) -> list[dict]:
    ev = dane.get("data") if isinstance(dane, dict) else dane
    return [e for e in ev if isinstance(e, dict)] if isinstance(ev, list) else []


# ---------------------------------------------------------------- Superbet

def superbet(c: httpx.Client, out: Path, log: list[str]) -> list[str]:
    struct = pobierz(c, f"{SB_BASE}/struct", headers=SB_HEADERS)
    log.append(f"superbet /struct: {struct.status} {struct.blad}")
    turnieje_nazwy: dict[str, Any] = {}
    if struct.ok:
        _zapisz(out, "superbet-struct-klucze.json", _shape(struct.dane))
        turnieje_nazwy = _struct_football(struct.dane)
        _zapisz(out, "superbet-struct-pilka.json", turnieje_nazwy)

    now = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
    events: list[dict] = []
    for d in range(0, 8, 2):
        a, b = now + timedelta(days=d), now + timedelta(days=d + 2)
        odp = pobierz(c, f"{SB_BASE}/events/by-date", headers=SB_HEADERS, params={
            "currentStatus": "active", "offerState": "prematch",
            "startDate": a.strftime("%Y-%m-%d %H:%M:%S"), "endDate": b.strftime("%Y-%m-%d %H:%M:%S"),
        })
        log.append(f"superbet by-date {a:%m-%d}..{b:%m-%d}: {odp.status} {odp.blad} {len(_events(odp.dane))} zdarzeń")
        events += _events(odp.dane)
    seen, football = set(), []
    for e in events:
        if e.get("sportId") == 5 and e.get("eventId") not in seen:
            seen.add(e.get("eventId"))
            football.append(e)
    if football:
        _zapisz(out, "superbet-zdarzenie-klucze.json", sorted(k for k in football[0] if k != "odds"))
    by_t: dict[Any, list[dict]] = defaultdict(list)
    for e in football:
        by_t[e.get("tournamentId")].append(e)
    turnieje = []
    for tid, evs in by_t.items():
        meta = turnieje_nazwy.get(str(tid), {})
        turnieje.append({
            "tournamentId": tid, "categoryId": evs[0].get("categoryId"), "nazwa": meta.get("nazwa"),
            "kraj": meta.get("kraj"), "mecze": len(evs), "max_rynkow": max(e.get("marketCount") or 0 for e in evs),
            "z_betradar": sum(1 for e in evs if e.get("betradarId")),
            "przyklady": [f"{e.get('matchName')} {e.get('utcDate')}" for e in evs[:4]],
        })
    turnieje.sort(key=lambda t: (-t["max_rynkow"], -t["mecze"]))
    _zapisz(out, "superbet-turnieje.json", turnieje)

    katalog: dict[int, dict] = {}
    przyklad: dict | None = None
    wybrane = [max(by_t[t["tournamentId"]], key=lambda e: e.get("marketCount") or 0) for t in turnieje[:45]]
    for e in wybrane:
        odp = pobierz(c, f"{SB_BASE}/events/{e['eventId']}", headers=SB_HEADERS)
        if not odp.ok:
            log.append(f"superbet event {e['eventId']}: {odp.status} {odp.blad}")
            continue
        det = (_events(odp.dane) or [{}])[0]
        odds = [o for o in det.get("odds") or [] if isinstance(o, dict)]
        if przyklad is None:
            przyklad = {k: v for k, v in det.items() if k != "odds"}
            per_m: dict[Any, list] = defaultdict(list)
            for o in odds:
                if len(per_m[o.get("marketId")]) < 3:
                    per_m[o.get("marketId")].append(o)
            przyklad["odds_po_3_na_rynek"] = [o for v in per_m.values() for o in v]
        for o in odds:
            _katalog_dodaj(katalog, o, e)
    for m in katalog.values():
        m["mecze"] = len(m.pop("_ev"))
        m["kody"] = sorted(m["kody"])[:40]
        m["nazwy_wynikow"] = list(m["nazwy_wynikow"])[:12]
        m["specifiers"] = {k: sorted(v)[:15] for k, v in m["specifiers"].items()}
        m["tagi"] = sorted(m["tagi"])
        m["filterTags"] = sorted(m["filterTags"])[:15]
    _zapisz(out, "superbet-rynki.json", sorted(katalog.values(), key=lambda m: (-m["mecze"], m["marketId"] or 0)))
    if przyklad:
        _zapisz(out, "superbet-mecz-przyklad.json", przyklad)
    log.append(f"superbet: piłka {len(football)} meczów, {len(turnieje)} turniejów, rynków w katalogu {len(katalog)}")
    return [str(e.get("betradarId")) for e in football if e.get("betradarId")]


def _katalog_dodaj(katalog: dict, o: dict, e: dict) -> None:
    mid = o.get("marketId")
    m = katalog.setdefault(mid, {
        "marketId": mid, "marketName": o.get("marketName"), "_ev": set(), "kursy": 0, "combinable": 0,
        "kody": set(), "nazwy_wynikow": {}, "specifiers": defaultdict(set), "tagi": set(),
        "marketTags": o.get("marketTags"), "filterTags": set(), "przyklad_turnieju": e.get("tournamentId"),
    })
    m["_ev"].add(e.get("eventId"))
    m["kursy"] += 1
    tags = str(o.get("tags", ""))
    if "combinable" in tags.lower():
        m["combinable"] += 1
    m["tagi"].update(t for t in tags.split(",") if t)
    m["kody"].add(str(o.get("code")))
    if len(m["nazwy_wynikow"]) < 12:
        m["nazwy_wynikow"][str(o.get("name"))] = None
    for k, v in (o.get("specifiers") or {}).items():
        m["specifiers"][k].add(str(v))
    try:
        m["filterTags"].update(json.loads((o.get("extra") or {}).get("filterTags") or "[]"))
    except (ValueError, TypeError):
        pass


def _shape(d: Any, depth: int = 0) -> Any:
    """Kształt JSON bez danych: klucze i typy, listy skrócone do pierwszego elementu."""
    if depth > 5:
        return type(d).__name__
    if isinstance(d, dict):
        return {k: _shape(v, depth + 1) for k, v in list(d.items())[:40]}
    if isinstance(d, list):
        return [_shape(d[0], depth + 1), f"... {len(d)} el."] if d else []
    return type(d).__name__


def _struct_football(d: Any) -> dict[str, Any]:
    """Szuka w /struct turniejów piłkarskich (sportId 5) z nazwą i krajem. Kształt nieznany, więc szukamy ogólnie."""
    found: dict[str, Any] = {}
    cats: dict[str, str] = {}

    def walk(x: Any) -> None:
        if isinstance(x, dict):
            if "categoryId" in x and ("categoryName" in x or "localNames" in x) and "tournamentId" not in x:
                cats[str(x.get("categoryId"))] = _name(x, "categoryName")
            if "tournamentId" in x or ("id" in x and "categoryId" in x and x.get("sportId") in (5, "5")):
                tid = str(x.get("tournamentId", x.get("id")))
                if x.get("sportId") in (5, "5", None):
                    found[tid] = {"nazwa": _name(x, "tournamentName"), "categoryId": x.get("categoryId"),
                                  "sportId": x.get("sportId")}
            for v in x.values():
                walk(v)
        elif isinstance(x, list):
            for v in x:
                walk(v)

    walk(d)
    for t in found.values():
        t["kraj"] = cats.get(str(t.get("categoryId")))
    return found


def _name(x: dict, key: str) -> Any:
    if x.get(key):
        return x[key]
    ln = x.get("localNames") or {}
    if isinstance(ln, dict):
        return ln.get("pl-PL") or next(iter(ln.values()), None)
    return x.get("name")


# ---------------------------------------------------------------- football-data

def footballdata(c: httpx.Client, out: Path, log: list[str]) -> None:
    wynik: dict[str, Any] = {"glowne": {}, "nowe": {}, "fixtures": {}}
    for code in FD_MAIN:
        for s in FD_SEASONS:
            odp = pobierz(c, f"{FD_BASE}/mmz4281/{s}/{code}.csv", json_=False)
            if not odp.ok:
                wynik["glowne"][f"{s}/{code}"] = {"blad": odp.blad}
                continue
            head, n, fill = pokrycie_kolumn(odp.tekst)
            wynik["glowne"][f"{s}/{code}"] = {
                "wiersze": n, "last_modified": odp.naglowki.get("last-modified"), "etag": odp.naglowki.get("etag"),
                "kolumny": len(head), "pokrycie": fill,
                "ostatni_wiersz": _ostatni(odp.tekst),
            }
    for code in FD_NEW:
        odp = pobierz(c, f"{FD_BASE}/new/{code}.csv", json_=False)
        if not odp.ok:
            wynik["nowe"][code] = {"blad": odp.blad}
            continue
        head, n, fill = pokrycie_kolumn(odp.tekst)
        wynik["nowe"][code] = {"wiersze": n, "pokrycie": fill, "last_modified": odp.naglowki.get("last-modified"),
                               "ostatni_wiersz": _ostatni(odp.tekst)}
    for name in ("fixtures.csv", "new_league_fixtures.csv"):
        odp = pobierz(c, f"{FD_BASE}/{name}", json_=False)
        if odp.ok:
            head, n, fill = pokrycie_kolumn(odp.tekst)
            divs = Counter(r.split(",")[0] for r in odp.tekst.lstrip("﻿").splitlines()[1:] if r)
            wynik["fixtures"][name] = {"wiersze": n, "kolumny": head[:12], "ligi": dict(divs)}
        else:
            wynik["fixtures"][name] = {"blad": odp.blad}
    _zapisz(out, "footballdata.json", wynik)
    ok = sum(1 for v in wynik["glowne"].values() if "blad" not in v)
    log.append(f"football-data: główne pliki OK {ok}/{len(wynik['glowne'])}, nowe OK "
               f"{sum(1 for v in wynik['nowe'].values() if 'blad' not in v)}/{len(FD_NEW)}")


def _ostatni(tekst: str) -> str:
    lines = [l for l in tekst.strip().splitlines() if l.strip(", ")]
    return lines[-1][:200] if len(lines) > 1 else ""


# ---------------------------------------------------------------- API-Football

def apifootball(c: httpx.Client, out: Path, log: list[str], key: str) -> None:
    h = {"x-apisports-key": key}
    wynik: dict[str, Any] = {}

    def get(path: str, params: dict | None = None) -> Odpowiedz:
        odp = pobierz(c, f"{AF_BASE}{path}", headers=h, params=params, sekrety=[key], odstep=7.0, proby=1)
        errors = odp.dane.get("errors") if isinstance(odp.dane, dict) else None
        wynik.setdefault("zapytania", []).append({
            "url": odp.url, "status": odp.status, "blad": odp.blad, "errors": errors or None,
            "results": odp.dane.get("results") if isinstance(odp.dane, dict) else None,
            "naglowki_limitu": _limit_headers(odp),
        })
        return odp

    st = get("/status")
    req = ((st.dane or {}).get("response") or {}).get("requests") or {} if isinstance(st.dane, dict) else {}
    wynik["limit"] = {"current": req.get("current"), "limit_day": req.get("limit_day")}

    lg = get("/leagues", {"current": "true"})
    ligi = []
    for r in (lg.dane or {}).get("response") or [] if isinstance(lg.dane, dict) else []:
        se = (r.get("seasons") or [{}])[-1]
        cov = (se.get("coverage") or {})
        fx = cov.get("fixtures") or {}
        ligi.append({
            "id": r["league"]["id"], "nazwa": r["league"]["name"], "typ": r["league"].get("type"),
            "kraj": (r.get("country") or {}).get("name"), "sezon": se.get("year"), "start": se.get("start"),
            "koniec": se.get("end"), "statystyki": fx.get("statistics_fixtures"), "zdarzenia": fx.get("events"),
            "kursy": cov.get("odds"),
        })
    wynik["ligi_biezace"] = ligi

    fx = get("/fixtures", {"league": "106", "season": "2026"})
    items = (fx.dane or {}).get("response") or [] if isinstance(fx.dane, dict) else []
    done = [f["fixture"]["id"] for f in items if f["fixture"]["status"]["short"] in ("FT", "AET", "PEN")]
    wynik["ekstraklasa_2026"] = {"mecze": len(items), "zakonczone": len(done),
                                 "przyklad": items[0] if items else None}
    if len(done) >= 2:
        ids = "-".join(str(i) for i in done[-2:])
        bt = get("/fixtures", {"ids": ids})
        resp = (bt.dane or {}).get("response") or [] if isinstance(bt.dane, dict) else []
        wynik["paczka_ids"] = [{
            "klucze": sorted(r.keys()),
            "statystyki_druzyn": len(r.get("statistics") or []),
            "typy_statystyk": [s.get("type") for s in ((r.get("statistics") or [{}])[0].get("statistics") or [])],
            "zdarzenia": len(r.get("events") or []),
            "kartki_w_zdarzeniach": Counter(e.get("detail") for e in r.get("events") or [] if e.get("type") == "Card"),
            "score": r.get("score"),
        } for r in resp]
        half = get("/fixtures/statistics", {"fixture": str(done[-1]), "half": "true"})
        hr = (half.dane or {}).get("response") or [] if isinstance(half.dane, dict) else []
        wynik["statystyki_polowy"] = _shape(hr[0]) if hr else None
        wynik["statystyki_polowy_probka"] = hr[0] if hr else None
    prev = get("/fixtures", {"league": "106", "season": "2025"})
    pr = (prev.dane or {}).get("response") or [] if isinstance(prev.dane, dict) else []
    wynik["ekstraklasa_2025"] = {"mecze": len(pr)}
    _zapisz(out, "apifootball.json", wynik)
    log.append(f"api-football: {len(wynik['zapytania'])} zapytań, limit {wynik['limit']}")


# ---------------------------------------------------------------- OddsPapi

def oddspapi(c: httpx.Client, out: Path, log: list[str], key: str, sb_betradar: Iterable[str]) -> None:
    wynik: dict[str, Any] = {"zapytania": []}

    def get(path: str, params: dict | None = None) -> Odpowiedz:
        odp = pobierz(c, f"{OP_BASE}{path}", params={**(params or {}), "apiKey": key}, sekrety=[key],
                      odstep=2.0, proby=1)
        wynik["zapytania"].append({"url": odp.url, "status": odp.status, "blad": odp.blad,
                                   "naglowki_limitu": _limit_headers(odp),
                                   "tresc_bledu": odp.tekst[:600] if odp.blad else None})
        return odp

    mk = get("/markets", {"sportId": "10"})
    if mk.ok:
        _zapisz(out, "oddspapi-rynki.json", mk.dane)
    tr = get("/tournaments", {"sportId": "10"})
    if tr.ok:
        _zapisz(out, "oddspapi-turnieje.json", tr.dane)
    today = datetime.now(timezone.utc).date()
    fx = get("/fixtures", {"sportId": "10", "from": today.isoformat(),
                            "to": (today + timedelta(days=3)).isoformat(), "hasOdds": "true"})
    flist = fx.dane if isinstance(fx.dane, list) else []
    op_br = {str((f.get("externalProviders") or {}).get("betradarId")): f for f in flist}
    sb = set(sb_betradar)
    wspolne = sb & set(op_br)
    wynik["betradar"] = {"superbet": len(sb), "oddspapi": len(op_br), "wspolne": len(wspolne)}
    wynik["turnieje_wspolne"] = Counter(
        f"{op_br[b].get('tournamentId')}|{op_br[b].get('categoryName')}|{op_br[b].get('tournamentName')}"
        for b in wspolne).most_common(80)
    proba = get("/odds-by-tournaments", {"bookmaker": "pinnacle", "tournamentIds": "17,202"})
    if proba.ok:
        wynik["odds_by_tournaments"] = _shape(proba.dane)
        _zapisz(out, "oddspapi-odds-by-tournaments-probka.json", (proba.dane[:2] if isinstance(proba.dane, list)
                                                                  else proba.dane))
    else:
        proba2 = get("/odds-by-tournaments", {"bookmakers": "pinnacle", "tournamentIds": "17"})
        if proba2.ok:
            wynik["odds_by_tournaments"] = _shape(proba2.dane)
    _zapisz(out, "oddspapi.json", wynik)
    log.append(f"oddspapi: {len(wynik['zapytania'])} zapytań, betradar wspólne {wynik['betradar']}")


def main(out: str = "data/rozpoznanie") -> int:
    path = Path(out)
    log: list[str] = []
    with klient() as c:
        br = superbet(c, path, log)
        footballdata(c, path, log)
        if os.environ.get("APIFOOTBALL_KEY", "").strip():
            apifootball(c, path, log, os.environ["APIFOOTBALL_KEY"].strip())
        if os.environ.get("ODDSPAPI_KEY", "").strip():
            oddspapi(c, path, log, os.environ["ODDSPAPI_KEY"].strip(), br)
    _zapisz(path, "log.json", log)
    print("\n".join(log))
    return 0


# ---------------------------------------------------------------- runda 2

def runda2(out: str = "data/rozpoznanie") -> int:
    """Nazwy turniejów Superbetu z /struct oraz dostęp API-Football po dacie i paczką ids (≤ 5 zapytań)."""
    path = Path(out)
    log: list[str] = []
    with klient() as c:
        st = pobierz(c, f"{SB_BASE}/struct", headers=SB_HEADERS)
        if st.ok:
            d = st.dane.get("data") or {}
            nazwy = lambda lst: {str(x.get("id")): _name(x, "name") for x in lst or []}
            sports = d.get("sports") or []
            _zapisz(path, "superbet-struct.json", {
                "sporty": nazwy(sports), "kategorie": nazwy(d.get("categories")),
                "turnieje": nazwy(d.get("tournaments")),
                "turnieje_przyklad_pelny": (d.get("tournaments") or [None])[:3],
            })
            log.append(f"superbet struct: {len(d.get('tournaments') or [])} turniejów")
        key = os.environ.get("APIFOOTBALL_KEY", "").strip()
        if key:
            wynik: dict[str, Any] = {"zapytania": []}
            h = {"x-apisports-key": key}

            def get(path_: str, params: dict) -> Odpowiedz:
                odp = pobierz(c, f"{AF_BASE}{path_}", headers=h, params=params, sekrety=[key], odstep=7.0, proby=1)
                dane = odp.dane if isinstance(odp.dane, dict) else {}
                wynik["zapytania"].append({"url": odp.url, "status": odp.status, "blad": odp.blad,
                                           "errors": dane.get("errors") or None, "results": dane.get("results"),
                                           "naglowki_limitu": _limit_headers(odp)})
                return odp

            wczoraj = (datetime.now(timezone.utc) - timedelta(days=1)).strftime("%Y-%m-%d")
            fx = get("/fixtures", {"date": wczoraj})
            items = (fx.dane or {}).get("response") or [] if isinstance(fx.dane, dict) else []
            done = [f for f in items if f["fixture"]["status"]["short"] in ("FT", "AET", "PEN")]
            done.sort(key=lambda f: f["league"]["id"] not in (39, 106, 140, 135, 78, 61))
            ids = [str(f["fixture"]["id"]) for f in done[:3]]
            wynik["wczoraj"] = {"mecze": len(items), "zakonczone": len(done),
                                "ligi": Counter(f"{f['league']['id']}|{f['league']['name']}" for f in items).most_common(40)}
            if ids:
                bt = get("/fixtures", {"ids": "-".join(ids)})
                resp = (bt.dane or {}).get("response") or [] if isinstance(bt.dane, dict) else []
                wynik["paczka_ids"] = [{
                    "klucze": sorted(r.keys()),
                    "statystyki": r.get("statistics"),
                    "zdarzenia_kartki": [e for e in r.get("events") or [] if e.get("type") == "Card"],
                    "score": r.get("score"), "league": r.get("league"), "teams": r.get("teams"),
                } for r in resp]
                half = get("/fixtures/statistics", {"fixture": ids[0], "half": "true"})
                wynik["statystyki_polowy"] = (half.dane or {}).get("response") if isinstance(half.dane, dict) else None
            for d_ in ("2026-11-24", "2026-09-15"):
                o = get("/fixtures", {"date": d_})
                wynik[f"data_{d_}"] = len((o.dane or {}).get("response") or []) if isinstance(o.dane, dict) else None
            _zapisz(path, "apifootball-runda2.json", wynik)
            log.append(f"api-football runda 2: {len(wynik['zapytania'])} zapytań")
    _zapisz(path, "log-runda2.json", log)
    print("\n".join(log))
    return 0
