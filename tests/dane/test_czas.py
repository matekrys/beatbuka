from datetime import datetime, timezone

import pytest

from beatbuka.czas import AUTO, ODSWIEZENIE, PELNY, wybierz_tryb


def utc(*a):
    return datetime(*a, tzinfo=timezone.utc)


def harm(ostatni=None, oferta=None):
    return {"ostatni": ostatni, "ostatnia_oferta": oferta}


@pytest.mark.parametrize("teraz,ostatni,oferta,oczek", [
    (utc(2026, 12, 2, 3, 0), None, None, None),                                              # zima: 4:00 w PL
    (utc(2026, 12, 2, 4, 0), None, None, PELNY),                                             # zima: 5:00 w PL
    (utc(2026, 12, 2, 4, 5), "2026-12-02", "2026-12-02T05:02+01:00", None),                  # już był
    (utc(2027, 7, 2, 3, 0), "2027-07-01", "2027-07-01T16:07+02:00", PELNY),                  # lato: 5:00 w PL
    (utc(2027, 7, 2, 4, 0), "2027-07-02", "2027-07-02T05:02+02:00", None),                   # lato: 6:00, już był
    (utc(2027, 3, 28, 3, 0), "2027-03-27", "2027-03-27T16:07+01:00", PELNY),                 # zmiana czasu: 5:00 CEST
    (utc(2026, 12, 2, 19, 17), "2026-12-01", "2026-12-01T16:07+01:00", PELNY),               # spóźniony, dziś nic
    (utc(2026, 12, 2, 10, 7), "2026-12-02", "2026-12-02T05:07+01:00", ODSWIEZENIE),          # 11:07
    (utc(2026, 12, 2, 10, 32), "2026-12-02", "2026-12-02T11:07+01:00", None),                # zapas po Workerze
    (utc(2026, 12, 2, 15, 7), "2026-12-02", "2026-12-02T11:07+01:00", ODSWIEZENIE),          # 16:07
    (utc(2026, 12, 2, 19, 17), "2026-12-02", "2026-12-02T16:07+01:00", None),                # spóźniony cron 5:00
    (utc(2026, 12, 2, 15, 7), "2026-12-01", "2026-12-01T16:07+01:00", PELNY),                # rano i o 11 padło
    (utc(2026, 12, 2, 10, 7), "2026-12-02", None, ODSWIEZENIE),                              # stan sprzed tej zmiany
])
@pytest.mark.parametrize("zdarzenie,tryb", [("schedule", AUTO), ("schedule", PELNY), ("workflow_dispatch", AUTO)])
def test_wyzwalacze_automatyczne(teraz, ostatni, oferta, oczek, zdarzenie, tryb):
    assert wybierz_tryb(teraz, zdarzenie, tryb, harm(ostatni, oferta))[0] == oczek


@pytest.mark.parametrize("tryb", [PELNY, ODSWIEZENIE])
def test_reczny_tryb_bez_warunkow(tryb):
    h = harm("2026-12-02", "2026-12-02T02:00+01:00")
    assert wybierz_tryb(utc(2026, 12, 2, 1, 0), "workflow_dispatch", tryb, h)[0] == tryb


def test_godziny_takie_same_w_bramce():
    import tomllib
    from pathlib import Path

    from beatbuka.czas import GODZINY
    w = tomllib.loads(Path("gateway/wrangler.toml").read_text(encoding="utf-8"))
    assert w["vars"]["GODZINY_DANYCH"] == ",".join(map(str, GODZINY))
