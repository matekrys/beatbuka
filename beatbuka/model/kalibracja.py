"""Kalibracja pewności: korekta logistyczna per grupa rynków, tabela kalibracji, migawki i ich rozliczanie.

Korekta:  logit(p') = a + b·logit(p), dopasowana metodą największej wiarygodności na koszykach
(50 przedziałów pewności na grupę) z backtestu historii i z rozliczonych migawek produkcyjnych
(te ważą 3×, bo to prawdziwe typy z prawdziwej oferty). Bez danych w grupie: a = 0, b = 1.

Migawka: każdy przebieg modelu nadpisuje data/kalibracja/oczekujace/<id>.json dla meczów, które się jeszcze
nie zaczęły. Po pierwszym gwizdku nikt jej już nie nadpisze, więc zostaje stan z ostatniego przebiegu przed
meczem. Gdy wynik meczu trafi do historii, zdarzenia są rozliczane `rozlicz` i lądują w
data/kalibracja/rozliczone/<RRRR-MM>.csv.
"""
from __future__ import annotations

import csv
import io
import json
import math
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Iterable, Mapping

import numpy as np
from scipy.optimize import minimize

from beatbuka.model.historia import Historia
from beatbuka.rozliczenie import P, PP, PW, RECZNIE, W, Z, Zdarzenie, rozlicz

KOSZE = 50
WAGA_PRODUKCJI = 3.0
MIN_TYPOW_GRUPY = 300
GRUPY = ("wynik", "gole", "rozne", "kartki", "strzaly", "celne", "faule", "spalone", "obrony")
# Grupa z dopiskiem „+rynek” = zdarzenia z kontrolą rynkiem; korektę dla nich liczymy tylko z produkcji.
TYPY_WYNIKU = {"1x2", "podwojna", "dnb", "handicap_azj", "handicap_eur", "dokladny", "polowa_mecz", "ktora_polowa"}
MAX_KURS_MIGAWKI = 20.0
DNI_BEZ_WYNIKU = 10
KOLUMNY_ROZL = ["data", "liga", "mecz", "grupa", "rynek", "stat", "zakres", "podmiot", "typ", "wybor", "linia",
                "kurs", "pewnosc", "p_model", "p_rynek", "p_przed", "wynik"]


def grupa(stat: str, typ: str) -> str:
    if stat == "gole":
        return "wynik" if typ in TYPY_WYNIKU else "gole"
    if stat == "czerwone":
        return "kartki"
    return stat


def logit(p):
    p = np.clip(p, 1e-6, 1 - 1e-6)
    return np.log(p / (1 - p))


def sigm(x):
    return 1 / (1 + np.exp(-x))


@dataclass
class Korekta:
    grupy: dict[str, tuple[float, float, int]]
    zrodlo: str = "brak"
    od: str | None = None
    do: str | None = None

    def zastosuj(self, p: float | None, grp: str) -> float | None:
        if p is None:
            return None
        a, b, _ = self.grupy.get(grp, (0.0, 1.0, 0))
        return float(np.clip(sigm(a + b * logit(p)), 0.003, 0.997))

    def opis(self) -> dict:
        return {"zrodlo": self.zrodlo, "typow": int(sum(v[2] for v in self.grupy.values())), "od": self.od,
                "do": self.do, "grupy": {g: {"a": round(a, 4), "b": round(b, 4), "typow": n}
                                         for g, (a, b, n) in sorted(self.grupy.items())}}

    @classmethod
    def wczytaj(cls, path: Path) -> "Korekta":
        if not path.exists():
            return cls({})
        d = json.loads(path.read_text(encoding="utf-8"))
        return cls({g: (v["a"], v["b"], v["typow"]) for g, v in d.get("grupy", {}).items()}, d.get("zrodlo", "?"),
                   d.get("od"), d.get("do"))

    def zapisz(self, path: Path) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(self.opis(), ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


# ---------------- koszyki
def koszyki(p: np.ndarray, y: np.ndarray, g: Iterable[str]) -> dict[str, np.ndarray]:
    """grupa -> tablica (KOSZE, 3): [liczba, suma p, suma trafień]. y: 1 trafione, 0 nie, 0,5 pół."""
    out: dict[str, np.ndarray] = {}
    g = np.asarray(list(g))
    k = np.minimum((np.asarray(p) * KOSZE).astype(int), KOSZE - 1)
    for grp in np.unique(g):
        m = g == grp
        t = np.zeros((KOSZE, 3))
        np.add.at(t[:, 0], k[m], 1)
        np.add.at(t[:, 1], k[m], np.asarray(p)[m])
        np.add.at(t[:, 2], k[m], np.asarray(y)[m])
        out[str(grp)] = t
    return out


def dopasuj_korekte(kosze: Mapping[str, np.ndarray]) -> dict[str, tuple[float, float, int]]:
    out = {}
    for grp, t in kosze.items():
        n = t[:, 0]
        if n.sum() < MIN_TYPOW_GRUPY:
            continue
        m = n > 0
        p = t[m, 1] / n[m]
        traf = t[m, 2]
        nn = n[m]
        x = logit(p)

        def nll(ab):
            q = np.clip(sigm(ab[0] + ab[1] * x), 1e-9, 1 - 1e-9)
            # słaby prior w stronę braku korekty (a=0, b=1), żeby mała grupa nie odleciała
            return -np.sum(traf * np.log(q) + (nn - traf) * np.log(1 - q)) + 2.0 * (ab[0] ** 2 + (ab[1] - 1) ** 2)

        r = minimize(nll, np.array([0.0, 1.0]), method="L-BFGS-B", bounds=[(-1.5, 1.5), (0.3, 2.0)])
        out[grp] = (float(r.x[0]), float(r.x[1]), int(n.sum()))
    return out


def zapisz_kosze(kosze: Mapping[str, np.ndarray], path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\n")
    w.writerow(["grupa", "kosz", "typow", "suma_pewnosci", "trafione"])
    for grp, t in sorted(kosze.items()):
        for i in range(KOSZE):
            if t[i, 0]:
                w.writerow([grp, i, int(t[i, 0]), round(t[i, 1], 4), round(t[i, 2], 2)])
    path.write_text(buf.getvalue(), encoding="utf-8")


def wczytaj_kosze(path: Path) -> dict[str, np.ndarray]:
    out: dict[str, np.ndarray] = {}
    if not path.exists():
        return out
    for r in csv.DictReader(io.StringIO(path.read_text(encoding="utf-8"))):
        t = out.setdefault(r["grupa"], np.zeros((KOSZE, 3)))
        i = int(r["kosz"])
        t[i] += [float(r["typow"]), float(r["suma_pewnosci"]), float(r["trafione"])]
    return out


def tabela(kosze_bt: Mapping[str, np.ndarray], kosze_prod: Mapping[str, np.ndarray], path: Path,
           korekta: Korekta | None = None) -> None:
    """Tabela kalibracji dla ludzi: przedziały co 10 pp., deklarowana pewność i faktyczna skuteczność."""
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\n")
    w.writerow(["zrodlo", "grupa", "przedzial", "typow", "srednia_pewnosc", "skutecznosc", "po_korekcie"])
    for zrodlo, kosze in (("backtest", kosze_bt), ("produkcja", kosze_prod)):
        for grp, t in sorted(kosze.items()):
            for d in range(10):
                s = t[d * KOSZE // 10:(d + 1) * KOSZE // 10].sum(axis=0)
                if s[0] == 0:
                    continue
                sr = s[1] / s[0]
                po = korekta.zastosuj(sr, grp) if korekta and zrodlo == "backtest" else None
                w.writerow([zrodlo, grp, f"{d * 10}-{d * 10 + 10}%", int(s[0]), round(sr, 4), round(s[2] / s[0], 4),
                            "" if po is None else round(po, 4)])
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(buf.getvalue(), encoding="utf-8")


def wynik_liczbowy(w: str) -> float | None:
    return {W: 1.0, PW: 1.0, P: 0.0, PP: 0.0}.get(w)


# ---------------- migawki
def zapisz_migawke(folder: Path, mecz: dict, historia_ids: dict, zdarzenia: list[list], teraz: datetime) -> bool:
    """Nadpisuje migawkę meczu, który się jeszcze nie zaczął. Zwraca True, gdy zapisano."""
    start = datetime.fromisoformat(mecz["start_utc"].replace("Z", "+00:00"))
    if start <= teraz:
        return False
    folder.mkdir(parents=True, exist_ok=True)
    d = {"id": mecz["id"], "liga": mecz["liga"], "start_utc": mecz["start_utc"], "gospodarz": mecz["gospodarz"],
         "gosc": mecz["gosc"], "historia": historia_ids, "zapisano": teraz.isoformat(timespec="seconds"),
         "kolumny": ["rynek", "stat", "zakres", "podmiot", "typ", "wybor", "linia", "kurs", "pewnosc", "p_model",
                     "p_rynek", "p_przed", "grupa"],
         "zdarzenia": [z for z in zdarzenia if z[8] is not None and z[7] <= MAX_KURS_MIGAWKI and z[4] != "dokladny"]}
    (folder / f"{mecz['id']}.json").write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")) + "\n",
                                               encoding="utf-8")
    return True


def _znajdz_mecz(h: Historia, ids: Mapping, start: datetime) -> int | None:
    liga = ids.get("liga", "")
    dg = h.druzyna(liga, ids.get("g"), ids.get("g_id"))
    da = h.druzyna(liga, ids.get("a"), ids.get("a_id"))
    if dg is None or da is None:
        return None
    d0 = np.datetime64(start.date().isoformat(), "D")
    for i in h.mecze_druzyny(dg):
        if int(h.g[i]) == dg and int(h.a[i]) == da and abs((h.data[i] - d0).astype(int)) <= 1:
            return int(i)
    return None


def rozlicz_migawki(h: Historia, folder: Path, wyjscie: Path, teraz: datetime) -> dict:
    """Rozlicza migawki zakończonych meczów. Zwraca liczniki do raportu."""
    stat = {"rozliczone_mecze": 0, "rozliczone_typy": 0, "czekaja": 0, "bez_wyniku_usuniete": 0}
    if not folder.exists():
        return stat
    nowe: dict[str, list[list]] = {}
    for p in sorted(folder.glob("*.json")):
        d = json.loads(p.read_text(encoding="utf-8"))
        start = datetime.fromisoformat(d["start_utc"].replace("Z", "+00:00"))
        if start > teraz - timedelta(hours=2):
            continue
        i = _znajdz_mecz(h, d.get("historia") or {}, start)
        if i is None:
            if teraz - start > timedelta(days=DNI_BEZ_WYNIKU):
                p.unlink()
                stat["bez_wyniku_usuniete"] += 1
            else:
                stat["czekaja"] += 1
            continue
        wiersz = h.wiersze[i]
        for z in d["zdarzenia"]:
            rynek, s, zakres, podmiot, typ, wybor, linia, kurs, pew, pm, pr, pp = z[:12]
            grp = z[12] if len(z) > 12 else grupa(s, typ)
            wynik = rozlicz(Zdarzenie(s, zakres, podmiot, typ, wybor, linia), wiersz)
            if wynik == RECZNIE:
                continue
            nowe.setdefault(d["start_utc"][:7], []).append(
                [d["start_utc"][:10], d["liga"], d["id"], grp, rynek, s, zakres, podmiot, typ, wybor,
                 "" if linia is None else linia, kurs, pew, "" if pm is None else pm, "" if pr is None else pr, pp, wynik])
            stat["rozliczone_typy"] += 1
        stat["rozliczone_mecze"] += 1
        p.unlink()
    for miesiac, wiersze in nowe.items():
        plik = wyjscie / f"{miesiac}.csv"
        plik.parent.mkdir(parents=True, exist_ok=True)
        nowy = not plik.exists()
        with plik.open("a", encoding="utf-8", newline="") as f:
            w = csv.writer(f, lineterminator="\n")
            if nowy:
                w.writerow(KOLUMNY_ROZL)
            w.writerows(wiersze)
    return stat


def kosze_produkcji(folder: Path, pole: str = "p_przed") -> dict[str, np.ndarray]:
    """Koszyki z rozliczonych migawek. pole: p_przed (do dopasowania korekty) albo pewnosc (do tabeli)."""
    p, y, g = [], [], []
    for plik in sorted(folder.glob("*.csv")) if folder.exists() else []:
        for r in csv.DictReader(io.StringIO(plik.read_text(encoding="utf-8"))):
            if r["wynik"] == Z:
                continue
            v = wynik_liczbowy(r["wynik"])
            if v is None:
                continue
            p.append(float(r[pole]))
            y.append(v)
            g.append(r["grupa"])
    return koszyki(np.array(p), np.array(y), g) if p else {}


def polacz_kosze(bt: Mapping[str, np.ndarray], prod: Mapping[str, np.ndarray]) -> dict[str, np.ndarray]:
    out = {g: t.copy() for g, t in bt.items()}
    for g, t in prod.items():
        out[g] = out.get(g, np.zeros_like(t)) + WAGA_PRODUKCJI * t
    return out
