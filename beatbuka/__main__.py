"""CLI: python -m beatbuka pobierz | model | bramka | rozpoznanie"""
from __future__ import annotations

import argparse
import sys


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(prog="beatbuka", description="BeatBuka: pobieranie danych")
    sub = p.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("rozpoznanie", help="jednorazowe rozpoznanie źródeł")
    r.add_argument("--out", default="data/rozpoznanie")
    r.add_argument("--runda", type=int, default=1)
    d = sub.add_parser("pobierz", help="przebieg „Pobierz dane”")
    d.add_argument("--zdarzenie", default="workflow_dispatch", help="schedule albo workflow_dispatch")
    d.add_argument("--migawka", default="auto", choices=["auto", "tak", "nie"], help="migawka OddsPapi")
    d.add_argument("--tryb", default="pelny", choices=["pelny", "odswiezenie", "auto"],
                   help="pelny, odswiezenie (sama oferta Superbetu, bez limitów API) albo auto (decyduje beatbuka/czas.py)")
    d.add_argument("--root", default=".")
    m = sub.add_parser("model", help="Etap 3: typy z oferty (po pobraniu danych)")
    m.add_argument("--root", default=".")
    m.add_argument("--backtest", action="store_true", help="backtest na historii i dobór parametrów (ręcznie)")
    m.add_argument("--porownanie", action="store_true", help="porównanie z wariantem pokrycia_v1 (ręcznie)")
    m.add_argument("--wersja-testowa", action="store_true",
                   help="model z ostatniej gałęzi test/* na wejściu bieżącego przebiegu -> data/wyjscie-test")
    m.add_argument("--porownaj-z", metavar="KATALOG", help="porównanie data/wyjscie z katalogiem innej wersji")
    b = sub.add_parser("bramka", help="Etap 5: rozliczanie kuponów, kupony apki, zużycie API (sekret BRAMKA_SEKRET_ACTIONS)")
    b.add_argument("polecenie", choices=["rozlicz", "kupony-apki", "zuzycie", "wszystko"])
    b.add_argument("--zlecenia", default=None, help="tylko te zlecenia kuponów apki (np. 1,2); bez kuponów dziennych")
    b.add_argument("--root", default=".")
    a = p.parse_args(argv)
    if a.cmd == "bramka":
        from beatbuka import bramka
        return bramka.uruchom(a.polecenie, a.root, a.zlecenia)
    if a.cmd == "model":
        if a.wersja_testowa:
            from beatbuka.model import wersja_testowa
            return wersja_testowa.uruchom(a.root)
        if a.porownaj_z:
            from pathlib import Path
            from beatbuka.model import porownanie_wersji
            porownanie_wersji.uruchom(Path(a.root) / "data/wyjscie", Path(a.porownaj_z))
            return 0
        if a.porownanie:
            from beatbuka.model import porownanie
            return porownanie.uruchom(a.root)
        if a.backtest:
            from beatbuka.model import backtest
            return backtest.uruchom(a.root)
        from beatbuka.model import przebieg as przebieg_modelu
        return przebieg_modelu.uruchom(a.root)
    if a.cmd == "pobierz":
        from beatbuka import przebieg
        return przebieg.uruchom(a.root, a.zdarzenie, a.migawka, tryb=a.tryb)
    if a.cmd == "rozpoznanie":
        from beatbuka import rozpoznanie
        return rozpoznanie.runda2(a.out) if a.runda == 2 else rozpoznanie.main(a.out)
    return 2


if __name__ == "__main__":
    sys.exit(main())
