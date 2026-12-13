-- Prawdziwe łączne kursy BetBuildera (POST /kursy/laczne): krótka pamięć podręczna wspólna dla wszystkich i licznik tempa.
-- Same zdarzenia meczów, bez danych osób. Wyłącznie nowe tabele: stara wersja bramki działa dalej.
CREATE TABLE laczne_kursy (
  klucz TEXT PRIMARY KEY,      -- mecz#zdarzenie&zdarzenie (kluczGrupy w kupony/kupony.ts)
  stan TEXT NOT NULL,          -- 'dostepny' | 'niedostepny'
  kurs REAL,                   -- NULL, gdy zestawu nie da się połączyć
  czas TEXT NOT NULL           -- kiedy sprawdzono (ISO UTC)
);
CREATE INDEX laczne_kursy_czas ON laczne_kursy (czas);
CREATE TABLE laczne_tempo (
  minuta TEXT PRIMARY KEY,     -- RRRR-MM-DDTHH:MM (UTC)
  ile INTEGER NOT NULL
);
