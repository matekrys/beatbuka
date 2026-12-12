// Nazwy źródeł na ekranie. Decyzja autora 2026-12-12: strona nie podaje, z oferty którego bukmachera są kursy.
import { T } from '../teksty';

/**
 * Czy to źródło z ofertą kursów: neutralna wartość z plików strony („oferta”) albo nazwa własna, którą zwraca bramka.
 * Sprawdzamy sam początek nazwy, żeby nie wpisywać jej do paczki strony (pilnuje tego scripts/sprawdz-paczke.mjs).
 */
export const zOferty = (z: string): boolean => /^(oferta|super)/i.test(z.trim());

/** Nazwa źródła na ekran (Administracja, podpis kursu); źródło z ofertą to zawsze „Oferta”. */
export const nazwaZrodla = (z: string): string => (zOferty(z) ? T.aplikacja.zrodloOferta : z);
