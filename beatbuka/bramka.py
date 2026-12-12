"""Skrypty GitHub Actions ↔ bramka (Etap 5): rozliczanie kuponów, kupony apki, zużycie limitów API.

    python -m beatbuka bramka rozlicz        # GET /actions/do-rozliczenia → wyniki ze statystyk → POST /actions/wyniki
    python -m beatbuka bramka kupony-apki    # GET /actions/zlecenia + kupony dzienne (90 kombinacji, do 270 kuponów) → POST /actions/kupony-apki
    python -m beatbuka bramka zuzycie        # przebieg.json + data/stan/zuzycie.json → POST /actions/zuzycie-api
    python -m beatbuka bramka wszystko       # wszystkie trzy (krok workflow „Pobierz dane” po modelu)

Sekret: zmienna środowiskowa BRAMKA_SEKRET_ACTIONS (nagłówek X-Actions-Sekret). Bez niego kroki pomijają się
z ostrzeżeniem i kończą kodem 0, żeby nie wywracać przebiegu. Błąd bramki też jest tylko ostrzeżeniem.

Kupony apki składa ten sam kod co strona (kupony/kupony.ts) uruchomiony w Node: node --experimental-strip-types
kupony/cli.ts. Format zdarzenia w bramce: rynek = etykieta, typ = "<marketId>:<wybór>", linia jak w kontrakcie.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import tempfile
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable
from zoneinfo import ZoneInfo

import httpx

from beatbuka.rozliczenie import P, PP, PW, RECZNIE, W, Z, Zdarzenie, rozlicz as rozlicz_zdarzenie
from beatbuka.rynki import Katalog

BRAMKA_DOMYSLNA = "https://beatbuka-bramka.matekrys.workers.dev"
PL = ZoneInfo("Europe/Warsaw")
MAPA = "data/stan/mecze-historia.json"
DNI_MAPY = 21
# po tylu godzinach od startu brak meczu w historii albo brak statystyki → do ręcznego rozliczenia
GODZ_DO_RECZNEGO = 72
# Cele kursu kuponów apki (decyzja autora 2026-12-11, jak CELE w kupony/kupony.ts): kupon w [cel, cel +15%],
# a bez kuponu tam w ±15%. Do 2026-12-10 były przedziały 2,5–3,5 / 3,5–5 / 5–10 / 100+.
CELE_APKI = [
    {"id": "2.5", "nazwa": "~2,5", "cel": 2.5},
    {"id": "3.5", "nazwa": "~3,5", "cel": 3.5},
    {"id": "5", "nazwa": "~5", "cel": 5},
]
# kategorie zleceń bramki → grupy rynków kontraktu Etapu 3
GRUPY_KATEGORII = {"wynik": ["wynik"], "gole": ["gole"], "rozne": ["rozne"], "kartki": ["kartki"],
                   "strzaly": ["strzaly", "celne"], "faule": ["faule"], "spalone": ["spalone"], "inne": ["obrony"]}
WYNIKI = {W: "wygrane", P: "przegrane", Z: "zwrot"}
MIN_PEWNOSC = 0.7  # domyślna minimalna pewność zdarzenia w kuponach (decyzja autora, jak kupony/kupony.ts)
# Kupony dzienne apki (decyzja autora z 2026-12-11, „więcej, daj w chuj”): każda kombinacja cel × próg × model × wariant
# BetBuildera = 3 × 5 × 2 × 3 = 90, z każdej najlepszy kupon i 2 alternatywy (bez wspólnych meczów), czyli do 270
# kuponów dziennie. Min. kurs zdarzenia jak domyślnie na stronie; bez limitu zdarzeń z jednej statystyki (odwołany
# 2026-12-11 wieczorem: kupony z najwyższych pewności, także z samych rożnych).
MODELE_APKI = [("stat", "Siła drużyn i rynek"), ("pokrycia", "Same pokrycia")]
PROGI_APKI = [0.7, 0.75, 0.8, 0.85, 0.9]
WARIANTY_BB_APKI = ["dowolny", "tylko", "bez"]  # Rodzaj kuponu: Dowolny / Tylko BetBuilder / Bez BetBuildera
MIEJSCA_APKI = 3  # najlepszy kupon i 2 alternatywy
MIN_KURS_ZDARZENIA = 1.15  # jak MIN_KURS_ZDARZENIA w kupony/kupony.ts (domyślne „Min. kurs zdarzenia” na stronie)
MAKS_BB_APKI = 2  # najwięcej zdarzeń w grupie BetBuilder kuponów apki (jak MAKS_BB w kupony/kupony.ts, decyzja 2026-12-09)
# Kupony i braki w jednym zapisie do bramki. Każdy kupon to kilka zapytań D1, a darmowy plan Workers ma limit zapytań
# na jedno wywołanie (nie do sprawdzenia z sesji: dokumentacja Cloudflare była poza dozwoloną siecią), więc małe paczki.
PACZKA_APKI = 8


def ostrzez(tekst: str) -> None:
    print(f"::warning::{tekst}", flush=True)


# ---------------------------------------------------------------- HTTP

class BladBramki(Exception):
    pass


@dataclass
class Bramka:
    url: str
    sekret: str
    client: httpx.Client

    @classmethod
    def z_env(cls, client: httpx.Client | None = None) -> "Bramka | None":
        sekret = os.environ.get("BRAMKA_SEKRET_ACTIONS", "").strip()
        if not sekret:
            ostrzez("Brak sekretu BRAMKA_SEKRET_ACTIONS: rozliczanie kuponów, kupony apki i zużycie API pominięte. "
                    "Instrukcja: gateway/README.md, punkt 3.")
            return None
        url = os.environ.get("BRAMKA_URL", "").strip() or BRAMKA_DOMYSLNA
        return cls(url.rstrip("/"), sekret, client or httpx.Client(timeout=30))

    def _zapytanie(self, metoda: str, sciezka: str, json_: Any = None) -> Any:
        try:
            r = self.client.request(metoda, f"{self.url}{sciezka}", json=json_,
                                    headers={"X-Actions-Sekret": self.sekret, "User-Agent": "beatbuka-actions"})
        except httpx.HTTPError as e:
            raise BladBramki(f"{metoda} {sciezka}: {e}") from e
        if r.status_code >= 400:
            try:
                opis = r.json().get("komunikat") or r.text[:200]
            except ValueError:
                opis = r.text[:200]
            raise BladBramki(f"{metoda} {sciezka}: HTTP {r.status_code} {opis}")
        return r.json()

    def get(self, sciezka: str) -> Any:
        return self._zapytanie("GET", sciezka)

    def post(self, sciezka: str, dane: Any) -> Any:
        return self._zapytanie("POST", sciezka, dane)


# ---------------------------------------------------------------- mapa: mecz z oferty → drużyny w historii

def aktualizuj_mape(root: Path, teraz: datetime) -> int:
    """Zapamiętuje, jak mecze z oferty nazywają się w historii (z mecze/<id>.json modelu). Oferta po meczu znika,
    a rozliczenie potrzebuje tej pary. Wpisy starsze niż DNI_MAPY dni są usuwane."""
    plik = root / MAPA
    mapa: dict[str, dict] = json.loads(plik.read_text(encoding="utf-8")) if plik.exists() else {}
    wy = root / "data/wyjscie"
    typy = wy / "typy.json"
    if typy.exists():
        for m in json.loads(typy.read_text(encoding="utf-8")).get("mecze", []):
            sz = wy / "mecze" / f"{m['id']}.json"
            hist = json.loads(sz.read_text(encoding="utf-8")).get("historia") if sz.exists() else None
            wpis = {"liga": m["liga"], "start_utc": m["start_utc"], "gospodarz": m["gospodarz"], "gosc": m["gosc"],
                    "g": (hist or {}).get("g"), "a": (hist or {}).get("a")}
            stary = mapa.get(str(m["id"]), {})
            mapa[str(m["id"])] = {**wpis, "g": wpis["g"] or stary.get("g"), "a": wpis["a"] or stary.get("a")}
    granica = (teraz - timedelta(days=DNI_MAPY)).isoformat()
    mapa = {k: v for k, v in mapa.items() if v.get("start_utc", "") >= granica[:19]}
    plik.parent.mkdir(parents=True, exist_ok=True)
    plik.write_text(json.dumps(mapa, ensure_ascii=False, indent=0, sort_keys=True) + "\n", encoding="utf-8")
    return len(mapa)


# ---------------------------------------------------------------- rozliczanie

def zdarzenie_z_bramki(katalog: Katalog, typ: str, linia: Any) -> Zdarzenie | None:
    """`typ` = "<marketId>:<wybór>" (zapis strony i kuponów apki) → zdarzenie z regułą z config/rynki.toml."""
    rynek, sep, wybor = str(typ).partition(":")
    if not sep or not rynek.isdigit():
        return None
    r = katalog.rynki.get(int(rynek))
    if r is None:
        return None
    lin = None if linia in (None, "") else float(linia)
    return Zdarzenie(r.stat, r.zakres, r.podmiot, r.typ, wybor, lin)


def _start(s: str) -> datetime:
    return datetime.fromisoformat(s.replace("Z", "+00:00"))


def wynik_zdarzenia(zd: dict, katalog: Katalog, znajdz: Callable[[dict], dict | None], teraz: datetime
                    ) -> tuple[str, str] | None:
    """(wynik bramki, uwagi) albo None, gdy na wynik trzeba jeszcze poczekać."""
    start = _start(zd["start_utc"])
    stare = teraz - start > timedelta(hours=GODZ_DO_RECZNEGO)
    z = zdarzenie_z_bramki(katalog, zd.get("typ", ""), zd.get("linia"))
    if z is None:
        return ("reczne", "Nieznany rynek zdarzenia: rozliczenie ręczne.")
    wiersz = znajdz(zd)
    if wiersz is None:
        return ("reczne", f"Brak meczu w historii {GODZ_DO_RECZNEGO} h po starcie (przełożony albo bez danych).") if stare else None
    w = rozlicz_zdarzenie(z, wiersz)
    if w in WYNIKI:
        return (WYNIKI[w], "")
    if w in (PW, PP):
        return ("reczne", "Połowa wygranej albo połowa zwrotu: rozliczenie ręczne.")
    if w == RECZNIE:
        return ("reczne", "Brak statystyki potrzebnej do rozliczenia.") if stare else None
    return None


def _wyszukiwarka(root: Path) -> Callable[[dict], dict | None]:
    """mecz_id + start → wiersz historii (słownik kolumn magazynu)."""
    from beatbuka.dopasowanie import Powiazania
    from beatbuka.model import historia as hist
    from beatbuka.model.kalibracja import _znajdz_mecz
    from beatbuka.model.typy import _druzyna

    h = hist.wczytaj(root)
    pw = Powiazania.wczytaj(root / "config/druzyny.toml")
    plik = root / MAPA
    mapa: dict[str, dict] = json.loads(plik.read_text(encoding="utf-8")) if plik.exists() else {}
    pamiec: dict[str, dict | None] = {}

    def znajdz(zd: dict) -> dict | None:
        mid = str(zd["mecz_id"])
        if mid in pamiec:
            return pamiec[mid]
        m = mapa.get(mid, {})
        liga = m.get("liga") or zd.get("liga") or ""
        g, a = m.get("g"), m.get("a")
        if not (g and a):  # zapas: nazwy Superbetu z zapisu kuponu („Lech – Legia”)
            gs, _, as_ = str(zd.get("mecz", "")).partition(" – ")
            dg, da = _druzyna(h, liga, gs, None, None, pw), _druzyna(h, liga, as_, None, None, pw)
            g = h.druzyny[dg] if dg is not None else None
            a = h.druzyny[da] if da is not None else None
        i = _znajdz_mecz(h, {"liga": liga, "g": g, "a": a}, _start(zd["start_utc"])) if g and a else None
        pamiec[mid] = h.wiersze[i] if i is not None else None
        return pamiec[mid]

    return znajdz


def rozlicz(root: Path, bramka: Bramka, teraz: datetime, znajdz: Callable[[dict], dict | None] | None = None) -> dict:
    otwarte = bramka.get("/actions/do-rozliczenia").get("zdarzenia", [])
    stat = {"otwarte": len(otwarte), "wygrane": 0, "przegrane": 0, "zwrot": 0, "reczne": 0, "czeka": 0}
    if not otwarte:
        return stat
    katalog = Katalog.wczytaj(root / "config/rynki.toml")
    znajdz = znajdz or _wyszukiwarka(root)
    wyniki = []
    for zd in otwarte:
        w = wynik_zdarzenia(zd, katalog, znajdz, teraz)
        if w is None:
            stat["czeka"] += 1
            continue
        stat[w[0]] += 1
        wyniki.append({"klucz": zd["klucz"], "wynik": w[0], **({"uwagi": w[1]} if w[1] else {})})
    for i in range(0, len(wyniki), 500):
        bramka.post("/actions/wyniki", {"wyniki": wyniki[i:i + 500]})
    return stat


# ---------------------------------------------------------------- kupony apki

def koniec_dnia_pl(teraz: datetime) -> datetime:
    t = teraz.astimezone(PL)
    return t.replace(hour=23, minute=59, second=59, microsecond=0).astimezone(timezone.utc)


def _iso(t: datetime) -> str:
    return t.astimezone(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def filtr_kombinacji(c: dict, model: str, prog: float, wariant: str, teraz: datetime) -> dict:
    """Filtr algorytmu jak na stronie (web/src/kupony/filtr.ts: filtrAlgorytmu) z celem kursu, stałym progiem pewności
    i wybranym rodzajem kuponu. Zdarzenia bez kontroli rynkiem wyklucza sam algorytm (kupony/bez-rynku.json).
    Limitu zdarzeń z jednej statystyki nie ma (odwołany 2026-12-11 wieczorem)."""
    return {"od": c["cel"], "do": None, "cel": c["cel"], "okno": {"od": _iso(teraz), "do": _iso(koniec_dnia_pl(teraz))},
            "minPewnosc": prog, "tylkoValue": False,
            "bezBrakuRynku": model == "stat", "betbuilder": wariant != "bez", "superbets": wariant, "sbBezRynku": True,
            "model": model, "minKurs": MIN_KURS_ZDARZENIA, "maksBB": MAKS_BB_APKI}


def idem_kombinacji(dzien: str, c: dict, model: str, prog: float, wariant: str) -> str:
    """Kombinacja dnia; kupony dostają przyrostek miejsca (:0 najlepszy, :1 i :2 alternatywy), „brak kuponu” ma :0."""
    return f"dzien:{dzien}:{c['id']}:{model}:{round(prog * 100)}:{wariant}"


def zadania_apki(zlecenia: list[dict], teraz: datetime, domyslne: bool, gotowe: set[str] | frozenset[str] = frozenset()
                 ) -> list[dict]:
    """Zadania dla kupony/cli.ts: kombinacje dnia (po 5:00 czasu polskiego, bez tych, które bramka już ma: `gotowe`)
    i zlecenia admina do wykonania."""
    zad = []
    pl = teraz.astimezone(PL)
    if domyslne and pl.hour >= 5:
        dzien = pl.date().isoformat()
        for c in CELE_APKI:
            for model, _ in MODELE_APKI:
                for prog in PROGI_APKI:
                    for wariant in WARIANTY_BB_APKI:
                        idem = idem_kombinacji(dzien, c, model, prog, wariant)
                        # kombinacja zrobiona, gdy jest jej najlepszy kupon albo „brak kuponu” (oba z przyrostkiem :0)
                        if f"{idem}:0" in gotowe:
                            continue
                        zad.append({"id": idem, "przedzial": c["nazwa"], "zlecenie_id": None, "podatek": 12, "dzien": dzien,
                                    "model": model, "prog": prog, "wariant_bb": wariant,
                                    "filtr": filtr_kombinacji(c, model, prog, wariant, teraz)})
    for z in zlecenia:
        if not z.get("do_wykonania") or not z.get("aktywne", True):
            continue
        grupy = [g for k in (z.get("rynki") or []) for g in GRUPY_KATEGORII.get(k, [])]
        kd = z.get("kurs_do")
        nazwa = f"{z['kurs_od']:g}+".replace(".", ",") if kd is None else f"{z['kurs_od']:g}–{kd:g}".replace(".", ",")
        zad.append({"id": f"zlecenie:{z['id']}:{z.get('termin', pl.date().isoformat())}", "przedzial": nazwa,
                    "zlecenie_id": z["id"], "podatek": 0 if z.get("podatek") == 0 else 12,
                    "filtr": {"od": z["kurs_od"], "do": kd, "okno": z["okno_utc"], "ligi": z.get("ligi") or None,
                              "grupy": grupy or None, "maksZdarzen": z.get("maks_zdarzen"),
                              "minPewnosc": z.get("min_pewnosc") if z.get("min_pewnosc") is not None else MIN_PEWNOSC,
                              "bezBrakuRynku": True, "betbuilder": False}})
    return zad


def uruchom_cli(root: Path, typy: Path, zadania: list[dict], teraz: datetime, bez_korekty: bool = False,
                bez_historii: bool = False) -> dict:
    """Ten sam algorytm co strona: node --experimental-strip-types kupony/cli.ts."""
    node = shutil.which("node")
    if not node:
        raise BladBramki("Brak Node.js: kupony apki wymagają node ≥ 22 (actions/setup-node).")
    with tempfile.TemporaryDirectory() as kat:
        plik = Path(kat) / "zadania.json"
        plik.write_text(json.dumps([{"id": z["id"], "przedzial": z["przedzial"], "filtr": z["filtr"]} for z in zadania]),
                        encoding="utf-8")
        r = subprocess.run([node, "--experimental-strip-types", "--no-warnings", str(root / "kupony/cli.ts"),
                            "--typy", str(typy), "--zadania", str(plik), "--teraz", _iso(teraz)] + (["--bez-korekty"] if bez_korekty else []) + (["--bez-historii"] if bez_historii else []),
                           capture_output=True, text=True, timeout=1800)
    if r.returncode != 0:
        raise BladBramki(f"kupony/cli.ts: kod {r.returncode}: {r.stderr[-500:]}")
    return json.loads(r.stdout)


def kupony_apki(root: Path, bramka: Bramka, teraz: datetime, tylko_zlecenia: set[int] | None = None,
                domyslne: bool = True, cli: Callable[..., dict] = uruchom_cli) -> dict:
    typy = root / "data/wyjscie/typy.json"
    if not typy.exists():
        ostrzez("Kupony apki pominięte: brak data/wyjscie/typy.json (model nie zadziałał).")
        return {"zadania": 0, "kupony": 0}
    zlecenia = bramka.get("/actions/zlecenia").get("zlecenia", [])
    if tylko_zlecenia is not None:
        zlecenia = [z for z in zlecenia if int(z["id"]) in tylko_zlecenia]
    gotowe: set[str] = set()
    if domyslne and teraz.astimezone(PL).hour >= 5:
        dzien = teraz.astimezone(PL).date().isoformat()
        gotowe = set(bramka.get(f"/actions/kupony-dnia?dzien={dzien}").get("idem", []))
    zad = zadania_apki(zlecenia, teraz, domyslne, gotowe)
    if not zad:
        return {"zadania": 0, "kupony": 0}
    wynik = cli(root, typy, zad, teraz)
    po_id = {z["id"]: z for z in zad}
    kupony, braki, wykonane, czasy = [], [], set(), []
    for w in wynik["wyniki"]:
        z = po_id[w["id"]]
        czasy.append(w.get("czas_ms", 0))
        if z["zlecenie_id"] is not None:
            wykonane.add(int(z["zlecenie_id"]))
        dzienna = bool(z.get("model"))
        if not w["kupony"]:
            print(f"Kupony apki {w['id']}: brak kuponu w tolerancji kursu ({w['zdarzen']} zdarzeń).")
            if dzienna:  # kombinacja dnia: zapis „brak kuponu” (bez stawki), żeby było widać, jak często
                braki.append({"idem": f"{z['id']}:0", "dzien": z["dzien"], "przedzial": z["przedzial"], "model": z["model"],
                              "prog": z["prog"], "wariant_bb": z["wariant_bb"], "zdarzen": w.get("zdarzen")})
            continue
        # kombinacja dnia: najlepszy kupon i alternatywy; zlecenie admina: najlepszy kupon
        for miejsce, k in enumerate(w["kupony"][:MIEJSCA_APKI if dzienna else 1]):
            kupon = {"kurs": k["kurs"], "podatek": z["podatek"], "przedzial": z["przedzial"], "zdarzenia": k["zdarzenia"],
                     "zlecenie_id": z["zlecenie_id"], "idem": f"{z['id']}:{miejsce}" if dzienna else z["id"]}
            if dzienna:
                kupon |= {"model": z["model"], "prog": z["prog"], "szansa": k.get("szansa"), "wariant_bb": z["wariant_bb"],
                          "miejsce": miejsce}
            kupony.append(kupon)
            print(f"Kupony apki {kupon['idem']}: kurs {k['kurs']:.2f}, szansa {k['szansa']:.1%} (przed korektą {k.get('szansa_surowa', k['szansa']):.1%}), "
                  f"value {k['value']:+.1%}, {len(k['zdarzenia'])} zdarzeń{', poza celem +15%' if k.get('szerzej') else ''}.")
    for i in range(0, max(len(kupony), len(braki), 1), PACZKA_APKI):
        czesc_k, czesc_b = kupony[i:i + PACZKA_APKI], braki[i:i + PACZKA_APKI]
        if not (czesc_k or czesc_b or (i == 0 and wykonane)):
            continue
        odp = bramka.post("/actions/kupony-apki", {"kupony": czesc_k, "braki": czesc_b, "wykonane_zlecenia": sorted(wykonane)})
        print(f"Bramka: zapisane {odp.get('zapisane', '?')}, braki {odp.get('braki', '?')}, "
              f"pominięte (już były) {odp.get('pominiete', '?')}.")
    return {"zadania": len(zad), "kupony": len(kupony), "braki": len(braki), "czas_ms": sum(czasy)}


# ---------------------------------------------------------------- zużycie limitów API

def wpisy_zuzycia(root: Path, teraz: datetime) -> list[dict]:
    dzien = teraz.astimezone(PL).date()
    d = dzien.isoformat()
    plik = root / "data/stan/zuzycie.json"
    licz: dict = json.loads(plik.read_text(encoding="utf-8")) if plik.exists() else {}
    prz = root / "data/wyjscie/przebieg.json"
    przebieg: dict = json.loads(prz.read_text(encoding="utf-8")) if prz.exists() else {}
    mies = dzien.strftime("%Y-%m")
    wpisy = []
    if przebieg.get("tryb") == "odswiezenie":
        licz = {}  # API-Football i OddsPapi bez zmian: w bramce zostaje wpis z pełnego przebiegu
    lim = (licz.get("limity", {}).get("apif", {}) or {}).get(d) or {}
    apif = przebieg.get("apif") or {}
    zuzyte = lim.get("po") if lim.get("po") is not None else licz.get("apif", {}).get(d)
    if zuzyte is not None:
        wpisy.append({"zrodlo": "apifootball", "dzien": d, "zapytania": int(zuzyte),
                      "limit_dzienny": lim.get("limit") or apif.get("limit_dzienny") or 100,
                      "miesiac": sum(v for k, v in licz.get("apif", {}).items() if k.startswith(mies)), "limit_miesieczny": None,
                      "szczegoly": {"w_przebiegu": apif.get("zapytania"), "kolejka": apif.get("kolejka_po")}})
    if "oddspapi" in licz:
        wpisy.append({"zrodlo": "oddspapi", "dzien": d, "zapytania": int(licz["oddspapi"].get(d, 0)),
                      "limit_dzienny": 8, "miesiac": sum(v for k, v in licz["oddspapi"].items() if k.startswith(mies)),
                      "limit_miesieczny": 240, "szczegoly": {"status": (przebieg.get("oddspapi") or {}).get("status")}})
    sb = przebieg.get("superbet") or {}
    if sb:
        wpisy.append({"zrodlo": "superbet", "dzien": d, "zapytania": int(sb.get("zapytania") or 0), "limit_dzienny": None,
                      "miesiac": None, "limit_miesieczny": None, "szczegoly": {"mecze": sb.get("mecze")}})
    return wpisy


def zuzycie(root: Path, bramka: Bramka, teraz: datetime) -> dict:
    wpisy = wpisy_zuzycia(root, teraz)
    if wpisy:
        bramka.post("/actions/zuzycie-api", {"wpisy": wpisy})
    return {"wpisy": len(wpisy)}


# ---------------------------------------------------------------- CLI

def uruchom(polecenie: str, root: str | Path = ".", zlecenia: str | None = None, teraz: datetime | None = None,
            bramka: Bramka | None = None) -> int:
    r = Path(root)
    teraz = teraz or datetime.now(timezone.utc)
    if polecenie in ("rozlicz", "wszystko"):
        try:  # mapa nie wymaga bramki: zbiera nazwy z każdego przebiegu, także przed dodaniem sekretu
            print(f"Mapa meczów do rozliczeń: {aktualizuj_mape(r, teraz)} wpisów.")
        except (OSError, ValueError, KeyError) as e:
            ostrzez(f"Mapa meczów do rozliczeń: {e}")
    b = bramka or Bramka.z_env()
    if b is None:
        return 0
    kroki = ["rozlicz", "kupony-apki", "zuzycie"] if polecenie == "wszystko" else [polecenie]
    for k in kroki:
        try:
            if k == "rozlicz":
                s = rozlicz(r, b, teraz)
                print(f"Rozliczanie: {s}")
            elif k == "kupony-apki":
                tylko = {int(x) for x in zlecenia.split(",") if x.strip()} if zlecenia else None
                s = kupony_apki(r, b, teraz, tylko_zlecenia=tylko, domyslne=tylko is None)
                print(f"Kupony apki: {s}")
            elif k == "zuzycie":
                print(f"Zużycie API: {zuzycie(r, b, teraz)}")
            else:
                print(f"Nieznane polecenie: {k}", file=sys.stderr)
                return 2
        except BladBramki as e:
            ostrzez(f"Bramka ({k}): {e}")
    return 0
