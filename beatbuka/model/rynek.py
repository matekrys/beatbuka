"""Kontrola rynkiem: migawka Pinnacle (OddsPapi) -> szanse bez marży -> parametry rozkładów meczu.

Kursy Pinnacle grupujemy w rynki (typ, okres, linia), zdejmujemy marżę proporcjonalnie i tłumaczymy każdy
wynik na `Zdarzenie` z tych samych reguł co Superbet. Potem szukamy parametrów rozkładu (np. λ goli
gospodarza i gościa), które najlepiej odtwarzają te szanse, i łączymy je z parametrami modelu w skali
logarytmu. Rynek koryguje więc wszystkie linie i rynki danej statystyki, także te, których Pinnacle nie ma.
"""
from __future__ import annotations

import math
from dataclasses import replace
from typing import Iterable, Mapping

import numpy as np
from scipy.optimize import minimize

from beatbuka.model.rozklady import Macierze, Rozklad, macierze, pewnosc_i_zwrot, szanse
from beatbuka.rozliczenie import Zdarzenie

WAGA_RYNKU = {"gole": 0.8, "rozne": 0.7, "kartki": 0.7}
PROG_ROZBIEZNOSCI = 0.10

# typ Pinnacle -> (statystyka, podmiot, rodzaj)
_TYPY = {
    "1x2": ("gole", "suma", "1x2"), "doublechance": ("gole", "suma", "podwojna"),
    "drawnobet": ("gole", "suma", "dnb"), "bothteamsscore": ("gole", "suma", "btts"),
    "totals": ("gole", "suma", "ou"), "teamtotals-team1": ("gole", "g", "ou"), "teamtotals-team2": ("gole", "a", "ou"),
    "spreads": ("gole", "suma", "handicap_azj"), "oddeven": ("gole", "suma", "parzyste"),
    "oddeven-team1": ("gole", "g", "parzyste"), "oddeven-team2": ("gole", "a", "parzyste"),
    "correctscore": ("gole", "suma", "dokladny"), "toscore-team1": ("gole", "g", "strzeli"),
    "toscore-team2": ("gole", "a", "strzeli"), "exactscore": ("gole", "suma", "multi"),
    "exactscore-team1": ("gole", "g", "multi"), "exactscore-team2": ("gole", "a", "multi"),
    "totals-corners": ("rozne", "suma", "ou"), "teamtotals-corners-team1": ("rozne", "g", "ou"),
    "teamtotals-corners-team2": ("rozne", "a", "ou"), "spreads-corners": ("rozne", "suma", "handicap_azj"),
    "totals-bookings": ("kartki", "suma", "ou"), "teamtotals-bookings-team1": ("kartki", "g", "ou"),
    "teamtotals-bookings-team2": ("kartki", "a", "ou"), "spreads-bookings": ("kartki", "suma", "handicap_azj"),
    "1x2-bookings": ("kartki", "suma", "1x2"),
}
# rynki, z których szukamy parametrów (szerokie i płynne)
DO_DOPASOWANIA = {"1x2", "ou", "handicap_azj", "btts"}


def _linia(x) -> float | None:
    return None if x is None else round(float(x), 2)


def zdarzenie(kurs: Mapping) -> Zdarzenie | None:
    """Wynik z migawki Pinnacle jako Zdarzenie (te same kody co Superbet); None = rynek nieużywany."""
    t = _TYPY.get(kurs.get("typ"))
    if t is None:
        return None
    stat, podmiot, rodzaj = t
    zakres = "1p" if kurs.get("okres") == "1p" else "mecz"
    w = str(kurs.get("wynik"))
    lin = _linia(kurs.get("linia"))
    if rodzaj == "1x2" and w in ("1", "X", "2"):
        return Zdarzenie(stat, zakres, podmiot, "1x2", w)
    if rodzaj == "podwojna":
        return Zdarzenie(stat, zakres, podmiot, "podwojna", {"2X": "X2"}.get(w, w))
    if rodzaj == "dnb" and w in ("1", "2"):
        return Zdarzenie(stat, zakres, podmiot, "dnb", w)
    if rodzaj == "btts" and w in ("Yes", "No"):
        return Zdarzenie(stat, zakres, podmiot, "btts", "tak" if w == "Yes" else "nie")
    if rodzaj == "ou" and w in ("Over", "Under"):
        return Zdarzenie(stat, zakres, podmiot, "ou", "pow" if w == "Over" else "pon", lin)
    if rodzaj == "strzeli" and w in ("Yes", "No"):
        return Zdarzenie(stat, zakres, podmiot, "ou", "pow" if w == "Yes" else "pon", 0.5)
    if rodzaj == "handicap_azj" and w in ("1", "2") and lin is not None:
        # linia Pinnacle to handicap gospodarza; nasza linia to handicap drużyny, na którą stawiamy
        return Zdarzenie(stat, zakres, podmiot, "handicap_azj", w, lin if w == "1" else _linia(-lin) + 0.0)
    if rodzaj == "parzyste" and w in ("Odd", "Even"):
        return Zdarzenie(stat, zakres, podmiot, "parzyste", "parz" if w == "Even" else "nieparz")
    if rodzaj == "dokladny" and ":" in w:
        return Zdarzenie(stat, zakres, podmiot, "dokladny", w)
    if rodzaj == "multi":
        if w.endswith("+") and w[:-1].isdigit():
            return Zdarzenie(stat, zakres, podmiot, "multi", w)
        if w.isdigit():
            return Zdarzenie(stat, zakres, podmiot, "multi", f"{w}-{w}")
    return None


def bez_marzy(kursy: Iterable[Mapping]) -> dict[Zdarzenie, float]:
    """Szanse rynkowe: w każdym rynku (typ, okres, linia) 1/kurs dzielone przez sumę."""
    rynki: dict[tuple, list[tuple[Zdarzenie, float]]] = {}
    for k in kursy:
        z = zdarzenie(k)
        try:
            kurs = float(k.get("kurs"))
        except (TypeError, ValueError):
            continue
        if z is None or kurs <= 1.0:
            continue
        klucz = (k.get("typ"), k.get("okres"), _linia(k.get("linia")))
        rynki.setdefault(klucz, []).append((z, kurs))
    out: dict[Zdarzenie, float] = {}
    for klucz, lista in rynki.items():
        if len(lista) < 2:
            continue
        s = sum(1 / k for _, k in lista)
        # podwójna szansa: 1X, 12 i X2 pokrywają każdy wynik dwa razy, więc ich szanse sumują się do 2, nie do 1
        suma = 2.0 if all(z.typ == "podwojna" for z, _ in lista) and len(lista) == 3 else 1.0
        for z, k in lista:
            out[z] = suma * (1 / k) / s
    return out


def _p(z: Zdarzenie, m: Macierze) -> float:
    return pewnosc_i_zwrot(szanse(z, m))[0]


def dopasuj_parametry(stat: str, model: Rozklad, rynek: Mapping[Zdarzenie, float]) -> tuple[Rozklad, int] | None:
    """Parametry (g, a) statystyki, które najlepiej odtwarzają szanse rynku (cały mecz), potem udział 1. połowy.

    Zwraca (rozkład rynkowy, liczba użytych szans) albo None, gdy rynek nie ma tej statystyki.
    """
    cele = [(z, p) for z, p in rynek.items() if z.statystyka == stat and z.zakres == "mecz" and z.typ in DO_DOPASOWANIA]
    if len(cele) < 2:
        return None

    def strata(x: np.ndarray) -> float:
        r = replace(model, g=math.exp(x[0]), a=math.exp(x[1]))
        m = macierze(stat, r, polowy=False)
        return sum((_p(z, m) - p) ** 2 for z, p in cele)

    x0 = np.log([max(model.g, 0.05), max(model.a, 0.05)])
    wynik = minimize(strata, x0, method="Nelder-Mead", options={"xatol": 1e-3, "fatol": 1e-7, "maxiter": 200})
    r = replace(model, g=float(math.exp(wynik.x[0])), a=float(math.exp(wynik.x[1])))
    cele1 = [(z, p) for z, p in rynek.items() if z.statystyka == stat and z.zakres == "1p" and z.typ in DO_DOPASOWANIA]
    if len(cele1) >= 2:
        def strata1(p1: float) -> float:
            m = macierze(stat, replace(r, p1=float(p1)), polowy=False)
            return sum((_p(z, m) - p) ** 2 for z, p in cele1)

        siatka = np.linspace(0.30, 0.60, 31)
        p1 = float(siatka[int(np.argmin([strata1(x) for x in siatka]))])
        r = replace(r, p1=p1)
    return r, len(cele) + len(cele1)


def polacz(model: Rozklad, rynkowy: Rozklad | None, waga: float) -> Rozklad:
    """Średnia ważona w skali logarytmu: log μ = w·log μ_rynek + (1−w)·log μ_model (też dla udziału połowy)."""
    if rynkowy is None or waga <= 0:
        return model

    def lw(x: float, y: float) -> float:
        return math.exp(waga * math.log(max(y, 1e-9)) + (1 - waga) * math.log(max(x, 1e-9)))

    return replace(model, g=lw(model.g, rynkowy.g), a=lw(model.a, rynkowy.a),
                   p1=waga * rynkowy.p1 + (1 - waga) * model.p1)


def glowne_zdarzenia(stat: str) -> list[Zdarzenie]:
    """Zdarzenia do porównania modelu z rynkiem (flaga rozbieżności)."""
    if stat == "gole":
        return [Zdarzenie("gole", "mecz", "suma", "1x2", w) for w in "1X2"] + \
            [Zdarzenie("gole", "mecz", "suma", "ou", "pow", 2.5)]
    linia = {"rozne": 9.5, "kartki": 4.5}.get(stat, 0.5)
    return [Zdarzenie(stat, "mecz", "suma", "ou", "pow", linia), Zdarzenie(stat, "mecz", "suma", "1x2", "1")]


def rozbieznosc(stat: str, model: Rozklad, rynkowy: Rozklad) -> float:
    mm, mr = macierze(stat, model, polowy=False), macierze(stat, rynkowy, polowy=False)
    return max(abs(_p(z, mm) - _p(z, mr)) for z in glowne_zdarzenia(stat))
