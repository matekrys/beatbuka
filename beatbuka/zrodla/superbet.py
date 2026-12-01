"""Superbet PL: oferta przedmeczowa z wewnętrznych adresów strony superbet.pl (nieoficjalne).

Sprawdzone z GitHub Actions (Etap 1 i rozpoznanie Etapu 2):
- /events/by-date?startDate&endDate (czas UTC) daje listę zdarzeń wszystkich sportów z kilkoma rynkami,
- /events/{eventId} daje pełną ofertę meczu (pole odds: marketId, name, code, price, specifiers, tags),
- /struct daje nazwy turniejów (tournaments[].localNames['pl-PL']).
Piłka nożna to sportId 5. Kurs z tagiem „Combinable” Superbet dopuszcza w betbuilderze.
"""
from __future__ import annotations

from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx

from beatbuka.konfig import Konfig
from beatbuka.rynki import Katalog
from beatbuka.siec import pobierz

BASE = "https://production-superbet-offer-pl.freetls.fastly.net/v2/pl-PL"
HEADERS = {"Origin": "https://superbet.pl", "Referer": "https://superbet.pl/", "Accept": "application/json"}
PILKA = 5
OKNO_H = 72


def _events(dane: Any) -> list[dict]:
    ev = dane.get("data") if isinstance(dane, dict) else dane
    return [e for e in ev if isinstance(e, dict)] if isinstance(ev, list) else []


def utc(s: str) -> datetime:
    return datetime.fromisoformat(s.replace("Z", "+00:00")).astimezone(timezone.utc)


def wybierz_mecze(zdarzenia: list[dict], konfig: Konfig, teraz: datetime, okno_h: int = OKNO_H) -> list[dict]:
    """Mecze piłkarskie z lig z konfiguracji, startujące w oknie [teraz, teraz + okno_h)."""
    turnieje = konfig.po_turnieju_superbet()
    koniec = teraz + timedelta(hours=okno_h)
    wynik, widziane = [], set()
    for e in zdarzenia:
        if e.get("sportId") != PILKA or e.get("tournamentId") not in turnieje or e.get("eventId") in widziane:
            continue
        if not e.get("utcDate") or "·" not in str(e.get("matchName", "")):
            continue
        start = utc(e["utcDate"])
        if not (teraz <= start < koniec):
            continue
        widziane.add(e["eventId"])
        wynik.append(e)
    return sorted(wynik, key=lambda e: (e["utcDate"], e["eventId"]))


def normalizuj_mecz(det: dict, liga: str, katalog: Katalog, nieznane: dict, pominiete: dict | None = None) -> dict:
    gospodarz, gosc = [x.strip() for x in str(det["matchName"]).split("·", 1)]
    kursy, licz = [], Counter()
    for o in det.get("odds") or []:
        if not isinstance(o, dict) or o.get("status") not in (None, "active"):
            continue
        licz["kursy"] += 1
        status, info = katalog.rozpoznaj(o, gospodarz, gosc)
        if status == "pominiety":
            licz["pominiete"] += 1
            if pominiete is not None:
                kat = pominiete.setdefault(info, {})
                n = kat.setdefault(o.get("marketId"), {"nazwa": _bez_druzyn(o.get("marketName"), gospodarz, gosc),
                                                       "kursy": 0})
                n["kursy"] += 1
            continue
        if status == "nieznany":
            licz["nieznane"] += 1
            mid = o.get("marketId")
            n = nieznane.setdefault(mid, {"marketId": mid, "nazwa": _bez_druzyn(o.get("marketName"), gospodarz, gosc),
                                          "powod": info, "kursy": 0, "mecze": set()})
            n["kursy"] += 1
            n["mecze"].add(det.get("eventId"))
            continue
        licz["rozpoznane"] += 1
        tags = str(o.get("tags") or "")
        kursy.append({
            "rynek": o.get("marketId"), "stat": info.statystyka, "zakres": info.zakres, "podmiot": info.podmiot,
            "typ": info.typ, "wybor": info.wybor, "linia": info.linia, "kurs": o.get("price"),
            "combinable": "combinable" in tags.lower(), "outcome": o.get("outcomeId"),
        })
    return {
        "sb_id": det.get("eventId"), "betradar": str(det.get("betradarId") or "") or None, "liga": liga,
        "turniej": det.get("tournamentId"), "start_utc": det.get("utcDate"), "gospodarz": gospodarz, "gosc": gosc,
        "kursy": kursy, "liczniki": dict(licz),
    }


def _bez_druzyn(nazwa: Any, g: str, a: str) -> str:
    s = str(nazwa or "")
    return s.replace(g, "Gospodarz").replace(a, "Gość")


def pobierz_oferte(client: httpx.Client, konfig: Konfig, katalog: Katalog, teraz: datetime) -> tuple[list[dict], dict]:
    raport: dict[str, Any] = {"zapytania": 0, "bledy": [], "mecze": 0, "nieznane_rynki": [], "kursy": Counter()}
    zdarzenia: list[dict] = []
    for i in range(0, OKNO_H, 36):
        a, b = teraz + timedelta(hours=i), teraz + timedelta(hours=min(i + 36, OKNO_H))
        odp = pobierz(client, f"{BASE}/events/by-date", headers=HEADERS, params={
            "currentStatus": "active", "offerState": "prematch",
            "startDate": a.strftime("%Y-%m-%d %H:%M:%S"), "endDate": b.strftime("%Y-%m-%d %H:%M:%S"),
        })
        raport["zapytania"] += 1
        if not odp.ok:
            raport["bledy"].append(f"lista {a:%d.%m %H:%M}: {odp.blad}")
            continue
        zdarzenia += _events(odp.dane)
    lista = wybierz_mecze(zdarzenia, konfig, teraz)
    turnieje = konfig.po_turnieju_superbet()
    nieznane: dict = {}
    pominiete: dict = {}
    mecze = []
    for e in lista:
        odp = pobierz(client, f"{BASE}/events/{e['eventId']}", headers=HEADERS)
        raport["zapytania"] += 1
        if not odp.ok:
            raport["bledy"].append(f"mecz {e.get('matchName')}: {odp.blad}")
            continue
        det = (_events(odp.dane) or [None])[0]
        if not det:
            raport["bledy"].append(f"mecz {e.get('matchName')}: pusta odpowiedź")
            continue
        m = normalizuj_mecz(det, turnieje[e["tournamentId"]].klucz, katalog, nieznane, pominiete)
        raport["kursy"].update(m["liczniki"])
        mecze.append(m)
    raport["mecze"] = len(mecze)
    raport["kursy"] = dict(raport["kursy"])
    raport["nieznane_rynki"] = sorted(
        ({**n, "mecze": len(n["mecze"])} for n in nieznane.values()), key=lambda n: (-n["kursy"], str(n["marketId"])))
    raport["pominiete_rynki"] = {
        kat: sorted(({"marketId": mid, **v} for mid, v in rynki.items()), key=lambda x: -x["kursy"])
        for kat, rynki in pominiete.items()}
    po_lidze = defaultdict(int)
    for m in mecze:
        po_lidze[m["liga"]] += 1
    raport["po_lidze"] = dict(po_lidze)
    return mecze, raport
