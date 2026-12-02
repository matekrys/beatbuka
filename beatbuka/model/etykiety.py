"""Etykiety zdarzeń po polsku („Rożne: powyżej 8,5”, „Levante: wygrana”) i liczby z przecinkiem."""
from __future__ import annotations

from beatbuka.rozliczenie import Zdarzenie

NAZWY_STAT = {"gole": "Gole", "rozne": "Rożne", "kartki": "Kartki", "strzaly": "Strzały", "celne": "Celne strzały",
              "faule": "Faule", "spalone": "Spalone", "obrony": "Obrony", "czerwone": "Czerwone kartki"}
DOPELNIACZ = {"gole": "goli", "rozne": "rożnych", "kartki": "kartek", "strzaly": "strzałów",
              "celne": "celnych strzałów", "faule": "fauli", "spalone": "spalonych", "obrony": "obron",
              "czerwone": "czerwonych kartek"}


def liczba(x: float | None, miejsca: int = 1) -> str:
    if x is None:
        return "–"
    if abs(x - round(x)) < 1e-9:
        return f"{int(round(x))}"
    return f"{x:.{miejsca}f}".rstrip("0").rstrip(".").replace(".", ",") if miejsca > 1 else \
        f"{x:.{miejsca}f}".replace(".", ",")


def linia(x: float) -> str:
    s = f"{x:g}".replace(".", ",")
    return s.replace("-", "−")


def handicap(x: float) -> str:
    if abs(x) < 1e-9:
        return "0"
    return ("+" if x > 0 else "−") + f"{abs(x):g}".replace(".", ",")


def etykieta(z: Zdarzenie, gospodarz: str, gosc: str) -> str:
    pre = {"1p": "1. połowa: ", "2p": "2. połowa: "}.get(z.zakres, "")
    stat = NAZWY_STAT.get(z.statystyka, z.statystyka)
    dop = DOPELNIACZ.get(z.statystyka, z.statystyka)
    druz = {"1": gospodarz, "2": gosc}
    podm = {"g": gospodarz, "a": gosc}.get(z.podmiot)
    t, w = z.typ, z.wybor
    if t == "1x2":
        if z.statystyka == "gole":
            return pre + ("Remis" if w == "X" else f"{druz[w]}: wygrana")
        return pre + (f"{stat}: remis" if w == "X" else f"Więcej {dop}: {druz[w]}")
    if t == "podwojna":
        return pre + {"1X": f"{gospodarz} lub remis", "X2": f"Remis lub {gosc}", "12": f"{gospodarz} lub {gosc}"}[w]
    if t == "dnb":
        return pre + f"{druz[w]}: wygrana (remis = zwrot)"
    if t == "ou":
        kier = "powyżej" if w == "pow" else "poniżej"
        if podm:
            return pre + f"{podm}: {stat.lower()} {kier} {linia(z.linia)}"
        return pre + (f"{stat.lower()} {kier} {linia(z.linia)}" if pre else f"{stat}: {kier} {linia(z.linia)}")
    if t == "handicap_azj":
        nazwa = "Handicap" if z.statystyka == "gole" else f"{stat} – handicap"
        return pre + f"{nazwa}: {druz[w]} ({handicap(z.linia)})"
    if t == "handicap_eur":
        l = z.linia or 0
        wynik = f"{int(max(l, 0))}:{int(max(-l, 0))}"
        kto = "remis" if w == "X" else druz[w]
        return pre + f"Handicap 1X2 ({wynik}): {kto}"
    if t == "btts":
        return pre + f"Obie drużyny strzelą: {'tak' if w == 'tak' else 'nie'}"
    if t == "dokladny":
        return pre + f"Dokładny wynik {w}"
    if t == "parzyste":
        kto = f"{podm}: {stat.lower()}" if podm else f"{stat}:"
        return pre + f"{kto} {'parzysta' if w == 'parz' else 'nieparzysta'} liczba"
    if t == "multi":
        zakres_w = f"{w[:-1]} i więcej" if w.endswith("+") else (
            w.split("-")[0] if w.split("-")[0] == w.split("-")[1] else w.replace("-", "–"))
        kto = f"{podm}: {stat.lower()}" if podm else f"{stat}:"
        return pre + f"{kto} {zakres_w}"
    if t == "polowa_mecz":
        return f"Połowa/mecz: {w}"
    if t == "ktora_polowa":
        kto = f"{podm}: więcej goli" if podm else "Więcej goli"
        return f"{kto}: " + {"1p": "1. połowa", "2p": "2. połowa", "X": "po równo"}[w]
    if t == "kazda_pow":
        return pre + f"Każda drużyna powyżej {linia(z.linia)} {dop}: {'tak' if w == 'tak' else 'nie'}"
    return pre + f"{stat}: {w}"
