import httpx

from probe.core import classify, fetch, mask
from tests.conftest import mock_client


def _respond(status=200, ctype="application/json", text='{"a":1}'):
    def handler(request):
        return httpx.Response(status, headers={"content-type": ctype}, text=text)
    return handler


def test_ok_json():
    res, data = fetch(mock_client(_respond()), "src", "krok", "https://x.test/a")
    assert res.verdict == "OK"
    assert res.status == 200
    assert isinstance(res.ms, int) and res.ms >= 0
    assert data == {"a": 1}


def test_html_challenge_is_blocked():
    html = "<!DOCTYPE html><html><title>Just a moment...</title></html>"
    res, data = fetch(mock_client(_respond(200, "text/html", html)), "s", "k", "https://x.test/")
    assert res.verdict == "ZABLOKOWANE"
    assert "HTML zamiast JSON" in res.note
    assert data is None


def test_html_body_with_json_header_is_blocked():
    assert classify(200, "application/json", "  <html>captcha</html>")[0] == "ZABLOKOWANE"


def test_403_blocked():
    res, _ = fetch(mock_client(_respond(403, text="nope")), "s", "k", "https://x.test/")
    assert res.verdict == "ZABLOKOWANE"


def test_401_blocked():
    assert classify(401, "application/json", "{}")[0] == "ZABLOKOWANE"


def test_429_limit():
    res, _ = fetch(mock_client(_respond(429, text="{}")), "s", "k", "https://x.test/")
    assert res.verdict == "ZABLOKOWANE"
    assert "limit" in res.note


def test_500_error():
    res, _ = fetch(mock_client(_respond(500, text="boom")), "s", "k", "https://x.test/")
    assert res.verdict == "BŁĄD"


def test_404_error():
    assert classify(404, "application/json", "{}")[0] == "BŁĄD"


def test_invalid_json_is_error():
    res, data = fetch(mock_client(_respond(200, "application/json", "{nie-json")), "s", "k", "https://x.test/")
    assert res.verdict == "BŁĄD"
    assert data is None


def test_network_error():
    def handler(request):
        raise httpx.ConnectError("brak sieci", request=request)
    res, data = fetch(mock_client(handler), "s", "k", "https://x.test/")
    assert res.verdict == "BŁĄD"
    assert res.status is None
    assert data is None


def test_timeout_error():
    def handler(request):
        raise httpx.ReadTimeout("za długo", request=request)
    res, _ = fetch(mock_client(handler), "s", "k", "https://x.test/")
    assert res.verdict == "BŁĄD"
    assert "20 s" in res.note or "czas" in res.note


def test_secret_masked():
    client = mock_client(_respond(text='{"echo":"SEKRET123"}'))
    res, _ = fetch(client, "s", "k", "https://x.test/a", params={"apiKey": "SEKRET123"}, secrets=["SEKRET123"])
    assert "SEKRET123" not in res.url
    assert "SEKRET123" not in res.sample
    assert "***" in res.url
    assert "***" in res.sample


def test_secret_masked_in_network_error_note():
    def handler(request):
        raise httpx.ConnectError(f"fail {request.url}", request=request)
    res, _ = fetch(mock_client(handler), "s", "k", "https://x.test/", params={"apiKey": "SEKRET123"}, secrets=["SEKRET123"])
    assert "SEKRET123" not in res.note + res.url + res.sample


def test_mask_ignores_empty_secret():
    assert mask("abc", ["", "b"]) == "a***c"


def test_sample_truncated():
    res, _ = fetch(mock_client(_respond(text='"' + "x" * 10_000 + '"')), "s", "k", "https://x.test/")
    assert len(res.sample) <= 2000


def test_email_always_masked():
    assert mask('{"email":"kto.s@gmail.com"}', []) == '{"email":"***"}'
