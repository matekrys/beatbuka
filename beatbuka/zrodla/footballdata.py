"""football-data.co.uk: darmowe pliki CSV z wynikami, statystykami i kursami zamknięcia.

Główne pliki: https://www.football-data.co.uk/mmz4281/<sezon>/<kod>.csv (sezon „2627” = 2026/27).
Pliki „new”: https://www.football-data.co.uk/new/<KRAJ>.csv (cała historia, tylko wynik i kursy).
Przyrostowo: zakończony sezon pobieramy raz; bieżący i pliki „new” zapytaniem warunkowym
(If-None-Match / If-Modified-Since), więc niezmieniony plik nie jest pobierany ani przetwarzany.
"""
from __future__ import annotations

import csv
import io
from datetime import date, datetime
from typing import Any

import httpx

from beatbuka.konfig import Konfig, Liga
from beatbuka.magazyn import Magazyn, sezon_z_daty
from beatbuka.siec import pobierz

BASE = "https://www.football-data.co.uk"
SEZONOW_WSTECZ = 5
# Zmiana zapisu (np. nowe kolumny w magazynie) = jednorazowe ponowne pobranie wszystkich plików.
FORMAT = 2

# kolumna football-data -> kolumna magazynu
MAPA = {
    "FTHG": "gole_g", "FTAG": "gole_a", "HG": "gole_g", "AG": "gole_a", "HTHG": "gole_g_1p", "HTAG": "gole_a_1p",
    "HS": "strzaly_g", "AS": "strzaly_a", "HST": "celne_g", "AST": "celne_a", "HC": "rozne_g", "AC": "rozne_a",
    "HF": "faule_g", "AF": "faule_a", "HY": "zolte_g", "AY": "zolte_a", "HR": "czerwone_g", "AR": "czerwone_a",
    "Referee": "sedzia", "AvgCH": "kurs_1", "AvgCD": "kurs_x", "AvgCA": "kurs_2", "AvgC>2.5": "kurs_pow25",
    "AvgC<2.5": "kurs_pon25", "AHCh": "kurs_ah_linia", "AvgCAHH": "kurs_ah_g", "AvgCAHA": "kurs_ah_a",
    "PSCH": "pin_1", "PSCD": "pin_x", "PSCA": "pin_2",
}
LICZBOWE = {v for k, v in MAPA.items() if k != "Referee"}
# kolumny tożsamości meczu: nie trafiają do magazynu jako fd_*
TOZSAMOSC = {"Div", "Date", "Time", "HomeTeam", "AwayTeam", "Home", "Away", "Country", "League", "Season"}


def sezony_wstecz(dzis: date, ile: int = SEZONOW_WSTECZ) -> list[str]:
    biezacy = sezon_z_daty(dzis)
    rok = 2000 + int(biezacy[:2])
    return [f"{(rok - i) % 100:02d}{(rok - i + 1) % 100:02d}" for i in range(ile)]


def parsuj_date(s: str) -> date | None:
    s = s.strip()
    for fmt in ("%d/%m/%Y", "%d/%m/%y"):
        try:
            return datetime.strptime(s, fmt).date()
        except ValueError:
            pass
    return None


def parsuj_csv(tekst: str, nowy: bool) -> list[dict[str, Any]]:
    """Wiersze CSV -> wiersze magazynu (bez pól liga/sezon). Wiersze bez wyniku (np. puste) pomijamy."""
    wynik = []
    for r in csv.DictReader(io.StringIO(tekst.lstrip("﻿"))):
        d = parsuj_date(r.get("Date") or "")
        g = (r.get("Home") if nowy else r.get("HomeTeam")) or ""
        a = (r.get("Away") if nowy else r.get("AwayTeam")) or ""
        if not d or not g.strip() or not a.strip():
            continue
        w: dict[str, Any] = {"data": d.isoformat(), "gospodarz": g.strip(), "gosc": a.strip(), "zrodlo": "fd"}
        for src, dst in MAPA.items():
            v = (r.get(src) or "").strip()
            if v == "":
                continue
            if dst in LICZBOWE:
                try:
                    f = float(v)
                except ValueError:
                    continue
                w[dst] = int(f) if f.is_integer() and not dst.startswith(("kurs", "pin")) else f
            else:
                w[dst] = v
        # schemat otwarty: każda inna kolumna CSV (kursy wszystkich buków, wynik słownie...) jako fd_<kolumna>
        for k, v in r.items():
            if k and k not in MAPA and k not in TOZSAMOSC and v is not None and v.strip() != "":
                w[f"fd_{k.strip()}"] = v.strip()
        if "gole_g" not in w:
            continue
        wynik.append(w)
    return wynik


def aktualizuj(client: httpx.Client, konfig: Konfig, magazyn: Magazyn, stan: dict, dzis: date) -> dict[str, Any]:
    """Pobiera brakujące i zmienione pliki. `stan` to data/stan/pliki.json (modyfikowany w miejscu)."""
    if stan.get("_format") != FORMAT:
        for k in [k for k in stan if not k.startswith("_")]:
            del stan[k]
        stan["_format"] = FORMAT
    raport: dict[str, Any] = {"pobrane": 0, "bez_zmian": 0, "pominiete_kompletne": 0, "bledy": [], "dodane": 0,
                              "uzupelnione": 0, "ligi": {}}
    sezony = sezony_wstecz(dzis)
    nowe_pobrane: dict[str, str] = {}
    for liga in konfig.ligi:
        if not liga.fd:
            continue
        if liga.fd_glowny:
            for s in sezony:
                url = f"{BASE}/mmz4281/{s}/{liga.fd}.csv"
                tekst = _pobierz_warunkowo(client, url, stan, kompletny=(s != sezony[0]), raport=raport)
                if tekst is not None:
                    _dopisz(magazyn, liga, parsuj_csv(tekst, nowy=False), raport, wymus_sezon=s)
        else:
            url = f"{BASE}/{liga.fd}.csv"
            if url not in nowe_pobrane:
                nowe_pobrane[url] = _pobierz_warunkowo(client, url, stan, kompletny=False, raport=raport) or ""
            tekst = nowe_pobrane[url]
            if tekst:
                granica = sezony[-1]
                wiersze = [w for w in parsuj_csv(tekst, nowy=True)
                           if sezon_z_daty(date.fromisoformat(w["data"])) >= granica]
                _dopisz(magazyn, liga, wiersze, raport)
    return raport


def _dopisz(magazyn: Magazyn, liga: Liga, wiersze: list[dict], raport: dict, wymus_sezon: str | None = None) -> None:
    po_sezonie: dict[str, list[dict]] = {}
    for w in wiersze:
        s = wymus_sezon or sezon_z_daty(date.fromisoformat(w["data"]))
        po_sezonie.setdefault(s, []).append(w)
    for s, ws in po_sezonie.items():
        d, u = magazyn.dopisz(liga.klucz, s, ws)
        raport["dodane"] += d
        raport["uzupelnione"] += u
        lr = raport["ligi"].setdefault(liga.klucz, {"dodane": 0, "uzupelnione": 0})
        lr["dodane"] += d
        lr["uzupelnione"] += u


def _pobierz_warunkowo(client: httpx.Client, url: str, stan: dict, kompletny: bool, raport: dict) -> str | None:
    wpis = stan.get(url) or {}
    if wpis.get("kompletny"):
        raport["pominiete_kompletne"] += 1
        return None
    naglowki = {}
    if wpis.get("etag"):
        naglowki["If-None-Match"] = wpis["etag"]
    if wpis.get("last_modified"):
        naglowki["If-Modified-Since"] = wpis["last_modified"]
    odp = pobierz(client, url, headers=naglowki, json_=False)
    if odp.status == 304:
        raport["bez_zmian"] += 1
        return None
    if not odp.ok:
        if odp.status == 404 and kompletny:
            # sezonu nie ma (liga dodana później): nie pytamy więcej
            stan[url] = {"kompletny": True, "brak": True}
            return None
        raport["bledy"].append(f"{url}: {odp.blad}")
        return None
    raport["pobrane"] += 1
    stan[url] = {"etag": odp.naglowki.get("etag"), "last_modified": odp.naglowki.get("last-modified"),
                 "kompletny": kompletny, "pobrano": datetime.now().isoformat(timespec="seconds")}
    return odp.tekst
