import httpx
import pytest

from probe import core


class NoWaitClock:
    def wait(self, host: str) -> None:
        pass


@pytest.fixture(autouse=True)
def no_wait(monkeypatch):
    monkeypatch.setattr(core, "clock", NoWaitClock())


def mock_client(handler) -> httpx.Client:
    return httpx.Client(transport=httpx.MockTransport(handler), timeout=20)
