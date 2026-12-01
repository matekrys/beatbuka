"""Reguły rozliczenia zdarzeń na podstawie statystyk meczu (czas regulaminowy z doliczonym).

Wynik: W (wygrana), P (przegrana), Z (zwrot), PW (połowa wygrana, połowa zwrot),
PP (połowa przegrana, połowa zwrot), RECZNIE (brak potrzebnej statystyki: nie zgadujemy).
Statystyki meczu to słownik z kolumnami magazynu historii (beatbuka.magazyn.KOLUMNY).
"""
from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Mapping

W, P, Z, PW, PP, RECZNIE = "W", "P", "Z", "PW", "PP", "RECZNIE"

# statystyka -> (kolumna gospodarza, kolumna gościa) w magazynie historii
KOLUMNY_STAT = {
    "gole": ("gole_g", "gole_a"),
    "rozne": ("rozne_g", "rozne_a"),
    "strzaly": ("strzaly_g", "strzaly_a"),
    "celne": ("celne_g", "celne_a"),
    "faule": ("faule_g", "faule_a"),
    "spalone": ("spalone_g", "spalone_a"),
    "zolte": ("zolte_g", "zolte_a"),
    "czerwone": ("czerwone_g", "czerwone_a"),
    "obrony": ("obrony_g", "obrony_a"),
    "kartki_sb": ("kartki_sb_g", "kartki_sb_a"),
}
TYPY = {"kazda_pow", "1x2", "podwojna", "ou", "handicap_azj", "handicap_eur", "btts", "dokladny", "parzyste", "dnb",
        "polowa_mecz", "multi", "czyste_konto", "wygra_do_zera", "ktora_polowa"}


@dataclass(frozen=True)
class Zdarzenie:
    statystyka: str          # gole, rozne, kartki, strzaly, celne, faule, spalone, zolte, czerwone, obrony
    zakres: str              # mecz, 1p, 2p
    podmiot: str             # suma, g (gospodarz), a (gość)
    typ: str                 # jeden z TYPY
    wybor: str               # np. 1, X, 2, 1X, pow, pon, tak, nie, 2:1, parz, nieparz, 1/X, 2-3
    linia: float | None = None


def _num(v) -> float | None:
    if v is None or v == "":
        return None
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return None if math.isnan(f) else f


def para(stat: Mapping, statystyka: str, zakres: str) -> tuple[float, float] | None:
    """(gospodarz, gość) dla statystyki w zakresie mecz/1p/2p. None gdy brak danych."""
    if statystyka == "kartki":
        return _kartki_superbet(stat, zakres)
    if statystyka not in KOLUMNY_STAT:
        return None
    kg, ka = KOLUMNY_STAT[statystyka]
    if zakres == "mecz":
        g, a = _num(stat.get(kg)), _num(stat.get(ka))
    elif zakres == "1p":
        g, a = _num(stat.get(f"{kg}_1p")), _num(stat.get(f"{ka}_1p"))
    elif zakres == "2p":
        m, p1 = para(stat, statystyka, "mecz"), para(stat, statystyka, "1p")
        if m is None or p1 is None:
            return None
        return (m[0] - p1[0], m[1] - p1[1])
    else:
        return None
    return None if g is None or a is None else (g, a)


def _kartki_superbet(stat: Mapping, zakres: str) -> tuple[float, float] | None:
    """Kartki wg Superbetu: żółta = 1, czerwona = 2, czerwona po dwóch żółtych = 3 łącznie.

    Dokładnie liczymy tylko z kolumn kartki_sb_* (wyliczonych ze zdarzeń meczu). Bez nich wynik jest
    pewny wyłącznie wtedy, gdy nie było czerwonej kartki (wtedy kartki = żółte). Inaczej None -> RECZNIE,
    bo źródła różnie liczą żółtą poprzedzającą czerwoną.
    """
    dokladne = para(stat, "kartki_sb", zakres)
    if dokladne is not None:
        return dokladne
    z, c = para(stat, "zolte", zakres), para(stat, "czerwone", zakres)
    if z is None or c is None or c != (0.0, 0.0):
        return None
    return z


def _wartosc(pr: tuple[float, float], podmiot: str) -> float:
    return {"suma": pr[0] + pr[1], "g": pr[0], "a": pr[1]}[podmiot]


def _linia_azjatycka(roznica: float) -> str:
    """roznica = wynik po handicapie (dla over: wartość − linia). Linie ćwiartkowe dzielimy na dwie połówki."""
    if abs(roznica) < 1e-9:
        return Z
    return W if roznica > 0 else P


def _z_cwiartkami(f, linia: float) -> str:
    """f(linia) -> W/P/Z dla linii całkowitych i połówkowych; ćwiartki (x.25/x.75) to średnia dwóch linii."""
    frac = round(abs(linia) % 0.5, 2)
    if frac in (0.25,):
        a, b = f(linia - 0.25), f(linia + 0.25)
        wyniki = {a, b}
        if wyniki == {W}:
            return W
        if wyniki == {P}:
            return P
        if wyniki == {W, Z}:
            return PW
        if wyniki == {P, Z}:
            return PP
        return Z
    return f(linia)


def rozlicz(z: Zdarzenie, stat: Mapping) -> str:
    if z.typ == "ktora_polowa":
        p1, m = para(stat, z.statystyka, "1p"), para(stat, z.statystyka, "mecz")
        if p1 is None or m is None:
            return RECZNIE
        s1 = _wartosc(p1, z.podmiot)
        s2 = _wartosc(m, z.podmiot) - s1
        wynik = "1p" if s1 > s2 else "2p" if s2 > s1 else "X"
        return W if z.wybor == wynik else P
    if z.typ == "polowa_mecz":
        p1, m = para(stat, z.statystyka, "1p"), para(stat, z.statystyka, "mecz")
        if p1 is None or m is None:
            return RECZNIE
        return W if z.wybor == f"{_1x2(p1)}/{_1x2(m)}" else P

    pr = para(stat, z.statystyka, z.zakres)
    if pr is None:
        return RECZNIE
    g, a = pr
    if z.typ == "1x2":
        return W if z.wybor == _1x2(pr) else P
    if z.typ == "podwojna":
        return W if _1x2(pr) in z.wybor else P
    if z.typ == "dnb":
        w = _1x2(pr)
        return Z if w == "X" else (W if w == z.wybor else P)
    if z.typ == "ou":
        v = _wartosc(pr, z.podmiot)
        if z.linia is None:
            return RECZNIE

        def f(l: float) -> str:
            r = _linia_azjatycka(v - l)
            return r if z.wybor == "pow" else {W: P, P: W, Z: Z}[r]

        return _z_cwiartkami(f, z.linia)
    if z.typ == "handicap_azj":
        if z.linia is None:
            return RECZNIE

        def f(l: float) -> str:
            # linia to handicap drużyny, na którą stawiamy
            return _linia_azjatycka(g + l - a) if z.wybor == "1" else _linia_azjatycka(a + l - g)

        return _z_cwiartkami(f, z.linia)
    if z.typ == "handicap_eur":
        if z.linia is None:
            return RECZNIE
        # linia to handicap gospodarza, np. -1 dla (0:1)
        return W if z.wybor == _1x2((g + z.linia, a)) else P
    if z.typ == "kazda_pow":
        if z.linia is None:
            return RECZNIE
        obie = g > z.linia and a > z.linia
        return W if (z.wybor == "tak") == obie else P
    if z.typ == "btts":
        oba = g > 0 and a > 0
        return W if (z.wybor == "tak") == oba else P
    if z.typ == "dokladny":
        return W if z.wybor == f"{int(g)}:{int(a)}" else P
    if z.typ == "parzyste":
        v = int(_wartosc(pr, z.podmiot))
        return W if (z.wybor == "parz") == (v % 2 == 0) else P
    if z.typ == "multi":
        v = _wartosc(pr, z.podmiot)
        if z.wybor.endswith("+"):
            lo_f, hi_f = float(z.wybor[:-1]), math.inf
        else:
            lo, _, hi = z.wybor.partition("-")
            lo_f = float(lo)
            hi_f = float(hi) if hi else lo_f
        return W if lo_f <= v <= hi_f else P
    if z.typ == "czyste_konto":
        stracone = a if z.podmiot == "g" else g
        return W if (z.wybor == "tak") == (stracone == 0) else P
    if z.typ == "wygra_do_zera":
        moje, stracone = (g, a) if z.podmiot == "g" else (a, g)
        return W if (z.wybor == "tak") == (moje > stracone and stracone == 0) else P
    return RECZNIE


def _1x2(pr: tuple[float, float]) -> str:
    return "1" if pr[0] > pr[1] else "2" if pr[1] > pr[0] else "X"


def kurs_po_rozliczeniu(wynik: str, kurs: float) -> float:
    """Efektywny kurs zdarzenia w kuponie: W=kurs, Z=1, PW=(kurs+1)/2, PP=0,5, P=0."""
    return {W: kurs, Z: 1.0, PW: (kurs + 1) / 2, PP: 0.5, P: 0.0}.get(wynik, math.nan)
