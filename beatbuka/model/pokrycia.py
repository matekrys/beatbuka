"""Pokrycia (surowe trafienia w historii), forma, H2H i średnie za/przeciw dla ekranu Mecz.

Trafienie liczymy tak, jakby zdarzenie było zagrane w tamtym meczu, z perspektywy drużyny: mecz
wyjazdowy gospodarza odwracamy, żeby gospodarz dzisiejszego meczu był po stronie „g”. Rozlicza ta sama
funkcja `rozlicz` co kupony; zwrot i brak statystyki nie wliczają się do mianownika.
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from beatbuka.model.etykiety import DOPELNIACZ, liczba
from beatbuka.model.historia import Historia, z_perspektywy
from beatbuka.rozliczenie import P, PP, PW, RECZNIE, W, Zdarzenie, rozlicz

H2H_DNI = 5 * 365
STATY_FORMY = ("gole", "gole_1p", "rozne", "kartki", "strzaly", "celne", "faule", "spalone", "obrony")


@dataclass
class Konteksty:
    """Wiersze historii z perspektywy obu drużyn dzisiejszego meczu (najnowsze pierwsze)."""

    g: list[tuple[dict, bool]]          # (wiersz z drużyną g po stronie „g”, czy grała u siebie)
    a: list[tuple[dict, bool]]          # (wiersz z drużyną a po stronie „a”, czy grała na wyjeździe)
    h2h: list[dict]                     # wiersze z gospodarzem dzisiejszego meczu po stronie „g”


def konteksty(h: Historia, dg: int | None, da: int | None, przed: np.datetime64, limit: int = 40) -> Konteksty:
    kg, ka, hh = [], [], []
    if dg is not None:
        for i in h.mecze_druzyny(dg, przed)[::-1][:limit]:
            dom = int(h.g[i]) == dg
            kg.append((z_perspektywy(h.wiersze[i], not dom), dom))
    if da is not None:
        for i in h.mecze_druzyny(da, przed)[::-1][:limit]:
            wyj = int(h.a[i]) == da
            ka.append((z_perspektywy(h.wiersze[i], not wyj), wyj))
    if dg is not None and da is not None:
        od = przed - np.timedelta64(H2H_DNI, "D")
        for i in h.mecze_druzyny(dg, przed)[::-1]:
            if h.data[i] < od:
                break
            if da in (int(h.g[i]), int(h.a[i])):
                hh.append(z_perspektywy(h.wiersze[i], int(h.g[i]) != dg))
    return Konteksty(kg, ka, hh)


def _licz(z: Zdarzenie, wiersze, ile: int, filtr=None) -> tuple[int, int]:
    traf = n = 0
    for w in wiersze:
        if filtr is not None and not filtr(w):
            continue
        wiersz = w[0] if isinstance(w, tuple) else w
        r = rozlicz(z, wiersz)
        if r == RECZNIE:
            continue
        if r in (W, PW):
            traf += 1
            n += 1
        elif r in (P, PP):
            n += 1
        if n >= ile:
            break
    return traf, n


def pokrycia(z: Zdarzenie, k: Konteksty) -> list[int] | None:
    out = []
    for lista in (k.g, k.a):
        for ile, filtr in ((5, None), (10, None), (5, lambda w: w[1])):
            out += list(_licz(z, lista, ile, filtr))
    out += list(_licz(z, k.h2h, 5))
    if sum(out[1::2]) == 0:
        return None
    return out


def opis(pk: list[int] | None, z: Zdarzenie, srednia: float | None) -> str:
    if pk is None:
        return "Brak statystyk w historii"
    czesci = []
    if pk[3]:
        czesci.append(f"Gospodarz {pk[2]}/{pk[3]}" + (f" (u siebie {pk[4]}/{pk[5]})" if pk[5] else ""))
    if pk[9]:
        czesci.append(f"Gość {pk[8]}/{pk[9]}" + (f" (na wyjeździe {pk[10]}/{pk[11]})" if pk[11] else ""))
    if pk[13]:
        czesci.append(f"H2H {pk[12]}/{pk[13]}")
    if srednia is not None and z.typ in ("ou", "multi", "parzyste", "kazda_pow", "handicap_azj") \
            and z.statystyka in DOPELNIACZ:
        czesci.append(f"średnio {liczba(srednia)}")
    return " · ".join(czesci) if czesci else "Brak statystyk w historii"


def _para(w: dict, stat: str) -> list[float] | None:
    from beatbuka.model.historia import wartosci_wiersza
    v = wartosci_wiersza(w)[stat]
    if any(x != x for x in v):
        return None
    return [int(x) if float(x).is_integer() else x for x in v]


def forma(h: Historia, d: int | None, przed: np.datetime64, ile: int = 10) -> list[dict]:
    if d is None:
        return []
    out = []
    for i in h.mecze_druzyny(d, przed)[::-1][:ile]:
        dom = int(h.g[i]) == d
        w = z_perspektywy(h.wiersze[i], not dom)
        gl = _para(w, "gole")
        wynik = "W" if gl[0] > gl[1] else "P" if gl[0] < gl[1] else "R"
        rywal = h.druzyny[int(h.a[i]) if dom else int(h.g[i])]
        rek = {"data": w["data"], "liga": w["liga"], "dom": dom, "rywal": rywal, "wynik": wynik}
        for s in STATY_FORMY:
            rek[s] = _para(w, s)
        out.append(rek)
    return out


def h2h(h: Historia, dg: int | None, da: int | None, przed: np.datetime64) -> list[dict]:
    if dg is None or da is None:
        return []
    od = przed - np.timedelta64(H2H_DNI, "D")
    out = []
    for i in h.mecze_druzyny(dg, przed)[::-1]:
        if h.data[i] < od:
            break
        if da not in (int(h.g[i]), int(h.a[i])):
            continue
        w = h.wiersze[i]
        rek = {"data": w["data"], "liga": w["liga"], "gospodarz": h.druzyny[int(h.g[i])],
               "gosc": h.druzyny[int(h.a[i])]}
        for s in STATY_FORMY:
            rek[s] = _para(w, s)
        out.append(rek)
    return out


def _sr(x: list[float]) -> float | None:
    return round(float(np.mean(x)), 2) if x else None


def srednie_druzyny(h: Historia, d: int | None, stat: str, przed: np.datetime64, strona: str) -> dict:
    """za/przeciw z ostatnich 10 meczów ze statystyką i z ostatnich 5 u siebie (strona g) / na wyjeździe (a)."""
    pole = "dom" if strona == "g" else "wyj"
    out = {"za": None, "przeciw": None, f"za_{pole}": None, f"przeciw_{pole}": None, "n": 0, f"n_{pole}": 0}
    if d is None:
        return out
    v = h.staty[stat]
    za, prz, za_s, prz_s = [], [], [], []
    for i in h.mecze_druzyny(d, przed)[::-1]:
        if np.isnan(v[i]).any():
            continue
        dom = int(h.g[i]) == d
        x, y = (v[i, 0], v[i, 1]) if dom else (v[i, 1], v[i, 0])
        if len(za) < 10:
            za.append(x)
            prz.append(y)
        if len(za_s) < 5 and (dom if strona == "g" else not dom):
            za_s.append(x)
            prz_s.append(y)
        if len(za) >= 10 and len(za_s) >= 5:
            break
    out.update({"za": _sr(za), "przeciw": _sr(prz), f"za_{pole}": _sr(za_s), f"przeciw_{pole}": _sr(prz_s),
                "n": len(za), f"n_{pole}": len(za_s)})
    return out


def srednia_ligi(h: Historia, liga: str, stat: str, przed: np.datetime64, dni: int = 400) -> dict:
    out = {"gospodarz": None, "gosc": None, "n": 0}
    if liga not in h.ligi:
        return out
    v = h.staty[stat]
    m = (h.liga == h.ligi.index(liga)) & (h.data < przed) & (h.data >= przed - np.timedelta64(dni, "D"))
    m &= ~np.isnan(v).any(axis=1)
    if m.sum() == 0:
        return out
    return {"gospodarz": round(float(v[m, 0].mean()), 2), "gosc": round(float(v[m, 1].mean()), 2), "n": int(m.sum())}
