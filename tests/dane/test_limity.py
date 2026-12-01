from datetime import date

from beatbuka.konfig import Konfig, Liga
from beatbuka.limity import Liczniki, budzet_apif, zaplanuj

DZIS = date(2026, 12, 6)
K = Konfig([
    Liga("polska-1", "Ekstraklasa", (644,), "new/POL", 106, 202, "api-football", 1),
    Liga("anglia-1", "PL", (106,), "E0", 39, 17, "football-data", 1),
    Liga("puchar-wlochy", "CI", (45,), None, 137, 328, "api-football", 3),
])


def mecz(liga, d, status="FT", staty="brak", gid=1, aid=2, **kw):
    return {"liga": liga, "data": d, "status": status, "staty": staty, "gid": gid, "aid": aid, **kw}


def test_kolejka_priorytety_i_kolejnosc():
    stan = {
        "listy": {"2026-12-06": {"pobrano_dnia": "2026-12-06"}},
        "mecze": {
            "10": mecz("polska-1", "2026-12-05"),
            "11": mecz("polska-1", "2026-12-04"),
            "12": mecz("puchar-wlochy", "2026-12-05"),
            "13": mecz("polska-1", "2026-12-05", staty="ok"),
            "14": mecz("anglia-1", "2026-12-05", gid=42),           # drużyna z oferty, brak w CSV
            "15": mecz("anglia-1", "2026-12-05", gid=7, aid=8),     # nie gra w ofercie
            "16": mecz("polska-1", "2026-12-03", status="NS"),      # brak wyniku sprzed wczoraj
            "17": mecz("polska-1", "2026-12-05", proby=3),          # 3 nieudane próby
            "18": mecz("polska-1", "2026-12-06", status="NS"),      # dziś: jeszcze nie
            "19": mecz("polska-1", "2026-12-05", status="PST"),     # przełożony
            "20": mecz("polska-1", "2024-09-01", wstecz=True),
        },
        "sezony_wstecz": {},
    }
    z = zaplanuj(stan, K, DZIS, {("anglia-1", 42)}, ma_staty_fd=lambda m: False)
    assert [(x.priorytet, x.typ, x.klucz) for x in z] == [
        (1, "lista", "2026-12-05"), (1, "lista", "2026-12-07"),
        (2, "staty", "10"), (2, "staty", "11"), (2, "staty", "12"),
        (3, "wynik", "16"),
        (4, "staty", "14"),
        (5, "staty", "20"), (5, "sezon", "polska-1:2024"), (5, "sezon", "puchar-wlochy:2024"),
    ]


def test_luka_fd_znika_gdy_csv_ma_mecz():
    stan = {"listy": {}, "mecze": {"14": mecz("anglia-1", "2026-12-05", gid=42)}, "sezony_wstecz": {}}
    z = zaplanuj(stan, K, DZIS, {("anglia-1", 42)}, ma_staty_fd=lambda m: True)
    assert all(x.klucz != "14" for x in z)


def test_budzet():
    assert budzet_apif(6, 100) == 84
    assert budzet_apif(95, 100) == 0
    assert budzet_apif(None, 100) == 0
    assert budzet_apif(0, 100, zuzyte_w_przebiegu=80) == 5


def test_liczniki(tmp_path):
    p = tmp_path / "z.json"
    l = Liczniki(p)
    l.dodaj("oddspapi", date(2026, 12, 1), 3)
    l.dodaj("oddspapi", date(2026, 12, 2))
    l.dodaj("oddspapi", date(2026, 11, 30), 5)
    l.zapisz()
    l2 = Liczniki(p)
    assert l2.miesiac("oddspapi", date(2026, 12, 15)) == 4 and l2.dzien("oddspapi", date(2026, 12, 1)) == 3
