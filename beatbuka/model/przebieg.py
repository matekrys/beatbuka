"""Przebieg modelu: `python -m beatbuka model` po pobraniu danych (workflow „Pobierz dane”).

Czyta data/historia, config, data/wyjscie/oferta.json i migawka-kursow.json; nie robi zapytań do sieci.
Zapisuje data/wyjscie/typy.json, data/wyjscie/mecze/*.json, migawki i rozliczenia kalibracji, raport.
"""
from __future__ import annotations

import json
import os
from datetime import datetime, timezone
from pathlib import Path

from beatbuka import czas
from beatbuka.model import historia as hist
from beatbuka.model import kalibracja as kal
from beatbuka.model import typy as ty


def _json(p: Path):
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else None


def uruchom(root: str | Path = ".", teraz: datetime | None = None) -> int:
    r = Path(root)
    teraz = teraz or czas.teraz()
    oferta = _json(r / "data/wyjscie/oferta.json")
    if not oferta:
        print("Model: brak data/wyjscie/oferta.json (przebieg danych pominięty?), nic do liczenia.")
        return 0
    migawka = _json(r / "data/wyjscie/migawka-kursow.json")
    if migawka and migawka.get("data") != czas.polski(teraz).date().isoformat():
        # migawka z poprzedniego dnia: kursy mogły się zmienić, ale dla meczów z oferty to wciąż najlepsza kontrola
        pass
    h = hist.wczytaj(r)
    kd = r / "data/kalibracja"
    st_rozl = kal.rozlicz_migawki(h, kd / "oczekujace", kd / "rozliczone", teraz)
    par = ty.Parametry.wczytaj(r / "data/model/parametry.json")
    kosze_bt = kal.wczytaj_kosze(kd / "backtest-kosze.csv")
    kosze_pr = kal.kosze_produkcji(kd / "rozliczone")
    korekta = kal.Korekta(kal.dopasuj_korekte(kal.polacz_kosze(kosze_bt, kosze_pr)),
                          "backtest" + (" + rozliczone migawki" if kosze_pr else ""))
    bt = _json(r / "data/model/backtest.json") or {}
    korekta.od, korekta.do = bt.get("od"), bt.get("do")
    kal.tabela(kosze_bt, kal.kosze_produkcji(kd / "rozliczone", "pewnosc"), kd / "tabela.csv", korekta)
    korekta.zapisz(kd / "korekta.json")
    wsp = _json(r / "data/model/symulator.json")
    typy_json, szcz, raport = ty.policz(r, oferta, migawka, h, teraz, par, korekta, wsp, kd / "oczekujace")
    rozm = ty.zapisz(r / "data/wyjscie", typy_json, szcz)
    raport.update({"rozmiar": rozm, "kalibracja": st_rozl, "korekta": korekta.opis()["grupy"]})
    (r / "data/wyjscie/model.json").write_text(json.dumps(raport, ensure_ascii=False, indent=1) + "\n",
                                                encoding="utf-8")
    md = raport_md(raport, typy_json)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as f:
            f.write(md)
    print(md)
    return 0


def raport_md(r: dict, typy_json: dict) -> str:
    l = ["## Model (Etap 3)", "",
         f"- mecze: **{r['mecze']}**, z kursami Pinnacle: {r.get('z_rynkiem_mecze', 0)}",
         f"- zdarzenia: {r['typy']}, z pewnością: {r['z_pewnoscia']}, z kursem Pinnacle tego zdarzenia: {r['z_rynkiem']}",
         f"- statystyki liczone (mecze): " + ", ".join(f"{k} {v}" for k, v in r["staty"].items() if v),
         f"- typy.json: {r['rozmiar']['typy_kb']} kB ({r['rozmiar']['typy_gzip_kb']} kB gzip), mecze/: {r['rozmiar']['mecze_kb']} kB",
         f"- kalibracja: rozliczone mecze {r['kalibracja']['rozliczone_mecze']} ({r['kalibracja']['rozliczone_typy']} typów), "
         f"czekają {r['kalibracja']['czekaja']}, nowe migawki {r['migawki']}",
         f"- czas: {r['czas_s']} s"]
    if r["bez_druzyny"]:
        l.append(f"- drużyny bez historii ({len(r['bez_druzyny'])}): " + ", ".join(r["bez_druzyny"][:30]))
    naj = []
    for m in typy_json["mecze"]:
        for t in m["typy"]:
            if t[5] is not None and t[7] is not None and t[7] > 0 and "brak_rynku" not in t[12] and "mala_proba" not in t[12] and 1.3 <= t[3] <= 3.5:
                naj.append((t[7], t[5], t[3], f"{m['gospodarz']} – {m['gosc']}", t[14]))
    naj.sort(reverse=True)
    if naj:
        l += ["", "Największe value (kurs 1,30–3,50, z kontrolą rynkiem, bez flagi małej próby, podatek 0%):", "",
              "| Mecz | Zdarzenie | Kurs | Pewność | Value |", "| --- | --- | --- | --- | --- |"]
        for v, p, k, mecz, et in naj[:10]:
            l.append(f"| {mecz} | {et} | {k:.2f} | {p:.0%} | {v:+.1%} |")
    return "\n".join(l) + "\n"
