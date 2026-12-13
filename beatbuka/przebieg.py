"""Przebieg „Pobierz dane”: oferta Superbetu, historia, dopasowania, migawka kursów, pliki dla Etapu 3, raport.

Kolejność: Superbet (bez oferty nie ma czego liczyć) -> football-data (bez limitu) -> API-Football
(kolejka w budżecie) -> dopasowania -> OddsPapi (raz dziennie) -> zapis magazynu, stanu, wyjścia i raportu.
Błąd jednego źródła nie przerywa przebiegu; przebieg kończy się kodem 1 tylko bez oferty Superbetu.

Odświeżenie (tryb „odswiezenie”, beatbuka/czas.py): tylko Superbet i dopasowania z zapisanego stanu. Zero zapytań do
API-Football, OddsPapi i football-data; magazyn, kolejka, liczniki i poranna migawka kursów zostają bez zmian.

Źródło oferty jest wymienialne: moduł buka ma funkcję pobierz_oferte(client, konfig, katalog, teraz)
-> (mecze, raport) i zwraca mecze w tym samym kształcie co zrodla/superbet.py. Kupony składamy zawsze
z oferty Superbetu (decyzja autora), więc innych modułów ofert nie ma. Kursy są surowe, bez podatku.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import time
from collections import defaultdict
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

from beatbuka import czas, konfig as konfig_mod, raport as raport_mod
from beatbuka.dopasowanie import Kandydat, Powiazania, dopasuj_mecz, przypisz_druzyny
from beatbuka.limity import Liczniki, budzet_apif
from beatbuka.magazyn import Magazyn, sezon_z_daty
from beatbuka.rynki import Katalog
from beatbuka.siec import klient
from beatbuka.zrodla import apifootball, footballdata, oddspapi, superbet

ZRODLO_OFERTY = superbet

WERSJA_FORMATU = 1


class Sciezki:
    def __init__(self, root: str | Path = ".") -> None:
        r = Path(root)
        self.root = r
        self.ligi = r / "config/ligi.toml"
        self.rynki = r / "config/rynki.toml"
        self.druzyny = r / "config/druzyny.toml"
        self.historia = r / "data/historia"
        self.stan = r / "data/stan"
        self.wyjscie = r / "data/wyjscie"
        self.raporty = r / "reports/dane"
        self.rynki_oddspapi = r / "data/rozpoznanie/oddspapi-rynki.json"


def _json(path: Path, domyslnie: Any) -> Any:
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else domyslnie


def _zapisz_json(path: Path, dane: Any, zwiezle: bool = False) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tekst = json.dumps(dane, ensure_ascii=False, separators=(",", ":")) if zwiezle else \
        json.dumps(dane, ensure_ascii=False, indent=1, sort_keys=True)
    path.write_text(tekst + "\n", encoding="utf-8")


def dopasuj_oferte(mecze: list[dict], konfig, magazyn: Magazyn, stan_apif: dict, mapa_oddspapi: dict,
                   powiazania: Powiazania, teraz: datetime) -> dict[str, Any]:
    """Dopisuje do każdego meczu pole `dopasowania` i zwraca statystyki pokrycia."""
    po_kluczu = konfig.po_kluczu()
    # API-Football: kandydaci z tej samej ligi
    kand = defaultdict(list)
    for fid, m in (stan_apif.get("mecze") or {}).items():
        if not m.get("wstecz"):
            start = datetime.fromisoformat(m["start"]) if m.get("start") else None
            kand[m["liga"]].append((Kandydat(fid, m["g"], m["a"], start), m))
    # football-data: przypisanie drużyn w lidze (zbiór drużyn z bieżącego i poprzedniego sezonu)
    sezon = sezon_z_daty(teraz.date())
    poprz = f"{(int(sezon[:2]) - 1) % 100:02d}{int(sezon[:2]):02d}"
    fd_mapy: dict[str, tuple[dict, dict]] = {}
    for klucz in {m["liga"] for m in mecze}:
        liga = po_kluczu[klucz]
        if liga.fd:
            sb_druzyny = sorted({n for m in mecze if m["liga"] == klucz for n in (m["gospodarz"], m["gosc"])})
            fd_druzyny = sorted(magazyn.druzyny(klucz, sezon) | magazyn.druzyny(klucz, poprz))
            fd_mapy[klucz] = przypisz_druzyny(sb_druzyny, fd_druzyny, "superbet", "football_data", powiazania)
    ostatni_dzien_apif = max((d for d, v in (stan_apif.get("listy") or {}).items() if v.get("pobrano_dnia")),
                             default=None)
    pokrycie: dict[str, dict] = defaultdict(lambda: defaultdict(int))
    pominiete: list[dict] = []
    for m in mecze:
        liga = po_kluczu[m["liga"]]
        start = superbet.utc(m["start_utc"])
        d: dict[str, Any] = {}
        p = pokrycie[m["liga"]]
        p["mecze"] += 1
        # OddsPapi po betradarId (1:1)
        op = mapa_oddspapi.get(str(m.get("betradar")))
        d["oddspapi"] = op
        p["oddspapi"] += bool(op)
        # API-Football (darmowy plan zna mecze tylko do jutra: dalsze to „później”, nie błąd)
        am = None
        if liga.apif:
            lista = kand.get(liga.klucz, [])
            w = dopasuj_mecz(m["gospodarz"], m["gosc"], start, [k for k, _ in lista], "api_football", powiazania)
            if w.id:
                am = next(mm for k, mm in lista if k.id == w.id)
                d["apif"] = {"id": w.id, "gid": am.get("gid"), "aid": am.get("aid"), "pewnosc": w.pewnosc}
                p["apif"] += 1
            elif ostatni_dzien_apif and start.date().isoformat() > ostatni_dzien_apif:
                d["apif"] = None
                p["apif_pozniej"] += 1
            else:
                d["apif"] = None
                pominiete.append({"zrodlo": "API-Football", "liga": liga.klucz, "mecz": f"{m['gospodarz']} – {m['gosc']}",
                                  "start": m["start_utc"], "powod": w.powod})
        # football-data: najpierw łańcuch przez API-Football (nazwy potwierdzone wynikami), potem podobieństwo
        if liga.fd:
            mapa, braki = fd_mapy[liga.klucz]
            g, a = mapa.get(m["gospodarz"]), mapa.get(m["gosc"])
            lancuch = (stan_apif.get("nazwy") or {}).get(liga.klucz) or {}
            if am and am.get("g") in lancuch and am.get("a") in lancuch:
                g, a = lancuch[am["g"]], lancuch[am["a"]]
            if g and a:
                d["fd"] = {"gospodarz": g, "gosc": a}
                p["fd"] += 1
            else:
                d["fd"] = None
                powod = "; ".join(f"{n}: {braki[n]}" for n in (m["gospodarz"], m["gosc"]) if n in braki)
                pominiete.append({"zrodlo": "football-data", "liga": liga.klucz,
                                  "mecz": f"{m['gospodarz']} – {m['gosc']}", "start": m["start_utc"],
                                  "powod": powod or "brak drużyn ligi w magazynie"})
        m["dopasowania"] = d
    return {"pokrycie": {k: dict(v) for k, v in pokrycie.items()}, "pominiete": pominiete}


def druzyny_oferty(mecze: list[dict]) -> set[tuple[str, int]]:
    out = set()
    for m in mecze:
        a = (m.get("dopasowania") or {}).get("apif")
        if a:
            out |= {(m["liga"], a.get("gid")), (m["liga"], a.get("aid"))}
    return out


def oferta_zwiezla(mecze: list[dict], teraz: datetime) -> dict:
    """Plik wyjściowy oferty: słownik rynków raz na plik, kursy jako krótkie listy (mniej MB)."""
    rynki: dict[str, dict] = {}
    out = []
    for m in mecze:
        kursy = []
        for k in m["kursy"]:
            rid = str(k["rynek"])
            rynki.setdefault(rid, {"stat": k["stat"], "zakres": k["zakres"], "podmiot": k["podmiot"], "typ": k["typ"]})
            kursy.append([k["rynek"], k["wybor"], k["linia"], k["kurs"], 1 if k["combinable"] else 0])
        out.append({kk: v for kk, v in m.items() if kk not in ("kursy", "laczone")} | {"kursy": kursy})
    return {"format": WERSJA_FORMATU, "wygenerowano": teraz.isoformat(), "okno_h": superbet.OKNO_H,
            "kolumny_kursu": ["rynek", "wybor", "linia", "kurs", "combinable"], "rynki": rynki, "mecze": out}


def zapisz_laczone(folder: Path, mecze: list[dict]) -> None:
    """data/wyjscie/laczone/<id>.json: {zdarzenie: identyfikator} dla zdarzeń z listy BetBuildera. Czyta to tylko bramka,
    gdy sprawdza prawdziwy łączny kurs; strona tych plików nie dostaje. Stare mecze znikają przy każdym przebiegu."""
    shutil.rmtree(folder, ignore_errors=True)
    for m in mecze:
        if m.get("laczone"):
            _zapisz_json(folder / f"{m['sb_id']}.json", {"format": 1, "zdarzenia": m["laczone"]}, zwiezle=True)


def uruchom(root: str | Path = ".", zdarzenie: str = "workflow_dispatch", migawka_tryb: str = "auto",
            env: dict | None = None, teraz: datetime | None = None, client=None, tryb: str = czas.PELNY) -> int:
    env = env if env is not None else dict(os.environ)
    sc = Sciezki(root)
    teraz = teraz or czas.teraz()
    pl = czas.polski(teraz)
    dzis = pl.date()
    harm = _json(sc.stan / "harmonogram.json", {})
    tryb, powod = czas.wybierz_tryb(teraz, zdarzenie, tryb, harm)
    print(f"Decyzja: {'START' if tryb else 'POMIJAM'} — {powod}")
    if not tryb:
        return 0
    odswiezenie = tryb == czas.ODSWIEZENIE
    if odswiezenie and not (sc.wyjscie / "migawka-kursow.json").exists():
        # bez kursów Pinnacle z rana model straciłby kontrolę rynkiem: lepsze starsze typy niż takie
        print("::error::Odświeżenie przerwane: brak migawka-kursow.json z gałęzi dane. Zostają poprzednie dane.")
        return 1
    start_t = time.monotonic()
    log: list[str] = []
    konfig = konfig_mod.wczytaj(sc.ligi)
    katalog = Katalog.wczytaj(sc.rynki)
    powiazania = Powiazania.wczytaj(sc.druzyny)
    magazyn = Magazyn(sc.historia)
    liczniki = Liczniki(sc.stan / "zuzycie.json")
    stan_pliki = _json(sc.stan / "pliki.json", {})
    stan_apif = _json(sc.stan / "apif.json", {})
    stan_op = _json(sc.stan / "oddspapi.json", {})
    r: dict[str, Any] = {"czas_utc": teraz.isoformat(), "czas_pl": pl.strftime("%Y-%m-%d %H:%M"),
                         "zdarzenie": zdarzenie, "tryb": tryb, "powod": powod, "wersja": _git_sha(sc.root)}
    own = client is None
    client = client or klient()
    try:
        mecze, r["superbet"] = ZRODLO_OFERTY.pobierz_oferte(client, konfig, katalog, teraz)
        mapa_op = stan_op.get("betradar", {})
        if odswiezenie:
            r.update(_zrodla_bez_zapytan(liczniki, dzis))
        else:
            r["fd"] = footballdata.aktualizuj(client, konfig, magazyn, stan_pliki, dzis)

            key_af = (env.get("APIFOOTBALL_KEY") or "").strip()
            dop: dict[str, Any] = {}

            def oferta_po_listach() -> set:
                nonlocal dop
                dop = dopasuj_oferte(mecze, konfig, magazyn, stan_apif, mapa_op, powiazania, teraz)
                return druzyny_oferty(mecze)

            if key_af:
                api = apifootball.Api(client, key_af)
                cur, lim = api.limit()
                liczniki.ustaw_limit("apif", dzis, przed=cur, limit=lim)
                budzet = budzet_apif(cur, lim)
                r["apif"] = apifootball.uzupelnij(api, konfig, magazyn, stan_apif, dzis, oferta_po_listach, powiazania,
                                                  budzet, log.append)
                liczniki.dodaj("apif", dzis, api.zapytania)
                cur2, _ = api.limit()
                liczniki.ustaw_limit("apif", dzis, przed=cur, po=cur2, limit=lim)
                r["apif"].update({"limit_przed": cur, "limit_po": cur2, "limit_dzienny": lim, "budzet": budzet,
                                  "zapytania": api.zapytania})
            else:
                r["apif"] = {"status": "pominięte (brak klucza APIFOOTBALL_KEY)"}

            key_op = (env.get("ODDSPAPI_KEY") or "").strip()
            if key_op:
                wynik_op, r["oddspapi"] = oddspapi.migawka(client, key_op, mecze, liczniki, stan_op, dzis, migawka_tryb,
                                                           oddspapi.wczytaj_rynki(sc.rynki_oddspapi))
                if wynik_op is not None:
                    nowe = {str(m["betradar"]): wynik_op["mecze"][str(m["sb_id"])]["oddspapi_id"]
                            for m in mecze if str(m["sb_id"]) in wynik_op["mecze"]}
                    _zapisz_json(sc.wyjscie / "migawka-kursow.json", wynik_op, zwiezle=True)
                    mapa_op = {**mapa_op, **nowe}
                # w stanie zostają tylko powiązania meczów z bieżącej oferty
                stan_op["betradar"] = {str(m["betradar"]): mapa_op[str(m["betradar"])] for m in mecze
                                       if str(m.get("betradar")) in mapa_op}
            else:
                r["oddspapi"] = {"status": "pominięte (brak klucza ODDSPAPI_KEY)"}
            r["oddspapi"]["dzis"] = liczniki.dzien("oddspapi", dzis)
            r["oddspapi"]["miesiac"] = liczniki.miesiac("oddspapi", dzis)
        dop = dopasuj_oferte(mecze, konfig, magazyn, stan_apif, mapa_op, powiazania, teraz)
        r["dopasowania"] = dop
    finally:
        if own:
            client.close()

    r["log"] = log
    r["czas_s"] = round(time.monotonic() - start_t)
    r["ligi_bez_meczow"] = [l.klucz for l in konfig.ligi if l.klucz not in r["superbet"].get("po_lidze", {})]
    if not odswiezenie:
        zapisane = magazyn.zapisz()
        r["magazyn_pliki"] = len(zapisane)
        liczniki.przytnij(dzis)
        liczniki.zapisz()
        _zapisz_json(sc.stan / "pliki.json", stan_pliki)
        _zapisz_json(sc.stan / "apif.json", stan_apif)
        _zapisz_json(sc.stan / "oddspapi.json", stan_op)
    # bez oferty przebieg się nie liczy: następny wyzwalacz spróbuje jeszcze raz
    if mecze and not odswiezenie and pl.hour >= czas.GODZINA:
        harm["ostatni"] = dzis.isoformat()
    if mecze:
        harm["ostatnia_oferta"] = pl.isoformat(timespec="minutes")
    harm["ostatni_dowolny"] = pl.isoformat(timespec="minutes")
    _zapisz_json(sc.stan / "harmonogram.json", harm)
    if mecze:
        _zapisz_json(sc.wyjscie / "oferta.json", oferta_zwiezla(mecze, teraz), zwiezle=True)
        zapisz_laczone(sc.wyjscie / "laczone", mecze)
    _zapisz_json(sc.wyjscie / "dopasowania.json", {"wygenerowano": teraz.isoformat(), **r.get("dopasowania", {})})
    przebieg = {k: v for k, v in r.items() if k != "dopasowania"}
    _zapisz_json(sc.wyjscie / "przebieg.json", przebieg)
    md = raport_mod.markdown(r, konfig)
    sc.raporty.mkdir(parents=True, exist_ok=True)
    (sc.raporty / f"{pl:%Y-%m-%d-%H%M}.md").write_text(md, encoding="utf-8")
    _przytnij_raporty(sc.raporty, dzis)
    if env.get("GITHUB_STEP_SUMMARY"):
        with open(env["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as f:
            f.write(md)
    print(md)
    return 0 if mecze else 1


def _zrodla_bez_zapytan(liczniki: Liczniki, dzis) -> dict[str, dict]:
    """Opis źródeł w przebiegu odświeżającym. Stan limitu API-Football z porannego przebiegu zostaje w przebieg.json,
    bo czyta go bramka (budżet w podpowiedzi „czy warto odświeżyć”)."""
    powod = "pominięte (odświeżenie samej oferty)"
    lim = (liczniki.dane.get("limity", {}).get("apif", {}) or {}).get(dzis.isoformat()) or {}
    apif: dict[str, Any] = {"status": powod}
    if lim.get("po") is not None:
        apif |= {"limit_przed": lim["po"], "limit_po": lim["po"], "limit_dzienny": lim.get("limit")}
    return {"fd": {"status": powod}, "apif": apif,
            "oddspapi": {"status": powod, "dzis": liczniki.dzien("oddspapi", dzis),
                         "miesiac": liczniki.miesiac("oddspapi", dzis)}}


def _przytnij_raporty(folder: Path, dzis, dni: int = 60) -> None:
    granica = (dzis - timedelta(days=dni)).isoformat()
    for p in folder.glob("*.md"):
        if p.stem[:10] < granica:
            p.unlink()


def _git_sha(root: Path) -> str:
    try:
        return subprocess.run(["git", "rev-parse", "--short", "HEAD"], cwd=root, capture_output=True, text=True,
                              timeout=5).stdout.strip()
    except Exception:
        return ""
