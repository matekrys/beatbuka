const STREFA = "Europe/Warsaw";

function czesci(d: Date): Record<string, number> {
  const f = new Intl.DateTimeFormat("en-GB", {
    timeZone: STREFA,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const w: Record<string, number> = {};
  for (const p of f.formatToParts(d)) if (p.type !== "literal") w[p.type] = Number(p.value);
  return w;
}

/** Data w Polsce jako YYYY-MM-DD. */
export function dzienPL(d: Date): string {
  const c = czesci(d);
  return `${c.year}-${String(c.month).padStart(2, "0")}-${String(c.day).padStart(2, "0")}`;
}

/** Godzina w Polsce jako HH:MM. */
export function godzinaPL(d: Date): string {
  const c = czesci(d);
  return `${String(c.hour).padStart(2, "0")}:${String(c.minute).padStart(2, "0")}`;
}

/** Dzień tygodnia w Polsce: 0 = poniedziałek … 6 = niedziela. */
export function dzienTygodniaPL(d: Date): number {
  const c = czesci(d);
  const utc = new Date(Date.UTC(c.year!, c.month! - 1, c.day!));
  return (utc.getUTCDay() + 6) % 7;
}

/** Przesunięcie czasu polskiego względem UTC w ms w danej chwili. */
function przesuniecie(d: Date): number {
  const c = czesci(d);
  const jakUtc = Date.UTC(c.year!, c.month! - 1, c.day!, c.hour!, c.minute!, c.second!);
  return jakUtc - Math.floor(d.getTime() / 1000) * 1000;
}

/** Chwila odpowiadająca podanej dacie i godzinie w Polsce. */
export function chwilaPL(dzien: string, godzina: string): Date {
  const [r, m, dd] = dzien.split("-").map(Number);
  const [h, min] = godzina.split(":").map(Number);
  const jakUtc = Date.UTC(r!, m! - 1, dd!, h!, min!);
  let wynik = new Date(jakUtc - przesuniecie(new Date(jakUtc)));
  // Druga iteracja poprawia przypadki tuż przy zmianie czasu.
  wynik = new Date(jakUtc - przesuniecie(wynik));
  return wynik;
}

/** Dzień w Polsce przesunięty o n dni. */
export function dodajDni(dzien: string, n: number): string {
  const [r, m, d] = dzien.split("-").map(Number);
  const t = new Date(Date.UTC(r!, m! - 1, d! + n));
  return t.toISOString().slice(0, 10);
}

/** Najbliższa północ w Polsce po chwili d. */
export function polnocPL(d: Date): Date {
  return chwilaPL(dodajDni(dzienPL(d), 1), "00:00");
}

export function minutMiedzy(od: Date, do_: Date): number {
  return Math.floor((do_.getTime() - od.getTime()) / 60000);
}
