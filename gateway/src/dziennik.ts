export type AkcjaDziennika =
  | "logowanie"
  | "wylogowanie"
  | "odswiezenie"
  | "kupon"
  | "poprawka_kuponu"
  | "prosba"
  | "konto"
  | "admin";

/** Wpis do dziennika aktywności i znacznik „ostatnio aktywny”. Zapisuje się obok akcji, w tej samej partii. */
export function wpisy(db: D1Database, osobaId: number | null, akcja: AkcjaDziennika, szczegol: string | null, teraz: Date): D1PreparedStatement[] {
  const t = teraz.toISOString();
  const w = [db.prepare("INSERT INTO dziennik (osoba_id, czas, akcja, szczegol) VALUES (?, ?, ?, ?)").bind(osobaId, t, akcja, szczegol ? szczegol.slice(0, 300) : null)];
  if (osobaId !== null && akcja !== "admin") w.push(db.prepare("UPDATE osoby SET ostatnio_aktywny = ? WHERE id = ?").bind(t, osobaId));
  return w;
}

export async function wpisz(db: D1Database, osobaId: number | null, akcja: AkcjaDziennika, szczegol: string | null, teraz: Date): Promise<void> {
  await db.batch(wpisy(db, osobaId, akcja, szczegol, teraz));
}

export async function czytajDziennik(db: D1Database, opcje: { osoba?: number | null; akcja?: string | null; limit?: number; przed?: number | null }) {
  const warunki = ["1 = 1"];
  const p: unknown[] = [];
  if (opcje.osoba) {
    warunki.push("d.osoba_id = ?");
    p.push(opcje.osoba);
  }
  if (opcje.akcja) {
    warunki.push("d.akcja = ?");
    p.push(opcje.akcja);
  }
  if (opcje.przed) {
    warunki.push("d.id < ?");
    p.push(opcje.przed);
  }
  const limit = Math.min(Math.max(opcje.limit ?? 100, 1), 500);
  const { results } = await db
    .prepare(
      `SELECT d.id, d.czas, d.akcja, d.szczegol, d.osoba_id, o.ksywka FROM dziennik d LEFT JOIN osoby o ON o.id = d.osoba_id
       WHERE ${warunki.join(" AND ")} ORDER BY d.id DESC LIMIT ?`,
    )
    .bind(...p, limit + 1)
    .all<{ id: number }>();
  const strona = results.slice(0, limit);
  return { wpisy: strona, dalej: results.length > limit ? strona[strona.length - 1]!.id : null };
}

/** Sprzątanie (cron): dziennik starszy niż 180 dni, wygasłe sesje, stare liczniki prób i zużycia. */
export async function sprzataj(db: D1Database, teraz: Date): Promise<void> {
  const dni = (n: number) => new Date(teraz.getTime() - n * 86_400_000).toISOString();
  await db.batch([
    db.prepare("DELETE FROM dziennik WHERE czas < ?").bind(dni(180)),
    db.prepare("DELETE FROM sesje WHERE wygasa < ?").bind(teraz.toISOString()),
    db.prepare("DELETE FROM bledne_proby WHERE godzina < ?").bind(dni(1).slice(0, 13)),
    db.prepare("DELETE FROM zuzycie WHERE dzien < ?").bind(dni(60).slice(0, 10)),
    db.prepare("DELETE FROM zuzycie WHERE akcja = 'kupon_tempo' AND dzien < ?").bind(dni(1).slice(0, 16)),
    db.prepare("DELETE FROM laczne_kursy WHERE czas < ?").bind(dni(1)),
    db.prepare("DELETE FROM laczne_tempo WHERE minuta < ?").bind(dni(1).slice(0, 16)),
  ]);
}
