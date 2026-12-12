"""Składanie typy.json na małych danych: zgodność ze schematem, value, flagi, ligi bez statystyk."""
import json
from datetime import datetime, timezone
from pathlib import Path

import jsonschema
import numpy as np
import pytest

from beatbuka.model import historia as H
from beatbuka.model import typy as T

ROOT = Path(__file__).resolve().parents[2]
SCHEMAT = json.loads((ROOT / "docs/kontrakty/typy.schema.json").read_text(encoding="utf-8"))
SCHEMAT_M = json.loads((ROOT / "docs/kontrakty/mecz.schema.json").read_text(encoding="utf-8"))


def _historia(W):
    rng = np.random.default_rng(11)
    druz = ["Lech", "Legia", "Rakow", "Piast", "Gornik", "Cracovia"]
    w = []
    d0 = np.datetime64("2025-08-01", "D")
    for k in range(6):
        for i, g in enumerate(druz):
            for j, a in enumerate(druz):
                if i != j:
                    dz = str(d0 + np.timedelta64(k * 50 + i * 3 + j, "D"))
                    rg, ra = rng.poisson(5.5), rng.poisson(4.5)
                    w.append(W(dz, "anglia-1", g, a, rng.poisson(1.5), rng.poisson(1.1),
                               gole_g_1p=0, gole_a_1p=0, rozne_g=rg, rozne_a=ra, zolte_g=rng.poisson(2),
                               zolte_a=rng.poisson(2), czerwone_g=0, czerwone_a=0, strzaly_g=rng.poisson(13),
                               strzaly_a=rng.poisson(11), celne_g=rng.poisson(4.5), celne_a=rng.poisson(3.8),
                               faule_g=rng.poisson(11), faule_a=rng.poisson(12)))
    # liga bez statystyk: same gole
    for k in range(40):
        w.append(W(str(d0 + np.timedelta64(k * 7, "D")), "polska-2", "Wisla", "Ruch", 1, 1))
    return H.zbuduj(sorted(w, key=lambda r: r["data"]))


def _oferta():
    k = [[547, "1", None, 2.1, 1], [547, "X", None, 3.4, 1], [547, "2", None, 3.6, 1],
         [200734, "pow", 2.5, 1.9, 1], [200734, "pon", 2.5, 1.9, 1], [704, "pow", 9.5, 1.85, 1],
         [704, "pon", 9.5, 1.85, 1], [878, "pow", 4.5, 1.9, 0], [200736, "1", -0.25, 2.0, 0],
         [200741, "1:0", None, 7.5, 0], [2365, "1/1", None, 3.5, 0], [200714, "pow", 3.5, 1.9, 0]]
    rynki = {"547": {"stat": "gole", "zakres": "mecz", "podmiot": "suma", "typ": "1x2"},
             "200734": {"stat": "gole", "zakres": "mecz", "podmiot": "suma", "typ": "ou"},
             "704": {"stat": "rozne", "zakres": "mecz", "podmiot": "suma", "typ": "ou"},
             "878": {"stat": "rozne", "zakres": "1p", "podmiot": "suma", "typ": "ou"},
             "200736": {"stat": "gole", "zakres": "mecz", "podmiot": "suma", "typ": "handicap_azj"},
             "200741": {"stat": "gole", "zakres": "mecz", "podmiot": "suma", "typ": "dokladny"},
             "2365": {"stat": "gole", "zakres": "mecz", "podmiot": "suma", "typ": "polowa_mecz"},
             "200714": {"stat": "spalone", "zakres": "mecz", "podmiot": "suma", "typ": "ou"}}
    return {"wygenerowano": "2026-12-01T17:00:00+00:00", "rynki": rynki, "mecze": [
        {"sb_id": 1, "betradar": "9", "liga": "anglia-1", "start_utc": "2026-12-02T19:30:00Z", "gospodarz": "Lech P.",
         "gosc": "Legia W.", "betbuilder": True, "dopasowania": {"fd": {"gospodarz": "Lech", "gosc": "Legia"}}, "kursy": k},
        {"sb_id": 2, "betradar": None, "liga": "polska-2", "start_utc": "2026-12-02T17:00:00Z", "gospodarz": "Wisla",
         "gosc": "Ruch", "dopasowania": {}, "kursy": k[:5] + [k[5]]}]}


def test_typy_zgodne_ze_schematem_i_spojne(W, tmp_path):
    h = _historia(W)
    mig = {"data": "2026-12-01", "buk": "pinnacle", "mecze": {"1": {"kursy": [
        {"typ": "1x2", "okres": "mecz", "linia": 0, "wynik": w, "kurs": x} for w, x in (("1", 2.0), ("X", 3.5), ("2", 4.0))]
        + [{"typ": "totals", "okres": "mecz", "linia": 2.5, "wynik": w, "kurs": x} for w, x in (("Over", 1.95), ("Under", 1.9))]}}}
    teraz = datetime(2026, 12, 1, 18, tzinfo=timezone.utc)
    typy, szcz, rap = T.policz(ROOT, _oferta(), mig, h, teraz, migawki_kalibracji=tmp_path / "oczek")
    jsonschema.validate(typy, SCHEMAT)
    for d in szcz.values():
        jsonschema.validate(d, SCHEMAT_M)
    m1, m2 = sorted(typy["mecze"], key=lambda m: m["id"])
    assert m1["betbuilder"] is True and m2["betbuilder"] is None   # stara oferta bez znacznika = nie wiadomo
    assert m1["dane"]["statystyki"] == "pelne" and m1["dane"]["rynek"] is True
    t = {(x[0], x[1], x[2]): x for x in m1["typy"]}
    # bez korekty kalibracji pow + pon = 1, 1X2 sumuje się do 1
    assert t[(200734, "pow", 2.5)][5] + t[(200734, "pon", 2.5)][5] == pytest.approx(1, abs=2e-4)
    assert sum(t[(547, w, None)][5] for w in "1X2") == pytest.approx(1, abs=3e-4)
    x = t[(547, "1", None)]
    assert x[7] == pytest.approx(x[5] * 2.1 - 1, abs=1e-3) and x[8] == pytest.approx(x[5] * 2.1 * 0.88 - 1, abs=1e-3)
    assert x[10] == pytest.approx((1 / 2.0) / (1 / 2.0 + 1 / 3.5 + 1 / 4.0), abs=1e-3)
    assert "brak_rynku" not in x[12] and "brak_rynku" in t[(704, "pow", 9.5)][12]
    assert t[(704, "pow", 9.5)][13] is not None and t[(704, "pow", 9.5)][15].startswith("Gospodarz ")
    assert (878, "pow", 4.5) not in t                        # mała próba (rożne w 1. połowie bez danych): poza wyjściem
    assert rap["mala_proba_usuniete"] >= 1
    x = t[(704, "pow", 9.5)]
    assert len(x[16]) == 12 and x[19] == x[17] and x[18] == pytest.approx(1 / x[17], abs=0.01)
    assert x[20] == pytest.approx(x[17] * 1.85 - 1, abs=1e-3) and x[23] == 1.85 and x[24] == "superbet"
    assert x[22] is not None                                  # przeciętna liczba rożnych z ostatnich meczów
    assert t[(200714, "pow", 3.5)][5] is None and t[(200714, "pow", 3.5)][12] == ["brak_statystyk"]
    assert t[(200736, "1", -0.25)][11] > 0                     # ćwiartka: część zwrotu
    assert m1["symulator"]["rozne"]["k"] is None or m1["symulator"]["rozne"]["k"] > 0
    # liga bez statystyk: gole tak, rożne null
    assert m2["dane"]["statystyki"] == "tylko_gole"
    t2 = {(x[0], x[1], x[2]): x for x in m2["typy"]}
    assert t2[(547, "1", None)][5] is not None and t2[(704, "pow", 9.5)][5] is None
    assert typy["ligi"]["polska-2"]["statystyki"] is False
    assert rap["migawki"] == 2 and (tmp_path / "oczek/1.json").exists()
    snap = json.loads((tmp_path / "oczek/1.json").read_text(encoding="utf-8"))
    assert any(z[0] == 878 for z in snap["zdarzenia"])           # wewnętrznie (kalibracja) mała próba zostaje


def test_bezpieczniki_regresja_puchary():
    """Zgłoszenie z 2026-12-02: pewność ~1,0 przy kursie 1,75–2,62 w pucharach (Ceuta–Cadiz, Como–Cremonese)."""
    # Ceuta–Cadiz „Rożne: poniżej 9,5”: kurs 1,75, model 0,99, bez kursu Pinnacle (brak_rynku)
    pew, fl = T.bezpieczniki(0.99, 1.75, None, ["brak_rynku"])
    assert pew == T.MAX_BEZ_RYNKU and "podejrzane" in fl          # 0,85 × 1,75 − 1 = +49% bez rynku
    # Como–Cremonese „Celne: poniżej 8,5”: kurs 2,62, model 1,00, rozbieżność z rynkiem, Pinnacle 0,40
    pew, fl = T.bezpieczniki(1.0, 2.62, 0.40, ["rozbieznosc"])
    assert pew == pytest.approx(0.45) and "podejrzane" not in fl   # 0,45 × 2,62 − 1 = +18%
    # rozbieżność bez kursu Pinnacle tego zdarzenia
    pew, fl = T.bezpieczniki(0.97, 2.0, None, ["rozbieznosc"])
    assert pew == T.MAX_BEZ_RYNKU and "podejrzane" in fl
    # duże value potwierdzone rynkiem nie jest podejrzane
    pew, fl = T.bezpieczniki(0.50, 2.8, 0.42, [])
    assert pew == 0.5 and "podejrzane" not in fl
    # zwykły typ bez zmian
    assert T.bezpieczniki(0.62, 1.7, 0.6, []) == (0.62, [])


def test_zrodla_druzyn_w_pucharze(W):
    """Puchar z drużynami z różnych lig: liga liczenia = liga gospodarza, korekta siły lig, ligi źródłowe."""
    rng = np.random.default_rng(5)
    w = []
    d0 = np.datetime64("2025-08-01", "D")
    for liga, dr in (("niemcy-1", ["Freiburg", "Mainz", "Koln"]), ("niemcy-2", ["Kaiserslautern", "Paderborn", "Kiel"])):
        for k in range(8):
            for i, g in enumerate(dr):
                for j, a in enumerate(dr):
                    if i != j:
                        w.append(W(str(d0 + np.timedelta64(k * 30 + i * 3 + j, "D")), liga, g, a, rng.poisson(1.5),
                                   rng.poisson(1.1), rozne_g=5, rozne_a=4))
    w.append(W("2025-10-28", "puchar-niemcy", "Kaiserslautern", "Freiburg", 1, 2, apif_gid=1, apif_aid=2))
    h = H.zbuduj(sorted(w, key=lambda r: r["data"]))
    from beatbuka import konfig
    pk = konfig.wczytaj(ROOT / "config/ligi.toml").po_kluczu()
    model = T.Model(h, np.datetime64("2026-12-01"), T.Parametry())
    z = T.zrodla(h, model, "puchar-niemcy", h.druzyna("niemcy-2", "Kaiserslautern"), h.druzyna("niemcy-1", "Freiburg"),
                 "puchar-niemcy", datetime(2026, 12, 2, 19, tzinfo=timezone.utc), pk)
    assert z["liczony_jak"]["id"] == "niemcy-2" and z["korekta_sily_lig"] is True
    assert z["opis"].startswith("Mecz liczony jak ligowy:") and z["opis"].endswith("tak")
    assert z["g"]["grupa"]["id"] == "niemcy-2" and z["a"]["grupa"]["id"] == "niemcy-1"
    ligi = {x["id"]: x for x in z["a"]["zrodla"]}
    assert ligi["niemcy-1"]["mecze_ze_statystykami"] == ligi["niemcy-1"]["mecze"] > 0
    assert ligi["puchar-niemcy"] == {"id": "puchar-niemcy", "nazwa": pk["puchar-niemcy"].nazwa, "mecze": 1,
                                     "mecze_ze_statystykami": 0}
    # drużyna spoza historii
    z2 = T.zrodla(h, model, "puchar-niemcy", None, h.druzyna("niemcy-1", "Freiburg"), "puchar-niemcy",
                  datetime(2026, 12, 2, 19, tzinfo=timezone.utc), pk)
    assert z2["g"]["w_historii"] is False and z2["g"]["zrodla"] == [] and z2["liczony_jak"]["id"] == "niemcy-1"
    assert z2["g"]["grupa"]["nazwa"].startswith("Drużyny spoza naszych lig")


def test_mieszanie_pokryc():
    assert T.mieszaj_pokrycia(0.7, 0.7, 1.0, 0.0) == pytest.approx(0.7)
    p = T.mieszaj_pokrycia(0.81, 0.742, 0.8468, 0.123)       # Brentford: model 81%, pokrycia 74%
    assert 0.75 < p < 0.81
    assert T.mieszaj_pokrycia(0.6, 1.0, 0.85, 0.12) < 0.75     # 100% pokryć obcięte do 98%


def test_bez_dubli_oferty():
    """Błąd 2026-12-04: „Gospodarz – liczba goli” 0,5 i „Gospodarz strzeli gola” to to samo zdarzenie (też w połowach)."""
    meta = {"544": {"stat": "gole", "zakres": "mecz", "podmiot": "g", "typ": "ou"},
            "2528": {"stat": "gole", "zakres": "mecz", "podmiot": "g", "typ": "ou"},
            "2529": {"stat": "gole", "zakres": "1p", "podmiot": "g", "typ": "ou"},
            "200255": {"stat": "gole", "zakres": "1p", "podmiot": "g", "typ": "ou"}}
    kursy = [[544, "pow", 0.5, 1.21, 1], [544, "pon", 0.5, 4.2, 1], [544, "pow", 1.5, 1.9, 1],
             [2528, "pow", 0.5, 1.21, 0], [2528, "pon", 0.5, 4.3, 0],
             [2529, "pow", 0.5, 1.83, 1], [200255, "pow", 0.5, 1.85, 0],
             [999, "pow", 0.5, 2.0, 0]]                    # rynek bez metadanych przechodzi bez zmian
    out = T.bez_dubli(kursy, meta)
    assert out == [[544, "pow", 0.5, 1.21, 1], [544, "pow", 1.5, 1.9, 1], [2528, "pon", 0.5, 4.3, 0],
                   [200255, "pow", 0.5, 1.85, 0], [999, "pow", 0.5, 2.0, 0]]

