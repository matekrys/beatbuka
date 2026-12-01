"""API-Football v3 (api-sports.io): świeże mecze, statystyki lig bez CSV, wyniki do rozliczeń.

Klucz w nagłówku x-apisports-key. /status nie zużywa limitu. Błędy (limit, plan) przychodzą jako 200
z polem "errors". Ograniczenia darmowego planu i kolejka priorytetów: beatbuka/limity.py.
Z /status zapisujemy wyłącznie liczby limitu (repo jest publiczne).
"""
from __future__ import annotations

import re
from datetime import date, datetime, timezone
from typing import Any, Callable

import httpx

from beatbuka import limity
from beatbuka.dopasowanie import Powiazania, glosuj_druzyny, przypisz_druzyny
from beatbuka.konfig import Konfig, Liga
from beatbuka.magazyn import Magazyn, sezon_z_daty
from beatbuka.siec import Odpowiedz, pobierz

BASE = "https://v3.football.api-sports.io"
ODSTEP_S = 6.5          # 10 zapytań na minutę
TYPY = {"Total Shots": "strzaly", "Shots on Goal": "celne", "Corner Kicks": "rozne", "Fouls": "faule",
        "Offsides": "spalone", "Goalkeeper Saves": "obrony", "Yellow Cards": "zolte", "Red Cards": "czerwone"}
TRZYMAJ_DNI = 21        # mecze ze statystykami starsze niż tyle dni usuwamy ze stanu (są w magazynie)


class Api:
    def __init__(self, client: httpx.Client, key: str) -> None:
        self.client, self.key, self.zapytania = client, key, 0

    def get(self, path: str, params: dict | None = None, licz: bool = True) -> tuple[Any, str]:
        odp: Odpowiedz = pobierz(self.client, f"{BASE}{path}", headers={"x-apisports-key": self.key},
                                 params=params, sekrety=[self.key], odstep=ODSTEP_S, proby=2)
        if licz:
            self.zapytania += 1
        if not odp.ok:
            return None, odp.blad
        dane = odp.dane if isinstance(odp.dane, dict) else {}
        if dane.get("errors"):
            return None, f"API: {dane['errors']}"
        return dane.get("response"), ""

    def limit(self) -> tuple[int | None, int | None]:
        resp, _ = self.get("/status", licz=False)
        req = (resp or {}).get("requests") or {} if isinstance(resp, dict) else {}
        return req.get("current"), req.get("limit_day")


def _mecz_ze_listy(f: dict, liga: Liga) -> dict:
    fx, sc = f["fixture"], f.get("score") or {}
    ft, ht = sc.get("fulltime") or {}, sc.get("halftime") or {}
    return {
        "liga": liga.klucz, "data": fx["date"][:10], "start": fx["date"], "status": fx["status"]["short"],
        "g": f["teams"]["home"]["name"], "a": f["teams"]["away"]["name"],
        "gid": f["teams"]["home"]["id"], "aid": f["teams"]["away"]["id"],
        "gole": [ft.get("home"), ft.get("away")], "gole_1p": [ht.get("home"), ht.get("away")],
    }


def _slug(typ: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", typ.lower()).strip("_")


def _wartosc(v: Any) -> Any:
    """„41%” -> 41, „2.54” -> 2.54, None -> None."""
    if v is None:
        return None
    if isinstance(v, str):
        t = v.strip().rstrip("%")
        try:
            f = float(t)
        except ValueError:
            return v.strip()
        return int(f) if f.is_integer() else f
    return v


def parsuj_statystyki(resp: list[dict], gid: int) -> dict[str, Any]:
    """/fixtures/statistics?half=true -> kolumny magazynu.

    Schemat otwarty: KAŻDY typ statystyki trafia jako af_<typ>_<g|a>[_1p|_2p] (posiadanie, podania, xG,
    strzały z pola karnego... i każdy nowy typ, który API doda). Znane typy dodatkowo w kolumnach wspólnych
    (rozne_g, celne_a_1p...), z których korzystają reguły rozliczenia.
    """
    out: dict[str, Any] = {}
    for team in resp or []:
        strona = "g" if (team.get("team") or {}).get("id") == gid else "a"
        for klucz, suf in (("statistics", ""), ("statistics_1h", "_1p"), ("statistics_2h", "_2p")):
            for s in team.get(klucz) or []:
                typ = str(s.get("type") or "")
                v = _wartosc(s.get("value"))
                if typ and v is not None:
                    out[f"af_{_slug(typ)}_{strona}{suf}"] = v
                kol = TYPY.get(typ)
                if kol is not None and suf != "_2p":
                    out[f"{kol}_{strona}{suf}"] = 0 if v is None else v
    return out


def kartki_ze_zdarzen(resp: list[dict], gid: int) -> dict[str, int]:
    """Kartki wg Superbetu ze zdarzeń: żółta 1, czerwona 2, druga żółta +2 (razem z pierwszą = 3)."""
    out = {"kartki_sb_g": 0, "kartki_sb_a": 0, "kartki_sb_g_1p": 0, "kartki_sb_a_1p": 0}
    for e in resp or []:
        if e.get("type") != "Card":
            continue
        detal = str(e.get("detail") or "").lower()
        pkt = 2 if ("red" in detal or "second yellow" in detal) else 1 if "yellow" in detal else 0
        strona = "g" if (e.get("team") or {}).get("id") == gid else "a"
        out[f"kartki_sb_{strona}"] += pkt
        if (e.get("time") or {}).get("elapsed", 999) <= 45:
            out[f"kartki_sb_{strona}_1p"] += pkt
    return out


def _wiersz(m: dict, fid: str, nazwy: dict[str, str]) -> dict[str, Any]:
    w: dict[str, Any] = {
        "data": m["data"], "start_utc": m.get("start"), "gospodarz": nazwy.get(m["g"], m["g"]),
        "gosc": nazwy.get(m["a"], m["a"]), "zrodlo": "apif", "apif_id": fid,
        "apif_gid": m.get("gid"), "apif_aid": m.get("aid"),
    }
    if m.get("status") in limity.ZAKONCZONE and None not in (m.get("gole") or [None]):
        w["gole_g"], w["gole_a"] = m["gole"]
        if None not in (m.get("gole_1p") or [None]):
            w["gole_g_1p"], w["gole_a_1p"] = m["gole_1p"]
    w.update(m.get("staty_dane") or {})
    return w


def nazwy_kanoniczne(liga: Liga, magazyn: Magazyn, nazwy_apif: set[str], dzis: date, powiazania: Powiazania,
                     cache: dict, mecze: dict | None = None, sprobowane: set | None = None) -> dict[str, str]:
    """Nazwa API-Football -> nazwa w magazynie ligi (football-data, jeśli liga ma plik CSV).

    Bez pliku CSV nazwą kanoniczną jest nazwa API-Football. Z plikiem: najpierw głosowanie po meczach
    (ten sam dzień ±1 i ten sam wynik w obu źródłach), potem przypisanie po podobieństwie nazw w
    zamkniętym zbiorze drużyn ligi ze wszystkich sezonów w magazynie. Brak pewnej pary = brak wpisu
    (mecz nie trafi do magazynu z tą nazwą, żeby nie zrobić duplikatu).
    """
    if not liga.fd:
        return {n: n for n in nazwy_apif}
    zap = cache.setdefault(liga.klucz, {})
    brak = {n for n in nazwy_apif if n not in zap}
    if sprobowane is not None:
        brak -= {n for (l, n) in sprobowane if l == liga.klucz}
        sprobowane |= {(liga.klucz, n) for n in brak}
    if brak:
        sezony = magazyn.sezony(liga.klucz)
        fd_druzyny = set().union(*(magazyn.druzyny(liga.klucz, s) for s in sezony)) if sezony else set()
        if fd_druzyny:
            zajete = set(zap.values())
            glosy = glosuj_druzyny(_pary_po_wynikach(liga, magazyn, mecze or {}))
            for a, b in glosy.items():
                if a in brak and b not in zajete:
                    zap[a] = b
                    zajete.add(b)
            reszta = sorted(n for n in brak if n not in zap)
            if reszta:
                wynik, _ = przypisz_druzyny(reszta, sorted(fd_druzyny - zajete), "api_football", "football_data",
                                            powiazania)
                zap.update(wynik)
    return {n: zap[n] for n in nazwy_apif if n in zap}


def _pary_po_wynikach(liga: Liga, magazyn: Magazyn, mecze: dict) -> list[tuple[str, str, str, str]]:
    """Mecze API-Football, które mają w CSV dokładnie jeden odpowiednik: ten sam dzień (±1) i ten sam wynik."""
    po_dniu: dict[str, list[dict]] = {}
    for s in magazyn.sezony(liga.klucz):
        for r in magazyn.wiersze(liga.klucz, s):
            po_dniu.setdefault(r["data"], []).append(r)
    pary = []
    for m in mecze.values():
        if m.get("liga") != liga.klucz or m.get("status") not in limity.ZAKONCZONE or None in (m.get("gole") or [None]):
            continue
        d = date.fromisoformat(m["data"])
        wynik = (str(m["gole"][0]), str(m["gole"][1]))
        kand = [r for dd in (-1, 0, 1) for r in po_dniu.get(date.fromordinal(d.toordinal() + dd).isoformat(), [])
                if (r["gole_g"], r["gole_a"]) == wynik]
        if len(kand) == 1:
            pary.append((m["g"], m["a"], kand[0]["gospodarz"], kand[0]["gosc"]))
    return pary


def uzupelnij(api: Api, konfig: Konfig, magazyn: Magazyn, stan: dict, dzis: date,
              druzyny_oferty: Callable[[], set] | set, powiazania: Powiazania, budzet: int,
              log: Callable[[str], None]) -> dict[str, Any]:
    """Wykonuje kolejkę zadań w ramach budżetu. Stan (data/stan/apif.json) jest modyfikowany w miejscu.

    druzyny_oferty może być funkcją: wtedy liczona jest po pobraniu list dni (dopasowanie oferty
    do meczów API-Football potrzebuje świeżych list).
    """
    _oferta = druzyny_oferty if callable(druzyny_oferty) else (lambda: druzyny_oferty)
    stan.setdefault("listy", {})
    stan.setdefault("mecze", {})
    stan.setdefault("sezony_wstecz", {})
    cache_nazw = stan.setdefault("nazwy", {})
    po_apif = konfig.po_apif()
    raport: dict[str, Any] = {"wykonane": {}, "bledy": [], "zapisane_mecze": 0}

    sprobowane: set = set()

    def ma_staty_fd(m: dict) -> bool:
        liga = konfig.po_kluczu()[m["liga"]]
        nazwy = nazwy_kanoniczne(liga, magazyn, {m["g"], m["a"]}, dzis, powiazania, cache_nazw, stan["mecze"],
                                 sprobowane)
        if m["g"] not in nazwy or m["a"] not in nazwy:
            return True        # bez pewnych nazw i tak nie zapiszemy: nie wydawaj zapytania
        return magazyn.ma(liga.klucz, sezon_z_daty(date.fromisoformat(m["data"])), m["data"], nazwy[m["g"]],
                          nazwy[m["a"]], pole="rozne_g")

    kolejka = limity.zaplanuj(stan, konfig, dzis, set(), ma_staty_fd)
    raport["kolejka_przed"] = limity.policz(kolejka)
    wykonane: list[limity.Zadanie] = []
    # Kolejka planowana od nowa po każdym zadaniu: listy dni i sezonów przynoszą nowe mecze.
    proba: set[tuple[str, str]] = set()
    oferta: set | None = None
    while api.zapytania < budzet:
        if oferta is None and not any(z.typ == "lista" for z in limity.zaplanuj(stan, konfig, dzis, set(),
                                                                                lambda m: True)
                                      if (z.typ, z.klucz) not in proba):
            oferta = _oferta()     # listy dni pobrane: dopasuj ofertę raz
        plan = [z for z in limity.zaplanuj(stan, konfig, dzis, oferta or set(), ma_staty_fd)
                if (z.typ, z.klucz) not in proba]
        if not plan:
            break
        z = plan[0]
        proba.add((z.typ, z.klucz))
        if z.typ == "lista":
            resp, blad = api.get("/fixtures", {"date": z.klucz, "timezone": "UTC"})
            if blad:
                raport["bledy"].append(f"lista {z.klucz}: {blad}")
                continue
            nasze = [f for f in resp or [] if (f.get("league") or {}).get("id") in po_apif]
            for f in nasze:
                fid = str(f["fixture"]["id"])
                nowy = _mecz_ze_listy(f, po_apif[f["league"]["id"]])
                stary = stan["mecze"].get(fid, {})
                stan["mecze"][fid] = {**stary, **nowy}
            kompletna = all(f["fixture"]["status"]["short"] in limity.ZAKONCZONE | limity.ODWOLANE for f in nasze)
            stan["listy"][z.klucz] = {"pobrano_dnia": dzis.isoformat(), "mecze": len(nasze),
                                      "kompletna": kompletna and z.klucz < dzis.isoformat()}
        elif z.typ == "wynik":
            resp, blad = api.get("/fixtures", {"id": z.klucz})
            m = stan["mecze"][z.klucz]
            if blad or not resp:
                m["proby"] = m.get("proby", 0) + 1
                raport["bledy"].append(f"wynik {z.klucz}: {blad or 'pusto'}")
                continue
            m.update(_mecz_ze_listy(resp[0], konfig.po_kluczu()[m["liga"]]))
        elif z.typ == "staty":
            m = stan["mecze"][z.klucz]
            resp, blad = api.get("/fixtures/statistics", {"fixture": z.klucz, "half": "true"})
            if blad:
                m["proby"] = m.get("proby", 0) + 1
                raport["bledy"].append(f"statystyki {z.klucz}: {blad}")
                continue
            if not resp:
                m["staty"] = "niedostepne"     # API nie ma statystyk tego meczu: nie pytamy ponownie
                continue
            dane = parsuj_statystyki(resp, m["gid"])
            if (dane.get("czerwone_g") or 0) + (dane.get("czerwone_a") or 0) > 0 and api.zapytania < budzet:
                ev, blad_ev = api.get("/fixtures/events", {"fixture": z.klucz, "type": "Card"})
                if not blad_ev:
                    dane.update(kartki_ze_zdarzen(ev or [], m["gid"]))
            elif "zolte_g" in dane:
                dane.update({"kartki_sb_g": dane["zolte_g"], "kartki_sb_a": dane["zolte_a"]})
                if "zolte_g_1p" in dane and not (dane.get("czerwone_g_1p") or dane.get("czerwone_a_1p")):
                    dane.update({"kartki_sb_g_1p": dane["zolte_g_1p"], "kartki_sb_a_1p": dane["zolte_a_1p"]})
            m["staty_dane"] = dane
            m["staty"] = "ok"
        elif z.typ == "sezon":
            klucz_ligi, rok = z.klucz.split(":")
            liga = konfig.po_kluczu()[klucz_ligi]
            resp, blad = api.get("/fixtures", {"league": str(liga.apif), "season": rok})
            stan["sezony_wstecz"][z.klucz] = {"pobrano": dzis.isoformat(), "blad": blad or None,
                                              "mecze": len(resp or [])}
            for f in resp or []:
                fid = str(f["fixture"]["id"])
                if fid not in stan["mecze"]:
                    stan["mecze"][fid] = {**_mecz_ze_listy(f, liga), "wstecz": True}
        wykonane.append(z)
    raport["wykonane"] = limity.policz(wykonane)
    raport["kolejka_po"] = limity.policz(limity.zaplanuj(stan, konfig, dzis, oferta if oferta is not None
                                                         else _oferta(), ma_staty_fd))
    raport["zapisane_mecze"] = _do_magazynu(konfig, magazyn, stan, dzis, powiazania, cache_nazw, log)
    _przytnij(stan, dzis)
    return raport


def _do_magazynu(konfig: Konfig, magazyn: Magazyn, stan: dict, dzis: date, powiazania: Powiazania,
                 cache: dict, log: Callable[[str], None]) -> int:
    """Zakończone mecze (wynik, a jeśli są, statystyki) trafiają do magazynu. Zwraca liczbę zmian."""
    zmiany = 0
    po_lidze: dict[str, list[tuple[str, dict]]] = {}
    for fid, m in stan["mecze"].items():
        if m.get("status") in limity.ZAKONCZONE and not m.get("w_magazynie_v") == _wersja(m):
            po_lidze.setdefault(m["liga"], []).append((fid, m))
    for klucz, lista in po_lidze.items():
        liga = konfig.po_kluczu().get(klucz)
        if liga is None:
            continue
        nazwy = nazwy_kanoniczne(liga, magazyn, {n for _, m in lista for n in (m["g"], m["a"])}, dzis, powiazania,
                                 cache, stan["mecze"])
        bez_nazw: set[str] = set()
        for fid, m in lista:
            if m["g"] not in nazwy or m["a"] not in nazwy:
                bez_nazw |= {n for n in (m["g"], m["a"]) if n not in nazwy}
                continue
            d, u = magazyn.dopisz(liga.klucz, sezon_z_daty(date.fromisoformat(m["data"])), [_wiersz(m, fid, nazwy)])
            zmiany += d + u
            m["w_magazynie_v"] = _wersja(m)
        if bez_nazw:
            log(f"API-Football {liga.klucz}: bez pewnej pary z football-data (mecze czekają): "
                f"{', '.join(sorted(bez_nazw)[:12])}" + (f" i {len(bez_nazw) - 12} innych" if len(bez_nazw) > 12 else ""))
    return zmiany


def _wersja(m: dict) -> str:
    return f"{m.get('status')}|{m.get('staty')}"


def _przytnij(stan: dict, dzis: date) -> None:
    granica = date.fromordinal(dzis.toordinal() - limity_dni()).isoformat()
    for fid in [f for f, m in stan["mecze"].items()
                if m["data"] < granica and (m.get("staty") in ("ok", "niedostepne") or m.get("proby", 0) >= limity.MAX_PROB
                                            or m.get("status") in limity.ODWOLANE)
                and m.get("w_magazynie_v") == _wersja(m)]:
        del stan["mecze"][fid]
    for d in [d for d in stan["listy"] if d < granica]:
        del stan["listy"][d]


def limity_dni() -> int:
    return TRZYMAJ_DNI


def teraz_utc() -> datetime:
    return datetime.now(timezone.utc)
