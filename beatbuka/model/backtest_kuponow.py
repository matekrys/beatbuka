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
from beatbuka.model import pokrycia as pkm
from beatbuka.model import rynek as ry
from beatbuka.model import typy as ty
from beatbuka.model.backtest import _f, _model_tygodnia, poniedzialki
from beatbuka.model.historia import czy_puchar
from beatbuka.model.rozklady import macierze, pewnosc_i_zwrot, szanse
from beatbuka.rozliczenie import Zdarzenie

# Przedziały backtestu kuponów (kupony apki do 2026-12-10). Od 2026-12-11 apka ma cele kursu (bramka.CELE_APKI),
# a backtest zostaje przy przedziałach, żeby wyniki w raporcie były porównywalne.
PRZEDZIALY_BACKTESTU = [
    {"id": "2.5-3.5", "nazwa": "2,5–3,5", "od": 2.5, "do": 3.5},
    {"id": "3.5-5", "nazwa": "3,5–5", "od": 3.5, "do": 5},
    {"id": "5-10", "nazwa": "5–10", "od": 5, "do": 10},
    {"id": "100+", "nazwa": "100+", "od": 100, "do": None},
]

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


def zbierz_mecze(root: Path, z_rynkiem: bool = False, od: date = OD, do: date = DO,
                 pokrycia: bool = False) -> tuple[list[dict], dict[str, dict[str, bool]]]:
    """Mecze 2025/26 z kursami: zdarzenia w formacie typy.json i wyniki zdarzeń (klucz → trafione).

    z_rynkiem: kontrola rynkiem jak w produkcji (typy.py): parametry dopasowane do szans rynku, połączone z modelem
    z wagą rynku, przy rozbieżności pewność ≤ p_rynek + 0,05, value > 25% bez potwierdzenia rynku odrzucone
    (flaga „podejrzane”). Rynek: Pinnacle zamknięcia dla 1X2, średnia rynku bez marży dla powyżej/poniżej 2,5
    (Pinnacle na gole w historii nie ma). Mecze bez kursów Pinnacle pomijamy (kupony apki wymagają kontroli rynkiem).
    """
    h = hist.wczytaj(root)
    par = ty.Parametry.wczytaj(root / "data/model/parametry.json")
    mecze, wyniki = [], {}
    for pon in poniedzialki(od, do):
        d0 = np.datetime64(pon.isoformat(), "D")
        idx = np.nonzero((h.data >= d0) & (h.data < d0 + np.timedelta64(7, "D")) & (h.data >= np.datetime64(od.isoformat(), "D"))
                         & (h.data <= np.datetime64(do.isoformat(), "D")))[0]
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

            kont = pkm.konteksty(h, g, a, h.data[i]) if pokrycia else None

            def pewnosc(z: Zdarzenie, klucz: str, kurs: float) -> float | None:
                if pokrycia:
                    return pkm.okna(z, kont)[1]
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
                          # bez progu pewności 70% (kupony w produkcji go mają): przy 1X2 i golach 2,5 prawie nie ma
                          # zdarzeń ≥ 70% z value ≥ −5%, backtest z progiem dałby pojedyncze kupony w sezonie
                          # rynki backtestu to tylko 1X2 i gole 2,5: limit 2 zdarzeń z jednej statystyki (2026-12-11)
                          # zrobiłby z 5–10 i 100+ puste przedziały, więc backtest liczy bez niego
                          "bezBrakuRynku": True, "betbuilder": False, "maksNaStatystyke": 0}}
               for d in dni for p in PRZEDZIALY_BACKTESTU]
    typy = {"format": 1, "wygenerowano": None, "kolumny_typu": KOLUMNY, "rynki": RYNKI, "symulator": None, "mecze": mecze}
    with tempfile.TemporaryDirectory() as kat:
        plik = Path(kat) / "typy.json"
        plik.write_text(json.dumps(typy), encoding="utf-8")
        t0 = time.monotonic()
        wynik = br.uruchom_cli(root, plik, zadania, datetime(2000, 1, 1, tzinfo=timezone.utc), bez_korekty=True,
                                   bez_historii=True)
        czas = time.monotonic() - t0
    kupony: list[dict] = []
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
        kupony.append({"przedzial": w["przedzial"], "kurs": k["kurs"], "szansa": k["szansa"], "trafiony": bool(trafiony)})
    return {"dni": len(dni), "meczow": len(mecze), "czas_s": round(czas, 1), "przedzialy": dict(staty), "kupony": kupony}


def _tabela(w: dict) -> list[str]:
    L = [f"{w['dni']} dni, {w['meczow']} meczów.", "",
         "| Przedział | Kupony | Trafione | Skuteczność | Oczekiwana (śr. szansa) | Śr. kurs | Śr. zdarzeń | Bilans 12% | ROI 12% | Bilans 0% | Dni bez kuponu |",
         "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |"]
    f = lambda x, m=1: f"{x:,.{m}f}".replace(",", " ").replace(".", ",").replace("-", "−")
    pr = lambda x: f"{100 * x:.1f}%".replace(".", ",").replace("-", "−")
    for p in PRZEDZIALY_BACKTESTU:
        s = w["przedzialy"].get(p["nazwa"])
        if not s or not s["kupony"]:
            L.append(f"| {p['nazwa']} | 0 | – | – | – | – | – | – | – | – | {s['dni_bez'] if s else '–'} |")
            continue
        n = s["kupony"]
        L.append(f"| {p['nazwa']} | {n} | {s['trafione']} | {pr(s['trafione'] / n)} | {pr(s['szansa'] / n)} | {f(s['kurs'] / n, 2)} | "
                 f"{f(s['zdarzen'] / n)} | {f(s['bilans12'], 2)} j | {pr(s['bilans12'] / n)} | {f(s['bilans0'], 2)} j | {s['dni_bez']} |")
    return L


def _sekcja_korekty(plik: Path = Path(__file__).resolve().parents[2] / "kupony/korekta.json") -> list[str]:
    if not plik.exists():
        return []
    k = json.loads(plik.read_text(encoding="utf-8"))
    f = lambda x: f"{x:.1f}".replace(".", ",")
    L = ["", "## Korekta szansy kuponu", "",
         f"Strona i kupony apki pokazują szansę kuponu pomnożoną przez **{str(k['wspolczynnik']).replace('.', ',')}** "
         f"(`kupony/korekta.json`, {k['data']}). Współczynnik dopasowany na sezonie {k['dopasowanie']['sezon']} "
         f"({k['dopasowanie']['dni']} dni), sprawdzony na {k['sprawdzenie']['sezon']} (wariant A). Jeden dla wszystkich "
         "przedziałów, ściągnięty do 1 (20 pseudotrafień): współczynniki osobne na przedział sprawdziły się gorzej, "
         "bo na przedział przypada za mało kuponów. Ranking kuponów się nie zmienia, zmienia się tylko pokazana szansa i value.", "",
         "| Przedział (2025/26) | Kupony | Trafione | Oczekiwane bez korekty | Po korekcie wspólnej | Po korekcie osobnej na przedział |",
         "| --- | ---: | ---: | ---: | ---: | ---: |"]
    for x in k["sprawdzenie"]["przedzialy"]:
        L.append(f"| {x['przedzial']} | {x['kuponow']} | {x['trafione']} | {f(x['surowa'])} | {f(x['po_korekcie'])} | {f(x['po_korekcie_przedzialu'])} |")
    L += ["", "**Zastrzeżenie (reguły z 2 grudnia):** kupony w produkcji biorą tylko zdarzenia z pewnością ≥ 70% i z historią obu "
          "drużyn (bez „mała próba”). Tego nie da się sprawdzić na historii: kursy historyczne są tylko dla 1X2 i goli 2,5, a tam "
          "zdarzeń ≥ 70% z value ≥ −5% jest kilka w sezonie (1 kupon w 2025/26). Korekta 0,883 pochodzi więc z kuponów "
          "złożonych bez progu 70% i jest przybliżeniem; właściwą da się dopasować z rozliczonych kuponów apki.",
          "", "Suma kwadratów błędów trzech przedziałów (bez 100+) na 2025/26: bez korekty 92, korekta osobna na przedział 88, "
          "korekta wspólna 17. Przedział 2,5–3,5 nadal jest lekko zawyżony (37 wobec 33). Współczynnik warto przeliczyć "
          "po sezonie: `python -m beatbuka.model.backtest_kuponow --korekta`, a docelowo z rozliczonych kuponów apki."]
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
         f"Czas algorytmu: {wr['czas_s'] + wm['czas_s']:.1f} s na wszystkie dni i przedziały obu wariantów.".replace(".", ",", 1)] + _sekcja_korekty()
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


# ---------------------------------------------------------------- korekta szansy kuponu

PSEUDO = 20.0  # ściągnięcie do 1: tyle „oczekiwanych trafień” dokładamy po obu stronach ilorazu


def dopasuj_korekte(kupony: list[dict], pseudo: float = PSEUDO) -> tuple[float, list[dict]]:
    """Jeden wspólny współczynnik dla wszystkich przedziałów: c = (Σ trafień + m) / (Σ szans + m), najwyżej 1.

    Współczynniki osobno na przedział (te same wzory, w diagnostyce) nie przenoszą się między sezonami: przy
    ~110–240 kuponach na przedział szum jest większy niż różnice między przedziałami. Wspólny współczynnik
    ze ściągnięciem do 1 to ostrożna, prosta korekta, którą da się sprawdzić na kolejnym sezonie.
    """
    traf = sum(x["trafiony"] for x in kupony)
    ocz = sum(x["szansa"] for x in kupony)
    c = round(min(1.0, (traf + pseudo) / (ocz + pseudo)), 3) if kupony else 1.0
    diag = []
    for p in PRZEDZIALY_BACKTESTU:
        k = [x for x in kupony if x["przedzial"] == p["nazwa"]]
        t, o = sum(x["trafiony"] for x in k), sum(x["szansa"] for x in k)
        diag.append({"od": p["od"], "do": p["do"], "przedzial": p["nazwa"], "wspolczynnik": c, "kuponow": len(k), "trafione": t,
                     "oczekiwane": round(o, 1), "wlasny_przedzialu": round(min(1.0, (t + pseudo) / (o + pseudo)), 3) if k else 1.0})
    return c, diag


def sprawdz(kupony: list[dict], korekta: list[dict]) -> list[dict]:
    out = []
    for kk in korekta:
        k = [x for x in kupony if x["przedzial"] == kk["przedzial"]]
        if not k:
            continue
        out.append({"przedzial": kk["przedzial"], "kuponow": len(k), "trafione": sum(x["trafiony"] for x in k),
                    "surowa": sum(x["szansa"] for x in k), "po_korekcie": sum(x["szansa"] * kk["wspolczynnik"] for x in k),
                    "po_korekcie_przedzialu": sum(x["szansa"] * kk["wlasny_przedzialu"] for x in k)})
    return out


def uruchom_korekte(root: str | Path = ".") -> int:
    """Dopasowanie na 2024/25, sprawdzenie na 2025/26 (wariant z kontrolą rynkiem, jak kupony w produkcji)."""
    r = Path(root)
    mecze, wyniki = zbierz_mecze(r, True, date(2024, 8, 1), date(2025, 5, 31))
    uczacy = policz(mecze, wyniki, r)
    c, korekta = dopasuj_korekte(uczacy["kupony"])
    mecze, wyniki = zbierz_mecze(r, True)
    test = policz(mecze, wyniki, r)
    spr = sprawdz(test["kupony"], korekta)
    plik = {"wersja": 1, "data": date.today().isoformat(),
            "opis": "Korekta szansy kuponu (klątwa zwycięzcy przy wyborze maksimum): szansa_po = szansa × współczynnik. "
                    "Jeden wspólny współczynnik dla wszystkich przedziałów, dopasowany na 2024/25 i sprawdzony na 2025/26 "
                    f"(backtest_kuponow --korekta, kontrola rynkiem). Ściągnięcie do 1: c = (Σ trafień + {PSEUDO:g}) / "
                    f"(Σ szans + {PSEUDO:g}), najwyżej 1. Współczynniki osobne na przedział (wlasny_przedzialu) są tylko diagnostyką: "
                    "na 2025/26 sprawdzały się gorzej niż wspólny (za mało kuponów na przedział).",
            "wspolczynnik": c,
            "dopasowanie": {"sezon": "2024/25", "dni": uczacy["dni"], "meczow": uczacy["meczow"]},
            "przedzialy": korekta,
            "sprawdzenie": {"sezon": "2025/26", "przedzialy": [{**x, "surowa": round(x["surowa"], 1), "po_korekcie": round(x["po_korekcie"], 1),
                                                                 "po_korekcie_przedzialu": round(x["po_korekcie_przedzialu"], 1)} for x in spr]}}
    (r / "kupony/korekta.json").write_text(json.dumps(plik, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(json.dumps(plik, ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    import sys
    if "--korekta" in sys.argv:
        raise SystemExit(uruchom_korekte())
    raise SystemExit(uruchom())
