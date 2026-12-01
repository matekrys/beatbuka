"""Symulator meczu dla betbuildera (wzorzec dla symulator/symulator.ts)."""
from __future__ import annotations

STATY_SYM = ("gole", "rozne", "kartki", "strzaly", "celne", "faule")
LOSOWANIA = 20000


def zmienne() -> list[str]:
    return [f"{s}_{c}" for s in STATY_SYM for c in ("suma", "udzial")]


def wspolne_domyslne() -> dict:
    n = len(zmienne())
    return {"wersja": 1, "losowania": LOSOWANIA, "zmienne": zmienne(),
            "korelacje": [[1.0 if i == j else 0.0 for j in range(n)] for i in range(n)]}
