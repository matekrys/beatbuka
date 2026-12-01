"""OddsPapi v4: poranna migawka kursów Pinnacle dla meczów z oferty (kontrola rynkiem w Etapie 3).

Sprawdzone z GitHub Actions (rozpoznanie 2026-12-01):
- /v4/fixtures?sportId=10&from&to&hasOdds=true: mecze z externalProviders.betradarId (to samo id ma Superbet),
- /v4/odds-by-tournaments?bookmaker=pinnacle&tournamentIds=a,b: kursy wszystkich meczów kilku turniejów naraz,
- /v4/markets?sportId=10: katalog rynków (marketType, period, handicap, outcomes) — w data/rozpoznanie/,
  z rożnymi (totals-corners, spreads-corners…) i kartkami (totals-bookings, totals-yellow-cards…).
Limit ok. 250 zapytań/miesiąc: najwyżej 8 dziennie i 240 w miesiącu (beatbuka/limity.Liczniki), migawka raz dziennie.
"""
from __future__ import annotations

import json
from datetime import date, timedelta
from pathlib import Path
from typing import Any

import httpx

from beatbuka.limity import Liczniki
from beatbuka.siec import pobierz

BASE = "https://api.oddspapi.io/v4"
LIMIT_DZIEN = 8
LIMIT_MIESIAC = 240
TURNIEJE_NA_ZAPYTANIE = 5
OKRESY = {"fulltime": "mecz", "p1": "1p", "p2": "2p"}


def wczytaj_rynki(path: str | Path = "data/rozpoznanie/oddspapi-rynki.json") -> dict[int, dict]:
    p = Path(path)
    if not p.exists():
        return {}
    return {m["marketId"]: m for m in json.loads(p.read_text(encoding="utf-8"))
            if not m.get("playerProp") and m.get("period") in OKRESY}


def splaszcz_kursy(fixture: dict, rynki: dict[int, dict], buk: str = "pinnacle") -> list[dict]:
    """Kursy jednego buka z odpowiedzi OddsPapi -> lista {rynek, typ, okres, linia, wynik, kurs, glowna}."""
    out = []
    markets = (((fixture.get("bookmakerOdds") or {}).get(buk) or {}).get("markets") or {})
    for mid, mk in markets.items():
        meta = rynki.get(int(mid))
        if meta is None or not mk.get("marketActive", True):
            continue
        nazwy = {o["outcomeId"]: o["outcomeName"] for o in meta.get("outcomes") or []}
        for oid, o in (mk.get("outcomes") or {}).items():
            p = ((o.get("players") or {}).get("0") or {})
            if not p.get("price") or p.get("active") is False:
                continue
            out.append({"rynek": meta["marketName"], "typ": meta["marketType"], "okres": OKRESY[meta["period"]],
                        "linia": meta.get("handicap"), "wynik": nazwy.get(int(oid), str(oid)),
                        "kurs": p["price"], "glowna": bool(p.get("mainLine"))})
    return out


def migawka(client: httpx.Client, key: str, mecze: list[dict], liczniki: Liczniki, stan: dict, dzis: date,
            tryb: str = "auto", rynki: dict[int, dict] | None = None) -> tuple[dict | None, dict]:
    """tryb: auto (raz dziennie), tak (wymuś, w granicach limitu), nie (pomiń)."""
    raport: dict[str, Any] = {"status": "", "zapytania": 0, "dopasowane": 0, "z_kursami": 0, "bledy": []}
    if tryb == "nie":
        raport["status"] = "pominięta (wyłączona w przebiegu)"
        return None, raport
    if tryb == "auto" and stan.get("ostatnia_migawka") == dzis.isoformat():
        raport["status"] = "pominięta (dzisiejsza migawka już jest)"
        return None, raport
    rynki = rynki if rynki is not None else wczytaj_rynki()
    zostalo = min(LIMIT_DZIEN - liczniki.dzien("oddspapi", dzis), LIMIT_MIESIAC - liczniki.miesiac("oddspapi", dzis))
    if zostalo < 2:
        raport["status"] = f"pominięta (limit: zostało {zostalo} zapytań)"
        return None, raport

    def get(path: str, params: dict) -> Any:
        nonlocal zostalo
        odp = pobierz(client, f"{BASE}{path}", params={**params, "apiKey": key}, sekrety=[key], odstep=2.0, proby=1)
        raport["zapytania"] += 1
        liczniki.dodaj("oddspapi", dzis)
        zostalo -= 1
        if not odp.ok:
            raport["bledy"].append(f"{path}: {odp.blad}")
            return None
        return odp.dane

    fx = get("/fixtures", {"sportId": "10", "from": dzis.isoformat(), "to": (dzis + timedelta(days=4)).isoformat(),
                           "hasOdds": "true"})
    if not isinstance(fx, list):
        raport["status"] = "błąd listy meczów"
        return None, raport
    po_br = {str((f.get("externalProviders") or {}).get("betradarId")): f for f in fx}
    pary = {}
    for m in mecze:
        f = po_br.get(str(m.get("betradar")))
        if f:
            pary[m["sb_id"]] = f
    raport["dopasowane"] = len(pary)
    turnieje = sorted({f["tournamentId"] for f in pary.values()})
    kursy: dict[str, list[dict]] = {}
    for i in range(0, len(turnieje), TURNIEJE_NA_ZAPYTANIE):
        if zostalo <= 0:
            raport["bledy"].append(f"limit: pominięto turnieje {turnieje[i:]}")
            break
        dane = get("/odds-by-tournaments", {"bookmaker": "pinnacle",
                                            "tournamentIds": ",".join(str(t) for t in turnieje[i:i + TURNIEJE_NA_ZAPYTANIE])})
        for f in dane if isinstance(dane, list) else []:
            kursy[f["fixtureId"]] = splaszcz_kursy(f, rynki)
    wynik = {"data": dzis.isoformat(), "buk": "pinnacle", "mecze": {}}
    for sb_id, f in pary.items():
        k = kursy.get(f["fixtureId"]) or []
        raport["z_kursami"] += bool(k)
        wynik["mecze"][str(sb_id)] = {"oddspapi_id": f["fixtureId"], "turniej": f["tournamentId"], "kursy": k}
    stan["ostatnia_migawka"] = dzis.isoformat()
    raport["status"] = "zrobiona"
    return wynik, raport
