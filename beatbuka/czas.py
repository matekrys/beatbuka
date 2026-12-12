"""Czas polski i decyzja, jaki przebieg ma teraz ruszyć.

Przebieg automatyczny ma dwa wyzwalacze: cron Workera bramki (punktualny, 5:07, 11:07 i 16:07 w Polsce) i cron
GitHuba jako zapas (zna tylko UTC i potrafi się spóźnić o wiele godzin: 10 i 11.12.2026 ruszył ok. 19–20 zamiast
o 5:00). Wyzwalacz tylko budzi workflow, a o rodzaju przebiegu decyduje stan z repo (data/stan/harmonogram.json):

- dziś (od 5:00) nie było jeszcze pełnego przebiegu z ofertą → pełny,
- pełny już był, ale oferta jest sprzed ostatniej godziny z GODZINY → odświeżenie samej oferty,
- oferta jest świeższa niż ostatnia godzina z GODZINY → nic.

Dlatego dwa wyzwalacze nie zrobią dwóch pełnych przebiegów, a nieudany poranny nadrobi następny wyzwalacz.
Godziny: Superbet wystawia pełną drabinkę linii 24 h przed meczem, a w czołowych ligach i pucharach dopiero 12 h
przed. O 5:00 pełne linie mają więc mecze do ok. 17:00, o 11:00 wszystkie mecze dnia, o 16:00 są świeże kursy
na wieczór. Te same godziny ma bramka: GODZINY_DANYCH w gateway/wrangler.toml.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

try:
    PL = ZoneInfo("Europe/Warsaw")
except Exception:  # Windows bez pakietu tzdata: czas lokalny komputera autora jest polski
    PL = None
GODZINY = (5, 11, 16)
GODZINA = GODZINY[0]
PELNY, ODSWIEZENIE, AUTO = "pelny", "odswiezenie", "auto"
TRYBY = (PELNY, ODSWIEZENIE, AUTO)


def polski(teraz_utc: datetime) -> datetime:
    return teraz_utc.astimezone(PL) if PL else teraz_utc.astimezone()


def wybierz_tryb(teraz_utc: datetime, zdarzenie: str, tryb: str, harm: dict) -> tuple[str | None, str]:
    """(PELNY | ODSWIEZENIE | None = nic do zrobienia, powód).

    harm: `ostatni` = dzień (PL) ostatniego pełnego przebiegu, `ostatnia_oferta` = chwila ostatniego przebiegu,
    który pobrał ofertę. Cron GitHuba to zawsze AUTO; ręcznie wybrany tryb jest wykonywany bez warunków.
    """
    if zdarzenie != "schedule" and tryb != AUTO:
        return tryb, f"uruchomienie: {zdarzenie}, {'odświeżenie oferty' if tryb == ODSWIEZENIE else 'pełny przebieg'}"
    pl = polski(teraz_utc)
    if pl.hour < GODZINA:
        return None, f"w Polsce jest {pl:%H:%M}, przebieg rusza od {GODZINA}:00"
    if harm.get("ostatni") != pl.date().isoformat():
        return PELNY, f"automat, pierwszy pełny przebieg dnia, w Polsce {pl:%H:%M}"
    prog = pl.replace(hour=max(g for g in GODZINY if g <= pl.hour), minute=0, second=0, microsecond=0)
    ost = harm.get("ostatnia_oferta")
    if ost and datetime.fromisoformat(ost) >= prog:
        return None, f"oferta z {polski(datetime.fromisoformat(ost)):%H:%M} jest nowsza niż {prog:%H:%M}"
    return ODSWIEZENIE, f"automat, odświeżenie oferty, w Polsce {pl:%H:%M}"


def teraz() -> datetime:
    return datetime.now(timezone.utc).replace(microsecond=0)


def wczoraj_pl(teraz_utc: datetime):
    return (polski(teraz_utc) - timedelta(days=1)).date()
