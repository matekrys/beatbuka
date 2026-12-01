from beatbuka.rozpoznanie import _struct_football, pokrycie_kolumn


def test_pokrycie_kolumn_z_bom_i_pustymi():
    tekst = "﻿Div,Date,HC,AC\nE0,01/08/26,5,\nE0,02/08/26,,3\n,,,\n"
    head, n, fill = pokrycie_kolumn(tekst)
    assert head == ["Div", "Date", "HC", "AC"] and n == 2
    assert fill == {"Div": 1.0, "Date": 1.0, "HC": 0.5, "AC": 0.5}


def test_struct_szuka_turniejow_pilki():
    d = {"data": {"categories": [{"categoryId": 43, "localNames": {"pl-PL": "Włochy"}}],
                  "tournaments": [{"tournamentId": 45, "sportId": 5, "categoryId": 43,
                                   "localNames": {"pl-PL": "Serie A"}}]}}
    t = _struct_football(d)
    assert t["45"]["nazwa"] == "Serie A" and t["45"]["kraj"] == "Włochy"
