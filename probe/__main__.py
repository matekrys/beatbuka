"""CLI: python -m probe [--out reports] [--where "Windows autora"]

Zawsze kończy się kodem 0: zablokowane źródło to wynik testu, a nie awaria.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

from probe.core import BLAD, CheckResult, make_client, now_warsaw
from probe.report import build_report
from probe.sources import SOURCES


def parse_args(argv: list[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(prog="python -m probe", description="Test źródeł danych BeatBuka")
    parser.add_argument("--out", default="reports", help="katalog na raporty (domyślnie: reports)")
    default_where = "GitHub Actions" if os.environ.get("GITHUB_ACTIONS") else "komputer lokalny"
    parser.add_argument("--where", default=default_where, help="opis miejsca przebiegu do raportu")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    started = now_warsaw()
    results: list[CheckResult] = []
    with make_client() as client:
        for source in SOURCES:
            print(f"→ {source.NAME}…", flush=True)
            try:
                results.extend(source.run(client, os.environ))
            except Exception as exc:  # błąd w kodzie modułu nie może zatrzymać reszty
                results.append(CheckResult(source.NAME, "moduł", "", None, None, BLAD,
                                           f"wyjątek w module: {type(exc).__name__}: {exc}", ""))
    markdown, data = build_report(results, {"where": args.where, "started_at": started.isoformat(timespec="seconds")})

    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    stem = f"probe-{started:%Y-%m-%d-%H%M}"
    (out / f"{stem}.md").write_text(markdown, encoding="utf-8")
    (out / f"{stem}.json").write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")

    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a", encoding="utf-8") as fh:
            fh.write(markdown)
    for source, verdict in data["sources"].items():
        print(f"  {source:12} {verdict}")
    print(data["decision_text"])
    print(f"Raport: {out / (stem + '.md')}")
    return 0


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")  # polskie znaki w konsoli Windows
    sys.exit(main())
