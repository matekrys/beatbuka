from datetime import datetime, timezone

import pytest

from beatbuka.czas import czy_uruchomic


def utc(*a):
    return datetime(*a, tzinfo=timezone.utc)


@pytest.mark.parametrize("teraz,zdarzenie,ostatni,oczek", [
    (utc(2026, 12, 2, 3, 0), "schedule", None, False),          # zima: 4:00 w PL
    (utc(2026, 12, 2, 4, 0), "schedule", None, True),           # zima: 5:00 w PL
    (utc(2026, 12, 2, 4, 5), "schedule", "2026-12-02", False),  # już był
    (utc(2027, 7, 2, 3, 0), "schedule", "2027-07-01", True),    # lato: 5:00 w PL
    (utc(2027, 7, 2, 4, 0), "schedule", "2027-07-02", False),   # lato: 6:00, już był
    (utc(2027, 7, 2, 4, 40), "schedule", "2027-07-01", True),   # opóźniony cron, dziś jeszcze nie było
    (utc(2026, 12, 2, 1, 0), "workflow_dispatch", "2026-12-02", True),
    (utc(2027, 3, 28, 3, 0), "schedule", "2027-03-27", True),   # dzień zmiany czasu na letni: 5:00 CEST
])
def test_czy_uruchomic(teraz, zdarzenie, ostatni, oczek):
    assert czy_uruchomic(teraz, zdarzenie, ostatni)[0] is oczek
