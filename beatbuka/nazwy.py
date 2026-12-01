"""Normalizacja nazw drużyn i ich podobieństwo między źródłami.

Superbet pisze po polsku („Inter Mediolan”, „Bayern Monachium”), football-data po angielsku
(„Inter”, „Bayern Munich”), API-Football i OddsPapi różnie. Sprowadzamy wszystko do
małych liter bez ogonków i bez dopisków klubowych, a polskie egzonimy zamieniamy na oryginał.
"""
from __future__ import annotations

import re
import unicodedata
from difflib import SequenceMatcher

# Polskie nazwy miast i krajów -> forma używana przez źródła angielskie/oryginalne.
EGZONIMY = {
    "mediolan": "milan", "monachium": "munich", "kolonia": "koln", "rzym": "roma", "neapol": "napoli",
    "turyn": "torino", "florencja": "fiorentina", "genua": "genoa", "werona": "verona", "wenecja": "venezia",
    "lizbona": "lisbon", "porto": "porto", "sewilla": "sevilla", "walencja": "valencia", "madryt": "madrid",
    "saragossa": "zaragoza", "moguncja": "mainz", "brema": "bremen", "akwizgran": "aachen",
    "norymberga": "nurnberg", "hanower": "hannover", "brunszwik": "braunschweig", "kopenhaga": "copenhagen",
    "praga": "prague", "ateny": "athens", "saloniki": "thessaloniki", "belgrad": "belgrade",
    "bukareszt": "bucharest", "wieden": "wien", "bazylea": "basel", "genewa": "geneve", "zurych": "zurich",
    "bruksela": "brussels", "brugia": "brugge", "antwerpia": "antwerp", "londyn": "london",
    "glasgow": "glasgow", "edynburg": "edinburgh", "stambul": "istanbul", "kijow": "kyiv", "moskwa": "moscow",
    "sztokholm": "stockholm", "goteborg": "goteborg", "frankfurt": "frankfurt", "dusseldorf": "dusseldorf",
    "marsylia": "marseille", "nicea": "nice", "tuluza": "toulouse", "strasburg": "strasbourg",
    "bordeaux": "bordeaux", "paryz": "paris", "rotterdam": "rotterdam", "haga": "hague",
    "eindhoven": "eindhoven", "warszawa": "warsaw", "krakow": "krakow", "poznan": "poznan",
    "gdansk": "gdansk", "wroclaw": "wroclaw", "lodz": "lodz", "zagrzeb": "zagreb", "lublana": "ljubljana",
    "sofia": "sofia", "kair": "cairo", "lipsk": "leipzig",
    # formy oryginalne, żeby „München” i „Monachium” spotkały się na „munich”
    "munchen": "munich", "muenchen": "munich", "koeln": "koln", "praha": "prague", "kobenhavn": "copenhagen",
    "lisboa": "lisbon", "bucuresti": "bucharest", "beograd": "belgrade", "athina": "athens",
    "warszawa": "warsaw", "wien": "wien", "nurnberg": "nurnberg", "nuernberg": "nurnberg",
}
# Słowa, które nic nie wnoszą do odróżnienia drużyn.
SZUM = {
    "fc", "cf", "ac", "as", "sc", "sk", "fk", "kv", "kas", "ks", "cd", "ud", "sd", "rc", "rcd", "afc", "ssc",
    "ss", "us", "if", "bk", "ik", "aik", "club", "clube", "calcio", "de", "del", "la", "le", "the", "und",
    "sv", "vfb", "vfl", "tsg", "fsv", "spvgg", "sp", "sad", "cp", "ca", "nk", "hnk", "gnk", "csd", "real_",
    "football", "futbol", "fussball", "1", "1.", "04", "05", "09", "1846", "1899", "1900", "1910",
    "ogc", "losc", "stade", "olympique", "sporting_", "kks", "mks", "gks_", "ruch_", "kp",
}
# Dopiski oznaczające INNĄ drużynę niż pierwsza: rezerwy, młodzież, kobiety.
INNA_DRUZYNA = re.compile(r"\b(ii|iii|b|u\d{2}|u-\d{2}|w|k|kobiety|women|reserves?|res|youth|jun\w*|am)\b")
TLUMACZ = str.maketrans({"ł": "l", "Ł": "l", "ø": "o", "Ø": "o", "ß": "ss", "æ": "ae", "đ": "d", "ı": "i",
                         "-": " ", "'": "", "’": "", ".": " ", "&": " "})


def bez_ogonkow(s: str) -> str:
    s = s.translate(TLUMACZ)
    return "".join(ch for ch in unicodedata.normalize("NFKD", s) if not unicodedata.combining(ch))


def tokeny(nazwa: str) -> list[str]:
    s = bez_ogonkow(nazwa).lower()
    out = []
    for t in re.split(r"[^a-z0-9]+", s):
        if not t:
            continue
        t = EGZONIMY.get(t, t)
        if t in SZUM:
            continue
        out.append(t)
    return out


def norm(nazwa: str) -> str:
    return " ".join(tokeny(nazwa))


def znacznik_innej(nazwa: str) -> frozenset[str]:
    """Zbiór dopisków typu II, U21, kobiety. Dwie nazwy z różnymi znacznikami to różne drużyny."""
    s = bez_ogonkow(nazwa).lower()
    s = re.sub(r"[^a-z0-9 -]", " ", s)
    return frozenset(m.group(1) for m in INNA_DRUZYNA.finditer(s))


def podobienstwo(a: str, b: str) -> float:
    """0..1. Największe z: dopasowania ciągów, pokrycia tokenów i zawierania się krótszej nazwy w dłuższej."""
    if znacznik_innej(a) != znacznik_innej(b):
        return 0.0
    ta, tb = tokeny(a), tokeny(b)
    if not ta or not tb:
        return 0.0
    sa, sb = " ".join(ta), " ".join(tb)
    if sa == sb:
        return 1.0
    seq = SequenceMatcher(None, sa, sb).ratio()
    zestaw = SequenceMatcher(None, " ".join(sorted(ta)), " ".join(sorted(tb))).ratio()
    krotsze, dluzsze = (set(ta), set(tb)) if len(ta) <= len(tb) else (set(tb), set(ta))
    wspolne = krotsze & dluzsze
    # „Inter” w „Inter Milan”: pełne zawieranie, ale tylko gdy wspólne słowo nie jest krótkim skrótem.
    zawiera = 0.0
    if wspolne == krotsze and max(len(t) for t in wspolne) >= 4:
        zawiera = 0.86 + 0.1 * (len(krotsze) / len(dluzsze))
    # Podobne pojedyncze słowa (Koln/Koeln, Munich/Muenchen) liczymy na poziomie tokenów.
    tok = _tokeny_podobne(ta, tb)
    return round(max(seq, zestaw, zawiera, tok), 3)


def _tokeny_podobne(ta: list[str], tb: list[str]) -> float:
    krotsze, dluzsze = (ta, tb) if len(ta) <= len(tb) else (tb, ta)
    if not krotsze:
        return 0.0
    suma = 0.0
    for t in krotsze:
        suma += max(_tok(t, u) for u in dluzsze)
    srednia = suma / len(krotsze)
    kara = 0.05 * (len(dluzsze) - len(krotsze))
    return max(0.0, srednia - kara) if srednia >= 0.8 else 0.0


def _tok(t: str, u: str) -> float:
    """Podobieństwo dwóch słów; skrót będący początkiem drugiego słowa (Man/Manchester) liczy się jak 0,92."""
    if len(t) >= 3 and len(u) >= 3 and (u.startswith(t) or t.startswith(u)):
        return 0.92
    return SequenceMatcher(None, t, u).ratio()
