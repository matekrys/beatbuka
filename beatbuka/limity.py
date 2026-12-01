"""Liczniki zużycia limitów i kolejka zadań API-Football.

Darmowy plan API-Football (sprawdzone 2026-12-01): 100 zapytań na dobę, 10 na minutę;
listę meczów po dacie dostajemy tylko dla wczoraj/dziś/jutro, sezony po lidze tylko 2022–2024,
statystyki meczu (z połowami) za 1 zapytanie na mecz. Dlatego:
- codziennie zapisujemy listy wczoraj/dziś/jutro (inaczej id meczów przepadają na zawsze),
- statystyki pobieramy z kolejki z priorytetami, a nadwyżka czeka na kolejny dzień.

Priorytety (mniejsza liczba = wcześniej):
  P1 lista dnia (wczoraj aż do zamknięcia wszystkich meczów, dziś i jutro raz dziennie)
  P2 statystyki zakończonych meczów lig ze statystykami z API-Football
  P3 wynik meczu sprzed wczoraj, którego nie znamy (np. po dniu bez przebiegu)
  P4 luka football-data: zakończony mecz drużyny z oferty, którego CSV jeszcze nie ma
  P5 historia: sezon 2024 lig ze statystykami z API-Football (lista, potem statystyki)
W obrębie priorytetu: najpierw wyższy priorytet ligi, potem najnowsze mecze.
"""
from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import date, timedelta
from pathlib import Path
from typing import Any, Callable, Iterable

from beatbuka.konfig import Konfig

ZAKONCZONE = {"FT", "AET", "PEN"}
ODWOLANE = {"PST", "CANC", "ABD", "AWD", "WO"}
MAX_PROB = 3
REZERWA_APIF = 10
SEZON_WSTECZ = 2024


@dataclass(frozen=True, order=True)
class Zadanie:
    priorytet: int
    kolejnosc: tuple            # sortowanie wewnątrz priorytetu
    typ: str                    # lista | staty | wynik | sezon
    klucz: str                  # data, id meczu albo "liga:sezon"


def zaplanuj(stan: dict, konfig: Konfig, dzis: date, druzyny_oferty: set[tuple[str, int]],
             ma_staty_fd: Callable[[dict], bool]) -> list[Zadanie]:
    """Pełna kolejka na ten przebieg, posortowana. Budżet przycina ją wywołujący.

    druzyny_oferty: pary (liga, id drużyny API-Football) z meczów w ofercie.
    ma_staty_fd(mecz): czy magazyn football-data ma już statystyki tego meczu.
    """
    po_kluczu = konfig.po_kluczu()
    zad: list[Zadanie] = []
    listy = stan.get("listy", {})
    wczoraj = (dzis - timedelta(days=1)).isoformat()
    if not (listy.get(wczoraj) or {}).get("kompletna"):
        zad.append(Zadanie(1, (0,), "lista", wczoraj))
    for i, d in enumerate((dzis, dzis + timedelta(days=1)), 1):
        if (listy.get(d.isoformat()) or {}).get("pobrano_dnia") != dzis.isoformat():
            zad.append(Zadanie(1, (i,), "lista", d.isoformat()))

    for fid, m in stan.get("mecze", {}).items():
        liga = po_kluczu.get(m.get("liga"))
        if liga is None or m.get("staty") in ("ok", "niedostepne") or m.get("proby", 0) >= MAX_PROB:
            continue
        if m.get("status") in ODWOLANE:
            continue
        if m["data"] >= dzis.isoformat():
            continue
        wstecz = bool(m.get("wstecz"))
        nowsze_pierwsze = (liga.priorytet, -date.fromisoformat(m["data"]).toordinal(), fid)
        if m.get("status") not in ZAKONCZONE:
            if m["data"] < wczoraj and not wstecz:
                zad.append(Zadanie(3, nowsze_pierwsze, "wynik", fid))
            continue
        if liga.statystyki == "api-football":
            zad.append(Zadanie(5 if wstecz else 2, nowsze_pierwsze, "staty", fid))
        elif liga.statystyki == "football-data" and not wstecz:
            w_ofercie = (liga.klucz, m.get("gid")) in druzyny_oferty or (liga.klucz, m.get("aid")) in druzyny_oferty
            if w_ofercie and not ma_staty_fd(m):
                zad.append(Zadanie(4, nowsze_pierwsze, "staty", fid))

    pobrane_sezony = stan.get("sezony_wstecz", {})
    for liga in sorted(konfig.ligi, key=lambda l: l.priorytet):
        if liga.statystyki == "api-football" and liga.apif:
            k = f"{liga.klucz}:{SEZON_WSTECZ}"
            if k not in pobrane_sezony:
                zad.append(Zadanie(5, (liga.priorytet, 0, k), "sezon", k))
    return sorted(zad)


def budzet_apif(current: int | None, limit_day: int | None, zuzyte_w_przebiegu: int = 0,
                rezerwa: int = REZERWA_APIF, limit_przebiegu: int = 85) -> int:
    """Ile zapytań wolno jeszcze zużyć w tym przebiegu."""
    if current is None or limit_day is None:
        return 0
    return max(0, min(limit_day - current - rezerwa, limit_przebiegu - zuzyte_w_przebiegu))


# ---------------------------------------------------------------- liczniki

class Liczniki:
    """data/stan/zuzycie.json: zapytania do źródeł z limitem, dziennie i miesięcznie."""

    def __init__(self, path: str | Path) -> None:
        self.path = Path(path)
        self.dane: dict[str, Any] = json.loads(self.path.read_text(encoding="utf-8")) if self.path.exists() else {}

    def dodaj(self, zrodlo: str, dzien: date, ile: int = 1) -> None:
        z = self.dane.setdefault(zrodlo, {})
        z[dzien.isoformat()] = z.get(dzien.isoformat(), 0) + ile

    def dzien(self, zrodlo: str, dzien: date) -> int:
        return self.dane.get(zrodlo, {}).get(dzien.isoformat(), 0)

    def miesiac(self, zrodlo: str, dzien: date) -> int:
        pref = dzien.strftime("%Y-%m")
        return sum(v for k, v in self.dane.get(zrodlo, {}).items() if k.startswith(pref))

    def ustaw_limit(self, zrodlo: str, dzien: date, **liczby: int | None) -> None:
        self.dane.setdefault("limity", {}).setdefault(zrodlo, {})[dzien.isoformat()] = liczby

    def przytnij(self, dzis: date, dni: int = 100) -> None:
        granica = (dzis - timedelta(days=dni)).isoformat()
        for z, v in self.dane.items():
            if isinstance(v, dict):
                for k in [k for k in v if k < granica]:
                    del v[k]

    def zapisz(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.path.write_text(json.dumps(self.dane, ensure_ascii=False, indent=1, sort_keys=True) + "\n",
                             encoding="utf-8")


def policz(zadania: Iterable[Zadanie]) -> dict[str, int]:
    out: dict[str, int] = {}
    for z in zadania:
        k = f"P{z.priorytet} {z.typ}"
        out[k] = out.get(k, 0) + 1
    return out
