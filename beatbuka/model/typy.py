"""Składanie typy.json i mecze/<id>.json (kontrakt: docs/kontrakty/typy.md).

Dla każdego meczu z oferty: siły drużyn -> rozkłady statystyk (model) -> kontrola rynkiem (Pinnacle) ->
szanse każdego zdarzenia -> kalibracja -> pewność, uczciwy kurs, value 0% i 12%, pokrycia, opis.
"""
from __future__ import annotations

import json
import math
import time
from dataclasses import dataclass, field, replace
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import numpy as np

from beatbuka import konfig as konfig_mod
from beatbuka.dopasowanie import Powiazania, przypisz_druzyny
from beatbuka.model import kalibracja as kal
from beatbuka.model import pokrycia as pk
from beatbuka.model import rynek as ry
from beatbuka.model import sily as sl
from beatbuka.model import symulator as sym
from beatbuka.model.etykiety import etykieta
from beatbuka.model.historia import Historia, czy_puchar, kraj
from beatbuka.model.rozklady import Macierze, Rozklad, macierze, oczekiwane, pewnosc_i_zwrot, szanse
from beatbuka.rozliczenie import Zdarzenie
from beatbuka.rynki import Katalog

WERSJA_MODELU = "3.1"
FORMAT = 1
PODATEK = 0.12
STATY = ("gole", "rozne", "kartki", "strzaly", "celne", "faule", "czerwone", "spalone", "obrony")
MIN_MECZOW_STAT = 5          # tyle meczów ze statystyką musi mieć każda drużyna, żeby liczyć jej rynki
MALA_PROBA = 8               # mniej meczów w ostatnim roku = flaga mala_proba
DOMYSLNE_RHO = -0.06
MAX_BEZ_RYNKU = 0.85         # bez kontroli rynkiem model nie deklaruje więcej
MARGINES_ROZBIEZNOSCI = 0.05 # przy rozbieżności z rynkiem pewność ≤ p_rynek + margines
PROG_PODEJRZANE = 0.25       # value powyżej progu bez potwierdzenia rynkiem = „podejrzane”
POTWIERDZENIE_RYNKU = 0.10   # potwierdzenie: value z samej szansy Pinnacle co najmniej tyle
KOLUMNY_TYPU = ["rynek", "wybor", "linia", "kurs", "combinable", "pewnosc", "uczciwy", "value", "value_12",
                "p_model", "p_rynek", "zwrot", "flagi", "pokrycia", "etykieta", "opis",
                # Model pokryć (dodane 2026-12-03; stare pola 0–15 bez zmian)
                "pokrycia_okna", "srednia_pokryc", "kurs_z_pokryc", "pewnosc_pokrycia", "value_pokrycia",
                "value_12_pokrycia", "srednia_wartosc", "kurs_porownawczy", "zrodlo_kursu",
                # rozbicie okien na drużyny (2026-12-04): część gospodarza w dw10 i gorna
                "pokrycia_gosp"]


@dataclass
class Parametry:
    """Parametry dobrane w backteście (data/model/parametry.json); bez pliku: wartości domyślne."""

    c0: dict[str, float] = field(default_factory=lambda: dict(sl.DOMYSLNE_C0))
    poltrwanie: dict[str, float] = field(default_factory=lambda: {s: sl.DOMYSLNE_POLTRWANIE for s in STATY})
    k: dict[str, float | None] = field(default_factory=dict)
    phi: dict[str, float | None] = field(default_factory=dict)
    rho: float = DOMYSLNE_RHO
    waga_rynku: dict[str, float] = field(default_factory=lambda: dict(ry.WAGA_RYNKU))
    zrodlo: str = "domyślne"

    @classmethod
    def wczytaj(cls, path: Path) -> "Parametry":
        p = cls()
        if path.exists():
            d = json.loads(path.read_text(encoding="utf-8"))
            p.c0.update(d.get("c0", {}))
            p.poltrwanie.update(d.get("poltrwanie", {}))
            p.k.update(d.get("k", {}))
            p.phi.update(d.get("phi", {}))
            p.rho = d.get("rho", p.rho)
            p.waga_rynku.update(d.get("waga_rynku", {}))
            p.zrodlo = d.get("zrodlo", str(path))
        return p


TYPY_MIESZANIA = {"1x2", "podwojna", "ou", "btts"}


def mieszaj_pokrycia(p: float, sp: float, a: float, b: float, eps: float = 0.02) -> float:
    """logit p' = a·logit(p) + b·logit(średnia pokryć); pokrycia 0/1 obcięte do eps/1−eps."""
    def lg(x: float) -> float:
        x = min(max(x, eps), 1 - eps)
        return math.log(x / (1 - x))
    return 1 / (1 + math.exp(-(a * lg(p) + b * lg(sp))))


def bezpieczniki(pew: float, kurs: float, p_ryn: float | None, flagi: list[str]) -> tuple[float, list[str]]:
    """Ochrona przed fałszywą pewnością (anty-cel projektu: „obiecuje 85%, wchodzi 60%”).

    - brak kontroli rynkiem: pewność najwyżej MAX_BEZ_RYNKU,
    - rozbieżność model–rynek: pewność najwyżej p_rynek + margines (bez kursu Pinnacle zdarzenia: MAX_BEZ_RYNKU),
    - value (przy 0% podatku) powyżej PROG_PODEJRZANE, którego nie potwierdza szansa Pinnacle: flaga „podejrzane”.
    """
    flagi = list(flagi)
    if "brak_rynku" in flagi:
        pew = min(pew, MAX_BEZ_RYNKU)
    if "rozbieznosc" in flagi:
        pew = min(pew, p_ryn + MARGINES_ROZBIEZNOSCI if p_ryn is not None else MAX_BEZ_RYNKU)
    potwierdzone = p_ryn is not None and p_ryn * kurs - 1 >= POTWIERDZENIE_RYNKU
    if pew * kurs - 1 > PROG_PODEJRZANE and not potwierdzone:
        flagi.append("podejrzane")
    return pew, flagi


class Model:
    """Siły wszystkich statystyk na dany dzień + rozkłady meczu."""

    def __init__(self, h: Historia, dzien: np.datetime64, par: Parametry) -> None:
        self.h, self.dzien, self.par = h, dzien, par
        self.sily: dict[str, sl.Sily] = {}
        for s in STATY:
            f = sl.dopasuj(h, s, dzien, par.c0.get(s), par.poltrwanie.get(s, sl.DOMYSLNE_POLTRWANIE))
            if f is not None:
                self.sily[s] = f
        self._p1: dict[tuple[str, str], float] = {}
        # rozproszenie: z parametrów backtestu, a bez nich z reszt dopasowania (w próbie)
        for s, f in self.sily.items():
            if s == "gole" or (s in par.k and s in par.phi):
                continue
            v = h.staty[s]
            ok = ~np.isnan(v).any(axis=1) & (h.data < dzien) & (h.data >= dzien - np.timedelta64(730, "D"))
            idx = np.nonzero(ok)[0]
            if len(idx) < 200:
                par.k.setdefault(s, None)
                par.phi.setdefault(s, None)
                continue
            mu = np.array([f.mu(h.ligi[h.liga[i]], int(h.g[i]), int(h.a[i])) for i in idx])
            k, phi = sl.rozproszenie(v[idx, 0], v[idx, 1], mu[:, 0], mu[:, 1])
            par.k.setdefault(s, k)
            par.phi.setdefault(s, phi)

    def p1(self, stat: str, liga: str) -> float:
        key = (stat, liga)
        if key not in self._p1:
            self._p1[key] = sl.udzial_1p(self.h, stat, liga, self.dzien,
                                          domyslnie={"kartki": 0.40, "czerwone": 0.30}.get(stat, 0.47))
        return self._p1[key]

    def p1_z_danych(self, stat: str, liga: str) -> bool:
        v, v1 = self.h.staty[stat], self.h.staty[f"{stat}_1p"]
        ok = ~np.isnan(v).any(axis=1) & ~np.isnan(v1).any(axis=1) & (self.h.data < self.dzien)
        return int(ok.sum()) >= 150

    def dostepna(self, stat: str, dg: int | None, da: int | None) -> bool:
        f = self.sily.get(stat)
        if f is None:
            return False
        if stat == "gole":
            return True
        return all(d is not None and f.n_mecze[d] >= MIN_MECZOW_STAT for d in (dg, da))

    def rozklad(self, stat: str, liga: str, dg: int | None, da: int | None,
                grupa_g: str | None = None, grupa_a: str | None = None) -> Rozklad:
        f = self.sily[stat]
        g, a = f.mu(liga, dg, da, grupa_g, grupa_a)
        if stat == "gole":
            return Rozklad(float(g), float(a), None, self.p1(stat, liga), self.par.rho, None)
        return Rozklad(float(g), float(a), self.par.k.get(stat), self.p1(stat, liga), 0.0, self.par.phi.get(stat))


def _druzyna(h: Historia, liga: str, nazwa_sb: str, fd: str | None, apif_id: Any, pw: Powiazania) -> int | None:
    d = h.druzyna(liga, fd, apif_id)
    if d is not None:
        return d
    # podobieństwo nazwy Superbetu do drużyn z historii tego kraju (bez zgadywania: próg i przewaga)
    k = kraj(liga)
    kandydaci = sorted({n for (l, n) in h.klucze if (kraj(l) == k if k else l.startswith("uefa-"))})
    if not kandydaci:
        return None
    przyp, _ = przypisz_druzyny([nazwa_sb], kandydaci, "superbet", "football_data", pw, prog=0.86)
    if nazwa_sb in przyp:
        nazwa = przyp[nazwa_sb]
        for (l, n), d in h.klucze.items():
            if n == nazwa and (kraj(l) == k if k else l.startswith("uefa-")):
                return d
    return None


def _r(x: float | None, n: int = 4) -> float | None:
    return None if x is None else round(float(x), n)


def _zdarzenie(meta: dict, wybor: str, linia: float | None) -> Zdarzenie:
    return Zdarzenie(meta["stat"], meta["zakres"], meta["podmiot"], meta["typ"], wybor,
                     None if linia is None else float(linia))


def bez_dubli(kursy: list, rynki_meta: dict) -> list:
    """Jedna linia oferty na zdarzenie: zostaje lepszy kurs (przy równym pierwsza z oferty), kolejność bez zmian.

    Superbet wystawia to samo zdarzenie w dwóch rynkach, np. „Gospodarz – liczba goli” 0,5 i „Gospodarz strzeli gola”
    (też w połowach); po mapowaniu na Zdarzenie to te same gole drużyny powyżej/poniżej 0,5. Bez tego zdarzenie
    trafiało do typów dwa razy (błąd 2026-12-04). Linie bez metadanych rynku przechodzą bez zmian.
    """
    najlepszy: dict[tuple, int] = {}
    for i, k in enumerate(kursy):
        meta = rynki_meta.get(str(k[0]))
        if meta is None or k[3] is None:
            continue
        klucz = (meta["stat"], meta["zakres"], meta["podmiot"], meta["typ"], k[1],
                 None if k[2] is None else float(k[2]))
        j = najlepszy.get(klucz)
        if j is None or k[3] > kursy[j][3]:
            najlepszy[klucz] = i
    zostaja = set(najlepszy.values())
    return [k for i, k in enumerate(kursy)
            if i in zostaja or rynki_meta.get(str(k[0])) is None or k[3] is None]


def _srednia_zdarzenia(z: Zdarzenie, mac: dict[str, Macierze]) -> float | None:
    m = mac.get(z.statystyka)
    if m is None:
        return None
    t = {"mecz": m.mecz, "1p": m.p1, "2p": m.p2}[z.zakres]
    i = np.arange(t.shape[0])
    g, a = float(t.sum(axis=1) @ i), float(t.sum(axis=0) @ i)
    return {"suma": g + a, "g": g, "a": a}[z.podmiot]


def policz(root: Path, oferta: dict, migawka: dict | None, h: Historia, teraz: datetime,
           par: Parametry | None = None, korekta: kal.Korekta | None = None,
           wspolne_sym: dict | None = None, migawki_kalibracji: Path | None = None) -> tuple[dict, dict[int, dict], dict]:
    """Zwraca (typy.json, {id: mecze/<id>.json}, raport)."""
    t0 = time.monotonic()
    par = par or Parametry()
    korekta = korekta or kal.Korekta({})
    konfig = konfig_mod.wczytaj(root / "config/ligi.toml")
    katalog = Katalog.wczytaj(root / "config/rynki.toml")
    pw = Powiazania.wczytaj(root / "config/druzyny.toml")
    dzien = np.datetime64(teraz.date().isoformat(), "D")
    model = Model(h, dzien, par)
    plik_m = root / "data/model/mieszanie-pokryc.json"
    mieszanie = None
    if plik_m.exists():
        dm = json.loads(plik_m.read_text(encoding="utf-8"))
        if dm.get("wlaczone"):
            mieszanie = (float(dm["a"]), float(dm["b"]))
    po_kluczu = konfig.po_kluczu()
    rynki_meta = oferta.get("rynki", {})
    mig = (migawka or {}).get("mecze", {}) if migawka else {}
    raport: dict[str, Any] = {"mecze": 0, "typy": 0, "z_pewnoscia": 0, "z_rynkiem": 0, "bez_druzyny": [],
                              "staty": {s: 0 for s in STATY}, "migawki": 0}
    rynki_out: dict[str, dict] = {}
    ligi_out: dict[str, dict] = {}
    mecze_out, szczegoly = [], {}
    for m in sorted(oferta.get("mecze", []), key=lambda x: (x["start_utc"], x["sb_id"])):
        liga = m["liga"]
        start = datetime.fromisoformat(m["start_utc"].replace("Z", "+00:00"))
        dop = m.get("dopasowania") or {}
        fd = dop.get("fd") or {}
        ap = dop.get("apif") or {}
        dg = _druzyna(h, liga, m["gospodarz"], fd.get("gospodarz"), ap.get("gid"), pw)
        da = _druzyna(h, liga, m["gosc"], fd.get("gosc"), ap.get("aid"), pw)
        uwagi = []
        grupa_nieznanej = f"puchar-{kraj(liga)}" if liga.startswith("puchar-") else ("uefa" if czy_puchar(liga) else liga)
        for d, nazwa in ((dg, m["gospodarz"]), (da, m["gosc"])):
            if d is None:
                uwagi.append(f"{nazwa}: brak w historii, siła = przeciętna drużyna "
                             f"{'spoza naszych lig' if czy_puchar(liga) else 'ligi'}")
                raport["bez_druzyny"].append(f"{liga}: {nazwa}")
        # rozkłady: model i rynek
        pin = ry.bez_marzy(mig.get(str(m["sb_id"]), {}).get("kursy", [])) if mig else {}
        roz_model: dict[str, Rozklad] = {}
        roz_rynek: dict[str, Rozklad] = {}
        roz_final: dict[str, Rozklad] = {}
        rozbiezne: set[str] = set()
        for s in STATY:
            if not model.dostepna(s, dg, da):
                continue
            r = model.rozklad(s, liga, dg, da, grupa_nieznanej, grupa_nieznanej)
            roz_model[s] = r
            rr = ry.dopasuj_parametry(s, r, pin) if s in par.waga_rynku and pin else None
            if rr is not None:
                roz_rynek[s] = rr[0]
                roz_final[s] = ry.polacz(r, rr[0], par.waga_rynku[s])
                if ry.rozbieznosc(s, r, rr[0]) > ry.PROG_ROZBIEZNOSCI:
                    rozbiezne.add(s)
            else:
                roz_final[s] = r
            raport["staty"][s] += 1
        potrzebne_polowy = any(rynki_meta.get(str(k[0]), {}).get("typ") in ("ktora_polowa", "polowa_mecz")
                               for k in m["kursy"])
        mac_f = {s: macierze(s, r, polowy=(potrzebne_polowy if s == "gole" else False)) for s, r in roz_final.items()}
        mac_m = {s: macierze(s, r, polowy=(potrzebne_polowy if s == "gole" else False)) for s, r in roz_model.items()}
        mala = {s for s, f in model.sily.items() if any(d is None or f.n_rok[d] < MALA_PROBA for d in (dg, da))}
        # połowy bez danych: ani historii z połów, ani kursów rynku na połowę tej statystyki
        polowy_bez = {s for s in roz_final if not model.p1_z_danych(s, liga)
                      and not any(z.statystyka == s and z.zakres == "1p" for z in pin)}
        kont = pk.konteksty(h, dg, da, np.datetime64(start.date().isoformat(), "D"))
        typy = []
        do_migawki = []
        for k in bez_dubli(m["kursy"], rynki_meta):
            rid, wybor, linia, kurs, comb = k
            meta = rynki_meta.get(str(rid))
            if meta is None or kurs is None or kurs <= 1.0:
                continue
            z = _zdarzenie(meta, wybor, linia)
            rk = katalog.rynki.get(int(rid))
            rynki_out.setdefault(str(rid), {"nazwa": rk.nazwa if rk else str(rid),
                                            "grupa": kal.grupa(z.statystyka, z.typ), "stat": z.statystyka,
                                            "zakres": z.zakres, "podmiot": z.podmiot, "typ": z.typ})
            flagi = []
            pew = p_model = p_przed = None
            zwrot = 0.0
            if z.statystyka in mac_f:
                try:
                    p_przed, zwrot = pewnosc_i_zwrot(szanse(z, mac_f[z.statystyka]))
                    p_model = pewnosc_i_zwrot(szanse(z, mac_m[z.statystyka]))[0]
                except ValueError:
                    p_przed = None
            if p_przed is None:
                flagi.append("brak_statystyk")
            else:
                # zdarzenia z kontrolą rynkiem mają własną grupę kalibracji (z rozliczonych migawek produkcji);
                # korekta z backtestu dotyczy samego modelu
                grp_kal = kal.grupa(z.statystyka, z.typ) + ("+rynek" if z.statystyka in roz_rynek else "")
                if mieszanie and z.statystyka not in roz_rynek and z.zakres == "mecz" and z.typ in TYPY_MIESZANIA:
                    # wariant B (2026-12-03): pokrycia w pewności modelu tylko tam, gdzie to zmierzyliśmy: bez kontroli
                    # rynkiem, cały mecz, typy z backtestu, ≥ 10 meczów w oknie f10 (data/model/mieszanie-pokryc.json)
                    okn_m, sp_m, _ = pk.okna(z, kont)
                    if sp_m is not None and okn_m[3] >= 10:
                        p_przed = mieszaj_pokrycia(p_przed, sp_m, *mieszanie)
                pew = korekta.zastosuj(p_przed, grp_kal)
                if z.statystyka not in roz_rynek:
                    flagi.append("brak_rynku")
                if z.statystyka in rozbiezne:
                    flagi.append("rozbieznosc")
                if z.statystyka in mala or (z.zakres != "mecz" and z.statystyka in polowy_bez):
                    flagi.append("mala_proba")
            p_ryn = pin.get(z)
            if pew is not None:
                pew, flagi = bezpieczniki(pew, kurs, p_ryn, flagi)
                raport["podejrzane"] = raport.get("podejrzane", 0) + ("podejrzane" in flagi)
            pkr = pk.pokrycia(z, kont)
            sr = _srednia_zdarzenia(z, mac_f)
            okn, sp, sw = pk.okna(z, kont)
            wiersz = [int(rid), wybor, linia, kurs, int(comb), _r(pew, 4),
                      _r(1 / pew, 2) if pew else None, _r(pew * kurs - 1, 3) if pew else None,
                      _r(pew * kurs * (1 - PODATEK) - 1, 3) if pew else None, _r(p_model, 3), _r(p_ryn, 3),
                      _r(zwrot, 3),
                      flagi, pkr, etykieta(z, m["gospodarz"], m["gosc"]), pk.opis(pkr, z, sr),
                      okn, sp, _r(1 / sp, 2) if sp else None, sp, _r(sp * kurs - 1, 3) if sp is not None else None,
                      _r(sp * kurs * (1 - PODATEK) - 1, 3) if sp is not None else None, sw, kurs, "superbet",
                      pk.okna_gospodarza(z, kont) if okn is not None else None]
            do_migawki.append([int(rid), z.statystyka, z.zakres, z.podmiot, z.typ, wybor, linia, kurs, _r(pew),
                               _r(p_model), _r(p_ryn), _r(p_przed),
                               kal.grupa(z.statystyka, z.typ) + ("+rynek" if z.statystyka in roz_rynek else "")])
            if "mala_proba" in flagi:
                # decyzja autora 2026-12-03: zdarzenia z małą próbą nie trafiają na stronę ani do kuponów
                raport["mala_proba_usuniete"] = raport.get("mala_proba_usuniete", 0) + 1
                continue
            typy.append(wiersz)
            raport["typy"] += 1
            raport["z_pewnoscia"] += pew is not None
            raport["z_rynkiem"] += p_ryn is not None
        if "gole" in roz_final and "rozne" in roz_final:
            poziom = "pelne"
        elif "gole" in roz_final and (dg is not None or da is not None):
            poziom = "tylko_gole"
        else:
            poziom = "brak"
        ocz = {}
        for s, mm in mac_f.items():
            g, a = oczekiwane(mm)
            ocz[s] = [round(g, 2), round(a, 2)]
            if s == "gole":
                i = np.arange(mm.p1.shape[0])
                ocz["gole_1p"] = [round(float(mm.p1.sum(axis=1) @ i), 2), round(float(mm.p1.sum(axis=0) @ i), 2)]
        symp = {s: {"g": _r(r.g), "a": _r(r.a), "k": _r(r.k, 2), "phi": _r(r.phi, 2), "p1": _r(r.p1, 3)}
                | ({"rho": _r(r.rho, 3)} if s == "gole" else {}) for s, r in roz_final.items()}
        liga_cfg = po_kluczu.get(liga)
        ligi_out.setdefault(liga, {"nazwa": liga_cfg.nazwa if liga_cfg else liga,
                                   "statystyki": _liga_ma_statystyki(h, liga, dzien)})
        mecze_out.append({
            "id": int(m["sb_id"]), "betradar": None if m.get("betradar") is None else str(m["betradar"]),
            "liga": liga, "start_utc": m["start_utc"], "gospodarz": m["gospodarz"], "gosc": m["gosc"],
            "betbuilder": m.get("betbuilder"),
            "dane": {"statystyki": poziom, "rynek": bool(pin),
                     "mecze_g": int(model.sily["gole"].n_mecze[dg]) if dg is not None and "gole" in model.sily else 0,
                     "mecze_a": int(model.sily["gole"].n_mecze[da]) if da is not None and "gole" in model.sily else 0,
                     "uwagi": uwagi},
            "druzyny": (zrodla_meczu := zrodla(h, model, liga, dg, da, grupa_nieznanej, start, po_kluczu)),
            "oczekiwane": ocz, "symulator": symp, "typy": typy})
        szczegoly[int(m["sb_id"])] = _szczegoly(h, m, dg, da, start, roz_model, roz_rynek, roz_final)
        szczegoly[int(m["sb_id"])]["druzyny"] = zrodla_meczu
        raport["mecze"] += 1
        raport["z_rynkiem_mecze"] = raport.get("z_rynkiem_mecze", 0) + bool(pin)
        if migawki_kalibracji is not None:
            ids = {"liga": liga, "g": h.druzyny[dg] if dg is not None else None,
                   "a": h.druzyny[da] if da is not None else None,
                   "g_id": ap.get("gid"), "a_id": ap.get("aid")}
            ids["g"] = _nazwa_w_lidze(h, dg, liga) or ids["g"]
            ids["a"] = _nazwa_w_lidze(h, da, liga) or ids["a"]
            raport["migawki"] += kal.zapisz_migawke(migawki_kalibracji, {"id": int(m["sb_id"]), "liga": liga,
                                                                       "start_utc": m["start_utc"],
                                                                       "gospodarz": m["gospodarz"],
                                                                       "gosc": m["gosc"]}, ids, do_migawki, teraz)
    typy_json = {
        "format": FORMAT, "wygenerowano": teraz.astimezone(timezone.utc).isoformat(timespec="seconds"),
        "oferta_z": oferta.get("wygenerowano", teraz.isoformat()),
        "rynek_z": {"data": migawka.get("data"), "buk": migawka.get("buk", "pinnacle")} if migawka else None,
        "podatek": PODATEK,
        "model": {"wersja": WERSJA_MODELU, "parametry": par.zrodlo, "kalibracja": korekta.opis()},
        "ligi": ligi_out, "rynki": rynki_out, "kolumny_typu": KOLUMNY_TYPU, "okna_pokryc": list(pk.OKNA),
        "symulator": wspolne_sym or sym.wspolne_domyslne(), "mecze": mecze_out,
    }
    raport["czas_s"] = round(time.monotonic() - t0, 1)
    return typy_json, szczegoly, raport


def _nazwa_ligi(klucz: str | None, po_kluczu: dict) -> str | None:
    if klucz is None:
        return None
    if klucz in po_kluczu:
        return po_kluczu[klucz].nazwa
    if klucz == "uefa":
        return "Drużyny spoza naszych lig (rozgrywki UEFA)"
    return klucz


def _nazwa_grupy(klucz: str, po_kluczu: dict) -> str:
    """Grupa „puchar-<kraj>” albo „uefa” = drużyna, która nie gra w żadnej z naszych lig."""
    if klucz == "uefa" or klucz.startswith("puchar-"):
        return f"Drużyny spoza naszych lig ({_nazwa_ligi(klucz, po_kluczu)})"
    return _nazwa_ligi(klucz, po_kluczu)


def zrodla(h: Historia, model: "Model", liga: str, dg: int | None, da: int | None, grupa_nieznanej: str,
           start: datetime, po_kluczu: dict) -> dict:
    """Z jakich lig pochodzą statystyki drużyn i w jakiej lidze liczony jest mecz (kontrakt: pole „druzyny”)."""
    f = model.sily.get("gole")
    przed = np.datetime64(start.date().isoformat(), "D")
    od = przed - np.timedelta64(sl.MAX_WIEK_DNI, "D")
    rozne = h.staty["rozne"]

    def druzyna(d: int | None) -> dict:
        if d is None:
            gr = grupa_nieznanej
            return {"w_historii": False, "grupa": {"id": gr, "nazwa": _nazwa_grupy(gr, po_kluczu)}, "zrodla": []}
        gr = f.grupa_druzyny[d] if f is not None else h.grupa[d]
        licz: dict[str, list[int]] = {}
        for i in h.mecze_druzyny(d, przed):
            if h.data[i] < od:
                continue
            l = h.ligi[h.liga[i]]
            x = licz.setdefault(l, [0, 0])
            x[0] += 1
            x[1] += int(not np.isnan(rozne[i]).any())
        lista = [{"id": l, "nazwa": _nazwa_ligi(l, po_kluczu), "mecze": n, "mecze_ze_statystykami": ns}
                 for l, (n, ns) in sorted(licz.items(), key=lambda kv: -kv[1][0])]
        return {"w_historii": True, "grupa": {"id": gr, "nazwa": _nazwa_grupy(gr, po_kluczu)}, "zrodla": lista}

    g, a = druzyna(dg), druzyna(da)
    if czy_puchar(liga):
        ref = next((x["grupa"]["id"] for x in (g, a) if not czy_puchar(x["grupa"]["id"]) and x["grupa"]["id"] != "uefa"),
                   None)
    else:
        ref = liga
    korekta = ref is not None and any(x["grupa"]["id"] != ref for x in (g, a))
    if ref is None:
        opis = "Mecz liczony ze średniej rozgrywek (obie drużyny spoza naszych lig)"
    elif ref == liga:
        opis = f"Mecz ligowy: {_nazwa_ligi(ref, po_kluczu)}"
    else:
        opis = f"Mecz liczony jak ligowy: {_nazwa_ligi(ref, po_kluczu)}"
    opis += "; korekta siły lig dla goli: " + ("tak" if korekta else "nie")
    return {"g": g, "a": a, "liczony_jak": None if ref is None else {"id": ref, "nazwa": _nazwa_ligi(ref, po_kluczu)},
            "korekta_sily_lig": korekta, "opis": opis}


def _nazwa_w_lidze(h: Historia, d: int | None, liga: str) -> str | None:
    if d is None:
        return None
    for (l, n), dd in h.klucze.items():
        if dd == d and l == liga:
            return n
    return None


def _liga_ma_statystyki(h: Historia, liga: str, dzien: np.datetime64) -> bool:
    if liga not in h.ligi:
        return False
    v = h.staty["rozne"]
    m = (h.liga == h.ligi.index(liga)) & (h.data >= dzien - np.timedelta64(400, "D")) & ~np.isnan(v).any(axis=1)
    return int(m.sum()) >= 100


def _para(r: Rozklad | None) -> list[float] | None:
    return None if r is None else [round(r.g, 2), round(r.a, 2)]


def _szczegoly(h: Historia, m: dict, dg: int | None, da: int | None, start: datetime,
               roz_model: dict, roz_rynek: dict, roz_final: dict) -> dict:
    przed = np.datetime64(start.date().isoformat(), "D")
    staty: dict[str, Any] = {}
    for s in ("gole", "rozne", "kartki", "strzaly", "celne", "faule", "spalone", "obrony"):
        if s not in roz_final:
            staty[s] = None
            continue
        staty[s] = {"g": pk.srednie_druzyny(h, dg, s, przed, "g"), "a": pk.srednie_druzyny(h, da, s, przed, "a"),
                    "liga": pk.srednia_ligi(h, m["liga"], s, przed), "model": _para(roz_model.get(s)),
                    "rynek": _para(roz_rynek.get(s)), "koncowe": _para(roz_final.get(s))}
    return {"format": FORMAT, "id": int(m["sb_id"]), "liga": m["liga"], "start_utc": m["start_utc"],
            "gospodarz": m["gospodarz"], "gosc": m["gosc"],
            "historia": {"g": h.druzyny[dg] if dg is not None else None, "a": h.druzyny[da] if da is not None else None},
            "forma": {"g": pk.forma(h, dg, przed), "a": pk.forma(h, da, przed)},
            "h2h": pk.h2h(h, dg, da, przed), "statystyki": staty}


def zapisz(wyjscie: Path, typy_json: dict, szczegoly: dict[int, dict]) -> dict:
    wyjscie.mkdir(parents=True, exist_ok=True)
    tekst = json.dumps(typy_json, ensure_ascii=False, separators=(",", ":"))
    (wyjscie / "typy.json").write_text(tekst + "\n", encoding="utf-8")
    folder = wyjscie / "mecze"
    if folder.exists():
        for p in folder.glob("*.json"):
            p.unlink()
    folder.mkdir(parents=True, exist_ok=True)
    rozm = 0
    for i, d in szczegoly.items():
        t = json.dumps(d, ensure_ascii=False, separators=(",", ":"))
        (folder / f"{i}.json").write_text(t + "\n", encoding="utf-8")
        rozm += len(t.encode())
    import gzip
    return {"typy_kb": round(len(tekst.encode()) / 1024), "typy_gzip_kb": round(len(gzip.compress(tekst.encode())) / 1024),
            "mecze_kb": round(rozm / 1024)}
