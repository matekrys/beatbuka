"""Backtest kuponów (Etap 5) na sezonie 2025/26: ile kuponów w każdym przedziale wchodziło.

`python -m beatbuka.model.backtest_kuponow` (ręcznie, kilka minut). Uczciwie i tylko na danych, które są:
- pewność: model goli (parametry z data/model/parametry.json wybrane na 2024/25, siły co tydzień wyłącznie z meczów
  sprzed poniedziałku), bez kontroli rynkiem i bez korekty kalibracji (korekta była dopasowana na tym samym sezonie),
- rynki z kursami historycznymi: 1X2 i powyżej/poniżej 2,5 gola, kursy średnie rynku z football-data
  (Superbetu w historii nie ma; średnia jest zwykle nieco wyższa niż kurs Superbetu),
- kupony: ten sam algorytm co strona i kupony apki (kupony/cli.ts), co dzień po jednym najlepszym kuponie
  w przedziale z meczów tego dnia, ustawienia kuponów apki (bez betbuildera, value zdarzenia ≥ −5%).
Wynik: reports/model/kupony-2025-26.md.
"""
from __future__ import annotations

import json
import tempfile
import time
from collections import defaultdict
from datetime import date, datetime, timezone
from pathlib import Path

import numpy as np

from beatbuka import bramka as br
from beatbuka.model import historia as hist
from beatbuka.model import rynek as ry
from beatbuka.model import typy as ty
from beatbuka.model.backtest import _f, _model_tygodnia, poniedzialki
from beatbuka.model.historia import czy_puchar
from beatbuka.model.rozklady import macierze, pewnosc_i_zwrot, szanse
from beatbuka.rozliczenie import Zdarzenie

OD, DO = date(2025, 8, 1), date(2026, 5, 31)
R_1X2, R_OU = 547, 200734
RYNKI = {str(R_1X2): {"stat": "gole", "zakres": "mecz", "podmiot": "suma", "typ": "1x2", "grupa": "wynik", "nazwa": "Mecz"},
         str(R_OU): {"stat": "gole", "zakres": "mecz", "podmiot": "suma", "typ": "ou", "grupa": "gole", "nazwa": "Liczba goli"}}
WNIOSKI = [
    "1. **Z kontrolą rynkiem szansa kuponu jest w miarę uczciwa w przedziałach 3,5–5 i 5–10** (skuteczność 24,3% przy "
    "deklarowanych 27,3% i 18,0% przy 19,4%; różnice w granicach błędu losowego przy ~110 kuponach). W 2,5–3,5 kupony "
    "wchodziły rzadziej niż deklarowano (29,5% wobec 37,4%, ok. 1,8 błędu standardowego).",
    "2. **Bez kontroli rynkiem szansa jest wyraźnie zawyżona** (2,5–3,5: 30% wobec 45%, 5–10: 12% wobec 28%). Przy stałym "
    "kursie łącznym szansa kuponu = Π(1 + value) / kurs, więc algorytm szukający najwyższej szansy wybiera zdarzenia, "
    "w których model najbardziej odbiega od rynku, czyli tam, gdzie najczęściej się myli (klątwa zwycięzcy). "
    "Dlatego kupony apki biorą tylko zdarzenia z kontrolą rynkiem, a na stronie takie zdarzenia mają oznaczenie.",
    "3. **100+:** 0 trafień z 97 kuponów przy oczekiwanym ~1 trafieniu (A) jest zgodne z deklarowaną szansą ~1%; "
    "wariant B (0 z 210 przy oczekiwanych ~6) potwierdza zawyżanie bez rynku.",
    "4. **Bilans jest ujemny we wszystkich przedziałach** (ROI od −18% do −31% przy podatku 12%), także na kursach "
    "średnich rynku. Zgodnie z backtestem Etapu 3 sam model nie bije kursów zamknięcia; kupony mierzą szansę "
    "trafienia, a nie gwarantują zysku. Prawdziwy test to kupony apki rozliczane od dziś na kursach Superbetu.",
    "5. Algorytm przy tych dwóch rynkach składa krótkie kupony (średnio 1,2–1,8 zdarzenia poza 100+): pojedyncze "
    "zdarzenie z kursem 2,5–3,5 ma zwykle podobną szansę jak dwa zdarzenia po 1,6–1,9. Na pełnej ofercie (rożne, "
    "kartki, strzały) kupony są dłuższe.",
]
KOLUMNY = ["rynek", "wybor", "linia", "kurs", "combinable", "pewnosc", "uczciwy", "value", "value_12", "p_model",
           "p_rynek", "zwrot", "flagi", "pokrycia", "etykieta", "opis"]


def _bez_marzy(kursy: list[float | None]) -> list[float] | None:
    if not all(kursy):
        return None
    odw = [1 / k for k in kursy]  # type: ignore[operator]
    return [x / sum(odw) for x in odw]


def zbierz_mecze(root: Path, z_rynkiem: bool = False) -> tuple[list[dict], dict[str, dict[str, bool]]]:
    """Mecze 2025/26 z kursami: zdarzenia w formacie typy.json i wyniki zdarzeń (klucz → trafione).

    z_rynkiem: kontrola rynkiem jak w produkcji (typy.py): parametry dopasowane do szans rynku, połączone z modelem
    z wagą rynku, przy rozbieżności pewność ≤ p_rynek + 0,05, value > 25% bez potwierdzenia rynku odrzucone
    (flaga „podejrzane”). Rynek: Pinnacle zamknięcia dla 1X2, średnia rynku bez marży dla powyżej/poniżej 2,5
    (Pinnacle na gole w historii nie ma). Mecze bez kursów Pinnacle pomijamy (kupony apki wymagają kontroli rynkiem).
    """
    h = hist.wczytaj(root)
    par = ty.Parametry.wczytaj(root / "data/model/parametry.json")
    mecze, wyniki = [], {}
    for pon in poniedzialki(OD, DO):
        d0 = np.datetime64(pon.isoformat(), "D")
        idx = np.nonzero((h.data >= d0) & (h.data < d0 + np.timedelta64(7, "D")) & (h.data <= np.datetime64(DO.isoformat(), "D")))[0]
        if len(idx) == 0:
            continue
        model = _model_tygodnia(h, d0, par, ["gole"])
        for i in idx:
            liga = h.ligi[h.liga[i]]
            g, a = int(h.g[i]), int(h.a[i])
            w = h.wiersze[i]
            if czy_puchar(liga) or not model.dostepna("gole", g, a) or w.get("gole_g") in (None, ""):
                continue
            r = model.rozklad("gole", liga, g, a)
            p_ryn: dict[str, float] = {}
            if z_rynkiem:
                pin = _bez_marzy([_f(w.get(k, "")) for k in ("pin_1", "pin_x", "pin_2")])
                ou = _bez_marzy([_f(w.get(k, "")) for k in ("kurs_pow25", "kurs_pon25")])
                if pin is None:
                    continue
                rynek = {Zdarzenie("gole", "mecz", "suma", "1x2", x): pp for x, pp in zip("1X2", pin)}
                p_ryn = {f"{R_1X2}:{x}": pp for x, pp in zip("1X2", pin)}
                if ou:
                    rynek.update({Zdarzenie("gole", "mecz", "suma", "ou", x, 2.5): pp for x, pp in zip(("pow", "pon"), ou)})
                    p_ryn.update({f"{R_OU}:{x}": pp for x, pp in zip(("pow", "pon"), ou)})
                rr = ry.dopasuj_parametry("gole", r, rynek)
                if rr is None:
                    continue
                rozbiezne = ry.rozbieznosc("gole", r, rr[0]) > ry.PROG_ROZBIEZNOSCI
                r = ry.polacz(r, rr[0], par.waga_rynku.get("gole", 0.8))
            m = macierze("gole", r, polowy=False)

            def pewnosc(z: Zdarzenie, klucz: str, kurs: float) -> float | None:
                p = pewnosc_i_zwrot(szanse(z, m))[0]
                if not z_rynkiem:
                    return p
                pr = p_ryn.get(klucz)
                if rozbiezne:
                    p = min(p, pr + ty.MARGINES_ROZBIEZNOSCI if pr is not None else ty.MAX_BEZ_RYNKU)
                potw = pr is not None and pr * kurs - 1 >= ty.POTWIERDZENIE_RYNKU
                if p * kurs - 1 > ty.PROG_PODEJRZANE and not potw:
                    return None  # „podejrzane”: nie trafia do kuponów
                return p
            gg, ga = int(float(w["gole_g"])), int(float(w["gole_a"]))
            mid = f"{w['data']}-{i}"
            typy, traf = [], {}
            for wybor, kol, wygral in (("1", "kurs_1", gg > ga), ("X", "kurs_x", gg == ga), ("2", "kurs_2", gg < ga)):
                k = _f(w.get(kol, ""))
                p = pewnosc(Zdarzenie("gole", "mecz", "suma", "1x2", wybor), f"{R_1X2}:{wybor}", k) if k and k > 1.01 else None
                if k and k > 1.01 and p is not None:
                    typy.append([R_1X2, wybor, None, k, 0, round(p, 4), None, round(p * k - 1, 4), None, round(p, 4), None, 0, [], None,
                                 f"{w['gospodarz'] if wybor == '1' else w['gosc'] if wybor == '2' else 'Remis'}", ""])
                    traf[f"{R_1X2}:{wybor}"] = wygral
            for wybor, kol, wygral in (("pow", "kurs_pow25", gg + ga > 2.5), ("pon", "kurs_pon25", gg + ga < 2.5)):
                k = _f(w.get(kol, ""))
                p = pewnosc(Zdarzenie("gole", "mecz", "suma", "ou", wybor, 2.5), f"{R_OU}:{wybor}", k) if k and k > 1.01 else None
                if k and k > 1.01 and p is not None:
                    typy.append([R_OU, wybor, 2.5, k, 0, round(p, 4), None, round(p * k - 1, 4), None, round(p, 4), None, 0, [], None,
                                 f"Gole: {'powyżej' if wybor == 'pow' else 'poniżej'} 2,5", ""])
                    traf[f"{R_OU}:{wybor}"] = wygral
            if not typy:
                continue
            start = w.get("start_utc") or f"{w['data']}T15:00:00+00:00"
            mecze.append({"id": mid, "liga": liga, "start_utc": start.replace("+00:00", "Z"), "gospodarz": w["gospodarz"],
                          "gosc": w["gosc"], "symulator": None, "typy": typy})
            wyniki[mid] = traf
    return mecze, wyniki


def policz(mecze: list[dict], wyniki: dict, root: Path) -> dict:
    dni = sorted({m["start_utc"][:10] for m in mecze})
    zadania = [{"id": f"{d}|{p['id']}", "przedzial": p["nazwa"], "zlecenie_id": None, "podatek": 12,
                "filtr": {"od": p["od"], "do": p["do"], "okno": {"od": f"{d}T00:00:00Z", "do": f"{d}T23:59:59Z"},
                          "bezBrakuRynku": True, "betbuilder": False}}
               for d in dni for p in br.PRZEDZIALY_APKI]
    typy = {"format": 1, "wygenerowano": None, "kolumny_typu": KOLUMNY, "rynki": RYNKI, "symulator": None, "mecze": mecze}
    with tempfile.TemporaryDirectory() as kat:
        plik = Path(kat) / "typy.json"
        plik.write_text(json.dumps(typy), encoding="utf-8")
        t0 = time.monotonic()
        wynik = br.uruchom_cli(root, plik, zadania, datetime(2025, 7, 1, tzinfo=timezone.utc))
        czas = time.monotonic() - t0
    staty: dict[str, dict] = defaultdict(lambda: {"kupony": 0, "trafione": 0, "szansa": 0.0, "kurs": 0.0, "zdarzen": 0,
                                                  "bilans12": 0.0, "bilans0": 0.0, "dni_bez": 0})
    for w in wynik["wyniki"]:
        s = staty[w["przedzial"]]
        if not w["kupony"]:
            s["dni_bez"] += 1
            continue
        k = w["kupony"][0]
        trafiony = all(wyniki[z["mecz_id"]][z["typ"]] for z in k["zdarzenia"])
        s["kupony"] += 1
        s["trafione"] += trafiony
        s["szansa"] += k["szansa"]
        s["kurs"] += k["kurs"]
        s["zdarzen"] += len(k["zdarzenia"])
        s["bilans12"] += (0.88 * k["kurs"] if trafiony else 0) - 1
        s["bilans0"] += (k["kurs"] if trafiony else 0) - 1
    return {"dni": len(dni), "meczow": len(mecze), "czas_s": round(czas, 1), "przedzialy": dict(staty)}


def _tabela(w: dict) -> list[str]:
    L = [f"{w['dni']} dni, {w['meczow']} meczów.", "",
         "| Przedział | Kupony | Trafione | Skuteczność | Oczekiwana (śr. szansa) | Śr. kurs | Śr. zdarzeń | Bilans 12% | ROI 12% | Bilans 0% | Dni bez kuponu |",
         "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |"]
    f = lambda x, m=1: f"{x:,.{m}f}".replace(",", " ").replace(".", ",").replace("-", "−")
    pr = lambda x: f"{100 * x:.1f}%".replace(".", ",").replace("-", "−")
    for p in br.PRZEDZIALY_APKI:
        s = w["przedzialy"].get(p["nazwa"])
        if not s or not s["kupony"]:
            L.append(f"| {p['nazwa']} | 0 | – | – | – | – | – | – | – | – | {s['dni_bez'] if s else '–'} |")
            continue
        n = s["kupony"]
        L.append(f"| {p['nazwa']} | {n} | {s['trafione']} | {pr(s['trafione'] / n)} | {pr(s['szansa'] / n)} | {f(s['kurs'] / n, 2)} | "
                 f"{f(s['zdarzen'] / n)} | {f(s['bilans12'], 2)} j | {pr(s['bilans12'] / n)} | {f(s['bilans0'], 2)} j | {s['dni_bez']} |")
    return L


def raport(wr: dict, wm: dict) -> str:
    L = ["# Backtest kuponów (sezon 2025/26)", "",
         "Co dzień po jednym najlepszym kuponie w każdym przedziale, z meczów tego dnia (lig z football-data). Ten sam "
         "algorytm co strona i kupony apki (`kupony/cli.ts`), ustawienia kuponów apki: bez betbuildera, value zdarzenia ≥ −5%. "
         "Stawka 1 j na kupon; bilans 12%: wypłata 0,88 × kurs, bilans 0%: wypłata = kurs.", "",
         "**Na czym (uczciwie):** model goli z parametrami wybranymi na 2024/25 i siłami liczonymi co tydzień wyłącznie z meczów "
         "sprzed poniedziałku, bez korekty kalibracji (była dopasowana na tym samym sezonie). Rynki z kursami historycznymi: "
         "1X2 i powyżej/poniżej 2,5 gola. Grane po kursach średnich rynku z football-data: Superbetu w historii nie ma, a jego "
         "kursy są zwykle nieco niższe od średniej, więc bilans jest raczej górną granicą. Rożnych, kartek i betbuilderów "
         "ten backtest nie obejmuje (brak kursów historycznych).", "",
         "## A. Z kontrolą rynkiem (jak kupony apki w produkcji)", "",
         "Pewność jak w `typy.py`: parametry dopasowane do szans rynku (Pinnacle zamknięcia dla 1X2, średnia rynku bez marży "
         "dla goli 2,5), połączone z modelem z wagą rynku 0,8, przy rozbieżności pewność ≤ p_rynek + 0,05, zdarzenia "
         "„podejrzane” odrzucone. Kurs zamknięcia Pinnacle jest ostrzejszy niż poranna migawka w produkcji, więc ten "
         "wariant jest nieco optymistyczny.", ""] + _tabela(wr) + [
         "", "## B. Sam model, bez kontroli rynkiem", "",
         "Ten sam algorytm, pewność z samego modelu. Pokazuje, co dzieje się z kuponami złożonymi ze zdarzeń bez kontroli "
         "rynkiem (na stronie: oznaczenie „Bez kontroli rynkiem”).", ""] + _tabela(wm) + [
         "", "## Wnioski (przebieg z 2 grudnia 2026)", "", *WNIOSKI, "",
         f"Czas algorytmu: {wr['czas_s'] + wm['czas_s']:.1f} s na wszystkie dni i przedziały obu wariantów.".replace(".", ",", 1)]
    return "\n".join(L) + "\n"


def uruchom(root: str | Path = ".") -> int:
    r = Path(root)
    t0 = time.monotonic()
    wyn = {}
    for nazwa, z_rynkiem in (("z_rynkiem", True), ("sam_model", False)):
        mecze, wyniki = zbierz_mecze(r, z_rynkiem)
        print(f"{nazwa}: mecze z kursami {len(mecze)} ({time.monotonic() - t0:.0f} s)", flush=True)
        wyn[nazwa] = policz(mecze, wyniki, r)
    (r / "data/model").mkdir(parents=True, exist_ok=True)
    (r / "data/model/backtest-kuponow.json").write_text(json.dumps(wyn, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    md = raport(wyn["z_rynkiem"], wyn["sam_model"])
    (r / "reports/model/kupony-2025-26.md").write_text(md, encoding="utf-8")
    print(md)
    return 0


if __name__ == "__main__":
    raise SystemExit(uruchom())
