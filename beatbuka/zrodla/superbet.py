"""Superbet PL: oferta przedmeczowa z wewnętrznych adresów strony superbet.pl (nieoficjalne).

Sprawdzone z GitHub Actions (Etap 1 i rozpoznanie Etapu 2):
- /events/by-date?startDate&endDate (czas UTC) daje listę zdarzeń wszystkich sportów z kilkoma rynkami,
- /events/{eventId} daje pełną ofertę meczu (pole odds: marketId, name, code, price, specifiers, tags),
- /struct daje nazwy turniejów (tournaments[].localNames['pl-PL']).
Piłka nożna to sportId 5.

BetBuilder (sprawdzone 2026-12-12): osobny host, też bez logowania:
- /getBetbuilderEvents daje id meczów z BetBuilderem,
- /getBetbuilderMarketsForMatch?match_id daje kursy dopuszczone w BetBuilderze meczu; `uuid` = `uuid` kursu z oferty.
Tag „Combinable” z oferty ma tylko kilka rynków i nie mówi, co wchodzi do BetBuildera, więc go nie używamy.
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
BASE_BB = "https://production-superbet-bmb.freetls.fastly.net/betbuilder/v2"
CEL_BB = "SB_PL"
MAKS_BLEDOW_BB = 3   # tyle błędów z rzędu = host nie działa: reszta meczów „nie wiadomo”, przebieg idzie dalej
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


class BetBuilder:
    """Listy BetBuildera w jednym przebiegu. `kursy_meczu` zwraca zbiór uuid, pusty zbiór (mecz na pewno bez
    BetBuildera) albo None (nie wiadomo: błąd, zły format). Nigdy nie rzuca wyjątku i nie przerywa przebiegu."""

    def __init__(self, client: httpx.Client) -> None:
        self.client = client
        self.raport: dict[str, Any] = {"zapytania": 0, "mb": 0.0, "bledy": [], "mecze_z_lista": 0, "mecze_bez": 0,
                                       "mecze_nie_wiadomo": 0, "kursy": 0}
        self._bledy_z_rzedu = 0
        dane = self._pobierz("getBetbuilderEvents", "lista meczów")
        ev = dane.get("events") if isinstance(dane, dict) else None
        # pusta lista to raczej awaria niż dzień bez BetBuildera: wtedy pytamy o każdy mecz osobno
        self.mecze = {str(x) for x in ev} if isinstance(ev, list) and ev else None
        if dane is not None and self.mecze is None:
            self.raport["bledy"].append("lista meczów: pusta albo w nieznanym formacie")

    def _pobierz(self, sciezka: str, opis: str, **params: str) -> Any:
        if self._bledy_z_rzedu >= MAKS_BLEDOW_BB:
            return None
        odp = pobierz(self.client, f"{BASE_BB}/{sciezka}", headers=HEADERS, params={**params, "target": CEL_BB},
                      proby=2)
        self.raport["zapytania"] += 1
        self.raport["mb"] += len(odp.tekst) / 1e6
        if odp.ok:
            self._bledy_z_rzedu = 0
            return odp.dane
        self._bledy_z_rzedu += 1
        self.raport["bledy"].append(f"{opis}: {odp.blad}" + (
            "; kolejne mecze bez pytania" if self._bledy_z_rzedu == MAKS_BLEDOW_BB else ""))
        return None

    def kursy_meczu(self, event_id: Any) -> set[str] | None:
        if self.mecze is not None and str(event_id) not in self.mecze:
            return set()
        dane = self._pobierz("getBetbuilderMarketsForMatch", f"mecz {event_id}", match_id=str(event_id), lang="pl-PL")
        if dane is None:
            return None
        try:
            return {o["uuid"] for m in dane["markets"] for o in m["odds"] if str(o["status"]).lower() == "active"}
        except (KeyError, TypeError):
            self.raport["bledy"].append(f"mecz {event_id}: nieznany format listy")
            return None


def klucz_zdarzenia(k: dict) -> str:
    """`rynek|wybór|linia`, np. „704|pow|8.5”; ten sam zapis co kluczZdarzenia w kupony/kupony.ts."""
    return f"{k['rynek']}|{k['wybor']}|{'' if k['linia'] is None else format(k['linia'], 'g')}"


def oznacz_betbuilder(mecz: dict, uuidy: list[str | None], lista: set[str] | None, raport: dict) -> None:
    """Ustawia `combinable` kursów i `betbuilder` meczu: True (lista znana), False (mecz bez BetBuildera), None (nie
    wiadomo; wtedy `combinable` = False niczego nie znaczy). uuidy: `uuid` kolejnych kursów meczu."""
    trafione = [u is not None and u in lista for u in uuidy] if lista else [False] * len(uuidy)
    if lista and uuidy and not any(trafione):
        raport["bledy"].append(f"mecz {mecz['sb_id']}: żaden kurs z listy nie pasuje do oferty")
        lista = None
    mecz["betbuilder"] = None if lista is None else bool(lista)
    for k, t in zip(mecz["kursy"], trafione):
        k["combinable"] = t
    # identyfikatory zdarzeń z listy: bramka pyta nimi o prawdziwy łączny kurs (docs/swieze-kursy.md), osobny plik meczu
    mecz["laczone"] = {klucz_zdarzenia(k): u for k, u, t in zip(mecz["kursy"], uuidy, trafione) if t}
    raport["mecze_nie_wiadomo" if lista is None else "mecze_z_lista" if lista else "mecze_bez"] += 1
    raport["kursy"] += sum(trafione)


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
        kursy.append({
            "rynek": o.get("marketId"), "stat": info.statystyka, "zakres": info.zakres, "podmiot": info.podmiot,
            "typ": info.typ, "wybor": info.wybor, "linia": info.linia, "kurs": o.get("price"),
            "combinable": False, "uuid": o.get("uuid"), "outcome": o.get("outcomeId"),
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
    bb = BetBuilder(client)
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
        oznacz_betbuilder(m, [k.pop("uuid") for k in m["kursy"]], bb.kursy_meczu(e["eventId"]), bb.raport)
        raport["kursy"].update(m["liczniki"])
        mecze.append(m)
    raport["mecze"] = len(mecze)
    raport["betbuilder"] = bb.raport | {"mb": round(bb.raport["mb"], 1)}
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
