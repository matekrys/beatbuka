"""Raport z przebiegu: Markdown dla człowieka i słownik JSON z tymi samymi danymi.

build_report nie dostaje kluczy w żadnym argumencie: URL-e są maskowane już w core.fetch.
"""
from __future__ import annotations

from dataclasses import asdict

from probe.core import BLAD, OK, POMINIETE, ZABLOKOWANE, CheckResult

SEVERITY = {ZABLOKOWANE: 3, BLAD: 2, OK: 1}
ICON = {OK: "🟢", ZABLOKOWANE: "🔴", BLAD: "🟠", POMINIETE: "⚪"}
DESCRIPTION = {
    "superbet": "oferta, kursy, betbuilder",
    "sofascore": "terminarz, wyniki, statystyki",
    "apifootball": "zapas statystyk i rozliczeń",
    "oddspapi": "kursy innych buków (Pinnacle)",
}


def source_verdict(verdicts: list[str]) -> str:
    counted = [v for v in verdicts if v in SEVERITY]
    if not counted:
        return POMINIETE
    return max(counted, key=SEVERITY.__getitem__)


def _cell(text: object) -> str:
    return str(text if text is not None else "—").replace("|", "\\|").replace("\n", " ")


def build_report(results: list[CheckResult], meta: dict[str, str]) -> tuple[str, dict]:
    order: list[str] = []
    for res in results:
        if res.source not in order:
            order.append(res.source)
    sources = {s: source_verdict([r.verdict for r in results if r.source == s]) for s in order}
    blocked = [s for s in order if sources[s] == ZABLOKOWANE]
    errored = [s for s in order if sources[s] == BLAD]
    if blocked:
        decision, sentence = "fallback", f"Potrzebny plan awaryjny dla: {', '.join(blocked)}."
    elif errored:
        # Odstępstwo od planu: BŁĄD to nie dowód, że źródło działa, więc nie ogłaszamy planu A.
        decision = "errors"
        sentence = f"Brak blokad, ale werdykt niepewny przez błędy w: {', '.join(errored)}."
    else:
        decision, sentence = "plan_a", "Plan A działa: wszystkie źródła odpowiadają z tego miejsca."

    where = meta.get("where", "?")
    started = meta.get("started_at", "?")
    lines = [
        f"# Test źródeł danych — {started[:16].replace('T', ' ')}",
        "",
        f"- **Miejsce przebiegu:** {where}",
        f"- **Start:** {started}",
    ]
    if meta.get("runner_ip_hint"):
        lines.append(f"- **Adres IP maszyny:** {meta['runner_ip_hint']}")
    lines += ["", "## Werdykty źródeł", "", "| Źródło | Do czego | Werdykt |", "| --- | --- | --- |"]
    for s in order:
        lines.append(f"| {s} | {DESCRIPTION.get(s, '')} | {ICON.get(sources[s], '')} {sources[s]} |")
    lines += ["", "## Decyzja", "", sentence, "", "## Kroki", "",
              "| Źródło | Krok | HTTP | Czas ms | Werdykt | Uwagi |", "| --- | --- | --- | --- | --- | --- |"]
    for r in results:
        lines.append(f"| {r.source} | {r.name} | {_cell(r.status)} | {_cell(r.ms)} | "
                     f"{ICON.get(r.verdict, '')} {r.verdict} | {_cell(r.note)} |")
    lines += ["", "## Próbki odpowiedzi", "",
              "Najwyżej 2000 znaków na zapytanie, klucze zamienione na `***`.", ""]
    for r in results:
        if not r.url:
            continue
        lines += [
            "<details>",
            f"<summary>{r.source} · {r.name} · {r.verdict}</summary>",
            "",
            f"`GET {r.url}`",
            "",
            "```",
            r.sample.replace("```", "ˋˋˋ") or "(pusta odpowiedź)",
            "```",
            "",
            "</details>",
            "",
        ]
    data = {
        "meta": dict(meta),
        "sources": sources,
        "blocked_sources": blocked,
        "error_sources": errored,
        "decision": decision,
        "decision_text": sentence,
        "steps": [asdict(r) for r in results],
    }
    return "\n".join(lines).rstrip() + "\n", data
