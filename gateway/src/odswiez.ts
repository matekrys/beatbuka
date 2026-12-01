import { godzinaPL, minutMiedzy } from "./czas";
import { wpisy } from "./dziennik";
import { uruchomWorkflow } from "./github";
import { BladHttp } from "./http";
import { oddaj, stanLimitow, zuzyj } from "./limity";
import { podpowiedz, stanDanych, type Podpowiedz } from "./swiezosc";
import type { Env, Ktos } from "./typy";
import { czytajUstawienia } from "./ustawienia";
import type { Zaleznosci } from "./app";

interface OstatnieUruchomienie {
  czas: string;
  nazwa: string;
}

async function ostatnieUruchomienie(db: D1Database): Promise<OstatnieUruchomienie | null> {
  return db
    .prepare(
      `SELECT o.czas, k.ksywka AS nazwa FROM odswiezenia o JOIN osoby k ON k.id = o.osoba_id
       WHERE o.wynik IN ('uruchamiam', 'uruchomiono') ORDER BY o.czas DESC LIMIT 1`,
    )
    .first<OstatnieUruchomienie>();
}

export interface Stan {
  dane: { utc: string | null; zrodlo: string };
  ostatnie_odswiezenie: { czas: string; godzina: string; minut_temu: number; kto: string } | null;
  podpowiedz: Podpowiedz;
  limity?: Awaited<ReturnType<typeof stanLimitow>>;
  reczne_zalegle?: number;
}

export async function stan(env: Env, z: Zaleznosci, ktos: Ktos | null): Promise<Stan> {
  const teraz = z.teraz();
  const [u, dane, ost] = await Promise.all([czytajUstawienia(env.DB), stanDanych(z.fetch, env.DANE_URL, z.pamiec, teraz), ostatnieUruchomienie(env.DB)]);
  const p = podpowiedz({ teraz, dane_utc: dane.dane_utc, ostatnie_uruchomienie: ost?.czas ?? null, migawka_dzien: dane.migawka_dzien, mecze: dane.mecze, u });

  // Ostatnie odświeżenie: przycisk albo automat (przebieg o 5:00), co było później.
  let ostatnie: Stan["ostatnie_odswiezenie"] = null;
  const zPrzycisku = ost ? new Date(ost.czas) : null;
  const zDanych = dane.dane_utc ? new Date(dane.dane_utc) : null;
  // Przebieg z przycisku kończy się kilka minut po uruchomieniu; dane świeższe o ponad 45 min to inny przebieg.
  const automat = zDanych && (!zPrzycisku || zDanych.getTime() - zPrzycisku.getTime() > 45 * 60_000);
  const chwila = automat ? zDanych : zPrzycisku;
  if (chwila) {
    ostatnie = {
      czas: chwila.toISOString(),
      godzina: godzinaPL(chwila),
      minut_temu: Math.max(minutMiedzy(chwila, teraz), 0),
      kto: automat ? "automat" : ktos ? ost!.nazwa : "użytkownik",
    };
  }

  const wynik: Stan = { dane: { utc: dane.dane_utc, zrodlo: dane.zrodlo }, ostatnie_odswiezenie: ostatnie, podpowiedz: p };
  if (ktos) wynik.limity = await stanLimitow(env.DB, ktos, u, teraz);
  if (ktos?.rola === "admin") {
    const r = await env.DB.prepare("SELECT COUNT(DISTINCT klucz) AS n FROM zdarzenia WHERE wynik = 'reczne'").first<{ n: number }>();
    wynik.reczne_zalegle = r?.n ?? 0;
  }
  return wynik;
}

export interface WynikOdswiezenia {
  wynik: "uruchomiono" | "swieze" | "w_toku";
  zuzyto_limit: boolean;
  komunikat: string;
  stan: Stan;
}

export async function odswiez(env: Env, z: Zaleznosci, ktos: Ktos): Promise<WynikOdswiezenia> {
  const teraz = z.teraz();
  const s = await stan(env, z, ktos);
  if (s.podpowiedz.ocena === "nie_warto") {
    return {
      wynik: s.podpowiedz.w_toku ? "w_toku" : "swieze",
      zuzyto_limit: false,
      komunikat: s.podpowiedz.w_toku
        ? "Aktualizacja danych jest w toku. Nowe dane pojawią się w ciągu kilku minut. Limit nie został wykorzystany."
        : "Dane są aktualne. Limit nie został wykorzystany.",
      stan: s,
    };
  }
  const u = await czytajUstawienia(env.DB);

  // 1. Rezerwacja: jedno zapytanie, więc dwa kliknięcia naraz nie odpalą dwóch przebiegów.
  const progOd = new Date(teraz.getTime() - u.prog_swieze_min * 60_000).toISOString();
  const rez = await env.DB.prepare(
    `INSERT INTO odswiezenia (osoba_id, czas, wynik)
     SELECT ?, ?, 'uruchamiam' WHERE NOT EXISTS (
       SELECT 1 FROM odswiezenia WHERE wynik IN ('uruchamiam', 'uruchomiono') AND czas > ?)
     RETURNING id`,
  )
    .bind(ktos.id, teraz.toISOString(), progOd)
    .first<{ id: number }>();
  if (!rez) {
    return {
      wynik: "w_toku",
      zuzyto_limit: false,
      komunikat: "Aktualizacja danych została już uruchomiona. Limit nie został wykorzystany.",
      stan: await stan(env, z, ktos),
    };
  }

  // 2. Limit.
  if (!(await zuzyj(env.DB, ktos, "odswiezenie", u, teraz))) {
    await env.DB.prepare("DELETE FROM odswiezenia WHERE id = ?").bind(rez.id).run();
    throw new BladHttp(429, "limit_odswiezen", `Dzienny limit odświeżeń (${ktos.limit_odswiezen ?? u.limit_odswiezen}) został wykorzystany. Limit odnawia się o północy.`, {
      podpowiedz: s.podpowiedz,
    });
  }

  // 3. GitHub.
  const g = await uruchomWorkflow(z.fetch, env, env.WORKFLOW_DANYCH, { migawka: "auto" });
  if (!g.ok) {
    await env.DB.prepare("UPDATE odswiezenia SET wynik = 'blad', szczegol = ? WHERE id = ?").bind(g.komunikat, rez.id).run();
    await oddaj(env.DB, ktos, "odswiezenie", teraz);
    throw new BladHttp(502, "github", "Nie udało się uruchomić aktualizacji danych. Limit nie został wykorzystany. Spróbuj ponownie później.");
  }
  await env.DB.batch([
    env.DB.prepare("UPDATE odswiezenia SET wynik = 'uruchomiono' WHERE id = ?").bind(rez.id),
    ...wpisy(env.DB, ktos.id, "odswiezenie", null, teraz),
  ]);
  return {
    wynik: "uruchomiono",
    zuzyto_limit: ktos.rola !== "admin",
    komunikat: "Aktualizacja danych uruchomiona. Nowe dane pojawią się w ciągu 5–10 minut.",
    stan: await stan(env, z, ktos),
  };
}
