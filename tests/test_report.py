import inspect

from probe.core import CheckResult
from probe.report import build_report

META = {"where": "GitHub Actions", "started_at": "2026-12-01T05:00:00+01:00"}


def r(source, verdict, name="krok", url="https://x.test/", note=""):
    return CheckResult(source, name, url, 200 if verdict == "OK" else None, 10, verdict, note, '{"a":1}')


def test_decision_plan_a():
    md, data = build_report([r("superbet", "OK"), r("sofascore", "OK")], META)
    assert "Plan A działa: wszystkie źródła odpowiadają z tego miejsca." in md
    assert data["decision"] == "plan_a"
    assert "GitHub Actions" in md and "2026-12-01" in md


def test_decision_fallback():
    results = [r("superbet", "OK"), r("sofascore", "OK", "a"), r("sofascore", "ZABLOKOWANE", "b")]
    md, data = build_report(results, META)
    assert "Potrzebny plan awaryjny dla: sofascore." in md
    assert data["blocked_sources"] == ["sofascore"]
    assert data["decision"] == "fallback"
    assert data["sources"]["sofascore"] == "ZABLOKOWANE"


def test_worst_verdict_order():
    _, data = build_report([r("x", "OK"), r("x", "BŁĄD"), r("x", "POMINIĘTE")], META)
    assert data["sources"]["x"] == "BŁĄD"
    _, data = build_report([r("y", "BŁĄD"), r("y", "ZABLOKOWANE")], META)
    assert data["sources"]["y"] == "ZABLOKOWANE"
    _, data = build_report([r("z", "OK"), r("z", "POMINIĘTE")], META)
    assert data["sources"]["z"] == "OK"


def test_skipped_only_not_blocking():
    md, data = build_report([r("superbet", "OK"), r("oddspapi", "POMINIĘTE")], META)
    assert "oddspapi" not in data["blocked_sources"]
    assert data["sources"]["oddspapi"] == "POMINIĘTE"
    assert data["decision"] == "plan_a"


def test_decision_is_one_sentence_section():
    md, _ = build_report([r("superbet", "ZABLOKOWANE"), r("sofascore", "ZABLOKOWANE")], META)
    section = md.split("## Decyzja", 1)[1].split("##", 1)[0].strip()
    assert section == "Potrzebny plan awaryjny dla: superbet, sofascore."


def test_no_secret_in_report():
    md, data = build_report([r("oddspapi", "OK", url="https://api.test/v4?apiKey=***")], META)
    assert "apiKey=***" in md
    assert "apiKey=***" in str(data)
    params = list(inspect.signature(build_report).parameters)
    assert params == ["results", "meta"]


def test_samples_in_details_and_pipes_escaped():
    md, data = build_report([r("superbet", "OK", note="a | b")], META)
    assert "<details>" in md
    assert "a \\| b" in md
    assert data["steps"][0]["note"] == "a | b"


def test_errors_are_not_plan_a():
    md, data = build_report([r("superbet", "OK"), r("sofascore", "BŁĄD")], META)
    assert data["decision"] == "errors"
    assert "Plan A" not in md
    assert "Brak blokad, ale werdykt niepewny przez błędy w: sofascore." in md
