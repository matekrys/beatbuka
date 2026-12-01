import pytest

from beatbuka import konfig


def test_prawdziwa_konfiguracja_jest_poprawna():
    k = konfig.wczytaj("config/ligi.toml")
    assert 28 <= len(k.ligi) <= 34
    klucze = k.po_kluczu()
    assert klucze["anglia-1"].fd_glowny and klucze["polska-1"].statystyki == "api-football"
    assert k.po_turnieju_superbet()[644].klucz == "polska-1"


def test_bledy_po_polsku(tmp_path):
    f = tmp_path / "l.toml"
    f.write_text(
        '[[liga]]\nklucz="A b"\nsuperbet=[1]\nfd="XX"\nstatystyki="sofascore"\npriorytet=5\n'
        '[[liga]]\nklucz="b"\nsuperbet=[1]\nstatystyki="api-football"\npriorytet=1\n', encoding="utf-8")
    with pytest.raises(ValueError) as e:
        konfig.wczytaj(f)
    msg = str(e.value)
    for frag in ("klucz musi", "nieznany kod football-data", "statystyki muszą", "priorytet",
                 "turniej Superbetu 1 jest już", "wymagają pola apif"):
        assert frag in msg
