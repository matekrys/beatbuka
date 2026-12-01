"""Rdzeń zapytań: pomiar czasu, wykrywanie blokady, maskowanie kluczy, przycinanie próbek.

Zasada: żaden błąd sieci nie wychodzi stąd jako wyjątek. Każdy problem to wynik w raporcie.
"""
from __future__ import annotations

import json
import re
import time
from dataclasses import dataclass
from typing import Any, Mapping, Sequence

import httpx

OK = "OK"
ZABLOKOWANE = "ZABLOKOWANE"
BLAD = "BŁĄD"
POMINIETE = "POMINIĘTE"

TIMEOUT_S = 20
SAMPLE_MAX = 2000
MIN_GAP_S = 1.0

# Zwykły Chrome na Windows 11: źródła nieoficjalne częściej odrzucają nietypowe klienty.
USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)


@dataclass
class CheckResult:
    source: str
    name: str
    url: str
    status: int | None
    ms: int | None
    verdict: str
    note: str
    sample: str


class PoliteClock:
    """Pilnuje odstępu co najmniej MIN_GAP_S między zapytaniami do tego samego hosta."""

    def __init__(self, gap: float = MIN_GAP_S) -> None:
        self.gap = gap
        self._last: dict[str, float] = {}

    def wait(self, host: str) -> None:
        last = self._last.get(host)
        if last is not None:
            delay = self.gap - (time.monotonic() - last)
            if delay > 0:
                time.sleep(delay)
        self._last[host] = time.monotonic()


clock = PoliteClock()


def make_client() -> httpx.Client:
    return httpx.Client(
        timeout=TIMEOUT_S,
        follow_redirects=True,
        headers={
            "User-Agent": USER_AGENT,
            "Accept": "application/json",
            "Accept-Language": "pl-PL,pl;q=0.9,en;q=0.8",
        },
    )


EMAIL_RE = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")


def mask(text: str, secrets: Sequence[str]) -> str:
    """Zamienia klucze i dane osobowe (sekrety z listy oraz każdy adres e-mail) na ***.

    Repo jest publiczne, więc raport nie może zawierać nic, co identyfikuje autora.
    """
    for secret in sorted((s for s in secrets if s), key=len, reverse=True):
        text = text.replace(secret, "***")
    return EMAIL_RE.sub("***", text)


def classify(status: int | None, content_type: str, body: str) -> tuple[str, str]:
    if status is None:
        return BLAD, "brak odpowiedzi"
    if status in (401, 403):
        return ZABLOKOWANE, f"HTTP {status}: odmowa dostępu"
    if status == 429:
        return ZABLOKOWANE, "HTTP 429: przekroczony limit zapytań"
    if status >= 400:
        return BLAD, f"HTTP {status}"
    if "json" not in content_type.lower() or body.lstrip().startswith("<"):
        hint = " (wygląda na Cloudflare/captcha)" if _looks_like_challenge(body) else ""
        return ZABLOKOWANE, f"HTML zamiast JSON{hint}"
    return OK, ""


def _looks_like_challenge(body: str) -> bool:
    low = body[:5000].lower()
    return any(m in low for m in ("just a moment", "cloudflare", "captcha", "cf-chl", "access denied"))


def skipped(source: str, name: str, why: str) -> CheckResult:
    return CheckResult(source, name, "", None, None, POMINIETE, why, "")


def fetch(
    client: httpx.Client,
    source: str,
    name: str,
    url: str,
    *,
    headers: Mapping[str, str] | None = None,
    params: Mapping[str, str] | None = None,
    secrets: Sequence[str] = (),
) -> tuple[CheckResult, Any | None]:
    request = client.build_request("GET", url, headers=headers, params=params)
    safe_url = mask(str(request.url), secrets)
    clock.wait(request.url.host)
    started = time.perf_counter()
    try:
        response = client.send(request)
        body = response.text
    except httpx.TimeoutException as exc:
        ms = _ms(started)
        note = mask(f"przekroczony czas {TIMEOUT_S} s ({type(exc).__name__})", secrets)
        return CheckResult(source, name, safe_url, None, ms, BLAD, note, ""), None
    except httpx.HTTPError as exc:
        ms = _ms(started)
        note = mask(f"błąd sieci: {type(exc).__name__}: {exc}", secrets)
        return CheckResult(source, name, safe_url, None, ms, BLAD, note, ""), None
    ms = _ms(started)

    verdict, note = classify(response.status_code, response.headers.get("content-type", ""), body)
    data = None
    if verdict == OK:
        try:
            data = json.loads(body)
        except ValueError:
            verdict, note = BLAD, "niepoprawny JSON"
    sample = mask(body, secrets)[:SAMPLE_MAX]
    return CheckResult(source, name, safe_url, response.status_code, ms, verdict, mask(note, secrets), sample), data


def _ms(started: float) -> int:
    return max(0, int((time.perf_counter() - started) * 1000))


def now_warsaw():
    """Czas w Polsce. Na Windowsie bez pakietu tzdata zostaje czas lokalny komputera (też polski)."""
    from datetime import datetime

    try:
        from zoneinfo import ZoneInfo

        return datetime.now(ZoneInfo("Europe/Warsaw"))
    except Exception:
        return datetime.now().astimezone()


NO_MATCH = "POMINIĘTE (brak meczu do sprawdzenia)"


def skip_rest(source: str, names: Sequence[str], why: str) -> list[CheckResult]:
    return [skipped(source, n, why) for n in names]


def chain_broken_note(res: CheckResult) -> str:
    return f"poprzedni krok ({res.name}) dał {res.verdict}"


CORNER_WORDS = ("corner", "rożn", "rozn", "rzut", "rzuty")
CARD_WORDS = ("card", "kartk", "booking")


def has_any(text: str, words: Sequence[str]) -> bool:
    low = text.lower()
    return any(w in low for w in words)


def yes_no(flag: bool) -> str:
    return "tak" if flag else "NIE"


def add_note(res: CheckResult, extra: str) -> None:
    res.note = f"{res.note}; {extra}" if res.note else extra
