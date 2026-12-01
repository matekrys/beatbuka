"""Symulator meczu dla betbuildera: kopuła gaussowska na „sumach” i „udziałach” statystyk.

Na statystykę dwie zmienne ukryte: `<stat>_suma` (ile się działo) i `<stat>_udzial` (kto dominował).
Losowanie meczu:
  z ~ N(0, Σ)  ->  u = Φ(z)
  suma   T  = F⁻¹_suma(u_suma)                 (ujemny dwumianowy / Poisson ze średnią g+a)
  gosp.  Xg = F⁻¹_podział(u_udzial | T)        (beta-dwumianowy / dwumianowy z udziałem g/(g+a))
  gość   Xa = T − Xg
  połowy: każda jednostka do 1. połowy z szansą p1.
Marginesy każdej statystyki są takie jak w pojedynczych zdarzeniach, a Σ (z reszt modelu w historii) dokłada
zależność między statystykami. Łączna szansa betbuildera = Π pewności × P_sym(wszystkie)/Π P_sym(każde).

Ten plik jest wzorcem dla symulator/symulator.ts (przeglądarka, Etap 5); test porównuje oba.
"""
from __future__ import annotations

from datetime import date
from typing import Mapping, Sequence

import numpy as np
from scipy import stats as sps

from beatbuka.model.historia import Historia
from beatbuka.rozliczenie import P, PP, PW, W, Zdarzenie, rozlicz

STATY_SYM = ("gole", "rozne", "kartki", "strzaly", "celne", "faule")
LOSOWANIA = 20000
_KOL = {"gole": ("gole_g", "gole_a"), "rozne": ("rozne_g", "rozne_a"), "kartki": ("kartki_sb_g", "kartki_sb_a"),
        "strzaly": ("strzaly_g", "strzaly_a"), "celne": ("celne_g", "celne_a"), "faule": ("faule_g", "faule_a"),
        "czerwone": ("czerwone_g", "czerwone_a"), "spalone": ("spalone_g", "spalone_a"),
        "obrony": ("obrony_g", "obrony_a")}


def zmienne() -> list[str]:
    return [f"{s}_{c}" for s in STATY_SYM for c in ("suma", "udzial")]


def wspolne_domyslne() -> dict:
    n = len(zmienne())
    return {"wersja": 1, "losowania": LOSOWANIA, "zmienne": zmienne(),
            "korelacje": [[1.0 if i == j else 0.0 for j in range(n)] for i in range(n)]}


# ---------------- rozkłady (te same wzory co w TS)
def cdf_sumy(mu: float, k: float | None, n: int) -> np.ndarray:
    x = np.arange(n)
    if k is None:
        c = sps.poisson.cdf(x, mu)
    else:
        c = sps.nbinom.cdf(x, k, k / (k + mu))
    c[-1] = 1.0
    return c


def cdf_podzialu(t: int, pi: float, phi: float | None) -> np.ndarray:
    x = np.arange(t + 1)
    if phi is None:
        c = sps.binom.cdf(x, t, pi)
    else:
        c = sps.betabinom.cdf(x, t, pi * phi, (1 - pi) * phi)
    c[-1] = 1.0
    return c


def _pit(x: int, cdf: np.ndarray, v: float) -> float:
    lo = cdf[x - 1] if x > 0 else 0.0
    hi = cdf[min(x, len(cdf) - 1)]
    return float(np.clip(lo + v * (hi - lo), 1e-9, 1 - 1e-9))


def korelacje_z_historii(h: Historia, par, od: date, do: date, co_ile_dni: int = 14) -> dict:
    """Macierz korelacji kopuły z reszt (losowe PIT -> normalne) na meczach z kompletem statystyk."""
    from beatbuka.model import sily as sl
    rng = np.random.default_rng(2026)
    wiersze = []
    d = np.datetime64(od.isoformat(), "D")
    koniec = np.datetime64(do.isoformat(), "D")
    while d < koniec:
        fity = {s: sl.dopasuj(h, s, d, par.c0.get(s), par.poltrwanie.get(s, sl.DOMYSLNE_POLTRWANIE)) for s in STATY_SYM}
        idx = np.nonzero((h.data >= d) & (h.data < d + np.timedelta64(co_ile_dni, "D")))[0]
        for i in idx:
            if any(fity[s] is None or np.isnan(h.staty[s][i]).any() for s in STATY_SYM):
                continue
            liga = h.ligi[h.liga[i]]
            z = []
            for s in STATY_SYM:
                mg, ma = fity[s].mu(liga, int(h.g[i]), int(h.a[i]))
                xg, xa = int(h.staty[s][i, 0]), int(h.staty[s][i, 1])
                k = None if s == "gole" else par.k.get(s)
                phi = None if s == "gole" else par.phi.get(s)
                t = xg + xa
                ct = cdf_sumy(mg + ma, k, max(t + 2, 60))
                z.append(sps.norm.ppf(_pit(t, ct, rng.uniform())))
                cs = cdf_podzialu(t, mg / (mg + ma), phi)
                z.append(sps.norm.ppf(_pit(xg, cs, rng.uniform())) if t > 0 else rng.standard_normal())
            wiersze.append(z)
        d += np.timedelta64(co_ile_dni, "D")
    zm = zmienne()
    if len(wiersze) < 200:
        return wspolne_domyslne()
    kor = np.corrcoef(np.array(wiersze).T)
    kor = (kor + kor.T) / 2
    np.fill_diagonal(kor, 1.0)
    out = wspolne_domyslne()
    out["korelacje"] = [[round(float(x), 3) for x in r] for r in kor]
    out["meczow"] = len(wiersze)
    out["zmienne"] = zm
    return out


# ---------------- losowanie
def symuluj(mecz: Mapping[str, Mapping], wspolne: Mapping, n: int = LOSOWANIA,
            rng: np.random.Generator | None = None) -> dict[str, np.ndarray]:
    """Zwraca kolumny jak w magazynie historii (gole_g, gole_g_1p, ...) jako tablice n losowań."""
    rng = rng or np.random.default_rng()
    zm = list(wspolne["zmienne"])
    staty = [s for s in mecz if f"{s}_suma" in zm]
    inne = [s for s in mecz if f"{s}_suma" not in zm]
    idx = [zm.index(f"{s}_{c}") for s in staty for c in ("suma", "udzial")]
    sig = np.array(wspolne["korelacje"], dtype=float)[np.ix_(idx, idx)]
    lch = np.linalg.cholesky(sig + 1e-9 * np.eye(len(idx)))
    z = rng.standard_normal((n, len(idx))) @ lch.T
    u = sps.norm.cdf(z)
    out: dict[str, np.ndarray] = {}
    for j, s in enumerate(staty + inne):
        p = mecz[s]
        mg, ma = float(p["g"]), float(p["a"])
        if s in staty:
            us, uu = u[:, 2 * j], u[:, 2 * j + 1]
        else:
            us, uu = rng.uniform(size=n), rng.uniform(size=n)
        k = p.get("k") if s != "gole" else None
        phi = p.get("phi") if s != "gole" else None
        mt = max(mg + ma, 1e-9)
        ct = cdf_sumy(mt, k, int(sps.nbinom.ppf(1 - 1e-9, k, k / (k + mt)) if k else sps.poisson.ppf(1 - 1e-9, mt)) + 2)
        t = np.searchsorted(ct, us, side="left")
        xg = np.zeros(n, dtype=int)
        for tt in np.unique(t):
            m = t == tt
            if tt == 0:
                continue
            cs = cdf_podzialu(int(tt), mg / mt, phi)
            xg[m] = np.searchsorted(cs, uu[m], side="left")
        xa = t - xg
        g1 = rng.binomial(xg, float(p["p1"]))
        a1 = rng.binomial(xa, float(p["p1"]))
        kg, ka = _KOL[s]
        out[kg], out[ka], out[f"{kg}_1p"], out[f"{ka}_1p"] = xg, xa, g1, a1
    return out


def wyniki(z: Zdarzenie, probka: Mapping[str, np.ndarray]) -> np.ndarray:
    """1 = wygrana, 0 = przegrana, 0,5 = połowa wygranej / pół zwrotu (oceniamy `rozlicz` na każdym losowaniu)."""
    n = len(next(iter(probka.values())))
    out = np.empty(n)
    kl = list(probka)
    kol = [probka[k] for k in kl]
    for i in range(n):
        w = rozlicz(z, {k: int(c[i]) for k, c in zip(kl, kol)})
        out[i] = {W: 1.0, PW: 0.75, P: 0.0, PP: 0.25}.get(w, 0.5)
    return out


def szansa_laczna(zdarzenia: Sequence[tuple[Zdarzenie, float]], mecz: Mapping, wspolne: Mapping,
                  n: int = LOSOWANIA, rng: np.random.Generator | None = None) -> dict:
    """Łączna szansa zdarzeń z jednego meczu: iloczyn pewności × współczynnik zależności z symulacji."""
    probka = symuluj(mecz, wspolne, n, rng)
    traf = [wyniki(z, probka) >= 0.75 for z, _ in zdarzenia]
    p_kazde = [float(t.mean()) for t in traf]
    p_razem = float(np.logical_and.reduce(traf).mean())
    iloczyn = float(np.prod([p for _, p in zdarzenia]))
    wsp = p_razem / max(float(np.prod(p_kazde)), 1e-12)
    laczna = min(iloczyn * wsp, min(p for _, p in zdarzenia))
    return {"szansa": laczna, "wspolczynnik": wsp, "p_sym_razem": p_razem, "p_sym_kazde": p_kazde}
