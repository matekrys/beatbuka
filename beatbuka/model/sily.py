"""Siły drużyn i lig dla jednej statystyki, z wagą czasu i ściąganiem do średniej.

Model (dla każdej statystyki osobno: gole, rożne, kartki, strzały...):

    μ_gosp = B_gosp(liga) · Atak_G · Obrona_A · S_atak(grupa G)/S_atak(ref) · S_obr(grupa A)/S_obr(ref)
    μ_gość = B_gość(liga) · Atak_A · Obrona_G · ...

- B: średnia ligi u siebie / na wyjeździe (puchary i UEFA mają własne B),
- Atak/Obrona: siła drużyny względem jej grupy (średnio 1), estymator Gamma–Poisson:
      Atak_T = (c0·m + Σ w·x) / (c0·m + Σ w·μ̂/Atak_T)
  c0 = „pseudo-mecze” przeciętnej drużyny, m = średnia ligi na mecz, w = 0,5^(wiek/półtrwanie).
  Przy kilku meczach siła zostaje blisko 1 (średnia ligi), przy kilkudziesięciu decyduje historia.
- S: siła grupy (ligi, w której drużyna grała ostatnio; „puchar-<kraj>” dla drużyn spoza naszych lig,
  „uefa” dla zagranicznych), liczona z meczów między grupami (puchary, UEFA, awanse/spadki), ściągana do 1.
  ref = grupa ligi, w której jest mecz (dla pucharów: neutralnie, S = 1).
"""
from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

from beatbuka.model.historia import Historia, czy_puchar

DOMYSLNE_C0 = {"gole": 8.0, "rozne": 6.0, "kartki": 10.0, "strzaly": 5.0, "celne": 6.0, "faule": 6.0,
               "czerwone": 30.0, "spalone": 6.0, "obrony": 6.0}
DOMYSLNE_POLTRWANIE = 240.0
C_GRUPA = 15.0         # pseudo-mecze dla siły grupy
C_BAZA = 30.0          # pseudo-mecze dla średniej rozgrywek (puchary mają mało meczów)
MAX_WIEK_DNI = 3 * 365
ITERACJE = 25
# Siłę lig (mnożniki grup) liczymy tylko dla goli: meczów między ligami z golami są tysiące (puchary, UEFA),
# a z rożnymi czy kartkami garstka, więc mnożniki wychodziły skrajne (np. 0,39). Statystyki „stylu gry”
# (rożne, kartki, faule) liczymy względem własnej ligi drużyny, a mecz pucharowy jak ligowy u gospodarza.
STATY_Z_SILA_LIG = {"gole"}


@dataclass
class Sily:
    stat: str
    druzyny: int
    atak: np.ndarray
    obrona: np.ndarray
    n_mecze: np.ndarray                 # liczba meczów drużyny w danych (bez wag)
    n_rok: np.ndarray                   # mecze w ostatnich 365 dniach
    grupa_druzyny: list[str]
    baza: dict[str, tuple[float, float]]           # liga -> (gospodarz, gość)
    s_atak: dict[str, float] = field(default_factory=dict)
    s_obr: dict[str, float] = field(default_factory=dict)
    srednia: tuple[float, float] = (1.0, 1.0)      # średnia wszystkich lig (dla nieznanych rozgrywek)

    def _ref(self, liga: str) -> str | None:
        return None if czy_puchar(liga) else liga

    def baza_ligi(self, liga: str) -> tuple[float, float]:
        return self.baza.get(liga, self.srednia)

    def mu(self, liga: str, g: int | None, a: int | None,
           grupa_g: str | None = None, grupa_a: str | None = None) -> tuple[float, float]:
        """Oczekiwane wartości gospodarza i gościa. Drużyna spoza historii (None) = przeciętna drużyna grupy.

        Puchar: mecz liczymy jak ligowy w lidze gospodarza (albo gościa, gdy gospodarz jest spoza naszych lig),
        z poprawką o siłę lig drużyn (tylko gole, patrz STATY_Z_SILA_LIG).
        """
        gr_g = self.grupa_druzyny[g] if g is not None else grupa_g
        gr_a = self.grupa_druzyny[a] if a is not None else grupa_a
        if not czy_puchar(liga) and liga in self.baza:
            bg, ba = self.baza[liga]
            ref = liga
        else:
            # puchar: jak mecz ligowy w lidze gospodarza (albo gościa), z poprawką o różnicę sił lig;
            # średnia pucharu (mało meczów, mieszane poziomy) nie jest w tej samej skali co ligi
            ref = next((x for x in (gr_g, gr_a) if x in self.baza and not czy_puchar(x)), None)
            if ref:
                bg, ba = self.baza[ref]
            else:
                bg, ba = self.baza.get(liga, self.srednia)
        rs_a, rs_o = (self.s_atak.get(ref, 1.0), self.s_obr.get(ref, 1.0)) if ref else (1.0, 1.0)
        sa_g, so_g = self.s_atak.get(gr_g, 1.0), self.s_obr.get(gr_g, 1.0)
        sa_a, so_a = self.s_atak.get(gr_a, 1.0), self.s_obr.get(gr_a, 1.0)
        at_g = (self.atak[g] if g is not None else 1.0) * sa_g / rs_a
        ob_g = (self.obrona[g] if g is not None else 1.0) * so_g / rs_o
        at_a = (self.atak[a] if a is not None else 1.0) * sa_a / rs_a
        ob_a = (self.obrona[a] if a is not None else 1.0) * so_a / rs_o
        return bg * at_g * ob_a, ba * at_a * ob_g


def grupy_na_dzien(h: Historia, idx: np.ndarray) -> list[str]:
    """Grupa drużyny = liga jej ostatniego meczu ligowego w wybranych meczach; bez ligi: grupa z historii."""
    gr = list(h.grupa)
    ostatnia: dict[int, tuple[np.datetime64, str]] = {}
    for i in idx:
        l = h.ligi[h.liga[i]]
        if czy_puchar(l):
            continue
        for d in (int(h.g[i]), int(h.a[i])):
            ostatnia[d] = (h.data[i], l)
    for d, (_, l) in ostatnia.items():
        gr[d] = l
    return gr


def dopasuj(h: Historia, stat: str, do_dnia: np.datetime64, c0: float | None = None,
            poltrwanie: float = DOMYSLNE_POLTRWANIE, maska: np.ndarray | None = None) -> Sily | None:
    """Siły z meczów przed `do_dnia` (bez tego dnia) ze statystyką `stat`. None, gdy brak danych."""
    c0 = DOMYSLNE_C0.get(stat, 6.0) if c0 is None else c0
    v = h.staty[stat]
    ok = (h.data < do_dnia) & ~np.isnan(v).any(axis=1)
    wiek = (do_dnia - h.data).astype(float)
    ok &= wiek <= MAX_WIEK_DNI
    if maska is not None:
        ok &= maska
    idx = np.nonzero(ok)[0]
    if len(idx) < 30:
        return None
    nd = len(h.druzyny)
    w = 0.5 ** (wiek[idx] / poltrwanie)
    xg, xa = v[idx, 0], v[idx, 1]
    G, A = h.g[idx], h.a[idx]
    ligi = [h.ligi[i] for i in h.liga[idx]]
    lig_set = sorted(set(ligi))
    li = np.array([lig_set.index(l) for l in ligi])
    grupy = grupy_na_dzien(h, idx)
    gr_set = sorted(set(grupy[d] for d in np.concatenate([G, A])) | {l for l in lig_set if not czy_puchar(l)})
    gi = {g: i for i, g in enumerate(gr_set)}
    grG = np.array([gi[grupy[d]] for d in G])
    grA = np.array([gi[grupy[d]] for d in A])
    ref = np.array([gi[l] if not czy_puchar(l) else -1 for l in ligi])
    krzyz_g = grG != ref
    krzyz_a = grA != ref
    n_g = len(gr_set)

    # średnie ligi (start) i średnia na mecz do priorów
    sw = np.bincount(li, w, len(lig_set))
    bh = np.bincount(li, w * xg, len(lig_set)) / np.maximum(sw, 1e-9)
    ba = np.bincount(li, w * xa, len(lig_set)) / np.maximum(sw, 1e-9)
    dom = np.array([not czy_puchar(l) for l in lig_set])
    sr_h = float(np.sum((sw * bh)[dom]) / max(np.sum(sw[dom]), 1e-9)) if dom.any() else float(np.mean(bh))
    sr_a = float(np.sum((sw * ba)[dom]) / max(np.sum(sw[dom]), 1e-9)) if dom.any() else float(np.mean(ba))
    m_druz = max((sr_h + sr_a) / 2, 1e-3)

    at = np.ones(nd)
    ob = np.ones(nd)
    sa = np.ones(n_g)
    so = np.ones(n_g)
    grupa_d = np.full(nd, -1)
    for d in np.unique(np.concatenate([G, A])):
        grupa_d[d] = gi[grupy[d]]
    jest = grupa_d >= 0
    waga_d = np.bincount(G, w, nd) + np.bincount(A, w, nd)
    kg = krzyz_g | krzyz_a
    ligowe = np.array([not czy_puchar(g) and g != "uefa" for g in gr_set])

    def pred():
        rs_a = np.where(ref >= 0, sa[np.maximum(ref, 0)], 1.0)
        rs_o = np.where(ref >= 0, so[np.maximum(ref, 0)], 1.0)
        muh = bh[li] * at[G] * ob[A] * sa[grG] / rs_a * so[grA] / rs_o
        mua = ba[li] * at[A] * ob[G] * sa[grA] / rs_a * so[grG] / rs_o
        return muh, mua

    for _ in range(ITERACJE):
        muh, mua = pred()
        bh = (C_BAZA * sr_h + np.bincount(li, w * xg, len(lig_set))) / \
             (C_BAZA + np.bincount(li, w * muh / np.maximum(bh[li], 1e-9), len(lig_set)))
        ba = (C_BAZA * sr_a + np.bincount(li, w * xa, len(lig_set))) / \
             (C_BAZA + np.bincount(li, w * mua / np.maximum(ba[li], 1e-9), len(lig_set)))
        muh, mua = pred()
        lic = np.bincount(G, w * xg, nd) + np.bincount(A, w * xa, nd)
        mia = np.bincount(G, w * muh, nd) + np.bincount(A, w * mua, nd)
        at = (c0 * m_druz + lic) / (c0 * m_druz + mia / at)
        muh, mua = pred()
        lic = np.bincount(A, w * xg, nd) + np.bincount(G, w * xa, nd)
        mia = np.bincount(A, w * muh, nd) + np.bincount(G, w * mua, nd)
        ob = (c0 * m_druz + lic) / (c0 * m_druz + mia / ob)
        # normalizacja w grupach: ważona średnia geometryczna siły = 1 (skalę trzyma baza ligi i siła grupy)
        for arr in (at, ob):
            la = np.bincount(grupa_d[jest], waga_d[jest] * np.log(arr[jest]), n_g)
            mi = np.bincount(grupa_d[jest], waga_d[jest], n_g)
            arr[jest] /= np.exp(la / np.maximum(mi, 1e-9))[grupa_d[jest]]
        if kg.any() and stat in STATY_Z_SILA_LIG:
            # siła grup tylko z meczów między grupami
            muh, mua = pred()
            lic = np.bincount(grG[kg & krzyz_g], (w * xg)[kg & krzyz_g], n_g) + \
                np.bincount(grA[kg & krzyz_a], (w * xa)[kg & krzyz_a], n_g)
            mia = np.bincount(grG[kg & krzyz_g], (w * muh)[kg & krzyz_g], n_g) + \
                np.bincount(grA[kg & krzyz_a], (w * mua)[kg & krzyz_a], n_g)
            sa = sa * (C_GRUPA * m_druz + lic) / (C_GRUPA * m_druz + mia)
            muh, mua = pred()
            lic = np.bincount(grA[kg & krzyz_a], (w * xg)[kg & krzyz_a], n_g) + \
                np.bincount(grG[kg & krzyz_g], (w * xa)[kg & krzyz_g], n_g)
            mia = np.bincount(grA[kg & krzyz_a], (w * muh)[kg & krzyz_a], n_g) + \
                np.bincount(grG[kg & krzyz_g], (w * mua)[kg & krzyz_g], n_g)
            so = so * (C_GRUPA * m_druz + lic) / (C_GRUPA * m_druz + mia)
            if ligowe.any():
                sa /= np.exp(np.mean(np.log(sa[ligowe])))
                so /= np.exp(np.mean(np.log(so[ligowe])))
    n_mecze = np.bincount(G, minlength=nd) + np.bincount(A, minlength=nd)
    rok = wiek[idx] <= 365
    n_rok = np.bincount(G[rok], minlength=nd) + np.bincount(A[rok], minlength=nd)
    return Sily(stat, nd, at, ob, n_mecze, n_rok, grupy,
                {l: (float(bh[i]), float(ba[i])) for i, l in enumerate(lig_set)},
                {g: float(sa[i]) for i, g in enumerate(gr_set)}, {g: float(so[i]) for i, g in enumerate(gr_set)},
                (sr_h, sr_a))


def udzial_1p(h: Historia, stat: str, liga: str | None = None, do_dnia: np.datetime64 | None = None,
              domyslnie: float = 0.46, min_meczow: int = 150) -> float:
    """Udział 1. połowy w statystyce, ściągany do wartości domyślnej z wagą `min_meczow` pseudo-meczów.

    Najpierw liga (gdy ma co najmniej `min_meczow` meczów z połowami), inaczej wszystkie ligi razem.
    """
    v, v1 = h.staty[stat], h.staty[f"{stat}_1p"]
    ok = ~np.isnan(v).any(axis=1) & ~np.isnan(v1).any(axis=1)
    if do_dnia is not None:
        ok &= h.data < do_dnia
    if liga in h.ligi:
        m = ok & (h.liga == h.ligi.index(liga))
        if m.sum() >= min_meczow:
            ok = m
    n = int(ok.sum())
    if n == 0:
        return domyslnie
    dane = float(v1[ok].sum() / max(v[ok].sum(), 1e-9))
    return (n * dane + min_meczow * domyslnie) / (n + min_meczow)


def rozproszenie(xg: np.ndarray, xa: np.ndarray, mg: np.ndarray, ma: np.ndarray,
                 w: np.ndarray | None = None) -> tuple[float | None, float | None]:
    """Metoda momentów: (k sumy, φ podziału). None = brak nadmiernego rozrzutu (Poisson / dwumianowy).

    Suma T ~ NB(μ, k): Var = μ + μ²/k.  Podział X_g | T ~ BetaBin(T, π, φ):
    Var = Tπ(1−π)·(1 + (T−1)/(φ+1)).
    """
    w = np.ones_like(xg, dtype=float) if w is None else w
    t, mt = xg + xa, mg + ma
    nad = np.sum(w * ((t - mt) ** 2 - mt))
    k = float(np.sum(w * mt ** 2) / nad) if nad > 0 else None
    if k is not None and k > 1e4:
        k = None
    pi = mg / np.maximum(mt, 1e-9)
    licz = np.sum(w * ((xg - t * pi) ** 2 - t * pi * (1 - pi)))
    mian = np.sum(w * t * (t - 1) * pi * (1 - pi))
    if licz <= 0 or mian <= 0:
        return k, None
    rho_s = licz / mian                       # = 1/(φ+1)
    phi = 1 / rho_s - 1
    return k, (float(phi) if phi < 1e4 else None)
