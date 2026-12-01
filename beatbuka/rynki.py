"""Rozpoznawanie kursów Superbetu według jawnej tabeli config/rynki.toml.

`Katalog.rozpoznaj(kurs, gospodarz)` zwraca jedną z trzech odpowiedzi:
- ("ok", Zdarzenie)        rynek znany, wynik i linia odczytane,
- ("pominiety", kategoria) rynek świadomie pomijany (kombinacja, zawodnicy, minuty...),
- ("nieznany", powod)      rynku nie ma w tabeli albo nie dało się odczytać wyniku: trafia do raportu.
"""
from __future__ import annotations

import re
import tomllib
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Mapping

from beatbuka.nazwy import norm
from beatbuka.rozliczenie import TYPY, Zdarzenie

STATY = {"gole", "rozne", "kartki", "strzaly", "celne", "faule", "spalone", "czerwone", "obrony"}
ZAKRESY = {"mecz", "1p", "2p"}
PODMIOTY = {"suma", "g", "a"}
# Klucze specifiers, które oznaczają rynki zawodników, minutowe albo „kolejność zdarzeń”.
SPEC_POMIN = {
    "player": "zawodnicy", "player1": "zawodnicy", "player2": "zawodnicy", "player_id": "zawodnicy",
    "player_name": "zawodnicy", "coach": "trenerzy", "coach1": "trenerzy", "from": "minuty", "to": "minuty",
    "xnr": "minuty", "goalnr": "kolejnosc_i_przebieg", "eventnr": "kolejnosc_i_przebieg",
    "cornernr": "kolejnosc_i_przebieg", "bookingnr": "kolejnosc_i_przebieg", "scorenr": "kolejnosc_i_przebieg",
    "lxg": "kombinacje", "lxs": "kombinacje", "fh_ltg": "kombinacje", "ltg": "kombinacje", "lts": "kombinacje",
}
LICZBA = re.compile(r"[-+]?\d+(?:[.,]\d+)?")


@dataclass
class Rynek:
    id: int
    nazwa: str
    stat: str
    zakres: str
    podmiot: str
    typ: str
    linia: float | None = None


@dataclass
class Katalog:
    rynki: dict[int, Rynek] = field(default_factory=dict)
    pominiete: dict[int, str] = field(default_factory=dict)

    @classmethod
    def wczytaj(cls, path: str | Path = "config/rynki.toml") -> "Katalog":
        dane = tomllib.loads(Path(path).read_text(encoding="utf-8"))
        kat = cls()
        for key, r in (dane.get("rynki") or {}).items():
            rid = int(key)
            bledy = []
            if r.get("stat") not in STATY:
                bledy.append(f"stat={r.get('stat')}")
            if r.get("zakres") not in ZAKRESY:
                bledy.append(f"zakres={r.get('zakres')}")
            if r.get("podmiot") not in PODMIOTY:
                bledy.append(f"podmiot={r.get('podmiot')}")
            if r.get("typ") not in TYPY:
                bledy.append(f"typ={r.get('typ')}")
            if bledy:
                raise ValueError(f"config/rynki.toml, rynek {rid}: złe pola {', '.join(bledy)}")
            kat.rynki[rid] = Rynek(rid, r.get("nazwa", ""), r["stat"], r["zakres"], r["podmiot"], r["typ"],
                                   r.get("linia"))
        for kategoria, ids in (dane.get("pominiete") or {}).items():
            for rid in ids:
                if rid in kat.rynki:
                    raise ValueError(f"config/rynki.toml: rynek {rid} jest i w [rynki], i w [pominiete]")
                kat.pominiete[int(rid)] = kategoria
        return kat

    def rozpoznaj(self, kurs: Mapping[str, Any], gospodarz: str, gosc: str) -> tuple[str, Any]:
        try:
            mid = int(kurs.get("marketId"))
        except (TypeError, ValueError):
            return "nieznany", "brak marketId"
        if mid in self.pominiete:
            return "pominiety", self.pominiete[mid]
        spec = kurs.get("specifiers") or {}
        r = self.rynki.get(mid)
        if r is None:
            for k in spec:
                if k in SPEC_POMIN:
                    return "pominiety", SPEC_POMIN[k]
            return "nieznany", "brak w tabeli"
        if r.typ == "dokladny" and str(kurs.get("name") or "").strip().lower().startswith("inny"):
            return "pominiety", "inny_wynik"
        try:
            wybor, linia = _wynik(r, kurs, spec, gospodarz, gosc)
        except ValueError as exc:
            return "nieznany", f"nieczytelny wynik: {exc}"
        return "ok", Zdarzenie(r.stat, r.zakres, r.podmiot, r.typ, wybor, linia)


def _liczba(s: Any) -> float:
    m = LICZBA.search(str(s))
    if not m:
        raise ValueError(f"brak liczby w {s!r}")
    return float(m.group().replace(",", "."))


def _strona(nazwa: str, kod: str, gospodarz: str, gosc: str) -> str:
    if kod in ("1", "2"):
        return kod
    n = norm(nazwa)
    ng, na = norm(gospodarz), norm(gosc)
    if ng and n.startswith(ng) and not (na.startswith(ng) and n.startswith(na)):
        return "1"
    if na and n.startswith(na):
        return "2"
    raise ValueError(f"nie wiem, która drużyna: {nazwa!r}")


def _wynik(r: Rynek, kurs: Mapping, spec: Mapping, gospodarz: str, gosc: str) -> tuple[str, float | None]:
    nazwa = str(kurs.get("name") or "").strip()
    low = nazwa.lower()
    kod = str(kurs.get("code") or "")
    t = r.typ
    if t == "1x2":
        if nazwa in ("1", "X", "2"):
            return nazwa, None
        if low in ("remis", "x"):
            return "X", None
        if kod and kod[-1] in "012" and kod not in ("None",):
            return {"0": "X", "1": "1", "2": "2"}[kod[-1]], None
        return _strona(nazwa, "", gospodarz, gosc), None
    if t == "podwojna":
        if nazwa.upper() in ("1X", "X2", "12"):
            return nazwa.upper(), None
        raise ValueError(nazwa)
    if t == "dnb":
        return _strona(nazwa, kod, gospodarz, gosc), None
    if t == "ou":
        linia = r.linia if r.linia is not None else _liczba(spec.get("total", nazwa))
        if low.startswith("powyżej") or low == "tak":
            return "pow", linia
        if low.startswith("poniżej") or low == "nie":
            return "pon", linia
        raise ValueError(nazwa)
    if t == "handicap_azj":
        m = re.search(r"\(([-+]?\d+(?:[.,]\d+)?)\)", nazwa)
        if not m:
            raise ValueError(nazwa)
        return _strona(nazwa, kod if kod in ("1", "2") else "", gospodarz, gosc), float(m.group(1).replace(",", "."))
    if t == "handicap_eur":
        hcp = str(spec.get("hcp", ""))
        a, _, b = hcp.partition(":")
        linia = float(a) - float(b)
        if low.startswith("remis") or kod == "00":
            return "X", linia
        if kod in ("11", "22"):
            return kod[0], linia
        return _strona(nazwa, "", gospodarz, gosc), linia
    if t == "btts":
        if low in ("tak", "nie"):
            return low, None
        raise ValueError(nazwa)
    if t == "dokladny":
        m = re.fullmatch(r"(\d+)\s*:\s*(\d+)", nazwa)
        if not m:
            raise ValueError(nazwa)
        return f"{m.group(1)}:{m.group(2)}", None
    if t == "parzyste":
        if low.startswith("nieparzyst"):
            return "nieparz", None
        if low.startswith("parzyst"):
            return "parz", None
        raise ValueError(nazwa)
    if t == "multi":
        s = nazwa.replace(" ", "")
        if m := re.fullmatch(r"<(\d+)", s):
            return f"0-{int(m.group(1)) - 1}", None
        if re.fullmatch(r"\d+\+", s) or re.fullmatch(r"\d+-\d+", s):
            return s, None
        if re.fullmatch(r"\d+", s):
            return f"{s}-{s}", None
        raise ValueError(nazwa)
    if t == "polowa_mecz":
        if re.fullmatch(r"[1X2]/[1X2]", nazwa.upper()):
            return nazwa.upper(), None
        raise ValueError(nazwa)
    if t == "ktora_polowa":
        if low.startswith("1"):
            return "1p", None
        if low.startswith("2"):
            return "2p", None
        if low in ("remis", "równo", "rowno"):
            return "X", None
        raise ValueError(nazwa)
    if t == "kazda_pow":
        linia = r.linia if r.linia is not None else _liczba(spec.get("total", nazwa))
        if "nie" in low.split() or low.endswith("nie") or low.startswith("nie"):
            return "nie", linia
        if "tak" in low:
            return "tak", linia
        raise ValueError(nazwa)
    raise ValueError(f"typ {t}")
