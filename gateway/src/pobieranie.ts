import type { Zaleznosci } from "./app";
import { chwilaPL, dzienPL, godzinaPL } from "./czas";
import { trwaPrzebieg, uruchomWorkflow } from "./github";
import { stanDanych } from "./swiezosc";
import type { Env } from "./typy";

/** Tyle godzin po terminie cron jeszcze ponawia nieudane pobranie (terminy 5, 11, 16 → próby do 7, 13, 18). */
const PONAWIANIE_H = 2;

/** Ostatni termin z listy „5,11,16”, który dziś już minął, o ile cron ma go jeszcze pilnować. */
export function terminPobrania(godziny: string | undefined, teraz: Date): Date | null {
  const h = Number(godzinaPL(teraz).slice(0, 2));
  const minione = (godziny ?? "")
    .split(",")
    .filter((g) => g.trim() !== "")
    .map(Number)
    .filter((g) => Number.isInteger(g) && g >= 0 && g <= h);
  if (!minione.length) return null;
  const termin = Math.max(...minione);
  return h - termin <= PONAWIANIE_H ? chwilaPL(dzienPL(teraz), `${String(termin).padStart(2, "0")}:00`) : null;
}

/**
 * Cron co godzinę: budzi „Pobierz dane”, gdy dane są starsze niż ostatni termin. Cron GitHuba spóźniał się o wiele
 * godzin, więc jest tylko zapasem. Pełny przebieg czy samo odświeżenie oferty, rozstrzyga workflow (tryb „auto”,
 * beatbuka/czas.py) na podstawie stanu dnia, dlatego dwa wyzwalacze nie zrobią dwóch pełnych przebiegów.
 */
export async function uruchomPobieranie(env: Env, z: Zaleznosci): Promise<string> {
  const teraz = z.teraz();
  const termin = terminPobrania(env.GODZINY_DANYCH, teraz);
  if (!termin) return "nie o tej porze";
  const { dane_utc } = await stanDanych(z.fetch, env.DANE_URL, z.pamiec, teraz);
  if (dane_utc && new Date(dane_utc) >= termin) return "dane są już z tego terminu";
  if ((await trwaPrzebieg(z.fetch, env, env.WORKFLOW_DANYCH)) === true) return "przebieg jest w toku";
  const g = await uruchomWorkflow(z.fetch, env, env.WORKFLOW_DANYCH, { migawka: "auto", tryb: "auto" });
  return g.ok ? "uruchomiono" : `błąd: ${g.komunikat}`;
}
