"""Historia meczów w tablicach numpy i tożsamość drużyn między ligami, pucharami i rozgrywkami UEFA.

Magazyn Etapu 2 trzyma nazwy kanoniczne ligi: football-data, gdy liga ma plik CSV, inaczej API-Football.
Ta sama drużyna ma więc różne nazwy w lidze („Ath Madrid”) i w pucharze („Atletico Madrid”). Łączymy je:
1. tym samym id drużyny API-Football,
2. mapą nazw API-Football -> football-data z data/stan/apif.json (potwierdzoną wynikami),
3. podobieństwem nazw w obrębie kraju (puchary krajowe) albo wszystkich krajów (UEFA), z progiem i przewagą,
   tak samo jak dopasowanie w Etapie 2. Niepewne = osobna drużyna, nigdy zgadywanie.
"""
from __future__ import annotations

import csv
import io
import json
import math
import re
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path
from typing import Iterable, Mapping

import numpy as np

from beatbuka.dopasowanie import Powiazania, przypisz_druzyny
from beatbuka.nazwy import norm

# statystyki modelu -> kolumny gospodarza i gościa (cały mecz; połowa: z dopiskiem _1p)
STATY = ("gole", "rozne", "kartki", "strzaly", "celne", "faule", "czerwone", "spalone", "obrony", "zolte")
_KOL = {
    "gole": ("gole_g", "gole_a"), "rozne": ("rozne_g", "rozne_a"), "strzaly": ("strzaly_g", "strzaly_a"),
    "celne": ("celne_g", "celne_a"), "faule": ("faule_g", "faule_a"), "spalone": ("spalone_g", "spalone_a"),
    "obrony": ("obrony_g", "obrony_a"), "czerwone": ("czerwone_g", "czerwone_a"), "zolte": ("zolte_g", "zolte_a"),
}
PROG_PUCHAR = 0.86   # podobieństwo nazw drużyny z pucharu do drużyny z ligi tego samego kraju
PROG_UEFA = 0.86     # ...i z rozgrywek UEFA do drużyny z dowolnej ligi


def kraj(liga: str) -> str | None:
    """anglia-1 -> anglia, puchar-hiszpania -> hiszpania, uefa-lm -> None (rozgrywki międzynarodowe)."""
    if liga.startswith("uefa-"):
        return None
    if liga.startswith("puchar-"):
        return liga.split("-", 1)[1]
    return liga.rsplit("-", 1)[0]


def czy_puchar(liga: str) -> bool:
    return liga.startswith("puchar-") or liga.startswith("uefa-")


def _f(v: str | None) -> float:
    if v is None or v == "":
        return math.nan
    try:
        return float(v)
    except ValueError:
        return math.nan


def wartosci_wiersza(r: Mapping[str, str]) -> dict[str, tuple[float, float]]:
    """Statystyki meczu (cały mecz i 1. połowa) jako pary floatów; NaN = brak. Kartki wg Superbetu."""
    out: dict[str, tuple[float, float]] = {}
    for s, (kg, ka) in _KOL.items():
        out[s] = (_f(r.get(kg)), _f(r.get(ka)))
        out[f"{s}_1p"] = (_f(r.get(f"{kg}_1p")), _f(r.get(f"{ka}_1p")))
    for zakres in ("", "_1p"):
        sb = (_f(r.get(f"kartki_sb_g{zakres}")), _f(r.get(f"kartki_sb_a{zakres}")))
        if not math.isnan(sb[0]) and not math.isnan(sb[1]):
            out[f"kartki{zakres}"] = sb
            continue
        z, c = out[f"zolte{zakres}"], out[f"czerwone{zakres}"]
        c = tuple(0.0 if math.isnan(x) else x for x in c)   # brak czerwonych przy znanych żółtych = 0
        out[f"kartki{zakres}"] = (z[0] + 2 * c[0], z[1] + 2 * c[1])
    return out


@dataclass
class Historia:
    """Mecze posortowane po dacie. Indeksy drużyn wskazują na `druzyny` (tożsamość po scaleniu)."""

    data: np.ndarray                          # datetime64[D]
    liga: np.ndarray                          # indeks w `ligi`
    g: np.ndarray                             # indeks drużyny gospodarza
    a: np.ndarray                             # indeks drużyny gościa
    staty: dict[str, np.ndarray]              # nazwa (np. "rozne", "rozne_1p") -> (n, 2) float, NaN = brak
    ligi: list[str]
    druzyny: list[str]                        # nazwa do wyświetlania (z ligi, gdy jest)
    grupa: list[str]                          # liga, w której drużyna gra najwięcej (albo puchar-<kraj>)
    wiersze: list[dict[str, str]]             # surowe wiersze (te same indeksy co tablice)
    klucze: dict[tuple[str, str], int] = field(default_factory=dict)   # (liga, nazwa w magazynie) -> drużyna
    po_apif: dict[str, int] = field(default_factory=dict)              # id API-Football -> drużyna
    _gorna: tuple | None = field(default=None, repr=False)

    @property
    def n(self) -> int:
        return len(self.data)

    def druzyna(self, liga: str, nazwa: str | None = None, apif_id: object = None) -> int | None:
        """Drużyna po id API-Football albo nazwie w magazynie danej ligi (lub ligach tego kraju)."""
        if apif_id not in (None, ""):
            d = self.po_apif.get(str(apif_id))
            if d is not None:
                return d
        if nazwa:
            d = self.klucze.get((liga, nazwa))
            if d is not None:
                return d
            k = kraj(liga)
            for (l, n), d in self.klucze.items():
                if n == nazwa and (kraj(l) == k):
                    return d
        return None

    def mecze_druzyny(self, d: int, przed: np.datetime64 | None = None) -> np.ndarray:
        """Indeksy meczów drużyny (najstarsze pierwsze), opcjonalnie tylko przed datą."""
        m = (self.g == d) | (self.a == d)
        if przed is not None:
            m &= self.data < przed
        return np.nonzero(m)[0]


class _UF:
    def __init__(self) -> None:
        self.p: dict[str, str] = {}

    def find(self, x: str) -> str:
        self.p.setdefault(x, x)
        while self.p[x] != x:
            self.p[x] = self.p[self.p[x]]
            x = self.p[x]
        return x

    def union(self, a: str, b: str) -> None:
        ra, rb = self.find(a), self.find(b)
        if ra != rb:
            # korzeniem zostaje nazwa z ligi (n:...), żeby nazwa wyświetlana pochodziła z ligi
            if rb.startswith("n:") and not ra.startswith("n:"):
                ra, rb = rb, ra
            self.p[rb] = ra


def wczytaj_wiersze(root: str | Path = "data/historia") -> list[dict[str, str]]:
    out = []
    for p in sorted(Path(root).glob("*/*.csv")):
        for r in csv.DictReader(io.StringIO(p.read_text(encoding="utf-8-sig"))):
            if r.get("gole_g", "") == "" or r.get("gole_a", "") == "":
                continue
            out.append(r)
    out.sort(key=lambda r: (r["data"], r["liga"], r["gospodarz"]))
    return out


def zbuduj(wiersze: list[dict[str, str]], mapa_nazw: Mapping[str, Mapping[str, str]] | None = None,
           powiazania: Powiazania | None = None) -> Historia:
    """mapa_nazw: liga -> {nazwa API-Football: nazwa football-data} (data/stan/apif.json, pole „nazwy”)."""
    powiazania = powiazania or Powiazania()
    mapa_nazw = mapa_nazw or {}
    uf = _UF()

    def wezel(liga: str, nazwa: str) -> str:
        if czy_puchar(liga):
            return f"p:{liga}:{nazwa}"
        return f"n:{kraj(liga)}:{nazwa}"

    # 1. id API-Football
    for r in wiersze:
        for strona, kid in (("gospodarz", "apif_gid"), ("gosc", "apif_aid")):
            w = wezel(r["liga"], r[strona])
            uf.find(w)
            if r.get(kid):
                uf.union(w, f"id:{r[kid]}")
    # 2. mapa nazw z API-Football: nazwa apif w kraju -> nazwa ligi
    ligowe: dict[str | None, set[str]] = {}
    pucharowe: dict[str, set[str]] = {}
    for r in wiersze:
        for strona in ("gospodarz", "gosc"):
            if czy_puchar(r["liga"]):
                pucharowe.setdefault(r["liga"], set()).add(r[strona])
            else:
                ligowe.setdefault(kraj(r["liga"]), set()).add(r[strona])
    for liga, mapa in mapa_nazw.items():
        k = kraj(liga)
        for apif_nazwa, fd_nazwa in mapa.items():
            if fd_nazwa in ligowe.get(k, set()):
                for pl, nazwy in pucharowe.items():
                    if (kraj(pl) == k or pl.startswith("uefa-")) and apif_nazwa in nazwy:
                        uf.union(wezel(liga, fd_nazwa), wezel(pl, apif_nazwa))
    # 3. podobieństwo nazw: puchar krajowy -> ligi kraju; UEFA -> wszystkie ligi
    for pl, nazwy in sorted(pucharowe.items()):
        nazwy_bez = sorted(n for n in nazwy if not uf.find(wezel(pl, n)).startswith("n:"))
        if not nazwy_bez:
            continue
        if pl.startswith("uefa-"):
            kandydaci = {f"{n}\t{k}": (k, n) for k, ns in ligowe.items() for n in ns}
            etykiety = {f"{n}\t{k}": n for k, ns in ligowe.items() for n in ns}
            przyp, _ = przypisz_druzyny(nazwy_bez, list(etykiety.values()), "api_football", "football_data",
                                        powiazania, prog=PROG_UEFA)
            po_nazwie: dict[str, list[tuple[str | None, str]]] = {}
            for (k, n) in kandydaci.values():
                po_nazwie.setdefault(n, []).append((k, n))
            for a, b in przyp.items():
                if len(po_nazwie[b]) == 1:     # ta sama nazwa w dwóch krajach = niepewne
                    k, n = po_nazwie[b][0]
                    uf.union(f"n:{k}:{n}", wezel(pl, a))
        else:
            k = kraj(pl)
            przyp, _ = przypisz_druzyny(nazwy_bez, sorted(ligowe.get(k, set())), "api_football", "football_data",
                                        powiazania, prog=PROG_PUCHAR)
            for a, b in przyp.items():
                uf.union(f"n:{k}:{b}", wezel(pl, a))
    # nadanie indeksów
    korzenie: dict[str, int] = {}
    druzyny: list[str] = []
    licznik_lig: list[dict[str, int]] = []
    klucze: dict[tuple[str, str], int] = {}
    po_apif: dict[str, int] = {}
    n = len(wiersze)
    g = np.empty(n, dtype=np.int32)
    a = np.empty(n, dtype=np.int32)
    ligi = sorted({r["liga"] for r in wiersze})
    li = {l: i for i, l in enumerate(ligi)}
    for i, r in enumerate(wiersze):
        for strona, tab, kid in (("gospodarz", g, "apif_gid"), ("gosc", a, "apif_aid")):
            root = uf.find(wezel(r["liga"], r[strona]))
            if root not in korzenie:
                korzenie[root] = len(druzyny)
                druzyny.append(root.split(":", 2)[2] if root.count(":") >= 2 else r[strona])
                licznik_lig.append({})
            d = korzenie[root]
            tab[i] = d
            klucze[(r["liga"], r[strona])] = d
            licznik_lig[d][r["liga"]] = licznik_lig[d].get(r["liga"], 0) + 1
            if r.get(kid):
                po_apif[str(r[kid])] = d
    for root, d in korzenie.items():
        if root.startswith("id:"):
            po_apif.setdefault(root[3:], d)
    grupa = []
    for d, ll in enumerate(licznik_lig):
        ligowe_l = {l: c for l, c in ll.items() if not czy_puchar(l)}
        if ligowe_l:
            grupa.append(max(ligowe_l.items(), key=lambda kv: (kv[1], kv[0]))[0])
        else:
            pl = max(ll.items(), key=lambda kv: (kv[1], kv[0]))[0]
            grupa.append(f"puchar-{kraj(pl)}" if kraj(pl) else "uefa")
    staty: dict[str, np.ndarray] = {}
    wart = [wartosci_wiersza(r) for r in wiersze]
    for s in wart[0] if wart else []:
        staty[s] = np.array([w[s] for w in wart], dtype=float).reshape(n, 2)
    data = np.array([r["data"] for r in wiersze], dtype="datetime64[D]")
    return Historia(data, np.array([li[r["liga"]] for r in wiersze], dtype=np.int32), g, a, staty, ligi,
                    druzyny, grupa, wiersze, klucze, po_apif)


def wczytaj(root: str | Path = ".") -> Historia:
    r = Path(root)
    stan = r / "data/stan/apif.json"
    mapa = json.loads(stan.read_text(encoding="utf-8")).get("nazwy", {}) if stan.exists() else {}
    return zbuduj(wczytaj_wiersze(r / "data/historia"), mapa, Powiazania.wczytaj(r / "config/druzyny.toml"))


def z_perspektywy(wartosci: Mapping[str, str], odwroc: bool) -> dict[str, str]:
    """Wiersz meczu z zamienionymi stronami (gospodarz <-> gość), żeby drużyna była po wybranej stronie."""
    if not odwroc:
        return dict(wartosci)
    out = dict(wartosci)
    for k, v in wartosci.items():
        m = _STRONA.fullmatch(k)
        if m:
            out[f"{m.group(1)}_{'a' if m.group(2) == 'g' else 'g'}{m.group(3) or ''}"] = v
    out["gospodarz"], out["gosc"] = wartosci.get("gosc", ""), wartosci.get("gospodarz", "")
    return out


_STRONA = re.compile(r"((?:gole|strzaly|celne|rozne|faule|spalone|obrony|zolte|czerwone|kartki_sb))_([ga])(_1p)?")


def data_np(d: date | str) -> np.datetime64:
    return np.datetime64(str(d)[:10], "D")


def dostepne(h: Historia, stat: str, idx: Iterable[int] | np.ndarray) -> np.ndarray:
    """Maska: czy mecz ma statystykę (obie strony)."""
    v = h.staty[stat][np.asarray(idx, dtype=int)]
    return ~np.isnan(v).any(axis=1)


def gorna_polowa(h: Historia) -> tuple[np.ndarray, np.ndarray]:
    """Czy gospodarz / gość był w górnej połowie tabeli swojej ligi w dniu meczu (przed meczem).

    Tabela liczona z meczów ligowych sezonu w historii: punkty, potem bilans bramek, potem gole strzelone.
    Połowa = miejsca 1..⌊n/2⌋, gdzie n to liczba drużyn sezonu. Drużyna z mniej niż 3 meczami w sezonie: NaN
    (na starcie sezonu tabela to przypadek). Mecze pucharowe: NaN (brak tabeli). Wynik jest zapamiętany.
    """
    if getattr(h, "_gorna", None) is not None:
        return h._gorna
    n = h.n
    gg = np.full(n, np.nan)
    ga = np.full(n, np.nan)
    sezony: dict[tuple[str, str], list[int]] = {}
    for i, w in enumerate(h.wiersze):
        if not czy_puchar(w["liga"]):
            sezony.setdefault((w["liga"], w.get("sezon", "")), []).append(i)
    gole = h.staty["gole"]
    for idx in sezony.values():
        druz = sorted({int(h.g[i]) for i in idx} | {int(h.a[i]) for i in idx})
        pol = len(druz) // 2
        tab = {d: [0, 0, 0, 0] for d in druz}       # punkty, bilans, strzelone, mecze
        dzien = None
        ranking: dict[int, int] = {}
        for i in idx:                                # wiersze są posortowane po dacie
            if h.data[i] != dzien:
                dzien = h.data[i]
                kol = sorted(druz, key=lambda d: (-tab[d][0], -tab[d][1], -tab[d][2], d))
                ranking = {d: r for r, d in enumerate(kol, 1)}
            g, a = int(h.g[i]), int(h.a[i])
            gg[i] = ranking[g] <= pol if tab[g][3] >= 3 else np.nan
            ga[i] = ranking[a] <= pol if tab[a][3] >= 3 else np.nan
            x, y = gole[i]
            if np.isnan(x) or np.isnan(y):
                continue
            pg, pa = (3, 0) if x > y else (0, 3) if x < y else (1, 1)
            tab[g][0] += pg
            tab[a][0] += pa
            tab[g][1] += x - y
            tab[a][1] += y - x
            tab[g][2] += x
            tab[a][2] += y
            tab[g][3] += 1
            tab[a][3] += 1
    h._gorna = (gg, ga)
    return h._gorna
