"""Porównanie modelu z wariantem „pokrycia_v1” (algorytm wcześniejszej apki autora, odtworzony z opisu).

pokrycia_v1, dla zdarzenia w meczu:
- okna gospodarza: f5, f10 (ostatnie mecze z bieżącego i poprzedniego sezonu), dw5, dw10 (tylko u siebie),
  okna gościa: f5, f10, dw5, dw10 (tylko na wyjeździe), H2H z całej historii (tylko gdy n ≥ 3),
- w każdym oknie trafienia wygładzone Laplace'em: (traf + 1) / (n + 2),
- pewność = minimum po wszystkich oknach obu drużyn (najsłabsze ogniwo); bez f5 albo f10 pewność = 0,
- kandydat do kuponu: pewność ≥ 0,70; kupon maksymalizuje iloczyn pewności przy kursie w przedziale.

Ten sam sezon (2025/26), te same mecze, te same zdarzenia i ta sama funkcja rozliczenia dla obu wariantów.
Kupony liczymy tylko na rynkach, które mają kursy w historii (1X2, O/U 2,5, handicap azjatycki: kursy
zamknięcia, średnia rynku z football-data), bez podatku.
"""
from __future__ import annotations

import json
import math
from collections import defaultdict
from dataclasses import dataclass
from datetime import date
from pathlib import Path

import numpy as np

from beatbuka.model import backtest as bt
from beatbuka.model import historia as hist
from beatbuka.model import typy as ty
from beatbuka.model.historia import Historia, czy_puchar, z_perspektywy
from beatbuka.model.rozklady import macierze, pewnosc_i_zwrot, szanse
from beatbuka.rozliczenie import P, PP, PW, RECZNIE, W, Zdarzenie, kurs_po_rozliczeniu, rozlicz

Z = Zdarzenie
PROG = 0.70
PRZEDZIALY = ((2.5, 3.5), (3.5, 5.0), (5.0, 10.0))


def zdarzenia_porownania() -> list[Zdarzenie]:
    e = [Z("gole", "mecz", "suma", "1x2", w) for w in "1X2"]
    e += [Z("gole", "mecz", "suma", "podwojna", w) for w in ("1X", "X2", "12")]
    e += [Z("gole", "mecz", "suma", "ou", w, l) for l in (0.5, 1.5, 2.5, 3.5) for w in ("pow", "pon")]
    e += [Z("gole", "mecz", "suma", "btts", w) for w in ("tak", "nie")]
    e += [Z("gole", "mecz", p, "ou", "pow", 0.5) for p in ("g", "a")]
    e += [Z("rozne", "mecz", "suma", "ou", w, l) for l in (7.5, 8.5, 9.5, 10.5, 11.5) for w in ("pow", "pon")]
    e += [Z("rozne", "mecz", p, "ou", "pow", l) for p in ("g", "a") for l in (2.5, 3.5, 4.5)]
    e += [Z("kartki", "mecz", "suma", "ou", w, l) for l in (2.5, 3.5, 4.5, 5.5) for w in ("pow", "pon")]
    return e


def _sezon_od(d: np.datetime64) -> np.datetime64:
    """Początek poprzedniego sezonu (1 lipca) względem daty meczu."""
    y = int(str(d)[:4])
    m = int(str(d)[5:7])
    start = y if m >= 7 else y - 1
    return np.datetime64(f"{start - 1}-07-01", "D")


@dataclass
class OknaMeczu:
    g_wszystkie: list[dict]
    g_dom: list[dict]
    a_wszystkie: list[dict]
    a_wyj: list[dict]
    h2h: list[dict]


def okna(h: Historia, i: int) -> OknaMeczu:
    d = h.data[i]
    od = _sezon_od(d)
    dg, da = int(h.g[i]), int(h.a[i])
    gw, gd, aw, aww, hh = [], [], [], [], []
    for j in h.mecze_druzyny(dg, d)[::-1]:
        dom = int(h.g[j]) == dg
        w = z_perspektywy(h.wiersze[j], not dom)
        if h.data[j] >= od:
            gw.append(w)
            if dom:
                gd.append(w)
        if da in (int(h.g[j]), int(h.a[j])):
            hh.append(w)
    for j in h.mecze_druzyny(da, d)[::-1]:
        if h.data[j] < od:
            break
        wyj = int(h.a[j]) == da
        w = z_perspektywy(h.wiersze[j], not wyj)
        aw.append(w)
        if wyj:
            aww.append(w)
    return OknaMeczu(gw, gd, aw, aww, hh)


def _traf(z: Zdarzenie, wiersze: list[dict], ile: int | None) -> tuple[int, int]:
    t = n = 0
    for w in wiersze:
        r = rozlicz(z, w)
        if r in (RECZNIE, "Z"):
            continue
        n += 1
        t += r in (W, PW)
        if ile is not None and n >= ile:
            break
    return t, n


def pewnosc_v1(z: Zdarzenie, o: OknaMeczu) -> float:
    wart = []
    for wiersze, obowiazkowe in ((o.g_wszystkie, True), (o.a_wszystkie, True)):
        for ile in (5, 10):
            t, n = _traf(z, wiersze, ile)
            if n == 0:
                return 0.0
            wart.append((t + 1) / (n + 2))
    for wiersze in (o.g_dom, o.a_wyj):
        for ile in (5, 10):
            t, n = _traf(z, wiersze, ile)
            if n:
                wart.append((t + 1) / (n + 2))
    t, n = _traf(z, o.h2h, None)
    if n >= 3:
        wart.append((t + 1) / (n + 2))
    return min(wart)


def _kurs(w: dict, z: Zdarzenie) -> float | None:
    if z.statystyka != "gole" or z.zakres != "mecz" or z.podmiot != "suma":
        return None
    if z.typ == "1x2":
        return bt._f(w.get(f"kurs_{z.wybor.lower()}", ""))
    if z.typ == "podwojna":
        # kurs podwójnej szansy wyliczony z kursów zamknięcia 1X2 (marża przeniesiona, jak u buków)
        k = [bt._f(w.get(f"kurs_{x.lower()}", "")) for x in z.wybor]
        return round(1 / sum(1 / x for x in k), 3) if all(k) else None
    if z.typ == "ou" and z.linia == 2.5:
        return bt._f(w.get("kurs_pow25" if z.wybor == "pow" else "kurs_pon25", ""))
    return None


def zbierz(h: Historia, od: date, do: date, par: ty.Parametry, log=print) -> list[dict]:
    zd = zdarzenia_porownania()
    po_stat = defaultdict(list)
    for z in zd:
        po_stat[z.statystyka].append(z)
    out = []
    for pon in bt.poniedzialki(od, do):
        d0 = np.datetime64(pon.isoformat(), "D")
        idx = np.nonzero((h.data >= d0) & (h.data < d0 + np.timedelta64(7, "D")))[0]
        if not len(idx):
            continue
        model = bt._model_tygodnia(h, d0, par, ["gole", "rozne", "kartki"])
        for i in idx:
            liga = h.ligi[h.liga[i]]
            if czy_puchar(liga):
                continue
            g, a = int(h.g[i]), int(h.a[i])
            w = h.wiersze[i]
            ok = okna(h, i)
            # AH z kursem zamknięcia jako dodatkowe zdarzenia (tylko kupony)
            dod = []
            try:
                lin = float(w.get("kurs_ah_linia", ""))
                dod = [(Z("gole", "mecz", "suma", "handicap_azj", "1", lin), bt._f(w.get("kurs_ah_g", ""))),
                       (Z("gole", "mecz", "suma", "handicap_azj", "2", -lin), bt._f(w.get("kurs_ah_a", "")))]
            except ValueError:
                pass
            for s, lista in po_stat.items():
                if s not in model.sily or np.isnan(h.staty[s][i]).any() or not model.dostepna(s, g, a):
                    continue
                m = macierze(s, model.rozklad(s, liga, g, a), polowy=False)
                el = [(z, _kurs(w, z)) for z in lista] + (dod if s == "gole" else [])
                for z, kurs in el:
                    wynik = rozlicz(z, w)
                    if wynik == RECZNIE:
                        continue
                    out.append({"data": str(h.data[i]), "mecz": int(i), "grupa": z.statystyka, "z": z,
                                "p": pewnosc_i_zwrot(szanse(z, m))[0], "v1": pewnosc_v1(z, ok),
                                "wynik": wynik, "kurs": kurs})
        log(f"porównanie: tydzień {pon}, zdarzeń {len(out)}")
    return out


def _kal(p: np.ndarray, y: np.ndarray) -> list[tuple[str, int, float, float]]:
    out = []
    for d in range(10):
        m = (p >= d / 10) & (p < (d + 1) / 10 if d < 9 else p <= 1)
        if m.sum():
            out.append((f"{d * 10}–{d * 10 + 10}%", int(m.sum()), float(p[m].mean()), float(y[m].mean())))
    return out


def beam(kand: list[dict], lo: float, hi: float, klucz: str, szer: int = 200, maks: int = 8) -> list[dict] | None:
    """Kupon o największym iloczynie pewności z kursem w [lo, hi]; jedno zdarzenie na mecz."""
    kand = sorted(kand, key=lambda x: -x[klucz])[:60]
    stan = [((), 1.0, 1.0, frozenset())]
    najl = None
    for _ in range(maks):
        nowe = []
        for wyb, kurs, p, mecze in stan:
            for j, c in enumerate(kand):
                if c["mecz"] in mecze or (wyb and j <= wyb[-1]):
                    continue
                k2, p2 = kurs * c["kurs"], p * c[klucz]
                if k2 > hi:
                    continue
                el = (wyb + (j,), k2, p2, mecze | {c["mecz"]})
                if k2 >= lo and (najl is None or p2 > najl[2]):
                    najl = el
                nowe.append(el)
        if not nowe:
            break
        nowe.sort(key=lambda x: -x[2])
        stan = nowe[:szer]
    return None if najl is None else [kand[j] for j in najl[0]]


def kupony(rek: list[dict]) -> dict:
    """Jeden kupon na dzień meczowy w każdym przedziale, dla każdego wariantu. Rozliczenie na kursach zamknięcia."""
    po_dniu = defaultdict(list)
    for r in rek:
        if r["kurs"]:
            po_dniu[r["data"]].append(r)
    warianty = {
        "model": lambda r: r["p"] * r["kurs"] - 1 >= -0.05 and r["p"] >= 0.5,
        "pokrycia_v1": lambda r: r["v1"] >= PROG,
        "hybryda (model + v1 ≥ 0,60)": lambda r: r["p"] * r["kurs"] - 1 >= -0.05 and r["p"] >= 0.5 and r["v1"] >= 0.60,
    }
    klucze = {"model": "p", "pokrycia_v1": "v1", "hybryda (model + v1 ≥ 0,60)": "p"}
    out = {}
    for nazwa, filtr in warianty.items():
        for lo, hi in PRZEDZIALY:
            n = wyg = 0
            zysk = 0.0
            for dzien, rr in sorted(po_dniu.items()):
                k = beam([r for r in rr if filtr(r)], lo, hi, klucze[nazwa])
                if not k:
                    continue
                n += 1
                mn = 1.0
                for c in k:
                    mn *= kurs_po_rozliczeniu(c["wynik"], c["kurs"])
                zysk += mn - 1
                wyg += mn > 0
            out[f"{nazwa}|{lo}-{hi}"] = {"kuponow": n, "wygrane": wyg, "roi": round(zysk / n, 4) if n else None}
    return out


def raport(rek: list[dict]) -> tuple[str, dict]:
    y = np.array([1.0 if r["wynik"] in (W, PW) else 0.0 for r in rek if r["wynik"] != "Z"])
    p = np.array([r["p"] for r in rek if r["wynik"] != "Z"])
    v = np.array([r["v1"] for r in rek if r["wynik"] != "Z"])
    g = np.array([r["grupa"] for r in rek if r["wynik"] != "Z"])
    wyn: dict = {"zdarzen": int(len(y))}
    l = ["# Model kontra pokrycia_v1 (sezon 2025/26)", "",
         f"Te same mecze (ligi z football-data), te same {len(y):,} zdarzenia (gole, rożne, kartki), ta sama reguła "
         "rozliczenia. Model: prognoza z sił drużyn z meczów sprzed tygodnia, bez rynku i bez korekty kalibracji. "
         "pokrycia_v1: minimum wygładzonych okien (f5, f10, dom/wyjazd 5 i 10, H2H przy n ≥ 3).".replace(",", " ", 1), "",
         "## Kalibracja", "", "| Przedział | Model: typów | Model: śr. pewność | Model: skuteczność | v1: typów | v1: śr. pewność | v1: skuteczność |",
         "| --- | --- | --- | --- | --- | --- | --- |"]
    km, kv = {x[0]: x for x in _kal(p, y)}, {x[0]: x for x in _kal(v, y)}
    for d in range(10):
        key = f"{d * 10}–{d * 10 + 10}%"
        a, b = km.get(key), kv.get(key)
        fa = f"{a[1]} | {a[2]:.1%} | {a[3]:.1%}" if a else "– | – | –"
        fb = f"{b[1]} | {b[2]:.1%} | {b[3]:.1%}" if b else "– | – | –"
        l.append(f"| {key} | {fa} | {fb} |")
    ll_m, ll_v = bt.logloss(p, y), bt.logloss(v, y)
    wyn["logloss"] = {"model": round(ll_m, 4), "v1": round(ll_v, 4)}
    wyn["brier"] = {"model": round(bt.brier(p, y), 4), "v1": round(bt.brier(v, y), 4)}
    l += ["", f"Log-loss: model **{ll_m:.4f}**, v1 **{ll_v:.4f}**. Brier: model {wyn['brier']['model']:.4f}, "
          f"v1 {wyn['brier']['v1']:.4f} (mniej = lepiej).", "",
          "## Typy z pewnością ≥ 70%", "", "| Wariant | Grupa | Typów | Skuteczność | Śr. pewność |", "| --- | --- | --- | --- | --- |"]
    wyn["prog70"] = {}
    for nazwa, maska in (("model", p >= PROG), ("pokrycia_v1", v >= PROG), ("hybryda: model ≥ 70% i v1 ≥ 60%", (p >= PROG) & (v >= 0.6)),
                         ("oba ≥ 70%", (p >= PROG) & (v >= PROG))):
        for grp in ("gole", "rozne", "kartki", "razem"):
            m = maska & ((g == grp) if grp != "razem" else True)
            n = int(m.sum())
            if not n:
                continue
            sk, sp = float(y[m].mean()), float((p if nazwa != "pokrycia_v1" else v)[m].mean())
            wyn["prog70"][f"{nazwa}|{grp}"] = {"typow": n, "skutecznosc": round(sk, 4), "pewnosc": round(sp, 4)}
            l.append(f"| {nazwa} | {grp} | {n} | {sk:.1%} | {sp:.1%} |")
    kup = kupony(rek)
    wyn["kupony"] = kup
    l += ["", "## Kupony na kursach zamknięcia (jeden kupon dziennie w przedziale, bez podatku)", "",
          "Rynki z kursami w historii: 1X2, podwójna szansa (kurs wyliczony z kursów 1X2), O/U 2,5 i handicap "
          "azjatycki, średnia rynku z football-data. Jedno zdarzenie na mecz (bez betbuilderów). Wysokie "
          "pewności v1 (np. powyżej 1,5 gola, rożne) nie mają kursów w historii, więc ten test jest dla v1 trudny.", "",
          "| Wariant | Przedział | Kuponów | Wygrane | ROI |", "| --- | --- | --- | --- | --- |"]
    for k, x in kup.items():
        nazwa, prz = k.split("|")
        roi = "–" if x["roi"] is None else f"{x['roi']:+.1%}"
        l.append(f"| {nazwa} | {prz.replace('-', '–').replace('.', ',')} | {x['kuponow']} | {x['wygrane']} | {roi} |")
    return "\n".join(l) + "\n", wyn


def uruchom(root: str | Path = ".") -> int:
    r = Path(root)
    h = hist.wczytaj(r)
    par = ty.Parametry.wczytaj(r / "data/model/parametry.json")
    rek = zbierz(h, date(2025, 8, 1), date(2026, 5, 31), par)
    md, wyn = raport(rek)
    (r / "reports/model").mkdir(parents=True, exist_ok=True)
    (r / "reports/model/porownanie-v1-2025-26.md").write_text(md, encoding="utf-8")
    (r / "data/model/porownanie-v1.json").write_text(json.dumps(wyn, ensure_ascii=False, indent=1) + "\n",
                                                     encoding="utf-8")
    print(md)
    return 0
