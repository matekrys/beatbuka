"""Klient HTTP dla wszystkich źródeł: odstępy między zapytaniami, maskowanie kluczy, ponawianie.

Zasada: błąd sieci nie wychodzi stąd jako wyjątek. `pobierz()` zwraca `Odpowiedz` z polem `blad`.
"""
from __future__ import annotations

import json
import re
import time
from dataclasses import dataclass, field
from typing import Any, Mapping, Sequence

import httpx

TIMEOUT_S = 30
USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)
EMAIL_RE = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")


class Zegar:
    """Pilnuje minimalnego odstępu między zapytaniami do jednego hosta."""

    def __init__(self) -> None:
        self._ostatnio: dict[str, float] = {}
        self.odstepy: dict[str, float] = {}

    def czekaj(self, host: str, odstep: float) -> None:
        last = self._ostatnio.get(host)
        if last is not None:
            delay = odstep - (time.monotonic() - last)
            if delay > 0:
                time.sleep(delay)
        self._ostatnio[host] = time.monotonic()


zegar = Zegar()


def maskuj(text: str, sekrety: Sequence[str]) -> str:
    """Zamienia klucze i każdy adres e-mail na ***. Repo jest publiczne."""
    for s in sorted((s for s in sekrety if s), key=len, reverse=True):
        text = text.replace(s, "***")
    return EMAIL_RE.sub("***", text)


@dataclass
class Odpowiedz:
    url: str
    status: int | None
    tekst: str = ""
    dane: Any = None
    naglowki: dict[str, str] = field(default_factory=dict)
    blad: str = ""
    ms: int = 0

    @property
    def ok(self) -> bool:
        return not self.blad


def klient() -> httpx.Client:
    return httpx.Client(
        timeout=TIMEOUT_S,
        follow_redirects=True,
        headers={"User-Agent": USER_AGENT, "Accept-Language": "pl-PL,pl;q=0.9,en;q=0.8"},
    )


def pobierz(
    client: httpx.Client,
    url: str,
    *,
    params: Mapping[str, str] | None = None,
    headers: Mapping[str, str] | None = None,
    sekrety: Sequence[str] = (),
    odstep: float = 1.0,
    json_: bool = True,
    proby: int = 3,
) -> Odpowiedz:
    """GET z odstępem od poprzedniego zapytania do hosta i ponowieniem przy 5xx/timeout.

    429 i 4xx nie są ponawiane (limit albo zły adres: ponowienie tylko zużyje limit).
    """
    request = client.build_request("GET", url, params=params, headers=headers)
    safe_url = maskuj(str(request.url), sekrety)
    host = request.url.host
    ostatni = Odpowiedz(safe_url, None, blad="brak odpowiedzi")
    for proba in range(proby):
        zegar.czekaj(host, odstep if proba == 0 else max(odstep, 2.0 * (proba + 1)))
        start = time.perf_counter()
        try:
            r = client.send(request)
            tekst = r.text
        except httpx.HTTPError as exc:
            ostatni = Odpowiedz(safe_url, None, blad=maskuj(f"błąd sieci: {type(exc).__name__}", sekrety),
                                ms=_ms(start))
            continue
        naglowki = {k.lower(): maskuj(v, sekrety) for k, v in r.headers.items()}
        odp = Odpowiedz(safe_url, r.status_code, tekst, None, naglowki, "", _ms(start))
        if r.status_code >= 500:
            odp.blad = f"HTTP {r.status_code}"
            ostatni = odp
            continue
        if r.status_code == 304:
            return odp
        if r.status_code >= 400:
            odp.blad = f"HTTP {r.status_code}"
            return odp
        if json_:
            if tekst.lstrip().startswith("<"):
                odp.blad = "HTML zamiast JSON (blokada?)"
                return odp
            try:
                odp.dane = json.loads(tekst)
            except ValueError:
                odp.blad = "niepoprawny JSON"
        return odp
    return ostatni


def _ms(start: float) -> int:
    return max(0, int((time.perf_counter() - start) * 1000))
