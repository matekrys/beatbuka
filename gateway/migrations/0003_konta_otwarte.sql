-- Decyzje autora z 2026-12-04: konta otwarte, bez dziennego limitu zapisów, kombinacje kuponów apki, ręczne rozliczenia.
-- Wyłącznie dodatki (nowe kolumny i tabele, NULL w starych wierszach), bez usuwania danych.

-- Kombinacja kuponu apki: przedział (kolumna przedzial już jest), model pewności i próg pewności.
ALTER TABLE kupony ADD COLUMN model TEXT;            -- 'stat' | 'pokrycia'; NULL = kupon sprzed kombinacji albo gracza
ALTER TABLE kupony ADD COLUMN prog REAL;             -- minimalna pewność zdarzenia: 0.7, 0.8, 0.9
ALTER TABLE kupony ADD COLUMN szansa REAL;           -- szansa kuponu zapowiedziana przez algorytm (po korekcie)
-- Ręczne rozliczenie całego kuponu przez admina: ma pierwszeństwo przed wynikiem ze zdarzeń.
ALTER TABLE kupony ADD COLUMN status_reczny TEXT CHECK (status_reczny IN ('wygrany', 'przegrany', 'zwrot'));
ALTER TABLE kupony ADD COLUMN uwagi TEXT;
CREATE INDEX kupony_kombinacja ON kupony (przedzial, model, prog);

-- Kombinacja dnia, która nie dała kuponu („brak kuponu”, bez stawki). Klucz idem jak w kuponach apki.
CREATE TABLE apka_braki (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  idem TEXT NOT NULL UNIQUE,
  dzien TEXT NOT NULL,                 -- YYYY-MM-DD, czas polski
  przedzial TEXT NOT NULL,
  model TEXT NOT NULL,
  prog REAL NOT NULL,
  zdarzen INTEGER,                     -- ile zdarzeń przeszło filtr (diagnostyka)
  utworzono TEXT NOT NULL
);
CREATE INDEX apka_braki_kombinacja ON apka_braki (przedzial, model, prog);

-- Dziennik ręcznych rozliczeń: kto, kiedy, z czego na co. Bez sprzątania (inaczej niż dziennik aktywności).
CREATE TABLE rozliczenia_reczne (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  czas TEXT NOT NULL,
  osoba_id INTEGER NOT NULL,
  obiekt TEXT NOT NULL CHECK (obiekt IN ('zdarzenie', 'kupon')),
  klucz TEXT,                          -- zdarzenie: klucz mecz_id|rynek|typ|linia
  kupon_id INTEGER,                    -- kupon: identyfikator
  opis TEXT NOT NULL,                  -- mecz i rynek albo kurs kuponu, do czytelnej listy
  z_wyniku TEXT,
  na_wynik TEXT NOT NULL,
  uwagi TEXT
);
CREATE INDEX rozliczenia_reczne_czas ON rozliczenia_reczne (czas);

-- Zapis kuponów bez dziennego limitu: zostaje techniczna ochrona 500 na dobę. Stara wartość 30 przestaje obowiązywać.
UPDATE ustawienia SET wartosc = '500' WHERE klucz = 'limit_kuponow' AND CAST(wartosc AS INTEGER) < 500;
