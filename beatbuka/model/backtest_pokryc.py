"""Backtest Modelu pokryć (pewność = średnia pokryć) kontra model statystyczny, sezon 2025/26.

`python -m beatbuka.model.backtest_pokryc` (ręcznie, w tle). Te same mecze lig z football-data, te same zdarzenia,
ta sama reguła rozliczenia; pokrycia i siły wyłącznie z meczów sprzed dnia meczu (siły: sprzed poniedziałku).
Kupony: ten sam algorytm co strona (kupony/cli.ts), rynki z kursami w historii (1X2, gole 2,5).
Wynik: reports/model/pokrycia-2025-26.md i data/model/backtest-pokryc.json.
"""
from __future__ import annotations

import json
import time
from datetime import date
from pathlib import Path

import numpy as np

from beatbuka.model import backtest as bt
from beatbuka.model import backtest_kuponow as bk
from beatbuka.model import historia as hist
from beatbuka.model import pokrycia as pk
from beatbuka.model import typy as ty
from beatbuka.model.historia import czy_puchar
from beatbuka.model.kalibracja import grupa
from beatbuka.model.rozklady import macierze, pewnosc_i_zwrot, szanse
from beatbuka.rozliczenie import PW, P, PP, W, Zdarzenie as Z, rozlicz

OD, DO = date(2025, 8, 1), date(2026, 5, 31)


def zdarzenia() -> list[Z]:
    e = [Z("gole", "mecz", "suma", "1x2", w) for w in "1X2"]
    e += [Z("gole", "mecz", "suma", "podwojna", w) for w in ("1X", "X2", "12")]
    e += [Z("gole", "mecz", "suma", "ou", w, l) for l in (1.5, 2.5, 3.5) for w in ("pow", "pon")]
    e += [Z("gole", "mecz", "suma", "btts", w) for w in ("tak", "nie")]
    e += [Z("rozne", "mecz", "suma", "ou", w, l) for l in (8.5, 9.5, 10.5) for w in ("pow", "pon")]
    e += [Z("kartki", "mecz", "suma", "ou", w, l) for l in (3.5, 4.5) for w in ("pow", "pon")]
    e += [Z("celne", "mecz", p, "ou", "pon", 4.5) for p in ("g", "a")]
    return e


def zbierz(h, par, log=print, od: date = OD, do: date = DO) -> dict:
    zd = zdarzenia()
    p_m, p_p, y, g = [], [], [], []
    for pon in bt.poniedzialki(od, do):
        d0 = np.datetime64(pon.isoformat(), "D")
        idx = np.nonzero((h.data >= d0) & (h.data < d0 + np.timedelta64(7, "D")) & (h.data >= np.datetime64(od.isoformat(), "D"))
                       & (h.data <= np.datetime64(do.isoformat(), "D")))[0]
        if not len(idx):
            continue
        model = bt._model_tygodnia(h, d0, par, ["gole", "rozne", "kartki", "celne"])
        for i in idx:
            liga = h.ligi[h.liga[i]]
            if czy_puchar(liga):
                continue
            gi, ai = int(h.g[i]), int(h.a[i])
            kont = pk.konteksty(h, gi, ai, h.data[i])
            mac = {}
            for z in zd:
                s = z.statystyka
                if np.isnan(h.staty[s][i]).any() or s not in model.sily or not model.dostepna(s, gi, ai):
                    continue
                r = rozlicz(z, h.wiersze[i])
                if r not in (W, PW, P, PP):
                    continue
                sp = pk.okna(z, kont)[1]
                if sp is None:
                    continue
                if s not in mac:
                    mac[s] = macierze(s, model.rozklad(s, liga, gi, ai), polowy=False)
                p_m.append(pewnosc_i_zwrot(szanse(z, mac[s]))[0])
                p_p.append(sp)
                y.append(1.0 if r in (W, PW) else 0.0)
                g.append(grupa(s, z.typ))
        log(f"pokrycia: tydzień {pon}, zdarzeń {len(y)}")
    return {"p_model": np.array(p_m), "p_pokrycia": np.array(p_p), "y": np.array(y), "grupa": np.array(g)}


def kalibracja(p: np.ndarray, y: np.ndarray) -> list[dict]:
    out = []
    for d in range(10):
        m = (p >= d / 10) & ((p < (d + 1) / 10) if d < 9 else (p <= 1))
        if m.sum():
            out.append({"przedzial": f"{d * 10}–{d * 10 + 10}%", "typow": int(m.sum()),
                        "srednia_pewnosc": round(float(p[m].mean()), 4), "skutecznosc": round(float(y[m].mean()), 4)})
    return out


def uruchom(root: str | Path = ".") -> int:
    r = Path(root)
    t0 = time.monotonic()
    h = hist.wczytaj(r)
    par = ty.Parametry.wczytaj(r / "data/model/parametry.json")
    d = zbierz(h, par)
    y = d["y"]
    wyn = {"typow": int(len(y)), "modele": {}}
    for nazwa, p in (("statystyczny", d["p_model"]), ("pokrycia", d["p_pokrycia"])):
        wyn["modele"][nazwa] = {"kalibracja": kalibracja(p, y), "brier": round(bt.brier(p, y), 4),
                                "logloss": round(bt.logloss(p, y), 4),
                                "prog70": {"typow": int((p >= 0.7).sum()),
                                           "skutecznosc": round(float(y[p >= 0.7].mean()), 4) if (p >= 0.7).any() else None}}
    print(f"kalibracja gotowa ({time.monotonic() - t0:.0f} s)", flush=True)
    kup = {}
    for nazwa, kw in (("pokrycia", {"pokrycia": True}), ("statystyczny", {}), ("statystyczny_z_rynkiem", {"z_rynkiem": True})):
        mecze, wyniki = bk.zbierz_mecze(r, **kw)
        kup[nazwa] = bk.policz(mecze, wyniki, r)
        kup[nazwa].pop("kupony", None)
        print(f"kupony {nazwa} ({time.monotonic() - t0:.0f} s)", flush=True)
    wyn["kupony"] = kup
    (r / "data/model/backtest-pokryc.json").write_text(json.dumps(wyn, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    md = raport(wyn)
    (r / "reports/model/pokrycia-2025-26.md").write_text(md, encoding="utf-8")
    print(md)
    return 0


def _pr(x) -> str:
    return "–" if x is None else f"{x:.1%}".replace(".", ",")


def raport(w: dict) -> str:
    ms, mp = w["modele"]["statystyczny"], w["modele"]["pokrycia"]
    l = ["# Model pokryć kontra model statystyczny (sezon 2025/26)", "",
         f"Te same mecze lig z football-data i te same {w['typow']:,} zdarzenia (1X2, podwójna szansa, gole 1,5/2,5/3,5, "
         "BTTS, rożne 8,5–10,5, kartki 3,5/4,5, celne drużyny poniżej 4,5). Bez wycieku przyszłości. Model statystyczny "
         "bez rynku i bez korekty kalibracji, Model pokryć: średnia pokryć z okien f5, f10, dw5, dw10, H2H (od 3 meczów), "
         "górna połowa.".replace(",", " ", 1), "",
         "## Kalibracja: zapowiadana pewność kontra skuteczność", "",
         "| Przedział | Statystyczny: typów | zapowiedź | skuteczność | Pokryć: typów | zapowiedź | skuteczność |",
         "| --- | --- | --- | --- | --- | --- | --- |"]
    ks = {x["przedzial"]: x for x in ms["kalibracja"]}
    kp = {x["przedzial"]: x for x in mp["kalibracja"]}
    for dd in range(10):
        k = f"{dd * 10}–{dd * 10 + 10}%"
        a, b = ks.get(k), kp.get(k)
        fa = f"{a['typow']} | {_pr(a['srednia_pewnosc'])} | {_pr(a['skutecznosc'])}" if a else "– | – | –"
        fb = f"{b['typow']} | {_pr(b['srednia_pewnosc'])} | {_pr(b['skutecznosc'])}" if b else "– | – | –"
        l.append(f"| {k} | {fa} | {fb} |")
    l += ["", f"Brier: statystyczny {ms['brier']:.4f}, pokryć {mp['brier']:.4f}. Log-loss: statystyczny {ms['logloss']:.4f}, "
          f"pokryć {mp['logloss']:.4f} (pokrycia dają czasem 0% albo 100%, co log-loss mocno karze). Mniej = lepiej.", "",
          f"Pewność ≥ 70%: statystyczny {ms['prog70']['typow']} typów, skuteczność {_pr(ms['prog70']['skutecznosc'])}; "
          f"pokryć {mp['prog70']['typow']} typów, skuteczność {_pr(mp['prog70']['skutecznosc'])}.", "",
          "## Kupony (algorytm strony, kursy średnie rynku z football-data, 1X2 i gole 2,5, podatek 12%)", "",
          "| Model | Przedział | Kuponów | Trafione | Skuteczność | Śr. zapowiedź | Bilans (j) |", "| --- | --- | --- | --- | --- | --- | --- |"]
    for nazwa, opis in (("pokrycia", "Pokryć"), ("statystyczny", "Statystyczny"), ("statystyczny_z_rynkiem", "Statystyczny + rynek")):
        for prz, s in w["kupony"][nazwa]["przedzialy"].items():
            n = s["kupony"]
            l.append(f"| {opis} | {prz} | {n} | {s['trafione']} | {_pr(s['trafione'] / n if n else None)} | "
                     f"{_pr(s['szansa'] / n if n else None)} | {s['bilans12']:+.1f} |".replace(".", ","))
    return "\n".join(l) + "\n"


if __name__ == "__main__":
    raise SystemExit(uruchom())


# ---------------------------------------------------------------- wariant B: pokrycia w pewności modelu
EPS = 0.02          # pokrycia 0% / 100% obcinamy do 2% / 98% przed logitem (logit nieskończony)


def _logit(p):
    p = np.clip(p, EPS, 1 - EPS)
    return np.log(p / (1 - p))


def dopasuj_mieszanie(pm: np.ndarray, pp: np.ndarray, y: np.ndarray) -> tuple[float, float]:
    """logit p = a·logit(p_model) + b·logit(pokrycia), metoda największej wiarygodności (bez wyrazu wolnego)."""
    from scipy.optimize import minimize
    x1, x2 = _logit(pm), _logit(pp)

    def nll(ab):
        q = np.clip(1 / (1 + np.exp(-(ab[0] * x1 + ab[1] * x2))), 1e-9, 1 - 1e-9)
        return -np.sum(y * np.log(q) + (1 - y) * np.log(1 - q))

    r = minimize(nll, np.array([1.0, 0.0]), method="L-BFGS-B")
    return float(r.x[0]), float(r.x[1])


def mieszaj(pm, pp, a: float, b: float):
    return 1 / (1 + np.exp(-(a * _logit(pm) + b * _logit(pp))))


def uruchom_mieszanie(root: str | Path = ".") -> int:
    r = Path(root)
    h = hist.wczytaj(r)
    par = ty.Parametry.wczytaj(r / "data/model/parametry.json")
    tr = zbierz(h, par, od=date(2024, 8, 1), do=date(2025, 5, 31))
    te = zbierz(h, par)
    a, b = dopasuj_mieszanie(tr["p_model"], tr["p_pokrycia"], tr["y"])
    # kontrola: samo ściągnięcie modelu (bez pokryć), żeby oddzielić zysk z pokryć od zysku z kalibracji
    from scipy.optimize import minimize_scalar
    x1 = _logit(tr["p_model"])
    a0 = float(minimize_scalar(lambda c: -np.sum(tr["y"] * np.log(np.clip(1 / (1 + np.exp(-c * x1)), 1e-9, 1))
                                                 + (1 - tr["y"]) * np.log(np.clip(1 - 1 / (1 + np.exp(-c * x1)), 1e-9, 1))),
                                bounds=(0.3, 2.0), method="bounded").x)
    y = te["y"]
    stara, nowa = te["p_model"], mieszaj(te["p_model"], te["p_pokrycia"], a, b)
    kontrola = mieszaj(te["p_model"], te["p_pokrycia"], a0, 0.0)
    wyn = {"a": round(a, 4), "b": round(b, 4), "a_samo_sciagniecie": round(a0, 4), "trening": int(len(tr["y"])), "test": int(len(y))}
    for nazwa, p in (("stara", stara), ("nowa", nowa), ("samo_sciagniecie", kontrola)):
        wyn[nazwa] = {"kalibracja": kalibracja(p, y), "brier": round(bt.brier(p, y), 5), "logloss": round(bt.logloss(p, y), 5),
                      "prog70": {"typow": int((p >= 0.7).sum()), "skutecznosc": round(float(y[p >= 0.7].mean()), 4)}}
    wyn["pula70"] = {"weszly": int(((nowa >= 0.7) & (stara < 0.7)).sum()), "wypadly": int(((nowa < 0.7) & (stara >= 0.7)).sum()),
                     "skutecznosc_weszly": round(float(y[(nowa >= 0.7) & (stara < 0.7)].mean()), 4),
                     "skutecznosc_wypadly": round(float(y[(nowa < 0.7) & (stara >= 0.7)].mean()), 4)}
    (r / "data/model/mieszanie-pokryc.json").write_text(json.dumps(wyn, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(json.dumps(wyn, ensure_ascii=False, indent=1))
    return 0
