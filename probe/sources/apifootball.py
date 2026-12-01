"""API-Football (api-sports.io), oficjalna dokumentacja v3: https://www.api-football.com/documentation-v3

Host v3.football.api-sports.io, klucz w nagłówku x-apisports-key. /status nie zużywa limitu.
Uwaga: API odpowiada 200 także przy błędach (limit, plan), a błąd jest w polu "errors".
Mecze bierzemy z wczoraj, a nie z dziś: o świcie dzisiejsze mecze nie mają jeszcze statystyk,
a kursy API-Football trzyma jeszcze 7 dni po meczu.
"""
from __future__ import annotations

import re
from datetime import timedelta
from typing import Mapping

import httpx

from probe.core import (
    BLAD, CARD_WORDS, CORNER_WORDS, NO_MATCH, OK, ZABLOKOWANE, CheckResult, add_note, chain_broken_note,
    fetch, has_any, mask, now_warsaw, skip_rest, skipped, yes_no,
)

NAME = "apifootball"
BASE = "https://v3.football.api-sports.io"
ENV_KEY = "APIFOOTBALL_KEY"
STEPS = ["status", "mecze-wczoraj", "statystyki-meczu", "kursy-meczu"]
FINISHED = {"FT", "AET", "PEN"}
LIMIT_WORDS = ("limit", "requests", "rate", "too many")


def _check_errors(res: CheckResult, data) -> None:
    """Pole errors w treści 200 OK: limit -> ZABLOKOWANE, inne (np. plan) -> BŁĄD."""
    if res.verdict != OK or not isinstance(data, dict):
        return
    errors = data.get("errors")
    if not errors:
        return
    text = str(errors)
    if has_any(text, LIMIT_WORDS):
        res.verdict, res.note = ZABLOKOWANE, f"limit: {text}"
    else:
        res.verdict, res.note = BLAD, f"API zwróciło błąd: {text}"


def run(client: httpx.Client, env: Mapping[str, str]) -> list[CheckResult]:
    key = env.get(ENV_KEY, "").strip()
    if not key:
        return [skipped(NAME, "klucz", f"POMINIĘTE (brak klucza): zmienna {ENV_KEY} nie jest ustawiona")]
    headers = {"x-apisports-key": key}
    secrets = [key]

    def get(step: str, path: str, params: dict[str, str] | None = None):
        res, data = fetch(client, NAME, step, f"{BASE}{path}", headers=headers, params=params, secrets=secrets)
        _check_errors(res, data)
        return res, (data if res.verdict == OK else None)

    status, data = get(STEPS[0], "/status")
    results = [status]
    # /status zwraca imię, nazwisko i e-mail właściciela konta: nie mogą trafić do publicznego raportu.
    account = ((data or {}).get("response") or {}).get("account") if isinstance(data, dict) else None
    if isinstance(account, dict) or "account" in status.sample:
        personal = [str(v) for v in (account or {}).values() if v]
        personal += [w for v in personal for w in str(v).split() if len(w) > 2]
        status.sample = mask(status.sample, personal)
        status.sample = re.sub(r'"account"\s*:\s*\{[^{}]*\}', '"account":"***"', status.sample)
    if status.verdict != OK:
        return results + skip_rest(NAME, STEPS[1:], chain_broken_note(status))
    resp = data.get("response") or {}
    req = resp.get("requests", {}) if isinstance(resp, dict) else {}
    sub = resp.get("subscription", {}) if isinstance(resp, dict) else {}
    add_note(status, f"zużycie dziś przed testem: {req.get('current', '?')}/{req.get('limit_day', '?')}"
             + (f"; plan: {sub.get('plan')}" if sub.get("plan") else ""))

    day = (now_warsaw() - timedelta(days=1)).strftime("%Y-%m-%d")
    fixtures_res, fixtures = get(STEPS[1], "/fixtures", {"date": day, "timezone": "Europe/Warsaw"})
    results.append(fixtures_res)
    if fixtures_res.verdict != OK:
        return results + skip_rest(NAME, STEPS[2:], chain_broken_note(fixtures_res))
    items = fixtures.get("response") or []
    done = [f for f in items if (f.get("fixture", {}).get("status", {}).get("short") in FINISHED)]
    add_note(fixtures_res, f"mecze {day}: {len(items)}, zakończone: {len(done)}")
    if not done:
        return results + skip_rest(NAME, STEPS[2:], NO_MATCH)
    fixture_id = str(done[0]["fixture"]["id"])

    stats_res, stats = get(STEPS[2], "/fixtures/statistics", {"fixture": fixture_id})
    results.append(stats_res)
    if stats_res.verdict == OK:
        types = " ".join(s.get("type", "") for t in stats.get("response") or [] for s in t.get("statistics") or [])
        add_note(stats_res, f"mecz {fixture_id}: rożne: {yes_no(has_any(types, CORNER_WORDS))}, "
                 f"kartki: {yes_no(has_any(types, CARD_WORDS))}")

    odds_res, odds = get(STEPS[3], "/odds", {"fixture": fixture_id})
    results.append(odds_res)
    if odds_res.verdict == OK:
        books = [b for r in odds.get("response") or [] for b in r.get("bookmakers") or []]
        bets = " ".join(bet.get("name", "") for b in books for bet in b.get("bets") or [])
        pinnacle = any("pinnacle" in str(b.get("name", "")).lower() for b in books)
        add_note(odds_res, f"mecz {fixture_id}: bukmacherzy: {len(books)}, Pinnacle: {yes_no(pinnacle)}, "
                 f"rożne: {yes_no(has_any(bets, CORNER_WORDS))}, kartki: {yes_no(has_any(bets, CARD_WORDS))}")
    return results
