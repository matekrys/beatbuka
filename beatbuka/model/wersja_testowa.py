"""Wersja testowa modelu: model z gałęzi test/* liczony na DOKŁADNIE tym samym wejściu co wersja główna.

`python -m beatbuka model --wersja-testowa` (krok w „Pobierz dane” i workflow „Model testowy”):
1. bierze ostatnio zmienioną gałąź origin/test/*; jeśli jej zmiany względem main nie dotykają modelu,
   kuponów ani konfiguracji rynków, usuwa data/wyjscie-test/ i kończy,
2. uruchamia model z kodu tej gałęzi (git worktree) w katalogu tymczasowym: historia, stan i wejście
   (oferta, migawka kursów) z bieżącego przebiegu, kalibracja produkcyjna jako dane wejściowe (kopia);
   nic nie trafia do data/kalibracja/ ani do bramki,
3. zapisuje wynik do data/wyjscie-test/ (typy.json, mecze/, model.json) z galaz.json i porównaniem z główną.
Żadnych zapytań do API.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path

from beatbuka import czas
from beatbuka.model import porownanie_wersji as pw

# zmiany w tych ścieżkach oznaczają zmianę wyników modelu albo kuponów
SCIEZKI_MODELU = ("beatbuka/model/", "beatbuka/rozliczenie.py", "beatbuka/rynki.py", "config/rynki.toml",
                  "data/model/", "data/kalibracja/backtest-kosze.csv", "kupony/", "symulator/")
WEJSCIE = ("oferta.json", "migawka-kursow.json", "dopasowania.json", "przebieg.json")


def _git(root: Path, *args: str, check: bool = True) -> str:
    r = subprocess.run(["git", *args], cwd=root, capture_output=True, text=True)
    if check and r.returncode != 0:
        raise RuntimeError(f"git {' '.join(args)}: {r.stderr.strip()[:300]}")
    return r.stdout.strip()


def dotyka_modelu(pliki: list[str]) -> list[str]:
    return [p for p in pliki if p.startswith(SCIEZKI_MODELU)]


def galaz_testowa(root: Path, pobierz: bool = True) -> dict | None:
    """Ostatnio zmieniona gałąź origin/test/*, o ile zmienia model względem main; inaczej None."""
    if pobierz:
        _git(root, "fetch", "-q", "--prune", "--depth=200", "origin",
             "+refs/heads/main:refs/remotes/origin/main", "+refs/heads/test/*:refs/remotes/origin/test/*", check=False)
    lista = _git(root, "for-each-ref", "--sort=-committerdate", "refs/remotes/origin/test",
                 "--format=%(refname:short)|%(objectname)|%(committerdate:iso-strict)", check=False)
    if not lista:
        return None
    ref, sha, data = lista.splitlines()[0].split("|")
    baza = _git(root, "merge-base", "origin/main", ref, check=False)
    pliki = _git(root, "diff", "--name-only", f"{baza or 'origin/main'}", ref, check=False).splitlines()
    zm = dotyka_modelu(pliki)
    if not zm:
        print(f"Wersja testowa: {ref} nie zmienia modelu ani kuponów, pomijam.")
        return None
    return {"galaz": ref.removeprefix("origin/"), "ref": ref, "commit": sha, "czas_commita": data, "zmienione_pliki": zm}


def _katalog_roboczy(root: Path, kod: Path, cel: Path) -> None:
    """Katalog uruchomienia: konfiguracja i parametry z gałęzi testowej, dane i wejście z bieżącego przebiegu."""
    for d in ("config", "data/model"):
        if (kod / d).exists():
            shutil.copytree(kod / d, cel / d)
    (cel / "data").mkdir(parents=True, exist_ok=True)
    for d in ("historia", "stan"):
        if (root / "data" / d).exists():
            os.symlink((root / "data" / d).resolve(), cel / "data" / d)
    # kalibracja produkcyjna (rozliczone migawki) jako wejście; kopia, więc zapisy wersji testowej giną z katalogiem
    if (root / "data/kalibracja").exists():
        shutil.copytree(root / "data/kalibracja", cel / "data/kalibracja")
    if (kod / "data/kalibracja/backtest-kosze.csv").exists():
        shutil.copy(kod / "data/kalibracja/backtest-kosze.csv", cel / "data/kalibracja/backtest-kosze.csv")
    (cel / "data/wyjscie").mkdir(parents=True, exist_ok=True)
    for f in WEJSCIE:
        if (root / "data/wyjscie" / f).exists():
            shutil.copy(root / "data/wyjscie" / f, cel / "data/wyjscie" / f)


def uruchom(root: str | Path = ".", teraz: datetime | None = None, pobierz: bool = True) -> int:
    root = Path(root).resolve()
    wyj = root / "data/wyjscie-test"
    if wyj.exists():
        shutil.rmtree(wyj)
    if not (root / "data/wyjscie/typy.json").exists():
        print("Wersja testowa: brak typy.json wersji głównej, nie ma z czym porównać.")
        return 0
    g = galaz_testowa(root, pobierz)
    if g is None:
        print("Wersja testowa: brak gałęzi test/* zmieniającej model; data/wyjscie-test usunięte.")
        return 0
    teraz = teraz or czas.teraz()
    with tempfile.TemporaryDirectory() as tmp:
        kod = Path(tmp) / "kod"
        _git(root, "worktree", "add", "-q", "--detach", str(kod), g["commit"])
        try:
            run = Path(tmp) / "run"
            _katalog_roboczy(root, kod, run)
            env = dict(os.environ, PYTHONPATH=str(kod))
            env.pop("GITHUB_STEP_SUMMARY", None)
            r = subprocess.run([sys.executable, "-m", "beatbuka", "model", "--root", str(run)], cwd=kod, env=env,
                               capture_output=True, text=True, timeout=1800)
            if r.returncode != 0 or not (run / "data/wyjscie/typy.json").exists():
                print(r.stdout[-3000:], r.stderr[-3000:])
                raise RuntimeError(f"model z {g['galaz']} zakończył się kodem {r.returncode}")
            wyj.mkdir(parents=True)
            for f in ("typy.json", "model.json"):
                if (run / "data/wyjscie" / f).exists():
                    shutil.copy(run / "data/wyjscie" / f, wyj / f)
            if (run / "data/wyjscie/mecze").exists():
                shutil.copytree(run / "data/wyjscie/mecze", wyj / "mecze")
            oferta = json.loads((root / "data/wyjscie/oferta.json").read_text(encoding="utf-8"))
            przebieg = json.loads((root / "data/wyjscie/przebieg.json").read_text(encoding="utf-8")) \
                if (root / "data/wyjscie/przebieg.json").exists() else {}
            galaz = {"format": 1, **{k: g[k] for k in ("galaz", "commit", "czas_commita", "zmienione_pliki")},
                     "wygenerowano": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                     "z_przebiegu": przebieg.get("czas_utc"),
                     "uruchomiono": teraz.astimezone(timezone.utc).isoformat(timespec="seconds"),
                     "wejscie": {"main": _git(root, "rev-parse", "HEAD", check=False),
                                 "oferta_z": oferta.get("wygenerowano"),
                                 "typy_glowne_z": json.loads((root / "data/wyjscie/typy.json").read_text(
                                     encoding="utf-8")).get("wygenerowano")}}
            raport_bt = kod / "reports/porownania" / f"{g['galaz'].replace('/', '-')}.md"
            if raport_bt.exists():
                shutil.copy(raport_bt, wyj / "backtest.md")
                galaz["backtest"] = "backtest.md"
            (wyj / "galaz.json").write_text(json.dumps(galaz, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
            kup = pw.kupony_obu(root / "data/wyjscie/typy.json", root, wyj / "typy.json", kod, teraz)
            p = pw.uruchom(root / "data/wyjscie", wyj, kup, galaz)
        finally:
            _git(root, "worktree", "remove", "--force", str(kod), check=False)
    print(pw.markdown(p, galaz))
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as f:
            f.write("\n" + pw.markdown(p, galaz))
    return 0
