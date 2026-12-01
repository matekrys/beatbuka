import httpx
import pytest

from beatbuka import siec


class BezCzekania:
    def czekaj(self, host: str, odstep: float) -> None:
        pass


@pytest.fixture(autouse=True)
def bez_czekania(monkeypatch):
    monkeypatch.setattr(siec, "zegar", BezCzekania())


@pytest.fixture
def mock_client():
    def make(handler):
        return httpx.Client(transport=httpx.MockTransport(handler), timeout=20)

    return make
