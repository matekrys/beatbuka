import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { obsluz } from "../src/app";
import { losowaKoncowka, normalizujNazwe, nowyKodTekst } from "../src/osoby";
import { ACTIONS, ADMIN, GOOGLE_JWKS, nowyKod, tokenGoogle, wywolaj, zaleznosci } from "./pomoc";

const T = "2026-12-01T12:00:00.000Z";
const zG = (teraz = T) => zaleznosci(teraz, GOOGLE_JWKS);

describe("format kodu", () => {
  it("ksywka bez ogonków, wielkie litery, końcówka 6 znaków bez mylących liter", () => {
    expect(normalizujNazwe("Łukasz Ż.")).toBe("LUKASZZ");
    expect(nowyKodTekst("Tomek")).toMatch(/^TOMEK-[2-9A-HJKMNP-Z]{6}$/);
    expect(Array.from({ length: 300 }, losowaKoncowka).join("")).not.toMatch(/[01OIL]/);
  });
});

describe("osoby z kodem", () => {
  it("admin tworzy osobę bez e-maila: dostaje kod raz, potem tylko końcówkę", async () => {
    const z = zaleznosci();
    const r = await wywolaj(z, "POST", "/admin/osoby", { kod: ADMIN, body: { ksywka: "Kuba" } });
    expect(r.status).toBe(201);
    expect(r.json.kod).toMatch(/^KUBA-/);
    const lista = await wywolaj(z, "GET", "/admin/osoby", { kod: ADMIN });
    const kuba = lista.json.osoby.find((k: any) => k.ksywka === "Kuba");
    expect(kuba).toMatchObject({ kod: `KUBA-••••${r.json.kod.slice(-2)}`, email: null, rola: "gracz", aktywny: true });
    expect(JSON.stringify(lista.json)).not.toContain(r.json.kod);
    const w = await env.DB.prepare("SELECT kod_hash FROM osoby WHERE id = ?").bind(r.json.id).first<{ kod_hash: string }>();
    expect(w!.kod_hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("kod działa bez względu na wielkość liter i spacje; logowanie trafia do dziennika", async () => {
    const z = zaleznosci();
    const { kod, id } = await nowyKod(z, "Ania");
    const r = await wywolaj(z, "POST", "/kod/sprawdz", { kod: `  ${kod.toLowerCase()} ` });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ ok: true, nazwa: "Ania", rola: "gracz" });
    expect(r.json.limity.odswiezenie).toEqual({ limit: 3, zuzyte: 0, zostalo: 3 });
    const d = await wywolaj(z, "GET", `/admin/dziennik?osoba=${id}`, { kod: ADMIN });
    expect(d.json.wpisy[0]).toMatchObject({ akcja: "logowanie", szczegol: "kod", ksywka: "Ania" });
  });

  it("zła ksywka, zajęta ksywka, zły e-mail", async () => {
    const z = zaleznosci();
    expect((await wywolaj(z, "POST", "/admin/osoby", { kod: ADMIN, body: { ksywka: "  " } })).status).toBe(400);
    await nowyKod(z, "Duplikat");
    expect((await wywolaj(z, "POST", "/admin/osoby", { kod: ADMIN, body: { ksywka: "duplikat" } })).status).toBe(409);
    expect((await wywolaj(z, "POST", "/admin/osoby", { kod: ADMIN, body: { ksywka: "Mail", email: "nie-mail" } })).status).toBe(400);
  });

  it("blokada wyłącza dostęp, odblokowanie przywraca", async () => {
    const z = zaleznosci();
    const { id, kod } = await nowyKod(z, "Blok");
    await wywolaj(z, "POST", `/admin/osoby/${id}/zablokuj`, { kod: ADMIN });
    const r = await wywolaj(z, "POST", "/kod/sprawdz", { kod });
    expect(r.status).toBe(403);
    expect(r.json.komunikat).toBe("Dostęp do konta jest zablokowany. Skontaktuj się z administratorem.");
    await wywolaj(z, "POST", `/admin/osoby/${id}/odblokuj`, { kod: ADMIN });
    expect((await wywolaj(z, "POST", "/kod/sprawdz", { kod })).status).toBe(200);
  });

  it("reset dostępu: nowy kod, stary nie działa, id i historia zostają", async () => {
    const z = zaleznosci();
    const { id, kod } = await nowyKod(z, "Gubi");
    const r = await wywolaj(z, "POST", `/admin/osoby/${id}/reset`, { kod: ADMIN });
    expect(r.json.kod).not.toBe(kod);
    expect((await wywolaj(z, "POST", "/kod/sprawdz", { kod })).status).toBe(401);
    expect((await wywolaj(z, "POST", "/kod/sprawdz", { kod: r.json.kod })).json.osoba.id).toBe(id);
  });

  it("własne limity osoby nadpisują ustawienia", async () => {
    const z = zaleznosci();
    const { id, kod } = await nowyKod(z, "Limity", { limit_odswiezen: 5 });
    expect((await wywolaj(z, "GET", "/auth/ja", { kod })).json.limity.odswiezenie.limit).toBe(5);
    await wywolaj(z, "PUT", `/admin/osoby/${id}`, { kod: ADMIN, body: { limit_odswiezen: null, limit_kuponow: 2 } });
    const ja = await wywolaj(z, "GET", "/auth/ja", { kod });
    expect(ja.json.limity.odswiezenie.limit).toBe(3);
    expect(ja.json.limity.kupon.limit).toBe(2);
    expect((await wywolaj(z, "PUT", `/admin/osoby/${id}`, { kod: ADMIN, body: { limit_kuponow: -1 } })).status).toBe(400);
  });

  it("gracz nie ma dostępu do admina; bez logowania 401", async () => {
    const z = zaleznosci();
    const { kod } = await nowyKod(z, "Zwykly");
    expect((await wywolaj(z, "GET", "/admin/osoby", { kod })).status).toBe(403);
    expect((await wywolaj(z, "GET", "/admin/osoby")).status).toBe(401);
  });

  it("admin z sekretu ma własne konto i brak limitów; konta Apka nie da się zmienić", async () => {
    const z = zaleznosci();
    const r = await wywolaj(z, "POST", "/kod/sprawdz", { kod: ADMIN.toLowerCase() });
    expect(r.json).toMatchObject({ nazwa: "Admin", rola: "admin" });
    expect(r.json.limity.odswiezenie.limit).toBeNull();
    const apka = await env.DB.prepare("SELECT id FROM osoby WHERE znacznik = 'apka'").first<{ id: number }>();
    expect((await wywolaj(z, "POST", `/admin/osoby/${apka!.id}/kod`, { kod: ADMIN })).status).toBe(400);
  });

  it("blokada zgadywania: 20 błędnych prób z IP w godzinie", async () => {
    const z = zaleznosci();
    const { kod } = await nowyKod(z, "Ofiara");
    for (let i = 0; i < 20; i++) expect((await wywolaj(z, "POST", "/kod/sprawdz", { kod: `ZLY-${i}`, ip: "9.9.9.9" })).status).toBe(401);
    expect((await wywolaj(z, "POST", "/kod/sprawdz", { kod, ip: "9.9.9.9" })).status).toBe(429);
    expect((await wywolaj(z, "POST", "/kod/sprawdz", { kod, ip: "8.8.8.8" })).status).toBe(200);
    z.ustawCzas("2026-12-01T13:00:00.000Z");
    expect((await wywolaj(z, "POST", "/kod/sprawdz", { kod, ip: "9.9.9.9" })).status).toBe(200);
  });

  it("sekret Actions", async () => {
    const z = zaleznosci();
    expect((await wywolaj(z, "GET", "/actions/zlecenia")).status).toBe(401);
    expect((await wywolaj(z, "GET", "/actions/zlecenia", { naglowki: { "X-Actions-Sekret": "zly" } })).status).toBe(401);
    expect((await wywolaj(z, "GET", "/actions/zlecenia", { naglowki: { "X-Actions-Sekret": ACTIONS } })).status).toBe(200);
    expect((await wywolaj(z, "GET", "/actions/zlecenia", { kod: ADMIN })).status).toBe(401);
  });

  it("bez sekretu admina kod admina nie działa", async () => {
    const res = await obsluz(new Request("https://b/admin/osoby", { headers: { Authorization: `Bearer ${ADMIN}` } }), { ...env, ADMIN_KOD: undefined }, zaleznosci());
    expect(res.status).toBe(401);
  });
});

describe("logowanie Google", () => {
  it("osoba z listy dostaje sesję; sesja działa jak kod; wylogowanie ją kasuje", async () => {
    const z = zG();
    const { json: o } = await wywolaj(z, "POST", "/admin/osoby", { kod: ADMIN, body: { ksywka: "Marek", email: "Marek@Gmail.com" } });
    expect(o.kod).toBeNull(); // z e-mailem kod tylko na życzenie
    const r = await wywolaj(z, "POST", "/auth/google", { body: { credential: await tokenGoogle("marek@gmail.com") } });
    expect(r.status).toBe(200);
    expect(r.json.token).toMatch(/^bb_s_[A-Za-z0-9_-]{43}$/);
    expect(r.json.osoba).toMatchObject({ id: o.id, nazwa: "Marek", rola: "gracz" });
    expect(r.json.wygasa).toBe("2026-12-31T12:00:00.000Z");
    const ja = await wywolaj(z, "GET", "/auth/ja", { kod: r.json.token });
    expect(ja.json.osoba.nazwa).toBe("Marek");
    // Sesja nie jest uppercase'owana jak kod.
    expect((await wywolaj(z, "GET", "/auth/ja", { kod: r.json.token.toUpperCase() })).status).toBe(401);
    expect((await wywolaj(z, "POST", "/auth/wyloguj", { kod: r.json.token })).json.sesja_usunieta).toBe(true);
    expect((await wywolaj(z, "GET", "/auth/ja", { kod: r.json.token })).status).toBe(401);
    const d = await wywolaj(z, "GET", `/admin/dziennik?osoba=${o.id}`, { kod: ADMIN });
    expect(d.json.wpisy.map((w: any) => w.akcja)).toEqual(["wylogowanie", "logowanie"]);
    // E-mail widzi tylko admin.
    expect(JSON.stringify(ja.json)).not.toContain("gmail");
  });

  it("sesja wygasa po 30 dniach; blokada i reset kasują sesje", async () => {
    const z = zG();
    const { json: o } = await wywolaj(z, "POST", "/admin/osoby", { kod: ADMIN, body: { ksywka: "Sesyjny", email: "sesja@gmail.com" } });
    const t1 = (await wywolaj(z, "POST", "/auth/google", { body: { credential: await tokenGoogle("sesja@gmail.com") } })).json.token;
    z.ustawCzas("2026-12-31T12:00:01.000Z");
    expect((await wywolaj(z, "GET", "/auth/ja", { kod: t1 })).json.blad).toBe("sesja_wygasla");
    z.ustawCzas(T);
    const t2 = (await wywolaj(z, "POST", "/auth/google", { body: { credential: await tokenGoogle("sesja@gmail.com") } })).json.token;
    await wywolaj(z, "POST", `/admin/osoby/${o.id}/reset`, { kod: ADMIN });
    expect((await wywolaj(z, "GET", "/auth/ja", { kod: t2 })).status).toBe(401);
    const t3 = (await wywolaj(z, "POST", "/auth/google", { body: { credential: await tokenGoogle("sesja@gmail.com") } })).json.token;
    await wywolaj(z, "POST", `/admin/osoby/${o.id}/zablokuj`, { kod: ADMIN });
    expect((await wywolaj(z, "GET", "/auth/ja", { kod: t3 })).status).toBe(401);
    expect((await wywolaj(z, "POST", "/auth/google", { body: { credential: await tokenGoogle("sesja@gmail.com") } })).json.blad).toBe("konto_zablokowane");
  });

  it("konta otwarte: nieznany adres dostaje od razu konto gracza z ksywką z imienia", async () => {
    const z = zG();
    const r = await wywolaj(z, "POST", "/auth/google", { body: { credential: await tokenGoogle("nowy@gmail.com", { name: "Paweł Nowak", given_name: "Paweł" }) } });
    expect(r.status).toBe(200);
    expect(r.json.osoba).toMatchObject({ nazwa: "Paweł", rola: "gracz" });
    expect(r.json.token).toMatch(/^bb_s_/);
    // Drugie logowanie: to samo konto, bez nowej osoby.
    const r2 = await wywolaj(z, "POST", "/auth/google", { body: { credential: await tokenGoogle("nowy@gmail.com", { name: "Paweł Nowak" }) } });
    expect(r2.json.osoba.id).toBe(r.json.osoba.id);
    // Ta sama ksywka u innej osoby: kolejny numer. Bez imienia: „Gracz”.
    const r3 = await wywolaj(z, "POST", "/auth/google", { body: { credential: await tokenGoogle("inny.pawel@gmail.com", { name: "Paweł Kowalski" }) } });
    expect(r3.json.osoba.nazwa).toBe("Paweł 2");
    const r4 = await wywolaj(z, "POST", "/auth/google", { body: { credential: await tokenGoogle("bezimienny@gmail.com", { name: undefined }) } });
    expect(r4.json.osoba.nazwa).toMatch(/^Gracz/);
    // Gracz zapisuje kupony bez akceptacji admina, a adres jest tylko w panelu admina.
    const lista = (await wywolaj(z, "GET", "/admin/osoby", { kod: ADMIN })).json.osoby;
    expect(lista.find((o: any) => o.id === r.json.osoba.id)).toMatchObject({ email: "nowy@gmail.com", rola: "gracz", aktywny: true });
    const dz = (await wywolaj(z, "GET", `/admin/dziennik?osoba=${r.json.osoba.id}`, { kod: ADMIN })).json.wpisy;
    expect(JSON.stringify(dz)).not.toContain("nowy@gmail.com");
  });

  it("dawna prośba o dostęp (także odrzucona) nie blokuje logowania i znika z kolejki", async () => {
    const z = zG();
    await env.DB.prepare("INSERT INTO prosby (email, imie, status, utworzono, ostatnio) VALUES ('obcy@gmail.com', 'Obcy', 'odrzucona', ?, ?)").bind(T, T).run();
    const r = await wywolaj(z, "POST", "/auth/google", { body: { credential: await tokenGoogle("obcy@gmail.com", { given_name: "Obcy" }) } });
    expect(r.status).toBe(200);
    expect((await wywolaj(z, "GET", "/admin/prosby", { kod: ADMIN })).json.prosby.some((x: any) => x.email === "obcy@gmail.com")).toBe(false);
  });

  it("zablokowane konto otwarte nie wchodzi, odblokowane wchodzi", async () => {
    const z = zG();
    const r = await wywolaj(z, "POST", "/auth/google", { body: { credential: await tokenGoogle("blok@gmail.com", { given_name: "Blok" }) } });
    await wywolaj(z, "POST", `/admin/osoby/${r.json.osoba.id}/zablokuj`, { kod: ADMIN });
    expect((await wywolaj(z, "GET", "/auth/ja", { kod: r.json.token })).status).toBe(401);
    expect((await wywolaj(z, "POST", "/auth/google", { body: { credential: await tokenGoogle("blok@gmail.com") } })).json.blad).toBe("konto_zablokowane");
    await wywolaj(z, "POST", `/admin/osoby/${r.json.osoba.id}/odblokuj`, { kod: ADMIN });
    expect((await wywolaj(z, "POST", "/auth/google", { body: { credential: await tokenGoogle("blok@gmail.com") } })).status).toBe(200);
  });

  it("użytkownik zmienia własną ksywkę; zajęta i pusta odrzucona", async () => {
    const z = zG();
    const r = await wywolaj(z, "POST", "/auth/google", { body: { credential: await tokenGoogle("ksywka@gmail.com", { given_name: "Marek" }) } });
    const t = r.json.token;
    const zm = await wywolaj(z, "PUT", "/auth/ja", { kod: t, body: { ksywka: "Marek z Poznania" } });
    expect(zm.status).toBe(200);
    expect(zm.json.osoba.nazwa).toBe("Marek z Poznania");
    expect((await wywolaj(z, "GET", "/auth/ja", { kod: t })).json.osoba.nazwa).toBe("Marek z Poznania");
    await wywolaj(z, "POST", "/admin/osoby", { kod: ADMIN, body: { ksywka: "Zajety", email: "zajety@gmail.com" } });
    expect((await wywolaj(z, "PUT", "/auth/ja", { kod: t, body: { ksywka: "zajety" } })).json.blad).toBe("ksywka_zajeta");
    expect((await wywolaj(z, "PUT", "/auth/ja", { kod: t, body: { ksywka: "  " } })).status).toBe(400);
    expect((await wywolaj(z, "PUT", "/auth/ja", { body: { ksywka: "X" } })).status).toBe(401);
  });

  it("lista osób dla admina: bilans i skuteczność wszystkich zapisanych kuponów", async () => {
    const z = zG();
    const { id } = await nowyKod(z, "Bilansowy");
    await env.DB.batch([
      env.DB.prepare("INSERT INTO kupony (osoba_id, utworzono, pierwszy_start, kurs, kurs_efektywny, stawka_j, podatek, zagrany, status) VALUES (?, ?, ?, 3, 3, 1, 0.12, 1, 'wygrany')").bind(id, T, T),
      env.DB.prepare("INSERT INTO kupony (osoba_id, utworzono, pierwszy_start, kurs, stawka_j, podatek, zagrany, status) VALUES (?, ?, ?, 2, 1, 0, 1, 'przegrany')").bind(id, T, T),
      env.DB.prepare("INSERT INTO kupony (osoba_id, utworzono, pierwszy_start, kurs, stawka_j, podatek, zagrany, status) VALUES (?, ?, ?, 2, 1, 0, 0, 'przegrany')").bind(id, T, T),
    ]);
    const o = (await wywolaj(z, "GET", "/admin/osoby", { kod: ADMIN })).json.osoby.find((x: any) => x.id === id);
    // 0,88 × 3 − 1 = 1,64; −1; −1 → −0,36; liczą się wszystkie zapisane kupony (bez podziału na zagrane)
    expect(o).toMatchObject({ kupony: 3, bilans: -0.36, skutecznosc: 0.3333 });
  });

  it("admin podpina swój Gmail do konta admina i loguje się Google jako admin", async () => {
    const z = zG();
    const adm = (await wywolaj(z, "POST", "/kod/sprawdz", { kod: ADMIN })).json.osoba;
    expect((await wywolaj(z, "PUT", `/admin/osoby/${adm.id}`, { kod: ADMIN, body: { email: "autor@gmail.com" } })).status).toBe(200);
    expect((await wywolaj(z, "PUT", `/admin/osoby/${adm.id}`, { kod: ADMIN, body: { rola: "gracz" } })).status).toBe(400);
    const r = await wywolaj(z, "POST", "/auth/google", { body: { credential: await tokenGoogle("autor@gmail.com") } });
    expect(r.json.osoba).toMatchObject({ id: adm.id, rola: "admin" });
    expect((await wywolaj(z, "GET", "/admin/osoby", { kod: r.json.token })).status).toBe(200);
  });

  it("Gmail z sekretu ADMIN_EMAIL loguje do konta admina bez żadnej konfiguracji w bazie", async () => {
    const z = zG();
    const r = await wywolaj(z, "POST", "/auth/google", { body: { credential: await tokenGoogle("autor.testowy@gmail.com") } });
    expect(r.status).toBe(200);
    expect(r.json.osoba).toMatchObject({ nazwa: "Admin", rola: "admin" });
    const przezKod = (await wywolaj(z, "GET", "/auth/ja", { kod: ADMIN })).json.osoba.id;
    expect(r.json.osoba.id).toBe(przezKod);
    expect((await wywolaj(z, "GET", "/admin/przeglad", { kod: r.json.token })).status).toBe(200);
  });

  it("odrzuca: zły podpis, obce aud, wygasły, zły wystawca, niepotwierdzony e-mail, nieznany kid", async () => {
    const z = zG();
    await wywolaj(z, "POST", "/admin/osoby", { kod: ADMIN, body: { ksywka: "Cel", email: "cel@gmail.com" } });
    const dobry = await tokenGoogle("cel@gmail.com");
    const [h, d] = dobry.split(".");
    const zle = [
      `${h}.${d}.${"A".repeat(342)}`,
      await tokenGoogle("cel@gmail.com", { aud: "inna-apka.apps.googleusercontent.com" }),
      await tokenGoogle("cel@gmail.com", {}, "2026-12-01T09:00:00.000Z"),
      await tokenGoogle("cel@gmail.com", { iss: "https://zly.example" }),
      await tokenGoogle("cel@gmail.com", {}, T, "obcy-kid"),
      "nie.jest.jwt",
      12345,
    ];
    for (const [i, t] of zle.entries()) {
      const r = await wywolaj(z, "POST", "/auth/google", { body: { credential: t }, ip: `7.7.7.${i}` });
      expect(r.status, `token ${i}`).toBe(401);
    }
    const nie = await wywolaj(z, "POST", "/auth/google", { body: { credential: await tokenGoogle("cel@gmail.com", { email_verified: false }) } });
    expect(nie.json.blad).toBe("email_niepotwierdzony");
  });

  it("bez GOOGLE_CLIENT_ID logowanie Google jest wyłączone z komunikatem", async () => {
    const res = await obsluz(
      new Request("https://b/auth/google", { method: "POST", body: JSON.stringify({ credential: "x.y.z" }) }),
      { ...env, GOOGLE_CLIENT_ID: "" },
      zG(),
    );
    expect(res.status).toBe(503);
    expect(((await res.json()) as any).blad).toBe("brak_google");
  });

  it("e-mail nie może należeć do dwóch osób; osoba bez e-maila musi mieć kod", async () => {
    const z = zG();
    await wywolaj(z, "POST", "/admin/osoby", { kod: ADMIN, body: { ksywka: "Jeden", email: "jeden@gmail.com" } });
    expect((await wywolaj(z, "POST", "/admin/osoby", { kod: ADMIN, body: { ksywka: "Dwa", email: "JEDEN@gmail.com" } })).status).toBe(409);
    const { json: bez } = await wywolaj(z, "POST", "/admin/osoby", { kod: ADMIN, body: { ksywka: "Trzy", email: "trzy@gmail.com" } });
    expect((await wywolaj(z, "PUT", `/admin/osoby/${bez.id}`, { kod: ADMIN, body: { email: null } })).status).toBe(400);
    const kod = (await wywolaj(z, "POST", `/admin/osoby/${bez.id}/kod`, { kod: ADMIN })).json.kod;
    expect(kod).toMatch(/^TRZY-/);
    expect((await wywolaj(z, "PUT", `/admin/osoby/${bez.id}`, { kod: ADMIN, body: { email: null } })).status).toBe(200);
    expect((await wywolaj(z, "DELETE", `/admin/osoby/${bez.id}/kod`, { kod: ADMIN })).status).toBe(400);
  });
});

describe("widok osoby i ustawienia", () => {
  it("szczegóły osoby: dane, limity, statystyki, dziennik", async () => {
    const z = zaleznosci();
    const { id } = await nowyKod(z, "Widok");
    const r = await wywolaj(z, "GET", `/admin/osoby/${id}`, { kod: ADMIN });
    expect(r.json.osoba.ksywka).toBe("Widok");
    expect(r.json.limity.kupon.limit).toBe(500);
    expect(r.json.statystyki.kupony.kupony).toBe(0);
    expect(r.json.dziennik).toEqual([]);
    expect((await wywolaj(z, "GET", "/admin/osoby/99999", { kod: ADMIN })).status).toBe(404);
  });

  it("domyślne progi i zmiana z walidacją", async () => {
    const z = zaleznosci();
    const r = await wywolaj(z, "GET", "/admin/ustawienia", { kod: ADMIN });
    expect(r.json.ustawienia).toMatchObject({ limit_odswiezen: 3, limit_kuponow: 500, prog_swieze_min: 30, prog_warto_h: 3, prog_mecz_min: 90, prog_dane_przed_meczem_min: 60 });
    expect((await wywolaj(z, "PUT", "/admin/ustawienia", { kod: ADMIN, body: { limit_odswiezen: 5 } })).json.ustawienia.limit_odswiezen).toBe(5);
    expect((await wywolaj(z, "PUT", "/admin/ustawienia", { kod: ADMIN, body: { limit_odswiezen: -1 } })).status).toBe(400);
    expect((await wywolaj(z, "PUT", "/admin/ustawienia", { kod: ADMIN, body: { cos: 1 } })).status).toBe(400);
    await wywolaj(z, "PUT", "/admin/ustawienia", { kod: ADMIN, body: { limit_odswiezen: 3 } });
  });
});
