"""Pokrycia (surowe trafienia w historii), forma, H2H i średnie za/przeciw dla ekranu Mecz.

Trafienie liczymy tak, jakby zdarzenie było zagrane w tamtym meczu, z perspektywy drużyny: mecz
wyjazdowy gospodarza odwracamy, żeby gospodarz dzisiejszego meczu był po stronie „g”. Rozlicza ta sama
funkcja `rozlicz` co kupony; zwrot i brak statystyki nie wliczają się do mianownika.
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from beatbuka.model.etykiety import DOPELNIACZ, liczba
from beatbuka.model.historia import Historia, gorna_polowa, z_perspektywy
from beatbuka.rozliczenie import P, PP, PW, RECZNIE, W, Zdarzenie, rozlicz

H2H_DNI = 5 * 365
STATY_FORMY = ("gole", "gole_1p", "rozne", "kartki", "strzaly", "celne", "faule", "spalone", "obrony")


@dataclass
class Konteksty:
    """Wiersze historii z perspektywy obu drużyn dzisiejszego meczu (najnowsze pierwsze)."""

    g: list[tuple[dict, bool, float]]   # (wiersz z drużyną g po stronie „g”, czy grała u siebie, rywal w górnej połowie)
    a: list[tuple[dict, bool, float]]   # (wiersz z drużyną a po stronie „a”, czy grała na wyjeździe, rywal w górnej połowie)
    h2h: list[dict]                     # wiersze z gospodarzem dzisiejszego meczu po stronie „g”


def konteksty(h: Historia, dg: int | None, da: int | None, przed: np.datetime64, limit: int = 40) -> Konteksty:
    kg, ka, hh = [], [], []
    top_g, top_a = gorna_polowa(h)
    if dg is not None:
        for i in h.mecze_druzyny(dg, przed)[::-1][:limit]:
            dom = int(h.g[i]) == dg
            kg.append((z_perspektywy(h.wiersze[i], not dom), dom, top_a[i] if dom else top_g[i]))
    if da is not None:
        for i in h.mecze_druzyny(da, przed)[::-1][:limit]:
            wyj = int(h.a[i]) == da
            ka.append((z_perspektywy(h.wiersze[i], not wyj), wyj, top_g[i] if wyj else top_a[i]))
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


# ---------------------------------------------------------------- pokrycia w kolumnach (Model pokryć)
OKNA = ("f5", "f10", "dw5", "dw10", "h2h", "gorna")
H2H_MIN_DO_SREDNIEJ = 3
_WARTOSCIOWE = {"ou", "multi", "parzyste", "kazda_pow", "handicap_azj"}


def _wyniki(z: Zdarzenie, lista) -> list[tuple[int, bool, float, dict]]:
    """(trafione 1/0, dom/wyjazd, rywal w górnej połowie, wiersz) dla meczów, w których zdarzenie da się rozliczyć."""
    out = []
    for w, flaga, gorna in lista:
        r = rozlicz(z, w)
        if r in (W, PW):
            out.append((1, flaga, gorna, w))
        elif r in (P, PP):
            out.append((0, flaga, gorna, w))
    return out


def _okno(wyn, ile: int, filtr=None) -> tuple[int, int]:
    x = [t for t, f, g, _ in wyn if filtr is None or filtr(f, g)][:ile]
    return sum(x), len(x)


def okna(z: Zdarzenie, k: Konteksty) -> tuple[list[int] | None, float | None, float | None]:
    """Pokrycia w oknach f5, f10, dw5, dw10, h2h, gorna jako 12 liczb [traf, mecze, …], średnia pokryć, średnia wartość.

    Łączenie drużyn: w każdym oknie trafienia i mecze obu drużyn się sumują (gospodarz: jego mecze, gość: jego
    mecze, z perspektywy dzisiejszej roli, jak w starych pokryciach); dw = gospodarz tylko u siebie, gość tylko na
    wyjeździe; gorna = do 10 ostatnich meczów z rywalem z górnej połowy tabeli ligi w dniu meczu.
    Średnia pokryć = średnia z odsetków trafień okien z co najmniej 1 meczem; H2H wchodzi do niej od 3 meczów.
    """
    wg, wa = _wyniki(z, k.g), _wyniki(z, k.a)
    wh = []
    for w in k.h2h[:5]:
        r = rozlicz(z, w)
        if r in (W, PW, P, PP):
            wh.append(int(r in (W, PW)))
    tablice = []
    for ile, filtr in ((5, None), (10, None), (5, lambda f, g: f), (10, lambda f, g: f), (None, None),
                       (10, lambda f, g: g == 1)):
        if ile is None:
            tablice += [sum(wh), len(wh)]
            continue
        a, b = _okno(wg, ile, filtr), _okno(wa, ile, filtr)
        tablice += [a[0] + b[0], a[1] + b[1]]
    if sum(tablice[1::2]) == 0:
        return None, None, None
    odsetki = []
    for j, nazwa in enumerate(OKNA):
        t, n = tablice[2 * j], tablice[2 * j + 1]
        if n == 0 or (nazwa == "h2h" and n < H2H_MIN_DO_SREDNIEJ):
            continue
        odsetki.append(t / n)
    srednia = round(sum(odsetki) / len(odsetki), 4) if odsetki else None
    wart = None
    if z.typ in _WARTOSCIOWE:
        from beatbuka.rozliczenie import para
        v = []
        for _, _, _, w in (wg[:10] + wa[:10]):
            pr = para(w, z.statystyka, z.zakres)
            if pr is not None:
                v.append({"suma": pr[0] + pr[1], "g": pr[0], "a": pr[1]}[z.podmiot])
        wart = round(sum(v) / len(v), 2) if v else None
    return tablice, srednia, wart


def okna_gospodarza(z: Zdarzenie, k: Konteksty) -> list[int] | None:
    """Część gospodarza w oknach dw10 i gorna jako [traf, mecze] × 2 (pole `pokrycia_gosp`, 2026-12-04).

    Rozbicie okien na drużyny do podpowiedzi na stronie: f5, f10 i dw5 każdej drużyny są już w `pokrycia` (int[14]),
    część gościa = `pokrycia_okna` − część gospodarza. Te same reguły co w okna() (mecze, które da się rozliczyć).
    None, gdy brak okien (jak w okna()).
    """
    wg = _wyniki(z, k.g)
    out = []
    for ile, filtr in ((10, lambda f, g: f), (10, lambda f, g: g == 1)):
        out += list(_okno(wg, ile, filtr))
    return out
