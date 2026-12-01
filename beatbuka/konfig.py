"""Wczytanie i walidacja config/ligi.toml."""
from __future__ import annotations

import re
import tomllib
from dataclasses import dataclass, field
from pathlib import Path

FD_GLOWNE = {"E0", "E1", "E2", "E3", "EC", "SC0", "SC1", "SC2", "SC3", "D1", "D2", "I1", "I2", "SP1", "SP2",
             "F1", "F2", "N1", "B1", "P1", "T1", "G1"}
FD_NOWE = {"POL", "AUT", "SWZ", "DNK", "NOR", "SWE", "ROU", "RUS", "USA", "BRA", "ARG", "MEX", "JPN", "CHN",
           "FIN", "IRL"}
STATYSTYKI = {"football-data", "api-football", "brak"}


@dataclass(frozen=True)
class Liga:
    klucz: str
    nazwa: str
    superbet: tuple[int, ...]
    fd: str | None
    apif: int | None
    oddspapi: int | None
    statystyki: str
    priorytet: int

    @property
    def fd_glowny(self) -> bool:
        return bool(self.fd) and not self.fd.startswith("new/")


@dataclass
class Konfig:
    ligi: list[Liga] = field(default_factory=list)

    def po_turnieju_superbet(self) -> dict[int, Liga]:
        return {t: l for l in self.ligi for t in l.superbet}

    def po_apif(self) -> dict[int, Liga]:
        return {l.apif: l for l in self.ligi if l.apif}

    def po_kluczu(self) -> dict[str, Liga]:
        return {l.klucz: l for l in self.ligi}


def wczytaj(path: str | Path = "config/ligi.toml") -> Konfig:
    dane = tomllib.loads(Path(path).read_text(encoding="utf-8"))
    ligi: list[Liga] = []
    bledy: list[str] = []
    widziane: set[str] = set()
    turnieje: dict[int, str] = {}
    for i, d in enumerate(dane.get("liga", []), 1):
        k = str(d.get("klucz", ""))
        kto = f"liga #{i} ({k or d.get('nazwa', '?')})"
        if not re.fullmatch(r"[a-z0-9-]+", k):
            bledy.append(f"{kto}: klucz musi mieć małe litery, cyfry i myślniki")
        if k in widziane:
            bledy.append(f"{kto}: klucz powtórzony")
        widziane.add(k)
        sb = d.get("superbet") or []
        if not sb or not all(isinstance(x, int) for x in sb):
            bledy.append(f"{kto}: superbet to lista liczb (id turniejów)")
        for t in sb:
            if t in turnieje:
                bledy.append(f"{kto}: turniej Superbetu {t} jest już w lidze {turnieje[t]}")
            turnieje[t] = k
        fd = d.get("fd")
        if fd is not None:
            kod = fd[4:] if fd.startswith("new/") else fd
            if kod not in (FD_NOWE if fd.startswith("new/") else FD_GLOWNE):
                bledy.append(f"{kto}: nieznany kod football-data {fd!r}")
        st = d.get("statystyki")
        if st not in STATYSTYKI:
            bledy.append(f"{kto}: statystyki muszą być jednym z {sorted(STATYSTYKI)}")
        if st == "football-data" and not (fd and not fd.startswith("new/")):
            bledy.append(f"{kto}: statystyki z football-data wymagają głównego pliku (np. E0)")
        if st == "api-football" and not d.get("apif"):
            bledy.append(f"{kto}: statystyki z API-Football wymagają pola apif")
        pr = d.get("priorytet")
        if pr not in (1, 2, 3):
            bledy.append(f"{kto}: priorytet 1, 2 albo 3")
        ligi.append(Liga(k, str(d.get("nazwa", k)), tuple(sb), fd, d.get("apif"), d.get("oddspapi"), st, pr or 3))
    if bledy:
        raise ValueError("config/ligi.toml:\n- " + "\n- ".join(bledy))
    return Konfig(ligi)
