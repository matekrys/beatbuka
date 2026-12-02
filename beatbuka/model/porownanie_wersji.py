"""Porównanie dwóch wersji modelu na tym samym wejściu: data/wyjscie (główna) kontra data/wyjscie-test.

`python -m beatbuka model --porownaj-z data/wyjscie-test` zapisuje w tym katalogu porownanie.json (format dla ekranu
„Porównanie” w /test/, opis w docs/kontrakty/porownanie.md) i porownanie.md (dla ludzi).
"""
from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable

FORMAT = 1
PROG_PULI = 0.70
FLAGI_POZA_PULA = {"brak_rynku", "brak_statystyk", "podejrzane", "mala_proba"}
PROGI_PP = (2, 5, 10)
TOP = 20


def _klucz(m: dict, t: list) -> str:
    return f"{m['id']}|{t[0]}|{t[1]}|{t[2]}"


def _typy(typy_json: dict) -> dict[str, dict]:
    out = {}
    for m in typy_json.get("mecze", []):
        for t in m["typy"]:
            out[_klucz(m, t)] = {"mecz_id": m["id"], "mecz": f"{m['gospodarz']} – {m['gosc']}", "liga": m["liga"],
                                 "start_utc": m["start_utc"], "rynek": t[0], "etykieta": t[14], "kurs": t[3],
                                 "pewnosc": t[5], "value": t[7], "value_12": t[8], "flagi": t[12],
                                 "pokrycia": t[13] is not None}
    return out


def w_puli(t: dict | None) -> bool:
    """Pula kuponowa (reguły Etapu 5): pewność ≥ 70%, historia obu drużyn, bez flag wykluczających."""
    return bool(t and t["pewnosc"] is not None and t["pewnosc"] >= PROG_PULI and t["pokrycia"]
                and not FLAGI_POZA_PULA & set(t["flagi"]))


def _krotko(t: dict) -> dict:
    return {k: t[k] for k in ("mecz_id", "mecz", "liga", "etykieta", "kurs", "pewnosc", "value", "flagi")}


def porownaj(glowna: dict, testowa: dict, kupony: dict | None = None) -> dict:
    a, b = _typy(glowna), _typy(testowa)
    wspolne = sorted(set(a) & set(b))
    zmiany = []
    for k in wspolne:
        x, y = a[k], b[k]
        if x["pewnosc"] is None and y["pewnosc"] is None:
            continue
        dp = None if x["pewnosc"] is None or y["pewnosc"] is None else round((y["pewnosc"] - x["pewnosc"]) * 100, 2)
        dv = None if x["value"] is None or y["value"] is None else round((y["value"] - x["value"]) * 100, 2)
        zmiany.append({**_krotko(y), "pewnosc_stara": x["pewnosc"], "pewnosc_nowa": y["pewnosc"],
                       "value_stare": x["value"], "value_nowe": y["value"], "zmiana_pp": dp, "zmiana_value_pp": dv,
                       "flagi_stare": x["flagi"], "flagi_nowe": y["flagi"]})
    zm_p = [z for z in zmiany if z["zmiana_pp"] is not None]
    rozklad = {f"ponad_{p}_pp": sum(abs(z["zmiana_pp"]) > p for z in zm_p) for p in PROGI_PP}
    rozklad["w_gore_ponad_2_pp"] = sum(z["zmiana_pp"] > 2 for z in zm_p)
    rozklad["w_dol_ponad_2_pp"] = sum(z["zmiana_pp"] < -2 for z in zm_p)
    rozklad["bez_zmian"] = sum(abs(z["zmiana_pp"]) < 1e-9 for z in zm_p)
    rozklad["pewnosc_znikla"] = sum(1 for z in zmiany if z["pewnosc_stara"] is not None and z["pewnosc_nowa"] is None)
    rozklad["pewnosc_doszla"] = sum(1 for z in zmiany if z["pewnosc_stara"] is None and z["pewnosc_nowa"] is not None)
    weszly = [_krotko(b[k]) for k in sorted(b) if w_puli(b[k]) and not w_puli(a.get(k))]
    wypadly = [_krotko(a[k]) for k in sorted(a) if w_puli(a[k]) and not w_puli(b.get(k))]

    def licz(t: dict, tj: dict) -> dict:
        return {"mecze": len(tj.get("mecze", [])), "typy": len(t), "z_pewnoscia": sum(x["pewnosc"] is not None for x in t.values()),
                "w_puli": sum(w_puli(x) for x in t.values()),
                "podejrzane": sum("podejrzane" in x["flagi"] for x in t.values()),
                "wygenerowano": tj.get("wygenerowano"), "model": (tj.get("model") or {}).get("wersja")}

    return {
        "format": FORMAT,
        "wygenerowano": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "glowna": licz(a, glowna), "testowa": licz(b, testowa),
        "tylko_w_glownej": len(set(a) - set(b)), "tylko_w_testowej": len(set(b) - set(a)),
        "zmiany_pewnosci": rozklad,
        "najwieksze_zmiany_pewnosci": sorted(zm_p, key=lambda z: -abs(z["zmiana_pp"]))[:TOP],
        "najwieksze_zmiany_value": sorted([z for z in zmiany if z["zmiana_value_pp"] is not None],
                                          key=lambda z: -abs(z["zmiana_value_pp"]))[:TOP],
        "pula_kuponowa": {"prog": PROG_PULI, "weszly_liczba": len(weszly), "wypadly_liczba": len(wypadly),
                          "weszly": weszly[:50], "wypadly": wypadly[:50]},
        "kupony": kupony,
    }


def kupony_obu(typy_glowne: Path, kod_glowny: Path, typy_testowe: Path, kod_testowy: Path, teraz: datetime,
               cli: Callable | None = None) -> dict | None:
    """Kupony dzienne apki (4 przedziały) z obu wersji, tym samym kodem co bramka (kupony/cli.ts danej wersji)."""
    from beatbuka import bramka
    cli = cli or bramka.uruchom_cli
    zad = bramka.zadania_apki([], teraz, True)
    out = {"przedzialy": [z["przedzial"] for z in zad], "glowna": {}, "testowa": {}}
    try:
        for nazwa, typy, kod in (("glowna", typy_glowne, kod_glowny), ("testowa", typy_testowe, kod_testowy)):
            w = cli(kod, typy, zad, teraz)
            for z, r in zip(zad, w["wyniki"]):
                k = r["kupony"][0] if r["kupony"] else None
                out[nazwa][z["przedzial"]] = None if k is None else {
                    "kurs": k["kurs"], "szansa": k["szansa"], "value": k["value"],
                    "zdarzenia": [{"mecz": e["mecz"], "rynek": e["rynek"], "kurs": e["kurs"], "pewnosc": e["pewnosc"]}
                                  for e in k["zdarzenia"]]}
    except Exception as exc:          # brak Node albo błąd kuponów nie blokuje porównania typów
        out["blad"] = str(exc)[:300]
    return out


def _pr(x) -> str:
    return "–" if x is None else f"{x:.1%}".replace(".", ",")


def markdown(p: dict, galaz: dict | None = None) -> str:
    g, t = p["glowna"], p["testowa"]
    l = ["# Porównanie wersji modelu: główna kontra testowa", ""]
    if galaz:
        l += [f"Gałąź **{galaz.get('galaz')}** (commit {str(galaz.get('commit', ''))[:7]}), wejście z przebiegu "
              f"{galaz.get('wejscie', {}).get('oferta_z', '?')}, kod główny {str(galaz.get('wejscie', {}).get('main', ''))[:7]}.", ""]
    l += ["| | Główna | Testowa |", "| --- | --- | --- |"]
    for k, n in (("mecze", "Mecze"), ("typy", "Zdarzenia"), ("z_pewnoscia", "Z pewnością"), ("w_puli", "W puli kuponowej"),
                 ("podejrzane", "Podejrzane")):
        l.append(f"| {n} | {g[k]} | {t[k]} |")
    r = p["zmiany_pewnosci"]
    l += ["", f"Zmiana pewności: ponad 2 pp **{r['ponad_2_pp']}** (w górę {r['w_gore_ponad_2_pp']}, w dół "
          f"{r['w_dol_ponad_2_pp']}), ponad 5 pp {r['ponad_5_pp']}, ponad 10 pp {r['ponad_10_pp']}; bez zmian "
          f"{r['bez_zmian']}. Pula kuponowa: weszło {p['pula_kuponowa']['weszly_liczba']}, wypadło "
          f"{p['pula_kuponowa']['wypadly_liczba']}.", "",
          "## Największe zmiany pewności", "", "| Mecz | Zdarzenie | Kurs | Było | Jest | Zmiana |", "| --- | --- | --- | --- | --- | --- |"]
    for z in p["najwieksze_zmiany_pewnosci"]:
        l.append(f"| {z['mecz']} | {z['etykieta']} | {z['kurs']} | {_pr(z['pewnosc_stara'])} | {_pr(z['pewnosc_nowa'])} | "
                 f"{z['zmiana_pp']:+.1f} pp |")
    l += ["", "## Największe zmiany value", "", "| Mecz | Zdarzenie | Kurs | Było | Jest |", "| --- | --- | --- | --- | --- |"]
    for z in p["najwieksze_zmiany_value"]:
        l.append(f"| {z['mecz']} | {z['etykieta']} | {z['kurs']} | {_pr(z['value_stare'])} | {_pr(z['value_nowe'])} |")
    kp = p.get("kupony")
    if kp:
        l += ["", "## Kupony apki (najlepszy w przedziale)", ""]
        if kp.get("blad"):
            l.append(f"Kuponów nie policzono: {kp['blad']}")
        else:
            l += ["| Przedział | Główna: kurs / szansa / zdarzeń | Testowa: kurs / szansa / zdarzeń |", "| --- | --- | --- |"]
            for prz in kp["przedzialy"]:
                kol = []
                for w in ("glowna", "testowa"):
                    k = kp[w].get(prz)
                    kol.append("brak kuponu" if not k else f"{k['kurs']:.2f} / {_pr(k['szansa'])} / {len(k['zdarzenia'])}")
                l.append(f"| {prz} | {kol[0]} | {kol[1]} |")
    return "\n".join(l) + "\n"


def uruchom(glowna_kat: Path, testowa_kat: Path, kupony: dict | None = None, galaz: dict | None = None) -> dict:
    g = json.loads((glowna_kat / "typy.json").read_text(encoding="utf-8"))
    t = json.loads((testowa_kat / "typy.json").read_text(encoding="utf-8"))
    p = porownaj(g, t, kupony)
    (testowa_kat / "porownanie.json").write_text(json.dumps(p, ensure_ascii=False, separators=(",", ":")) + "\n",
                                                 encoding="utf-8")
    (testowa_kat / "porownanie.md").write_text(markdown(p, galaz), encoding="utf-8")
    return p
