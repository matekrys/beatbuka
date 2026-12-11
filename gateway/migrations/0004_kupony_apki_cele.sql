-- Kupony apki od 2026-12-11 (decyzja autora): cele kursu ~2,5 / ~3,5 / ~5 (przedzial = "~2,5"), progi 70–90% co 5,
-- trzy warianty BetBuildera i do trzech kuponów na kombinację (najlepszy i 2 alternatywy).
-- Wyłącznie dodatki (nowe kolumny, NULL w starych wierszach), bez usuwania danych: stara wersja bramki działa dalej.
ALTER TABLE kupony ADD COLUMN wariant_bb TEXT;       -- 'dowolny' | 'tylko' | 'bez'; NULL = kupon sprzed 2026-12-11 albo gracza
ALTER TABLE kupony ADD COLUMN miejsce INTEGER;       -- 0 = najlepszy, 1 = alternatywa 1, 2 = alternatywa 2
ALTER TABLE apka_braki ADD COLUMN wariant_bb TEXT;
CREATE INDEX kupony_kombinacja_bb ON kupony (przedzial, model, prog, wariant_bb, miejsce);
