-- BeatBuka, bramka: schemat startowy. Czasy jako tekst ISO 8601 UTC (sortowalne), dni jako YYYY-MM-DD w czasie polskim.

CREATE TABLE kody (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nazwa TEXT NOT NULL,
  kod_hash TEXT NOT NULL UNIQUE,      -- SHA-256 kodu; dla admina i apki znacznik bez możliwości logowania
  koncowka TEXT NOT NULL DEFAULT '',  -- 2 ostatnie znaki do podglądu
  rola TEXT NOT NULL DEFAULT 'kod' CHECK (rola IN ('kod', 'admin', 'apka')),
  aktywny INTEGER NOT NULL DEFAULT 1,
  utworzono TEXT NOT NULL,
  zmieniono TEXT
);

INSERT INTO kody (nazwa, kod_hash, rola, utworzono) VALUES ('Apka', 'apka:bez-logowania', 'apka', '2026-12-01T00:00:00.000Z');

CREATE TABLE ustawienia (
  klucz TEXT PRIMARY KEY,
  wartosc TEXT NOT NULL
);

CREATE TABLE zuzycie (
  kod_id INTEGER NOT NULL,
  dzien TEXT NOT NULL,
  akcja TEXT NOT NULL,
  ile INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (kod_id, dzien, akcja)
);

CREATE TABLE odswiezenia (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kod_id INTEGER NOT NULL,
  czas TEXT NOT NULL,
  wynik TEXT NOT NULL CHECK (wynik IN ('uruchamiam', 'uruchomiono', 'blad')),
  szczegol TEXT
);
CREATE INDEX odswiezenia_czas ON odswiezenia (czas);

CREATE TABLE kupony (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kod_id INTEGER NOT NULL,
  zlecenie_id INTEGER,
  przedzial TEXT,
  utworzono TEXT NOT NULL,
  pierwszy_start TEXT NOT NULL,
  kurs REAL NOT NULL,
  kurs_wyliczony REAL,
  kurs_efektywny REAL,
  stawka_j REAL NOT NULL,
  podatek REAL NOT NULL CHECK (podatek IN (0, 0.12)),
  zagrany INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'otwarty' CHECK (status IN ('otwarty', 'wygrany', 'przegrany', 'zwrot', 'reczne')),
  rozliczono TEXT,
  idem TEXT UNIQUE
);
CREATE INDEX kupony_kod ON kupony (kod_id, utworzono);
CREATE INDEX kupony_zlecenie ON kupony (zlecenie_id);

CREATE TABLE zdarzenia (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kupon_id INTEGER NOT NULL REFERENCES kupony (id) ON DELETE CASCADE,
  klucz TEXT NOT NULL,
  mecz_id TEXT NOT NULL,
  mecz TEXT NOT NULL,
  liga TEXT,
  start_utc TEXT NOT NULL,
  rynek TEXT NOT NULL,
  typ TEXT NOT NULL,
  linia REAL,
  kategoria TEXT NOT NULL,
  kurs REAL NOT NULL,
  pewnosc REAL,
  betbuilder INTEGER NOT NULL DEFAULT 0,
  wynik TEXT NOT NULL DEFAULT 'otwarte' CHECK (wynik IN ('otwarte', 'wygrane', 'przegrane', 'zwrot', 'reczne')),
  uwagi TEXT,
  rozliczyl TEXT,
  rozliczono TEXT
);
CREATE INDEX zdarzenia_klucz ON zdarzenia (klucz);
CREATE INDEX zdarzenia_kupon ON zdarzenia (kupon_id);
CREATE INDEX zdarzenia_wynik ON zdarzenia (wynik, start_utc);

CREATE TABLE zlecenia (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nazwa TEXT NOT NULL,
  definicja TEXT NOT NULL,            -- JSON: kursy, okno, ligi, rynki, harmonogram
  aktywne INTEGER NOT NULL DEFAULT 1,
  utworzono TEXT NOT NULL,
  zmieniono TEXT,
  ostatnio_wykonane TEXT,
  ostatnio_uruchomione TEXT
);

CREATE TABLE api_zuzycie (
  zrodlo TEXT NOT NULL,
  dzien TEXT NOT NULL,
  zapytania INTEGER NOT NULL,
  limit_dzienny INTEGER,
  miesiac INTEGER,
  limit_miesieczny INTEGER,
  szczegoly TEXT,
  zapisano TEXT NOT NULL,
  PRIMARY KEY (zrodlo, dzien)
);

CREATE TABLE bledne_proby (
  ip TEXT NOT NULL,
  godzina TEXT NOT NULL,
  ile INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (ip, godzina)
);
