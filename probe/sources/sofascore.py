"""SofaScore: nieoficjalne API strony sofascore.com.

Adresy /sport/football/scheduled-events/{data}, /team/{id}/events/last/{strona}, /event/{id}/statistics
są używane przez wiele projektów open source (np. EasySoccerData na PyPI, scrapery na Apify);
statystyki meczu potwierdzone w opisach w sieci, /events/last/0 jako pierwsza strona: niezweryfikowane.
"""
from __future__ import annotations

from typing import Mapping

import httpx

from probe.core import (
    NO_MATCH, OK, CheckResult, add_note, chain_broken_note, fetch, now_warsaw, skip_rest, yes_no,
)

NAME = "sofascore"
# Ten sam interfejs jest dostępny na dwóch hostach; strona sofascore.com woła www.sofascore.com/api/v1.
# Gdy pierwszy odrzuca (403), próbujemy drugiego, żeby odróżnić blokadę hosta od blokady IP.
BASES = ["https://api.sofascore.com/api/v1", "https://www.sofascore.com/api/v1"]
PATH_SCHEDULE = "/sport/football/scheduled-events/{date}"
PATH_TEAM_LAST = "/team/{team_id}/events/last/0"
PATH_STATS = "/event/{event_id}/statistics"
HEADERS = {"Origin": "https://www.sofascore.com", "Referer": "https://www.sofascore.com/"}
STEPS = ["terminarz", "ostatnie-mecze-druzyny", "statystyki-meczu"]


def run(client: httpx.Client, env: Mapping[str, str]) -> list[CheckResult]:
    date = now_warsaw().strftime("%Y-%m-%d")
    results: list[CheckResult] = []
    for i, base in enumerate(BASES):
        name = STEPS[0] if i == 0 else f"{STEPS[0]} ({base.split('/')[2]})"
        first, data = fetch(client, NAME, name, base + PATH_SCHEDULE.format(date=date), headers=HEADERS)
        results.append(first)
        if first.verdict == OK:
            break
    if first.verdict != OK:
        return results + skip_rest(NAME, STEPS[1:], chain_broken_note(first))
    events = (data or {}).get("events") or []
    add_note(first, f"mecze {date}: {len(events)}; host: {base.split('/')[2]}")
    team_id = next((e.get("homeTeam", {}).get("id") for e in events if e.get("homeTeam", {}).get("id")), None)
    if team_id is None:
        return results + skip_rest(NAME, STEPS[1:], NO_MATCH)

    second, last = fetch(client, NAME, STEPS[1], base + PATH_TEAM_LAST.format(team_id=team_id), headers=HEADERS)
    results.append(second)
    if second.verdict != OK:
        return results + skip_rest(NAME, STEPS[2:], chain_broken_note(second))
    past = (last or {}).get("events") or []
    finished = [e for e in past if (e.get("status") or {}).get("type") == "finished" and e.get("id")]
    add_note(second, f"drużyna {team_id}: mecze na stronie: {len(past)}, zakończone: {len(finished)}")
    if not finished:
        return results + skip_rest(NAME, STEPS[2:], NO_MATCH)

    event_id = finished[-1]["id"]  # lista jest od najstarszego, ostatni = najświeższy
    third, stats = fetch(client, NAME, STEPS[2], base + PATH_STATS.format(event_id=event_id), headers=HEADERS)
    results.append(third)
    if third.verdict == OK:
        keys = [
            f"{item.get('key', '')} {item.get('name', '')}".lower()
            for period in (stats or {}).get("statistics", [])
            for group in period.get("groups", [])
            for item in group.get("statisticsItems", [])
        ]
        joined = " ".join(keys)
        add_note(
            third,
            f"mecz {event_id}: pozycji statystyk: {len(keys)}; rożne: {yes_no('corner' in joined)}, "
            f"kartki: {yes_no('card' in joined)}, strzały: {yes_no('shot' in joined)}, "
            f"faule: {yes_no('foul' in joined)}, spalone: {yes_no('offside' in joined)}",
        )
    return results
