"""Czas polski i decyzja, czy przebieg z harmonogramu ma ruszyć.

GitHub Actions zna tylko cron w UTC. 5:00 w Polsce to 4:00 UTC zimą (CET) i 3:00 UTC latem (CEST),
więc workflow ma dwa crony (3:00 i 4:00 UTC), a ta funkcja przepuszcza tylko pierwszy przebieg
o 5:00 lub później czasu polskiego danego dnia. GitHub potrafi opóźnić cron nawet o godzinę:
opóźniony przebieg i tak ruszy, jeśli tego dnia jeszcze żadnego nie było.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

try:
    PL = ZoneInfo("Europe/Warsaw")
except Exception:  # Windows bez pakietu tzdata: czas lokalny komputera autora jest polski
    PL = None
GODZINA = 5


def polski(teraz_utc: datetime) -> datetime:
    return teraz_utc.astimezone(PL) if PL else teraz_utc.astimezone()


def czy_uruchomic(teraz_utc: datetime, zdarzenie: str, ostatni_z_harmonogramu: str | None) -> tuple[bool, str]:
    if zdarzenie != "schedule":
        return True, f"uruchomienie: {zdarzenie}"
    pl = polski(teraz_utc)
    if pl.hour < GODZINA:
        return False, f"w Polsce jest {pl:%H:%M}, przebieg rusza od {GODZINA}:00"
    if ostatni_z_harmonogramu == pl.date().isoformat():
        return False, f"dzisiejszy przebieg z harmonogramu już był ({pl:%Y-%m-%d})"
    return True, f"harmonogram, w Polsce {pl:%H:%M}"


def teraz() -> datetime:
    return datetime.now(timezone.utc).replace(microsecond=0)


def wczoraj_pl(teraz_utc: datetime):
    return (polski(teraz_utc) - timedelta(days=1)).date()
