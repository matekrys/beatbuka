"""Backtest modelu na historii: dobór parametrów na sezonie 2024/25, ocena na 2025/26.

`python -m beatbuka model --backtest` (ręcznie, kilka minut). Bez wycieku przyszłości: siły liczone co tydzień
wyłącznie z meczów sprzed poniedziałku danego tygodnia. Zapisuje:
- data/model/parametry.json   (c0, półtrwanie, k, φ, ρ: wybrane na 2024/25),
- data/model/backtest.json    (miary 2025/26),
- data/kalibracja/backtest-kosze.csv, korekta.json, tabela.csv,
- reports/model/backtest-2025-26.md (raport dla ludzi).
"""
from __future__ import annotations

import json
import math
import time
from dataclasses import dataclass, field, replace
from datetime import date, timedelta
from pathlib import Path
from typing import Iterable

import numpy as np

from beatbuka.model import historia as hist
from beatbuka.model import kalibracja as kal
from beatbuka.model import sily as sl
from beatbuka.model import symulator as sym
from beatbuka.model import typy as ty
from beatbuka.model.historia import Historia, czy_puchar
from beatbuka.model.rozklady import Rozklad, macierze, pewnosc_i_zwrot, szanse
from beatbuka.rozliczenie import P, PP, PW, RECZNIE, W, Zdarzenie, rozlicz

Z = Zdarzenie


def zestaw_zdarzen() -> list[Zdarzenie]:
    """Typowe zdarzenia oferty (bez kursów: tych w historii nie mamy, poza 1X2, O/U 2,5 i AH)."""
    e: list[Zdarzenie] = []
    e += [Z("gole", "mecz", "suma", "1x2", w) for w in "1X2"]
    e += [Z("gole", "mecz", "suma", "podwojna", w) for w in ("1X", "X2", "12")]
    e += [Z("gole", "mecz", "suma", "ou", "pow", l) for l in (0.5, 1.5, 2.5, 3.5, 4.5)]
    e += [Z("gole", "mecz", "suma", "btts", "tak")]
    e += [Z("gole", "mecz", p, "ou", "pow", l) for p in ("g", "a") for l in (0.5, 1.5, 2.5)]
    e += [Z("gole", "1p", "suma", "ou", "pow", l) for l in (0.5, 1.5)]
    e += [Z("gole", "1p", "suma", "1x2", w) for w in "1X2"]
    e += [Z("gole", "mecz", "suma", "handicap_azj", "1", l) for l in (-1.5, -0.5, 0.5, 1.5)]
    e += [Z("rozne", "mecz", "suma", "ou", "pow", l) for l in (7.5, 8.5, 9.5, 10.5, 11.5, 12.5)]
    e += [Z("rozne", "mecz", p, "ou", "pow", l) for p in ("g", "a") for l in (3.5, 4.5, 5.5, 6.5)]
    e += [Z("rozne", "mecz", "suma", "1x2", w) for w in "1X2"]
    e += [Z("rozne", "mecz", "suma", "handicap_azj", "1", l) for l in (-2.5, -0.5, 1.5)]
    e += [Z("kartki", "mecz", "suma", "ou", "pow", l) for l in (2.5, 3.5, 4.5, 5.5, 6.5)]
    e += [Z("kartki", "mecz", p, "ou", "pow", l) for p in ("g", "a") for l in (0.5, 1.5, 2.5)]
    e += [Z("strzaly", "mecz", "suma", "ou", "pow", l) for l in (20.5, 23.5, 26.5, 29.5)]
    e += [Z("strzaly", "mecz", p, "ou", "pow", l) for p in ("g", "a") for l in (9.5, 12.5, 15.5)]
    e += [Z("celne", "mecz", "suma", "ou", "pow", l) for l in (6.5, 8.5, 10.5)]
    e += [Z("celne", "mecz", p, "ou", "pow", l) for p in ("g", "a") for l in (2.5, 4.5)]
    e += [Z("faule", "mecz", "suma", "ou", "pow", l) for l in (20.5, 23.5, 26.5)]
    return e


@dataclass
class Wynik:
    p: list[float] = field(default_factory=list)
    y: list[float] = field(default_factory=list)
    grupa: list[str] = field(default_factory=list)
    p_baza: list[float] = field(default_factory=list)
    zdarzenie: list[str] = field(default_factory=list)
    zaklady: list[dict] = field(default_factory=list)       # ROI na kursach zamknięcia


def poniedzialki(od: date, do: date) -> Iterable[date]:
    d = od - timedelta(days=od.weekday())
    while d <= do:
        yield d
        d += timedelta(days=7)


def _f(x: str) -> float | None:
    try:
        v = float(x)
        return v if v > 1.0 else None
    except (TypeError, ValueError):
        return None


def przebieg(h: Historia, od: date, do: date, par: ty.Parametry, zdarzenia: list[Zdarzenie],
             staty: Iterable[str] = ty.STATY, tylko_ligi_fd: bool = True, co_ile_tygodni: int = 1,
             z_baza: bool = True, z_zakladami: bool = True, korelacje: list | None = None) -> Wynik:
    wy = Wynik()
    staty = [s for s in staty if s not in ("czerwone", "spalone", "obrony")]
    po_stat: dict[str, list[Zdarzenie]] = {}
    for z in zdarzenia:
        po_stat.setdefault(z.statystyka, []).append(z)
    tyg = list(poniedzialki(od, do))
    for nr, pon in enumerate(tyg):
        if nr % co_ile_tygodni:
            continue
        d0 = np.datetime64(pon.isoformat(), "D")
        d1 = d0 + np.timedelta64(7 * co_ile_tygodni, "D")
        idx = np.nonzero((h.data >= d0) & (h.data < d1) & (h.data <= np.datetime64(do.isoformat(), "D")))[0]
        if len(idx) == 0:
            continue
        model = _model_tygodnia(h, d0, par, staty)
        for i in idx:
            liga = h.ligi[h.liga[i]]
            if czy_puchar(liga) and tylko_ligi_fd:
                continue
            g, a = int(h.g[i]), int(h.a[i])
            wiersz = h.wiersze[i]
            for s in staty:
                if s not in model.sily or np.isnan(h.staty[s][i]).any():
                    continue
                if not model.dostepna(s, g, a):
                    continue
                r = model.rozklad(s, liga, g, a)
                m = macierze(s, r, polowy=False)
                mb = macierze(s, model.rozklad(s, liga, None, None, liga, liga), polowy=False) if z_baza else None
                for z in po_stat.get(s, []):
                    if z.zakres == "1p" and np.isnan(h.staty[f"{s}_1p"][i]).any():
                        continue
                    wynik = rozlicz(z, wiersz)
                    if wynik in (RECZNIE,) or wynik == "Z":
                        continue
                    y = 1.0 if wynik in (W, PW) else 0.0
                    p = pewnosc_i_zwrot(szanse(z, m))[0]
                    wy.p.append(p)
                    wy.y.append(y)
                    wy.grupa.append(kal.grupa(z.statystyka, z.typ))
                    wy.zdarzenie.append(f"{z.statystyka}|{z.zakres}|{z.podmiot}|{z.typ}|{z.wybor}|{z.linia}")
                    if mb is not None:
                        wy.p_baza.append(pewnosc_i_zwrot(szanse(z, mb))[0])
                if s == "gole" and z_zakladami:
                    wy.zaklady += _zaklady(wiersz, m, liga)
    return wy


def _model_tygodnia(h: Historia, d0: np.datetime64, par: ty.Parametry, staty) -> ty.Model:
    m = ty.Model.__new__(ty.Model)
    m.h, m.dzien, m.par, m._p1 = h, d0, par, {}
    m.sily = {}
    for s in staty:
        f = sl.dopasuj(h, s, d0, par.c0.get(s), par.poltrwanie.get(s, sl.DOMYSLNE_POLTRWANIE))
        if f is not None:
            m.sily[s] = f
    return m


def _zaklady(w: dict, m, liga: str) -> list[dict]:
    """Zakłady na kursach zamknięcia: 1X2 (średnia rynku i Pinnacle), O/U 2,5 (średnia), AH (średnia)."""
    out = []
    g, a = float(w["gole_g"]), float(w["gole_a"])
    wynik = "1" if g > a else "2" if a > g else "X"
    for w_ in "1X2":
        p = pewnosc_i_zwrot(szanse(Z("gole", "mecz", "suma", "1x2", w_), m))[0]
        for zr, kol in (("srednia", f"kurs_{w_.lower()}"), ("pinnacle", f"pin_{w_.lower()}")):
            k = _f(w.get(kol, ""))
            if k:
                out.append({"rynek": "1X2", "zrodlo": zr, "p": p, "kurs": k, "zysk": (k - 1) if wynik == w_ else -1.0,
                            "liga": liga})
    for wy, kol, cond in (("pow", "kurs_pow25", g + a > 2.5), ("pon", "kurs_pon25", g + a < 2.5)):
        k = _f(w.get(kol, ""))
        if k:
            p = pewnosc_i_zwrot(szanse(Z("gole", "mecz", "suma", "ou", wy, 2.5), m))[0]
            out.append({"rynek": "O/U 2,5", "zrodlo": "srednia", "p": p, "kurs": k, "zysk": (k - 1) if cond else -1.0,
                        "liga": liga})
    try:
        lin = float(w.get("kurs_ah_linia", ""))
    except ValueError:
        lin = None
    if lin is not None:
        for strona, kol, l in (("1", "kurs_ah_g", lin), ("2", "kurs_ah_a", -lin)):
            k = _f(w.get(kol, ""))
            if not k:
                continue
            z = Z("gole", "mecz", "suma", "handicap_azj", strona, l)
            sz = szanse(z, m)
            p, _ = pewnosc_i_zwrot(sz)
            r = rozlicz(z, w)
            zysk = {W: k - 1, PW: (k - 1) / 2, "Z": 0.0, PP: -0.5, P: -1.0}.get(r)
            if zysk is not None:
                out.append({"rynek": "AH", "zrodlo": "srednia", "p": p, "kurs": k, "zysk": zysk, "liga": liga})
    return out


def logloss(p: np.ndarray, y: np.ndarray) -> float:
    p = np.clip(p, 1e-6, 1 - 1e-6)
    return float(-np.mean(y * np.log(p) + (1 - y) * np.log(1 - p)))


def brier(p: np.ndarray, y: np.ndarray) -> float:
    return float(np.mean((p - y) ** 2))


def miary(wy: Wynik) -> dict:
    p, y, g = np.array(wy.p), np.array(wy.y), np.array(wy.grupa)
    pb = np.array(wy.p_baza) if wy.p_baza else None
    out = {}
    for grp in sorted(set(g)):
        m = g == grp
        d = {"typow": int(m.sum()), "logloss": round(logloss(p[m], y[m]), 4), "brier": round(brier(p[m], y[m]), 4),
             "srednia_pewnosc": round(float(p[m].mean()), 4), "skutecznosc": round(float(y[m].mean()), 4)}
        if pb is not None:
            d["logloss_srednia_ligi"] = round(logloss(pb[m], y[m]), 4)
            d["brier_srednia_ligi"] = round(brier(pb[m], y[m]), 4)
        out[grp] = d
    return out


def roi(zaklady: list[dict], progi=(0.0, 0.05, 0.10)) -> list[dict]:
    out = []
    for rynek in sorted({z["rynek"] for z in zaklady}):
        for zr in sorted({z["zrodlo"] for z in zaklady if z["rynek"] == rynek}):
            zz = [z for z in zaklady if z["rynek"] == rynek and z["zrodlo"] == zr]
            for prog in progi:
                wyb = [z for z in zz if z["p"] * z["kurs"] - 1 > prog]
                n = len(wyb)
                zysk = sum(z["zysk"] for z in wyb)
                out.append({"rynek": rynek, "kursy": zr, "prog_value": prog, "zakladow": n,
                            "roi": round(zysk / n, 4) if n else None, "wszystkich_okazji": len(zz)})
    return out


def _strata(wy: Wynik) -> float:
    return logloss(np.array(wy.p), np.array(wy.y))


def dobierz(h: Historia, od: date, do: date, log) -> ty.Parametry:
    """Dobór c0 i półtrwania per statystyka oraz rozproszenia na sezonie treningowym (co 2 tygodnie)."""
    par = ty.Parametry()
    zd = zestaw_zdarzen()
    # 1. rozproszenie z reszt przewidywań „na dzień” (uczciwe, bez dopasowania w próbie)
    for s in ("rozne", "kartki", "strzaly", "celne", "faule"):
        xg, xa, mg, ma = [], [], [], []
        for pon in list(poniedzialki(od, do))[::2]:
            d0 = np.datetime64(pon.isoformat(), "D")
            f = sl.dopasuj(h, s, d0, par.c0[s], par.poltrwanie[s])
            if f is None:
                continue
            idx = np.nonzero((h.data >= d0) & (h.data < d0 + np.timedelta64(14, "D")))[0]
            for i in idx:
                if np.isnan(h.staty[s][i]).any():
                    continue
                mu = f.mu(h.ligi[h.liga[i]], int(h.g[i]), int(h.a[i]))
                xg.append(h.staty[s][i, 0]); xa.append(h.staty[s][i, 1]); mg.append(mu[0]); ma.append(mu[1])
        k, phi = sl.rozproszenie(np.array(xg), np.array(xa), np.array(mg), np.array(ma))
        par.k[s], par.phi[s] = k, phi
        log(f"rozproszenie {s}: k={k if k is None else round(k, 1)}, φ={phi if phi is None else round(phi, 1)}")
    par.k["czerwone"], par.phi["czerwone"] = None, None
    # 2. c0 i półtrwanie (siatka), osobno dla każdej statystyki
    for s in ("gole", "rozne", "kartki", "strzaly", "celne", "faule"):
        zs = [z for z in zd if z.statystyka == s and z.zakres == "mecz"]
        najl = None
        for c0 in (3.0, 6.0, 12.0):
            for pt in (120.0, 240.0, 480.0):
                p2 = replace(par, c0=dict(par.c0, **{s: c0}), poltrwanie=dict(par.poltrwanie, **{s: pt}))
                wy = przebieg(h, od, do, p2, zs, staty=[s], co_ile_tygodni=2, z_baza=False, z_zakladami=False)
                st = _strata(wy)
                if najl is None or st < najl[0]:
                    najl = (st, c0, pt)
        par.c0[s], par.poltrwanie[s] = najl[1], najl[2]
        log(f"siły {s}: c0={najl[1]}, półtrwanie={najl[2]} dni (log-loss {najl[0]:.4f})")
    # 3. ρ Dixona–Colesa i porównanie Poisson / ujemny dwumianowy dla kartek
    zg = [z for z in zd if z.statystyka == "gole" and z.zakres == "mecz" and z.typ in ("1x2", "btts", "ou")]
    najl = None
    for rho in (-0.12, -0.08, -0.04, 0.0):
        wy = przebieg(h, od, do, replace(par, rho=rho), zg, staty=["gole"], co_ile_tygodni=2, z_baza=False,
                      z_zakladami=False)
        st = _strata(wy)
        if najl is None or st < najl[0]:
            najl = (st, rho)
    par.rho = najl[1]
    log(f"ρ Dixona–Colesa: {par.rho}")
    zk = [z for z in zd if z.statystyka == "kartki"]
    wyniki = {}
    for nazwa, k in (("ujemny dwumianowy", par.k["kartki"]), ("Poisson", None)):
        wy = przebieg(h, od, do, replace(par, k=dict(par.k, kartki=k)), zk, staty=["kartki"], co_ile_tygodni=2,
                      z_baza=False, z_zakladami=False)
        wyniki[nazwa] = _strata(wy)
    log("kartki log-loss: " + ", ".join(f"{k} {v:.4f}" for k, v in wyniki.items()))
    if wyniki["Poisson"] < wyniki["ujemny dwumianowy"]:
        par.k["kartki"] = None
    par.zrodlo = f"backtest: dobór na {od}..{do}"
    par.kartki_porownanie = wyniki   # type: ignore[attr-defined]
    return par


def uruchom(root: str | Path = ".") -> int:
    r = Path(root)
    t0 = time.monotonic()
    log_l: list[str] = []

    def log(s: str) -> None:
        print(s, flush=True)
        log_l.append(s)

    h = hist.wczytaj(r)
    log(f"historia: {h.n} meczów, {len(h.druzyny)} drużyn")
    tr_od, tr_do = date(2024, 8, 1), date(2025, 5, 31)
    te_od, te_do = date(2025, 8, 1), date(2026, 5, 31)
    par = dobierz(h, tr_od, tr_do, log)
    log(f"dobór parametrów: {time.monotonic() - t0:.0f} s")
    wy = przebieg(h, te_od, te_do, par, zestaw_zdarzen())
    log(f"test 2025/26: {len(wy.p)} typów, {time.monotonic() - t0:.0f} s")
    mi = miary(wy)
    ro = roi(wy.zaklady)
    kosze = kal.koszyki(np.array(wy.p), np.array(wy.y), wy.grupa)
    korekta = kal.Korekta(kal.dopasuj_korekte(kosze), "backtest 2025/26", te_od.isoformat(), te_do.isoformat())
    # miary po korekcie (uwaga: korekta dopasowana na tym samym sezonie, więc to górna granica zysku)
    p_kor = np.array([korekta.zastosuj(p, g) for p, g in zip(wy.p, wy.grupa)])
    y = np.array(wy.y)
    g = np.array(wy.grupa)
    for grp in mi:
        m = g == grp
        mi[grp]["logloss_po_korekcie"] = round(logloss(p_kor[m], y[m]), 4)
    # korelacje kopuły symulatora (reszty modelu na sezonie treningowym)
    kor = sym.korelacje_z_historii(h, par, tr_od, tr_do)
    # zapis
    (r / "data/model").mkdir(parents=True, exist_ok=True)
    pd = {"zrodlo": par.zrodlo, "c0": par.c0, "poltrwanie": par.poltrwanie, "k": par.k, "phi": par.phi,
          "rho": par.rho, "waga_rynku": par.waga_rynku}
    (r / "data/model/parametry.json").write_text(json.dumps(pd, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    (r / "data/model/symulator.json").write_text(json.dumps(kor, ensure_ascii=False) + "\n", encoding="utf-8")
    bt = {"od": te_od.isoformat(), "do": te_do.isoformat(), "trening": [tr_od.isoformat(), tr_do.isoformat()],
          "miary": mi, "roi": ro, "kartki_logloss": getattr(par, "kartki_porownanie", {}),
          "typow": len(wy.p), "czas_s": round(time.monotonic() - t0)}
    (r / "data/model/backtest.json").write_text(json.dumps(bt, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    kd = r / "data/kalibracja"
    kal.zapisz_kosze(kosze, kd / "backtest-kosze.csv")
    korekta.zapisz(kd / "korekta.json")
    kal.tabela(kosze, kal.kosze_produkcji(kd / "rozliczone", "pewnosc"), kd / "tabela.csv", korekta)
    md = raport(bt, pd, korekta, kosze, log_l)
    (r / "reports/model").mkdir(parents=True, exist_ok=True)
    (r / "reports/model/backtest-2025-26.md").write_text(md, encoding="utf-8")
    print(md)
    return 0


def _tys(n: int) -> str:
    return f"{n:,}".replace(",", " ")


NAZWY_GRUP = {"wynik": "wynik (1X2, DC, AH)", "gole": "gole (O/U, BTTS)", "rozne": "rożne", "kartki": "kartki",
              "strzaly": "strzały", "celne": "celne", "faule": "faule"}


def raport(bt: dict, par: dict, korekta: kal.Korekta, kosze: dict, log_l: list[str]) -> str:
    l = ["# Backtest modelu: sezon 2025/26", "",
         "Prognozy co tydzień z meczów sprzed poniedziałku (bez wycieku przyszłości), ligi z football-data. "
         f"Parametry dobrane na sezonie 2024/25, ocena na {bt['od']}..{bt['do']}: **{_tys(bt['typow'])} typów**.", "",
         "## Trafność i porównanie ze średnią ligi", "",
         "Log-loss: im mniej, tym lepiej. „Średnia ligi” to ten sam rozkład bez sił drużyn (każdy mecz jak mecz "
         "dwóch przeciętnych drużyn tej ligi). Zysk modelu = o ile log-loss spada względem średniej ligi.", "",
         "| Grupa | Typów | Śr. pewność | Skuteczność | Log-loss | Średnia ligi | Zysk | Po korekcie |",
         "| --- | --- | --- | --- | --- | --- | --- | --- |"]
    for g, d in bt["miary"].items():
        zysk = (d["logloss_srednia_ligi"] - d["logloss"]) / d["logloss_srednia_ligi"]
        l.append(f"| {NAZWY_GRUP.get(g, g)} | {d['typow']} | {d['srednia_pewnosc']:.1%} | {d['skutecznosc']:.1%} | "
                 f"{d['logloss']:.4f} | {d['logloss_srednia_ligi']:.4f} | {zysk:+.1%} | {d['logloss_po_korekcie']:.4f} |")
    l += ["", "## Kalibracja (deklarowana pewność kontra skuteczność)", "",
          "| Grupa | " + " | ".join(f"{d * 10}–{d * 10 + 10}%" for d in range(10)) + " |",
          "| --- |" + " --- |" * 10]
    for g, t in sorted(kosze.items()):
        kom = []
        for d in range(10):
            s = t[d * kal.KOSZE // 10:(d + 1) * kal.KOSZE // 10].sum(axis=0)
            kom.append(f"{s[2] / s[0]:.0%} ({int(s[0])})" if s[0] >= 30 else "–")
        l.append(f"| {NAZWY_GRUP.get(g, g)} | " + " | ".join(kom) + " |")
    l += ["", "W komórce: faktyczna skuteczność typów z tego przedziału pewności (liczba typów). Idealnie "
          "skuteczność mieści się w przedziale. Korekta skali (logit p' = a + b·logit p):", "",
          "| Grupa | a | b | Typów |", "| --- | --- | --- | --- |"]
    for g, (a, b, n) in sorted(korekta.grupy.items()):
        l.append(f"| {NAZWY_GRUP.get(g, g)} | {a:+.3f} | {b:.3f} | {n} |")
    l += ["", "b < 1 oznacza, że model był zbyt pewny siebie i korekta ściąga pewności do środka.", "",
          "## ROI na kursach zamknięcia (sam model, bez rynku)", "",
          "Zakład 1j na każde zdarzenie z value powyżej progu, liczone na kursach zamknięcia z football-data "
          "(średnia rynku albo Pinnacle). Kursy zamknięcia to najtrudniejszy możliwy przeciwnik: model, który "
          "ich nie bije, nie musi być bezużyteczny przy kursach Superbetu, ale nie jest „maszynką do value”.", "",
          "| Rynek | Kursy | Próg value | Zakładów | ROI |", "| --- | --- | --- | --- | --- |"]
    for x in bt["roi"]:
        roi_s = "–" if x["roi"] is None else f"{x['roi']:+.1%}"
        l.append(f"| {x['rynek']} | {x['kursy']} | {x['prog_value']:.0%} | {x['zakladow']} | {roi_s} |")
    l += ["", "## Parametry wybrane na 2024/25", "", "```"] + log_l + ["```", ""]
    return "\n".join(l)
