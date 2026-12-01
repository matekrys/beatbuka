"""CLI: python -m beatbuka pobierz | rozpoznanie"""
from __future__ import annotations

import argparse
import sys


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(prog="beatbuka", description="BeatBuka: pobieranie danych")
    sub = p.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("rozpoznanie", help="jednorazowe rozpoznanie źródeł")
    r.add_argument("--out", default="data/rozpoznanie")
    r.add_argument("--runda", type=int, default=1)
    a = p.parse_args(argv)
    if a.cmd == "rozpoznanie":
        from beatbuka import rozpoznanie
        return rozpoznanie.runda2(a.out) if a.runda == 2 else rozpoznanie.main(a.out)
    return 2


if __name__ == "__main__":
    sys.exit(main())
