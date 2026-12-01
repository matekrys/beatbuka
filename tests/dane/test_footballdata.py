from datetime import date

import httpx

from beatbuka.konfig import Konfig, Liga
from beatbuka.magazyn import Magazyn
from beatbuka.zrodla import footballdata as fd

GLOWNY = ("﻿Div,Date,Time,HomeTeam,AwayTeam,FTHG,FTAG,FTR,HTHG,HTAG,Referee,HS,AS,HST,AST,HF,AF,HC,AC,"
          "HY,AY,HR,AR,AvgCH,AvgCD,AvgCA,AvgC>2.5,AvgC<2.5,AHCh,AvgCAHH,AvgCAHA\n"
          "E0,29/11/2026,15:00,Arsenal,Chelsea,2,1,H,1,1,M Oliver,15,8,6,2,10,12,7,3,2,3,0,1,1.95,3.6,4.1,1.8,2.0,-0.75,1.9,2.0\n"
          "E0,30/11/26,16:30,Man City,Man United,,,,,,,,,,,,,,,,,,,,,,,,,,\n")
NOWY = ("Country,League,Season,Date,Time,Home,Away,HG,AG,Res,PSCH,PSCD,PSCA,AvgCH,AvgCD,AvgCA\n"
        "Poland,Ekstraklasa,2026/2027,30/11/2026,18:00,Korona Kielce,Cracovia,0,1,A,,,,2.2,3.4,3.2\n"
        "Poland,Ekstraklasa,2012/2013,01/09/2012,18:00,Lech,Legia,1,1,D,,,,2.2,3.4,3.2\n")


def test_parsuj_glowny():
    (w,) = fd.parsuj_csv(GLOWNY, nowy=False)
    assert w["data"] == "2026-11-29" and w["gospodarz"] == "Arsenal"
    assert (w["gole_g"], w["gole_g_1p"], w["rozne_g"], w["czerwone_a"]) == (2, 1, 7, 1)
    assert w["kurs_1"] == 1.95 and w["kurs_ah_linia"] == -0.75 and w["sedzia"] == "M Oliver"
    assert w["fd_FTR"] == "H" and "fd_Div" not in w and "fd_HC" not in w   # reszta kolumn CSV: fd_*


def test_sezony_wstecz():
    assert fd.sezony_wstecz(date(2026, 12, 1)) == ["2627", "2526", "2425", "2324", "2223"]


def test_aktualizuj_przyrostowo(tmp_path, mock_client):
    calls = []

    def h(req):
        calls.append((str(req.url), req.headers.get("if-none-match")))
        if req.headers.get("if-none-match") == '"e1"':
            return httpx.Response(304)
        if "mmz4281/2627/E0" in str(req.url):
            return httpx.Response(200, text=GLOWNY, headers={"ETag": '"e1"'})
        if "new/POL" in str(req.url):
            return httpx.Response(200, text=NOWY, headers={"ETag": '"e1"'})
        if "mmz4281/2526/E0" in str(req.url):
            return httpx.Response(200, text=GLOWNY.replace("2026", "2025").replace("/26,", "/25,"))
        return httpx.Response(404)

    k = Konfig([Liga("anglia-1", "PL", (106,), "E0", 39, 17, "football-data", 1),
                Liga("polska-1", "E", (644,), "new/POL", 106, 202, "api-football", 1)])
    m, stan = Magazyn(tmp_path), {}
    r = fd.aktualizuj(mock_client(h), k, m, stan, date(2026, 12, 1))
    assert r["dodane"] == 3 and not r["bledy"]          # 2627 + 2526 + POL (stary sezon 2012 odcięty)
    assert m.sezony("polska-1") == ["2627"]
    calls.clear()
    r2 = fd.aktualizuj(mock_client(h), k, m, stan, date(2026, 12, 1))
    # drugi raz: zakończone sezony nie są pobierane wcale, bieżący i POL dostają 304
    assert r2["dodane"] == 0 and r2["bez_zmian"] == 2
    assert all("2627" in u or "POL" in u for u, _ in calls)
