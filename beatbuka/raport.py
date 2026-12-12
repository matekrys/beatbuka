"""Raport przebiegu „Pobierz dane” w Markdown (po polsku)."""
from __future__ import annotations

from typing import Any


def _pct(a: int, b: int) -> str:
    return f"{a}/{b} ({100 * a // b}%)" if b else "–"


def markdown(r: dict[str, Any], konfig) -> str:
    L: list[str] = []
    sb, fd, af, op = r.get("superbet", {}), r.get("fd", {}), r.get("apif", {}), r.get("oddspapi", {})
    dop = r.get("dopasowania", {})
    L.append(f"# Pobierz dane — {r.get('czas_pl')} (czas polski)\n")
    L.append(f"{r.get('powod', '').capitalize()} · wersja `{r.get('wersja') or '?'}` · czas {r.get('czas_s', '?')} s\n")

    L.append("## Źródła\n")
    L.append("| Źródło | Wynik |\n| --- | --- |")
    k = sb.get("kursy", {})
    L.append(f"| Superbet | {sb.get('mecze', 0)} meczów w 72 h, {sb.get('zapytania', 0)} zapytań; kursy: "
             f"{k.get('rozpoznane', 0)} rozpoznanych, {k.get('pominiete', 0)} pominiętych, "
             f"{k.get('nieznane', 0)} nieznanych{_bledy(sb)} |")
    bb = sb.get("betbuilder")
    if bb:
        L.append(f"| Superbet, BetBuilder | mecze z listą {bb['mecze_z_lista']}, bez BetBuildera {bb['mecze_bez']}, "
                 f"nie wiadomo {bb['mecze_nie_wiadomo']}; {bb['kursy']} z {k.get('rozpoznane', 0)} rozpoznanych kursów "
                 f"wchodzi; {bb['zapytania']} zapytań, {bb['mb']} MB{_bledy(bb)} |")
    if fd.get("status"):
        L.append(f"| football-data | {fd['status']} |")
    else:
        L.append(f"| football-data | pobrane pliki {fd.get('pobrane', 0)}, bez zmian {fd.get('bez_zmian', 0)}, "
                 f"zakończone sezony pominięte {fd.get('pominiete_kompletne', 0)}; nowe mecze {fd.get('dodane', 0)}, "
                 f"uzupełnione {fd.get('uzupelnione', 0)}{_bledy(fd)} |")
    if "zapytania" in af:
        L.append(f"| API-Football | zapytania {af['zapytania']} (budżet {af.get('budzet')}); limit dnia "
                 f"{af.get('limit_przed')} → {af.get('limit_po')} z {af.get('limit_dzienny')}; zapisane mecze "
                 f"{af.get('zapisane_mecze', 0)}{_bledy(af)} |")
    else:
        L.append(f"| API-Football | {af.get('status', '?')} |")
    L.append(f"| OddsPapi | {op.get('status', '?')}; zapytania dziś {op.get('dzis', 0)}/8, w miesiącu "
             f"{op.get('miesiac', 0)}/240" + (f"; dopasowane mecze {op.get('dopasowane')}, z kursami Pinnacle "
                                             f"{op.get('z_kursami')}" if op.get("status") == "zrobiona" else "")
             + f"{_bledy(op)} |")

    if "kolejka_po" in af:
        L.append("\n### Kolejka API-Football\n")
        L.append(f"- wykonane: {_slownik(af.get('wykonane'))}")
        L.append(f"- czeka na kolejne dni: {_slownik(af.get('kolejka_po'))}")
        L.append("- priorytety: P1 listy dni, P2 statystyki lig z API-Football, P3 brakujące wyniki, "
                 "P4 luki football-data dla drużyn z oferty, P5 historia sezonu 2024")

    L.append("\n## Pokrycie dopasowań\n")
    L.append("| Liga | Mecze | football-data | API-Football | OddsPapi |\n| --- | --: | --: | --: | --: |")
    pok = dop.get("pokrycie", {})
    sumy = {"mecze": 0, "fd": 0, "apif": 0, "oddspapi": 0, "fd_n": 0, "apif_n": 0}
    for liga in konfig.ligi:
        p = pok.get(liga.klucz)
        if not p:
            continue
        n = p.get("mecze", 0)
        fd_t = _pct(p.get("fd", 0), n) if liga.fd else "brak pliku"
        af_t = (_pct(p.get("apif", 0), n - p.get("apif_pozniej", 0)) + (f" + {p['apif_pozniej']} później"
                if p.get("apif_pozniej") else "")) if liga.apif else "–"
        L.append(f"| {liga.nazwa} | {n} | {fd_t} | {af_t} | {_pct(p.get('oddspapi', 0), n)} |")
        sumy["mecze"] += n
        sumy["oddspapi"] += p.get("oddspapi", 0)
        if liga.fd:
            sumy["fd"] += p.get("fd", 0)
            sumy["fd_n"] += n
        if liga.apif:
            sumy["apif"] += p.get("apif", 0)
            sumy["apif_n"] += n - p.get("apif_pozniej", 0)
    L.append(f"| **Razem** | {sumy['mecze']} | {_pct(sumy['fd'], sumy['fd_n'])} | "
             f"{_pct(sumy['apif'], sumy['apif_n'])} | {_pct(sumy['oddspapi'], sumy['mecze'])} |")
    if r.get("ligi_bez_meczow"):
        L.append(f"\nLigi bez meczów w ofercie na 72 h: {', '.join(r['ligi_bez_meczow'])}.")
    L.append("\n„Później”: mecz dalej niż jutro. Darmowy plan API-Football zna mecze tylko od wczoraj do jutra, "
             "więc dopasowanie przyjdzie w kolejnych przebiegach.")

    pom = dop.get("pominiete", [])
    if pom:
        L.append(f"\n### Pominięte dopasowania ({len(pom)})\n")
        L.append("Niepewne dopasowanie to brak dopasowania. Popraw przez `config/druzyny.toml`.\n")
        L.append("| Źródło | Liga | Mecz | Powód |\n| --- | --- | --- | --- |")
        for p in pom[:60]:
            L.append(f"| {p['zrodlo']} | {p['liga']} | {p['mecz']} | {p['powod']} |")
        if len(pom) > 60:
            L.append(f"| … | | | jeszcze {len(pom) - 60} w `data/wyjscie/dopasowania.json` |")

    nz = sb.get("nieznane_rynki", [])
    L.append(f"\n## Nieznane rynki Superbetu ({len(nz)})\n")
    if nz:
        L.append("Dopisz je do `config/rynki.toml` (sekcja `[rynki]` albo `[pominiete]`).\n")
        L.append("| marketId | Nazwa | Kursy | Mecze | Powód |\n| --: | --- | --: | --: | --- |")
        for n in nz[:30]:
            L.append(f"| {n['marketId']} | {n['nazwa']} | {n['kursy']} | {n['mecze']} | {n['powod']} |")
    else:
        L.append("Brak: każdy rynek jest w tabeli albo świadomie pominięty.")

    pom_r = sb.get("pominiete_rynki") or {}
    braki = {k: v for k, v in pom_r.items() if k in BEZ_STATYSTYKI}
    L.append("\n## Rynki Superbetu bez statystyki w źródłach\n")
    L.append("Tych rynków nie da się policzyć ani rozliczyć z football-data i API-Football (bez statystyk zawodników, "
             "których w tym etapie nie pobieramy). Kombinacje nie są tu brakiem: Etap 3 złoży je z pojedynczych "
             f"zdarzeń ({sum(x['kursy'] for x in pom_r.get('kombinacje', []))} kursów).\n")
    if braki:
        L.append("| Kategoria | Rynki | Kursy | Przykłady |\n| --- | --: | --: | --- |")
        for kat, lista in sorted(braki.items(), key=lambda kv: -sum(x["kursy"] for x in kv[1])):
            przyklady = "; ".join(x["nazwa"] for x in lista[:5])
            L.append(f"| {BEZ_STATYSTYKI[kat]} | {len(lista)} | {sum(x['kursy'] for x in lista)} | {przyklady} |")
    else:
        L.append("Brak w tym przebiegu.")

    if r.get("log"):
        L.append("\n## Dziennik\n")
        L.extend(f"- {x}" for x in r["log"][:40])
    return "\n".join(L) + "\n"


BEZ_STATYSTYKI = {
    "brak_statystyki": "statystyka spoza źródeł (wrzuty, wybicia od bramki, odbiory, karne, VAR…)",
    "zawodnicy": "zawodnicy (strzelcy, kartki, strzały zawodnika)",
    "trenerzy": "trenerzy",
    "minuty": "przedziały minut",
    "kolejnosc_i_przebieg": "kolejność i przebieg (pierwszy gol, kto prowadził, wynik w połowach…)",
}


def _bledy(d: dict) -> str:
    b = d.get("bledy") or []
    return f"; **błędy: {len(b)}** ({'; '.join(map(str, b[:3]))})" if b else ""


def _slownik(d: dict | None) -> str:
    return ", ".join(f"{k}: {v}" for k, v in sorted((d or {}).items())) or "nic"
