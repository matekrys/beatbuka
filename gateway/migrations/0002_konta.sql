-- Konta (decyzja autora z 2026-12-01): logowanie Google na zaproszenie, kody jako zapas, dziennik aktywności.
-- Tabela kody staje się tabelą osoby. Adresy e-mail są tylko tutaj; na zewnątrz widać ksywkę.

CREATE TABLE osoby (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ksywka TEXT NOT NULL,
  email TEXT UNIQUE,                   -- małymi literami; NULL = tylko kod
  kod_hash TEXT UNIQUE,                -- SHA-256 kodu zapasowego; NULL = bez kodu
  koncowka TEXT NOT NULL DEFAULT '',
  rola TEXT NOT NULL DEFAULT 'gracz' CHECK (rola IN ('gracz', 'admin', 'apka')),
  aktywny INTEGER NOT NULL DEFAULT 1,
  limit_odswiezen INTEGER,             -- NULL = wartość z ustawień
  limit_kuponow INTEGER,
  znacznik TEXT UNIQUE,                -- 'apka' albo 'admin-sekret' dla kont systemowych
  utworzono TEXT NOT NULL,
  zmieniono TEXT,
  ostatnio_aktywny TEXT
);

INSERT INTO osoby (id, ksywka, kod_hash, koncowka, rola, aktywny, znacznik, utworzono, zmieniono)
SELECT id, nazwa,
       CASE WHEN rola = 'kod' THEN kod_hash END,
       koncowka,
       CASE rola WHEN 'kod' THEN 'gracz' ELSE rola END,
       aktywny,
       CASE kod_hash WHEN 'apka:bez-logowania' THEN 'apka' WHEN 'admin:sekret-workera' THEN 'admin-sekret' END,
       utworzono, zmieniono
FROM kody;

DROP TABLE kody;

ALTER TABLE kupony RENAME COLUMN kod_id TO osoba_id;
ALTER TABLE zuzycie RENAME COLUMN kod_id TO osoba_id;
ALTER TABLE odswiezenia RENAME COLUMN kod_id TO osoba_id;

CREATE TABLE sesje (
  token_hash TEXT PRIMARY KEY,
  osoba_id INTEGER NOT NULL,
  utworzono TEXT NOT NULL,
  wygasa TEXT NOT NULL,
  sposob TEXT NOT NULL                 -- 'google'
);
CREATE INDEX sesje_osoba ON sesje (osoba_id);

CREATE TABLE prosby (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  imie TEXT,
  status TEXT NOT NULL DEFAULT 'czeka' CHECK (status IN ('czeka', 'odrzucona')),
  proby INTEGER NOT NULL DEFAULT 1,
  utworzono TEXT NOT NULL,
  ostatnio TEXT NOT NULL
);

CREATE TABLE dziennik (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  osoba_id INTEGER,
  czas TEXT NOT NULL,
  akcja TEXT NOT NULL,
  szczegol TEXT
);
CREATE INDEX dziennik_czas ON dziennik (czas);
CREATE INDEX dziennik_osoba ON dziennik (osoba_id, czas);
