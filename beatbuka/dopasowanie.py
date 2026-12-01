"""Dopasowanie drużyn i meczów między źródłami.

Zasada: niepewne dopasowanie = brak dopasowania z powodem w raporcie. Nigdy zgadywanie.
Ręczne powiązania (config/druzyny.toml) mają pierwszeństwo przed podobieństwem nazw.
"""
from __future__ import annotations

import tomllib
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from pathlib import Path
from typing import Sequence

from beatbuka.nazwy import norm, podobienstwo

PROG_MECZ = 0.80      # każda z dwóch drużyn musi mieć co najmniej tyle
PROG_LIGA = 0.62      # przypisanie w zamkniętym zbiorze drużyn jednej ligi może być łagodniejsze...
PRZEWAGA = 0.10       # ...ale tylko z wyraźną przewagą nad drugim kandydatem
ZRODLA = ("superbet", "football_data", "api_football", "oddspapi")


@dataclass
class Powiazania:
    """Ręczne powiązania: każda grupa to jedna drużyna pod nazwami z różnych źródeł."""

    grupy: list[dict[str, str]] = field(default_factory=list)

    @classmethod
    def wczytaj(cls, path: str | Path) -> "Powiazania":
        p = Path(path)
        if not p.exists():
            return cls()
        dane = tomllib.loads(p.read_text(encoding="utf-8"))
        grupy = []
        for g in dane.get("druzyna", []):
            nieznane = set(g) - set(ZRODLA) - {"uwagi"}
            if nieznane:
                raise ValueError(f"config/druzyny.toml: nieznane pole {sorted(nieznane)} w {g}")
            grupy.append({k: v for k, v in g.items() if k in ZRODLA})
        return cls(grupy)

    def sprawdz(self, zrodlo_a: str, a: str, zrodlo_b: str, b: str) -> float | None:
        """1.0 gdy ręcznie powiązane, 0.0 gdy jedna z nazw ma ręczne powiązanie z inną drużyną, None gdy brak wpisu."""
        na, nb = norm(a), norm(b)
        for g in self.grupy:
            ga, gb = g.get(zrodlo_a), g.get(zrodlo_b)
            hit_a = ga is not None and norm(ga) == na
            hit_b = gb is not None and norm(gb) == nb
            if hit_a and hit_b:
                return 1.0
            if (hit_a and gb is not None) or (hit_b and ga is not None):
                return 0.0
        return None


def ocena(powiazania: Powiazania, zrodlo_a: str, a: str, zrodlo_b: str, b: str) -> float:
    reczne = powiazania.sprawdz(zrodlo_a, a, zrodlo_b, b)
    return reczne if reczne is not None else podobienstwo(a, b)


@dataclass
class Kandydat:
    id: str
    gospodarz: str
    gosc: str
    start: datetime | None       # UTC; None gdy źródło zna tylko datę
    data: str = ""               # YYYY-MM-DD, gdy brak godziny


@dataclass
class WynikDopasowania:
    id: str | None
    pewnosc: float
    powod: str = ""


def dopasuj_mecz(
    gospodarz: str, gosc: str, start: datetime, kandydaci: Sequence[Kandydat], zrodlo: str,
    powiazania: Powiazania, tolerancja: timedelta = timedelta(hours=3),
) -> WynikDopasowania:
    """Mecz Superbetu do meczu innego źródła w tej samej lidze."""
    oceny: list[tuple[float, Kandydat]] = []
    for k in kandydaci:
        if k.start is not None:
            if abs(k.start - start) > tolerancja:
                continue
        elif k.data:
            if abs(datetime.fromisoformat(k.data).date() - start.date()) > timedelta(days=1):
                continue
        s = min(ocena(powiazania, "superbet", gospodarz, zrodlo, k.gospodarz),
                ocena(powiazania, "superbet", gosc, zrodlo, k.gosc))
        oceny.append((s, k))
    if not oceny:
        return WynikDopasowania(None, 0.0, "brak meczu w tym terminie")
    oceny.sort(key=lambda x: -x[0])
    best, k = oceny[0]
    druga = oceny[1][0] if len(oceny) > 1 else 0.0
    if best < PROG_MECZ:
        return WynikDopasowania(None, best, f"za słabe podobieństwo ({best:.2f}): {k.gospodarz} – {k.gosc}")
    if best - druga < PRZEWAGA:
        return WynikDopasowania(None, best, f"dwóch kandydatów ({best:.2f} i {druga:.2f})")
    return WynikDopasowania(k.id, best)


def przypisz_druzyny(
    nazwy_a: Sequence[str], nazwy_b: Sequence[str], zrodlo_a: str, zrodlo_b: str, powiazania: Powiazania,
    prog: float = PROG_LIGA, przewaga: float = PRZEWAGA,
) -> tuple[dict[str, str], dict[str, str]]:
    """Przypisanie drużyn w zamkniętym zbiorze (jedna liga). Zwraca (przypisane a->b, nieprzypisane a->powód).

    Zachłannie od najlepszej pary; para przechodzi, gdy przekracza próg i ma przewagę nad drugim
    kandydatem zarówno w swoim wierszu, jak i w kolumnie.
    """
    a_list, b_list = list(dict.fromkeys(nazwy_a)), list(dict.fromkeys(nazwy_b))
    macierz = {(a, b): ocena(powiazania, zrodlo_a, a, zrodlo_b, b) for a in a_list for b in b_list}
    wynik: dict[str, str] = {}
    zajete_b: set[str] = set()
    for (a, b), s in sorted(macierz.items(), key=lambda x: -x[1]):
        if a in wynik or b in zajete_b or s < prog:
            continue
        wiersz = sorted((macierz[(a, x)] for x in b_list if x != b and x not in zajete_b), reverse=True)
        kolumna = sorted((macierz[(y, b)] for y in a_list if y != a and y not in wynik), reverse=True)
        rywal = max(wiersz[:1] + kolumna[:1] + [0.0])
        if s < 1.0 and s - rywal < przewaga:
            continue
        wynik[a] = b
        zajete_b.add(b)
    braki = {}
    for a in a_list:
        if a not in wynik:
            naj = max(((macierz[(a, b)], b) for b in b_list), default=(0.0, "-"))
            braki[a] = f"brak pewnej pary (najbliżej: {naj[1]} {naj[0]:.2f})"
    return wynik, braki
