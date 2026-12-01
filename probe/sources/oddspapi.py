"""OddsPapi v4: https://oddspapi.io/en/docs (oficjalna dokumentacja).

Host api.oddspapi.io, klucz jako parametr apiKey w adresie. Potwierdzone w opisach dokumentacji:
/v4/fixtures (sportId, from, to, hasOdds; zakres < 10 dni przy samym sportId),
/v4/odds?fixtureId= (kursy w bookmakerOdds, kluczem jest slug buka, np. "pinnacle").
/v4/bookmakers: NIEZWERYFIKOWANE (strona dokumentacji niedostępna z sesji budującej).
sportId 10 = piłka nożna (z dokumentacji). Rynki mają numeryczne id, więc rożne i kartki
rozpoznajemy po nazwach tylko wtedy, gdy odpowiedź je zawiera.
"""
from __future__ import annotations

from datetime import timedelta
from typing import Mapping

import httpx

from probe.core import (
    CARD_WORDS, CORNER_WORDS, NO_MATCH, OK, CheckResult, add_note, chain_broken_note, fetch, has_any,
    now_warsaw, skip_rest, skipped, yes_no,
)

NAME = "oddspapi"
BASE = "https://api.oddspapi.io/v4"
ENV_KEY = "ODDSPAPI_KEY"
SOCCER = "10"
STEPS = ["bukmacherzy", "mecze", "kursy-meczu"]


def _as_list(data) -> list:
    if isinstance(data, list):
        return data
    if isinstance(data, dict):
        for k in ("data", "fixtures", "bookmakers", "response"):
            if isinstance(data.get(k), list):
                return data[k]
    return []


def _named(raw: str) -> str:
    corners, cards = has_any(raw, ("corner",)), has_any(raw, ("card", "booking"))
    if corners or cards:
        return f"rożne {yes_no(corners)}, kartki {yes_no(cards)} (po nazwie)"
    return "nieustalone: rynki mają tylko numeryczne id, nazwy daje /v4/markets (Etap 2)"


def run(client: httpx.Client, env: Mapping[str, str]) -> list[CheckResult]:
    key = env.get(ENV_KEY, "").strip()
    if not key:
        return [skipped(NAME, "klucz", f"POMINIĘTE (brak klucza): zmienna {ENV_KEY} nie jest ustawiona")]
    secrets = [key]

    def get(step: str, path: str, params: dict[str, str] | None = None):
        return fetch(client, NAME, step, f"{BASE}{path}", params={**(params or {}), "apiKey": key}, secrets=secrets)

    books_res, books = get(STEPS[0], "/bookmakers")
    results = [books_res]
    if books_res.verdict != OK:
        return results + skip_rest(NAME, STEPS[1:], chain_broken_note(books_res))
    blist = _as_list(books)
    slugs = " ".join(str(b.get("slug", b) if isinstance(b, dict) else b) for b in blist).lower()
    add_note(books_res, f"bukmacherzy: {len(blist)}, Pinnacle: {yes_no('pinnacle' in slugs)}, "
             f"Superbet: {yes_no('superbet' in slugs)}")

    today = now_warsaw().date()
    fix_res, fixtures = get(STEPS[1], "/fixtures", {
        "sportId": SOCCER, "from": today.isoformat(), "to": (today + timedelta(days=2)).isoformat(), "hasOdds": "true",
    })
    results.append(fix_res)
    if fix_res.verdict != OK:
        return results + skip_rest(NAME, STEPS[2:], chain_broken_note(fix_res))
    flist = [f for f in _as_list(fixtures) if isinstance(f, dict)]
    with_odds = [f for f in flist if f.get("hasOdds", True) and f.get("fixtureId")]
    add_note(fix_res, f"mecze piłkarskie dziś–pojutrze: {len(flist)}, z kursami: {len(with_odds)}")
    if not with_odds:
        return results + skip_rest(NAME, STEPS[2:], NO_MATCH)
    # Mecz, który Pinnacle też wycenia (externalProviders.pinnacleId), bo to wzorzec uczciwej ceny.
    with_pinnacle = [f for f in with_odds if (f.get("externalProviders") or {}).get("pinnacleId")]
    add_note(fix_res, f"z id Pinnacle: {len(with_pinnacle)}")
    fixture = (with_pinnacle or with_odds)[0]

    odds_res, odds = get(STEPS[2], "/odds", {"fixtureId": str(fixture["fixtureId"])})
    results.append(odds_res)
    if odds_res.verdict == OK and isinstance(odds, dict):
        by_book = odds.get("bookmakerOdds") or {}
        pin = by_book.get("pinnacle") or {}
        pin_markets = pin.get("markets") or {} if isinstance(pin, dict) else {}
        all_markets = {m for b in by_book.values() if isinstance(b, dict) for m in (b.get("markets") or {})}
        raw = str(odds)[:500_000]
        names = (f"{fixture.get('participant1Name', '?')}–{fixture.get('participant2Name', '?')}")
        add_note(odds_res, f"mecz {names}: bukmacherzy z kursami: {len(by_book)}, rynki łącznie: {len(all_markets)}; "
                 f"Pinnacle: {yes_no(bool(by_book.get('pinnacle')))} ({len(pin_markets)} rynków); "
                 f"Superbet: {yes_no(any('superbet' in s for s in by_book))}; "
                 f"rożne/kartki: {_named(raw)}")
    return results
