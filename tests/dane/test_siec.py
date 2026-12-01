import httpx

from beatbuka import siec


def test_maskuj_klucz_i_email():
    assert siec.maskuj("https://x/?apiKey=SEKRET1&a=jan@wp.pl", ["SEKRET1"]) == "https://x/?apiKey=***&a=***"


def test_pobierz_maskuje_url_i_parsuje_json(mock_client):
    c = mock_client(lambda req: httpx.Response(200, json={"a": 1}))
    odp = siec.pobierz(c, "https://api.test/x", params={"apiKey": "TAJNE"}, sekrety=["TAJNE"])
    assert odp.ok and odp.dane == {"a": 1}
    assert "TAJNE" not in odp.url


def test_pobierz_html_to_blad(mock_client):
    c = mock_client(lambda req: httpx.Response(200, text="<html>Just a moment</html>"))
    odp = siec.pobierz(c, "https://api.test/x")
    assert not odp.ok and "HTML" in odp.blad


def test_pobierz_ponawia_5xx_ale_nie_429(mock_client):
    calls = []

    def h(req):
        calls.append(1)
        return httpx.Response(503 if len(calls) == 1 else 200, json=[])

    odp = siec.pobierz(mock_client(h), "https://api.test/x")
    assert odp.ok and len(calls) == 2

    calls.clear()
    odp = siec.pobierz(mock_client(lambda r: (calls.append(1), httpx.Response(429))[1]), "https://api.test/x")
    assert odp.blad == "HTTP 429" and len(calls) == 1


def test_blad_sieci_nie_rzuca(mock_client):
    def h(req):
        raise httpx.ConnectError("nie ma", request=req)

    odp = siec.pobierz(mock_client(h), "https://api.test/x?k=TAJNE", sekrety=["TAJNE"], proby=2)
    assert not odp.ok and "TAJNE" not in odp.url
