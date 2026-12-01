"""Magazyn historii meczów: data/historia/<liga>/<sezon>.csv (UTF-8 z BOM, przecinek).

Schemat otwarty: stałe kolumny KOLUMNY (wspólne nazwy, z których korzystają reguły rozliczenia) plus
dowolne dodatkowe kolumny, które przyniosą źródła (fd_* = surowe kolumny CSV football-data,
af_* = każdy typ statystyki API-Football). Nowa kolumna dopisuje się sama, bez zmiany kodu.

Jeden wiersz = jeden mecz. Klucz: (data, gospodarz, gość) w nazwach kanonicznych ligi
(nazwy z football-data, gdy liga ma plik CSV, inaczej z API-Football). Scalanie uzupełnia puste pola,
nigdy nie nadpisuje wartości z innego źródła, więc ten sam mecz z dwóch źródeł to wciąż jeden wiersz.
"""
from __future__ import annotations

import csv
import io
from datetime import date
from pathlib import Path
from typing import Iterable, Mapping

KOLUMNY = [
    "data", "start_utc", "liga", "sezon", "gospodarz", "gosc", "zrodlo", "apif_id", "apif_gid", "apif_aid",
    "gole_g", "gole_a", "gole_g_1p", "gole_a_1p",
    "strzaly_g", "strzaly_a", "celne_g", "celne_a", "rozne_g", "rozne_a", "faule_g", "faule_a",
    "spalone_g", "spalone_a", "obrony_g", "obrony_a",
    "zolte_g", "zolte_a", "czerwone_g", "czerwone_a", "kartki_sb_g", "kartki_sb_a",
    "strzaly_g_1p", "strzaly_a_1p", "celne_g_1p", "celne_a_1p", "rozne_g_1p", "rozne_a_1p",
    "faule_g_1p", "faule_a_1p", "spalone_g_1p", "spalone_a_1p", "obrony_g_1p", "obrony_a_1p",
    "zolte_g_1p", "zolte_a_1p", "czerwone_g_1p", "czerwone_a_1p", "kartki_sb_g_1p", "kartki_sb_a_1p",
    "kurs_1", "kurs_x", "kurs_2", "kurs_pow25", "kurs_pon25", "kurs_ah_linia", "kurs_ah_g", "kurs_ah_a",
    "pin_1", "pin_x", "pin_2", "sedzia",
]


def sezon_z_daty(d: date) -> str:
    """Sezon w zapisie football-data: mecz z 2026-12-01 -> „2627”, z 2027-03-01 -> „2627”."""
    rok = d.year if d.month >= 7 else d.year - 1
    return f"{rok % 100:02d}{(rok + 1) % 100:02d}"


class Magazyn:
    def __init__(self, root: str | Path = "data/historia") -> None:
        self.root = Path(root)
        self._pliki: dict[tuple[str, str], dict[tuple[str, str, str], dict[str, str]]] = {}
        self._dodatkowe: dict[tuple[str, str], set[str]] = {}
        self._zmienione: set[tuple[str, str]] = set()

    def _sciezka(self, liga: str, sezon: str) -> Path:
        return self.root / liga / f"{sezon}.csv"

    def _plik(self, liga: str, sezon: str) -> dict[tuple[str, str, str], dict[str, str]]:
        key = (liga, sezon)
        if key not in self._pliki:
            p = self._sciezka(liga, sezon)
            wiersze: dict[tuple[str, str, str], dict[str, str]] = {}
            dodatkowe: set[str] = set()
            if p.exists():
                reader = csv.DictReader(io.StringIO(p.read_text(encoding="utf-8-sig")))
                dodatkowe = {k for k in reader.fieldnames or [] if k not in KOLUMNY}
                for r in reader:
                    wiersze[(r["data"], r["gospodarz"], r["gosc"])] = {k: v or "" for k, v in r.items() if k}
            self._pliki[key] = wiersze
            self._dodatkowe[key] = dodatkowe
        return self._pliki[key]

    def sezony(self, liga: str) -> list[str]:
        d = self.root / liga
        na_dysku = {p.stem for p in d.glob("*.csv")} if d.exists() else set()
        w_pamieci = {s for (l, s) in self._pliki if l == liga}
        return sorted(na_dysku | w_pamieci)

    def wiersze(self, liga: str, sezon: str) -> list[dict[str, str]]:
        return list(self._plik(liga, sezon).values())

    def druzyny(self, liga: str, sezon: str) -> set[str]:
        return {n for r in self.wiersze(liga, sezon) for n in (r["gospodarz"], r["gosc"])}

    def ma(self, liga: str, sezon: str, data: str, gospodarz: str, gosc: str, pole: str = "gole_g") -> bool:
        r = self._plik(liga, sezon).get((data, gospodarz, gosc))
        return bool(r and r.get(pole, "") != "")

    def dopisz(self, liga: str, sezon: str, nowe: Iterable[Mapping[str, object]]) -> tuple[int, int]:
        """Zwraca (dodane, uzupełnione)."""
        plik = self._plik(liga, sezon)
        dodane = uzup = 0
        dodatkowe = self._dodatkowe.setdefault((liga, sezon), set())
        for r in nowe:
            w = {k: _tekst(r.get(k)) for k in KOLUMNY}
            for k, v in r.items():
                if k not in KOLUMNY and _tekst(v) != "":
                    w[k] = _tekst(v)
                    dodatkowe.add(k)
            w["liga"], w["sezon"] = liga, sezon
            key = (w["data"], w["gospodarz"], w["gosc"])
            stary = plik.get(key)
            if stary is None:
                plik[key] = w
                dodane += 1
                continue
            zmiana = False
            for k in w:
                if k in ("zrodlo", "liga", "sezon"):
                    continue
                if stary.get(k, "") == "" and w[k] != "":
                    stary[k] = w[k]
                    zmiana = True
            if w["zrodlo"] and w["zrodlo"] not in stary["zrodlo"].split("+"):
                stary["zrodlo"] = "+".join(filter(None, [stary["zrodlo"], w["zrodlo"]]))
                zmiana = True
            uzup += zmiana
        if dodane or uzup:
            self._zmienione.add((liga, sezon))
        return dodane, uzup

    def zapisz(self) -> list[Path]:
        zapisane = []
        for liga, sezon in sorted(self._zmienione):
            p = self._sciezka(liga, sezon)
            p.parent.mkdir(parents=True, exist_ok=True)
            buf = io.StringIO()
            kolumny = KOLUMNY + sorted(self._dodatkowe.get((liga, sezon), set()))
            w = csv.DictWriter(buf, fieldnames=kolumny, lineterminator="\n", restval="")
            w.writeheader()
            for r in sorted(self._pliki[(liga, sezon)].values(), key=lambda r: (r["data"], r["gospodarz"])):
                w.writerow(r)
            p.write_text(buf.getvalue(), encoding="utf-8-sig")
            zapisane.append(p)
        self._zmienione.clear()
        return zapisane


def _tekst(v: object) -> str:
    if v is None:
        return ""
    if isinstance(v, float):
        return f"{v:g}"
    return str(v)
