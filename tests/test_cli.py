import json
import types

import probe.__main__ as cli
from probe.core import CheckResult


def _fake(name, verdict="OK", boom=False):
    def run(client, env):
        if boom:
            raise RuntimeError("bug w module")
        return [CheckResult(name, "krok", "https://x.test/", 200, 5, verdict, "", "{}")]
    return types.SimpleNamespace(NAME=name, run=run)


def test_main_writes_reports(tmp_path, monkeypatch):
    monkeypatch.setattr(cli, "SOURCES", [_fake("sztuczne")])
    monkeypatch.delenv("GITHUB_STEP_SUMMARY", raising=False)
    assert cli.main(["--out", str(tmp_path), "--where", "test"]) == 0
    md = list(tmp_path.glob("*.md"))
    js = list(tmp_path.glob("*.json"))
    assert len(md) == 1 and len(js) == 1
    assert md[0].name.startswith("probe-")
    assert "test" in md[0].read_text(encoding="utf-8")
    assert json.loads(js[0].read_text(encoding="utf-8"))["decision"] == "plan_a"


def test_main_survives_crashing_source_and_writes_summary(tmp_path, monkeypatch):
    summary = tmp_path / "summary.md"
    monkeypatch.setenv("GITHUB_STEP_SUMMARY", str(summary))
    monkeypatch.setattr(cli, "SOURCES", [_fake("zepsute", boom=True), _fake("dobre")])
    out = tmp_path / "out"
    assert cli.main(["--out", str(out), "--where", "test"]) == 0
    data = json.loads(next(out.glob("*.json")).read_text(encoding="utf-8"))
    assert data["sources"] == {"zepsute": "BŁĄD", "dobre": "OK"}
    assert "Decyzja" in summary.read_text(encoding="utf-8")


def test_default_where(monkeypatch):
    monkeypatch.setenv("GITHUB_ACTIONS", "true")
    assert cli.parse_args([]).where == "GitHub Actions"
    monkeypatch.delenv("GITHUB_ACTIONS")
    assert cli.parse_args([]).where == "komputer lokalny"
