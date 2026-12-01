"""Superbet PL: wewnętrzne adresy oferty używane przez stronę superbet.pl (nieoficjalne).

Host i ścieżka /v2/pl-PL/events/{id} (pełne rynki meczu, JSON z odds[] i marketName):
potwierdzone w projekcie open source Abeel87/tenis-ai (PR #177) na GitHubie.
/events/by-date z parametrami startDate/endDate/offerState: NIEZWERYFIKOWANE w sieci
(adres z planu, nie znalazłem publicznego opisu), raport pokaże, czy działa.
Endpoint wyceny betbuildera: nie znaleziono publicznego opisu (szukano: "superbet betbuilder api",
"bet-builder", "calculate", projekty open source), więc krok jest POMINIĘTY z opisem.
"""
from __future__ import annotations

from datetime import timedelta
from typing import Mapping

import httpx

from probe.core import (
    CARD_WORDS, CORNER_WORDS, NO_MATCH, OK, CheckResult, add_note, chain_broken_note, fetch,
    has_any, now_warsaw, skip_rest, skipped, yes_no,
)

NAME = "superbet"
BASE = "https://production-superbet-offer-pl.freetls.fastly.net/v2/pl-PL"
URL_BY_DATE = f"{BASE}/events/by-date"
URL_EVENT = f"{BASE}/events/{{event_id}}"
FOOTBALL_SPORT_ID = 5  # piłka nożna w ofercie Superbetu (niezweryfikowane; brak pola = bierzemy wszystko)
HEADERS = {"Origin": "https://superbet.pl", "Referer": "https://superbet.pl/"}
STEPS = ["oferta-dzis", "rynki-meczu", "betbuilder"]
BUILDER_WORDS = ("builder", "bet_builder", "superbets", "bb_")


def _events(data) -> list[dict]:
    events = data.get("data") if isinstance(data, dict) else data
    return [e for e in events if isinstance(e, dict)] if isinstance(events, list) else []


def run(client: httpx.Client, env: Mapping[str, str]) -> list[CheckResult]:
    now = now_warsaw()
    start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    params = {
        "currentStatus": "active",
        "offerState": "prematch",
        "startDate": start.strftime("%Y-%m-%d %H:%M:%S"),
        "endDate": (start + timedelta(days=2)).strftime("%Y-%m-%d %H:%M:%S"),
    }
    first, data = fetch(client, NAME, STEPS[0], URL_BY_DATE, headers=HEADERS, params=params)
    results = [first]
    if first.verdict != OK:
        return results + skip_rest(NAME, STEPS[1:], chain_broken_note(first))

    events = _events(data)
    football = [e for e in events if e.get("sportId", FOOTBALL_SPORT_ID) == FOOTBALL_SPORT_ID]
    add_note(first, f"mecze dziś+jutro: {len(events)}, piłka: {len(football)}")
    # Mecz z największą liczbą rynków: niszowe ligi (np. U21) nie mają rożnych ani kartek,
    # a nas interesuje pełna oferta, jaką Superbet daje na mocne ligi.
    candidates = [e for e in football if e.get("eventId") is not None]
    match = max(candidates, key=lambda e: e.get("marketCount") or 0, default=None)
    if match is None:
        return results + skip_rest(NAME, STEPS[1:], NO_MATCH)

    second, detail = fetch(client, NAME, STEPS[1], URL_EVENT.format(event_id=match["eventId"]), headers=HEADERS)
    results.append(second)
    builder_hint = "nie sprawdzono"
    if second.verdict == OK:
        evs = _events(detail) or ([detail] if isinstance(detail, dict) else [])
        odds = [o for ev in evs for o in (ev.get("odds") or []) if isinstance(o, dict)]
        markets = {o.get("marketId") or o.get("marketName") for o in odds}
        names = " ".join(str(o.get("marketName", "")) for o in odds)
        tags = {t.strip() for o in odds for t in str(o.get("tags", "")).split(",") if t.strip()}
        builder_tags = sorted(t for t in tags if has_any(t, BUILDER_WORDS))
        combinable = sum(1 for o in odds if "combinable" in str(o.get("tags", "")).lower())
        builder_hint = (f"tagi {', '.join(builder_tags)}" if builder_tags else "brak tagu") + \
            f", kursy z tagiem Combinable: {combinable}/{len(odds)}"
        add_note(
            second,
            f"mecz: {match.get('matchName', match['eventId'])} (id {match['eventId']}); kursy: {len(odds)}, rynki: {len(markets)}; "
            f"rożne: {yes_no(has_any(names, CORNER_WORDS))}, kartki: {yes_no(has_any(names, CARD_WORDS))}; "
            f"ślad betbuildera w JSON meczu: {builder_hint}",
        )
    results.append(
        skipped(
            NAME,
            STEPS[2],
            "POMINIĘTE (nie znaleziono endpointu): brak publicznego opisu adresu wyceny betbuildera Superbetu "
            "(szukano w sieci i w projektach open source); ślad betbuildera w JSON meczu: "
            f"{builder_hint}. Do sprawdzenia ręcznie w narzędziach deweloperskich przeglądarki (F12 → Sieć) "
            "przy dodawaniu zdarzeń do betbuildera.",
        )
    )
    return results
