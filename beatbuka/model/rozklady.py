"""Rozkłady statystyk meczu i szanse zdarzeń.

Dla każdej statystyki liczymy dokładny łączny rozkład (gospodarz, gość) w meczu i w obu połowach:
- gole: dwa rozkłady Poissona z poprawką Dixona–Colesa dla niskich wyników,
- pozostałe: „suma + podział”: suma obu drużyn ma rozkład ujemny dwumianowy (wariancja μ + μ²/k; k = None
  to Poisson), a podział sumy między drużyny beta-dwumianowy ze średnią μ_g/(μ_g+μ_a) i koncentracją φ
  (φ = None to zwykły dwumianowy). Dane pokazują, że rożne i strzały drużyn są skorelowane ujemnie (jedna
  dominuje, druga nie), a kartki dodatnio (sędzia, temperatura meczu); ten model obsługuje oba przypadki,
  a niezależne rozkłady drużyn nie,
- połowy: przerzedzanie dwumianowe z udziałem 1. połowy p1 (każdy gol/rożny trafia do 1. połowy z szansą p1).

Szansa zdarzenia to suma pól macierzy, na których zdarzenie wchodzi, przy czym o „wchodzi” decyduje ta sama
funkcja `rozlicz` co przy rozliczaniu kuponów. Wynik zdarzenia w polu macierzy zależy tylko od zdarzenia i
rozmiaru siatki, więc liczymy go raz i trzymamy w pamięci.
"""
from __future__ import annotations

from dataclasses import dataclass, replace
from functools import lru_cache

import numpy as np
from scipy import stats as sps
from scipy.special import comb

from beatbuka.rozliczenie import KOLUMNY_STAT, P, PP, PW, W, Z, Zdarzenie, rozlicz

# rozmiar siatki na drużynę (wartości 0..N-1; ostatnie pole zbiera ogon „N-1 i więcej”)
SIATKA = {"gole": 16, "rozne": 32, "kartki": 18, "strzaly": 60, "celne": 26, "faule": 40, "czerwone": 6,
          "spalone": 16, "obrony": 22}
WYNIKI = (W, PW, Z, PP, P)
_KOL_ROZL = dict(KOLUMNY_STAT) | {"kartki": ("kartki_sb_g", "kartki_sb_a")}


@dataclass(frozen=True)
class Rozklad:
    """Parametry statystyki w meczu: średnie gospodarza i gościa, rozproszenie, udział 1. połowy, ρ (gole)."""

    g: float
    a: float
    k: float | None = None
    p1: float = 0.45
    rho: float = 0.0
    phi: float | None = None


def pmf(mu: float, k: float | None, n: int) -> np.ndarray:
    x = np.arange(n)
    mu = max(float(mu), 1e-9)
    if k is None or k > 1e6:
        p = sps.poisson.pmf(x, mu)
        ogon = sps.poisson.sf(n - 1, mu)
    else:
        q = k / (k + mu)
        p = sps.nbinom.pmf(x, k, q)
        ogon = sps.nbinom.sf(n - 1, k, q)
    p[-1] += ogon
    return p


def dixon_coles(lg: float, la: float, rho: float, n: int = SIATKA["gole"]) -> np.ndarray:
    m = np.outer(pmf(lg, None, n), pmf(la, None, n))
    if rho:
        m[0, 0] *= max(1 - lg * la * rho, 0.0)
        m[0, 1] *= max(1 + lg * rho, 0.0)
        m[1, 0] *= max(1 + la * rho, 0.0)
        m[1, 1] *= max(1 - rho, 0.0)
        m /= m.sum()
    return m


def _binom(n: int, p: float) -> np.ndarray:
    """B[x, x1] = P(x1 z x trafia do połowy) dla x, x1 < n."""
    x = np.arange(n)[:, None]
    x1 = np.arange(n)[None, :]
    with np.errstate(invalid="ignore", divide="ignore", over="ignore"):
        b = comb(x, x1) * p ** x1 * (1 - p) ** (x - x1)
    b[x1 > x] = 0.0
    return np.nan_to_num(b)


@dataclass
class Macierze:
    stat: str
    mecz: np.ndarray
    p1: np.ndarray
    p2: np.ndarray
    polowy: np.ndarray | None = None      # [g1, a1, g2, a2] (tylko gole, do „która połowa” i „połowa/mecz”)


def macierze(stat: str, r: Rozklad, polowy: bool | None = None) -> Macierze:
    n = SIATKA[stat]
    if stat == "gole":
        m = dixon_coles(r.g, r.a, r.rho, n)
        b1, b2 = _binom(n, r.p1), _binom(n, 1 - r.p1)
        m1 = b1.T @ m @ b1
        m2 = b2.T @ m @ b2
        t = None
        if polowy is None or polowy:
            # T[g1,a1,g2,a2] = M[g1+g2, a1+a2] · C(g1+g2, g1) p^g1 q^g2 · C(a1+a2, a1) p^a1 q^a2
            i = np.arange(n)
            s = i[:, None] + i[None, :]
            ok = s < n
            bb = np.where(ok, comb(s, i[:, None]) * r.p1 ** i[:, None] * (1 - r.p1) ** i[None, :], 0.0)
            sc = np.minimum(s, n - 1)
            t = m[sc[:, None, :, None], sc[None, :, None, :]] * bb[:, None, :, None] * bb[None, :, None, :]
            t *= (ok[:, None, :, None] & ok[None, :, None, :])
        return Macierze(stat, m, m1, m2, t)
    m = suma_podzial(r.g, r.a, r.k, r.phi, n)
    b1, b2 = _binom(n, r.p1), _binom(n, 1 - r.p1)
    return Macierze(stat, m, b1.T @ m @ b1, b2.T @ m @ b2)


def suma_podzial(mg: float, ma: float, k: float | None, phi: float | None, n: int) -> np.ndarray:
    """P(g, a) = P(suma = g+a) · P(podział g | suma). Siatka n×n, renormalizowana."""
    mt = max(mg + ma, 1e-9)
    pi = min(max(mg / mt, 1e-6), 1 - 1e-6)
    pt = pmf(mt, k, 2 * n - 1)
    g = np.arange(n)[:, None]
    a = np.arange(n)[None, :]
    t = g + a
    if phi is None:
        podz = sps.binom.pmf(g, t, pi)
    else:
        podz = sps.betabinom.pmf(g, t, pi * phi, (1 - pi) * phi)
    m = pt[t] * podz
    return m / m.sum()


def _stat_dict(stat: str, g: float, a: float, g1: float | None = None, a1: float | None = None) -> dict:
    kg, ka = _KOL_ROZL[stat]
    d = {kg: g, ka: a}
    if g1 is not None:
        d[f"{kg}_1p"], d[f"{ka}_1p"] = g1, a1
    return d


@lru_cache(maxsize=None)
def _siatka_wynikow(z: Zdarzenie, n: int) -> np.ndarray:
    """(5, n, n): maska W/PW/Z/PP/P dla zdarzenia ocenianego jak na całym meczu."""
    zm = replace(z, zakres="mecz")
    out = np.zeros((5, n, n))
    idx = {w: i for i, w in enumerate(WYNIKI)}
    for g in range(n):
        for a in range(n):
            w = rozlicz(zm, _stat_dict(z.statystyka, g, a))
            out[idx[w], g, a] = 1.0
    return out


@lru_cache(maxsize=None)
def _siatka_polow(z: Zdarzenie, n: int) -> np.ndarray:
    out = np.zeros((5, n, n, n, n))
    idx = {w: i for i, w in enumerate(WYNIKI)}
    for g1 in range(n):
        for a1 in range(n):
            for g2 in range(n - g1):
                for a2 in range(n - a1):
                    w = rozlicz(z, _stat_dict(z.statystyka, g1 + g2, a1 + a2, g1, a1))
                    out[idx[w], g1, a1, g2, a2] = 1.0
    return out


POLOWOWE = {"ktora_polowa", "polowa_mecz"}


def szanse(z: Zdarzenie, m: Macierze) -> np.ndarray:
    """[W, PW, Z, PP, P] dla zdarzenia."""
    if z.typ in POLOWOWE:
        if m.polowy is None:
            raise ValueError("brak rozkładu połów")
        n = m.polowy.shape[0]
        s = _siatka_polow(z, n)
        return (s * m.polowy[None]).reshape(5, -1).sum(axis=1)
    mac = {"mecz": m.mecz, "1p": m.p1, "2p": m.p2}[z.zakres]
    s = _siatka_wynikow(z, mac.shape[0])
    return (s * mac[None]).reshape(5, -1).sum(axis=1)


def pewnosc_i_zwrot(sz: np.ndarray) -> tuple[float, float]:
    """Pewność wg kontraktu: szansa wygranej pod warunkiem braku zwrotu (połowa wygranej = pół)."""
    w, pw, zw, pp, p = (float(x) for x in sz)
    wygr = w + pw / 2
    przegr = p + pp / 2
    razem = wygr + przegr
    if razem <= 1e-12:
        return 0.5, 1.0
    return wygr / razem, max(0.0, 1.0 - razem)


def oczekiwane(m: Macierze) -> tuple[float, float]:
    n = m.mecz.shape[0]
    i = np.arange(n)
    return float(m.mecz.sum(axis=1) @ i), float(m.mecz.sum(axis=0) @ i)
