"""Kontrakt wyjścia Etapu 3: przykłady w docs/kontrakty muszą przechodzić schemat."""
import json
from pathlib import Path

import jsonschema
import pytest

K = Path(__file__).resolve().parents[2] / "docs/kontrakty"


@pytest.mark.parametrize("schemat,plik", [
    ("typy.schema.json", "przyklad/typy.json"),
    ("mecz.schema.json", "przyklad/mecze/14828560.json"),
])
def test_przyklad_zgodny_ze_schematem(schemat, plik):
    jsonschema.validate(json.loads((K / plik).read_text(encoding="utf-8")),
                        json.loads((K / schemat).read_text(encoding="utf-8")))


def test_kolumny_typu_zgodne_z_dlugoscia_wiersza():
    d = json.loads((K / "przyklad/typy.json").read_text(encoding="utf-8"))
    for m in d["mecze"]:
        for t in m["typy"]:
            assert len(t) == len(d["kolumny_typu"])
            p, kurs = t[5], t[3]
            if p is not None:
                assert t[6] == pytest.approx(1 / p, abs=2e-3)
                assert t[7] == pytest.approx(p * kurs - 1, abs=2e-4)
                assert t[8] == pytest.approx(p * kurs * 0.88 - 1, abs=2e-4)
