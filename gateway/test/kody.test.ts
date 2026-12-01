import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { losowaKoncowka, normalizujNazwe, nowyKodTekst } from "../src/kody";
import { ADMIN, ACTIONS, nowyKod, wywolaj, zaleznosci } from "./pomoc";

describe("format kodu", () => {
  it("nazwa bez ogonków, wielkie litery, końcówka 6 znaków bez mylących liter", () => {
    expect(normalizujNazwe("Łukasz Ż.")).toBe("LUKASZZ");
    const k = nowyKodTekst("Tomek");
    expect(k).toMatch(/^TOMEK-[2-9A-HJKMNP-Z]{6}$/);
    const wszystkie = Array.from({ length: 300 }, losowaKoncowka).join("");
    expect(wszystkie).not.toMatch(/[01OIL]/);
  });
});

describe("kody w adminie", () => {
  it("admin tworzy kod, widzi go raz, potem tylko końcówkę", async () => {
    const z = zaleznosci();
    const r = await wywolaj(z, "POST", "/admin/kody", { kod: ADMIN, body: { nazwa: "Kuba" } });
    expect(r.status).toBe(201);
    expect(r.json.kod).toMatch(/^KUBA-/);
    const lista = await wywolaj(z, "GET", "/admin/kody", { kod: ADMIN });
    const kuba = lista.json.kody.find((k: any) => k.nazwa === "Kuba");
    expect(kuba.podglad).toBe(`KUBA-••••${r.json.kod.slice(-2)}`);
    expect(JSON.stringify(lista.json)).not.toContain(r.json.kod);
    // W bazie jest tylko skrót.
    const w = await env.DB.prepare("SELECT kod_hash FROM kody WHERE id = ?").bind(r.json.id).first<{ kod_hash: string }>();
    expect(w!.kod_hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("kod działa bez względu na wielkość liter i spacje", async () => {
    const z = zaleznosci();
    const { kod } = await nowyKod(z, "Ania");
    const r = await wywolaj(z, "POST", "/kod/sprawdz", { kod: `  ${kod.toLowerCase()} ` });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ ok: true, nazwa: "Ania", rola: "kod" });
    expect(r.json.limity.odswiezenie).toEqual({ limit: 3, zuzyte: 0, zostalo: 3 });
  });

  it("zła nazwa i duplikat", async () => {
    const z = zaleznosci();
    expect((await wywolaj(z, "POST", "/admin/kody", { kod: ADMIN, body: { nazwa: "  " } })).status).toBe(400);
    await nowyKod(z, "Duplikat");
    expect((await wywolaj(z, "POST", "/admin/kody", { kod: ADMIN, body: { nazwa: "duplikat" } })).status).toBe(409);
  });

  it("wyłączony kod nie działa, włączony znowu działa", async () => {
    const z = zaleznosci();
    const { id, kod } = await nowyKod(z, "Wyl");
    await wywolaj(z, "POST", `/admin/kody/${id}/wylacz`, { kod: ADMIN });
    expect((await wywolaj(z, "POST", "/kod/sprawdz", { kod })).status).toBe(403);
    await wywolaj(z, "POST", `/admin/kody/${id}/wlacz`, { kod: ADMIN });
    expect((await wywolaj(z, "POST", "/kod/sprawdz", { kod })).status).toBe(200);
  });

  it("nowy kod: stary przestaje działać, id i historia zostają", async () => {
    const z = zaleznosci();
    const { id, kod } = await nowyKod(z, "Gubi");
    const r = await wywolaj(z, "POST", `/admin/kody/${id}/nowy-kod`, { kod: ADMIN });
    expect(r.json.id).toBe(id);
    expect(r.json.kod).not.toBe(kod);
    expect((await wywolaj(z, "POST", "/kod/sprawdz", { kod })).status).toBe(401);
    expect((await wywolaj(z, "POST", "/kod/sprawdz", { kod: r.json.kod })).status).toBe(200);
  });

  it("kod zwykły nie ma dostępu do admina, brak kodu = 401", async () => {
    const z = zaleznosci();
    const { kod } = await nowyKod(z, "Zwykly");
    expect((await wywolaj(z, "GET", "/admin/kody", { kod })).status).toBe(403);
    expect((await wywolaj(z, "GET", "/admin/kody")).status).toBe(401);
  });

  it("admin loguje się kodem z sekretu i dostaje własne konto", async () => {
    const z = zaleznosci();
    const r = await wywolaj(z, "POST", "/kod/sprawdz", { kod: ADMIN.toLowerCase() });
    expect(r.json).toMatchObject({ nazwa: "Admin", rola: "admin" });
    expect(r.json.limity.odswiezenie.limit).toBeNull();
  });

  it("konta Apka i Admin nie zmienia się przez /admin/kody/:id", async () => {
    const z = zaleznosci();
    const apka = await env.DB.prepare("SELECT id FROM kody WHERE rola = 'apka'").first<{ id: number }>();
    expect((await wywolaj(z, "POST", `/admin/kody/${apka!.id}/nowy-kod`, { kod: ADMIN })).status).toBe(400);
  });

  it("blokada zgadywania: 20 błędnych kodów z IP w godzinie", async () => {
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
    // Kod admina nie otwiera endpointów Actions.
    expect((await wywolaj(z, "GET", "/actions/zlecenia", { kod: ADMIN })).status).toBe(401);
  });

  it("bez sekretu admina panel jest wyłączony z czytelnym komunikatem", async () => {
    const { obsluz } = await import("../src/app");
    const res = await obsluz(new Request("https://b/admin/kody", { headers: { Authorization: "Bearer X" } }), { ...env, ADMIN_KOD: undefined }, zaleznosci());
    expect(res.status).toBe(503);
    expect(((await res.json()) as any).komunikat).toContain("BRAMKA_KOD_ADMINA");
  });
});

describe("ustawienia admina", () => {
  it("domyślne progi i zmiana z walidacją", async () => {
    const z = zaleznosci();
    const r = await wywolaj(z, "GET", "/admin/ustawienia", { kod: ADMIN });
    expect(r.json.ustawienia).toMatchObject({ limit_odswiezen: 3, limit_kuponow: 30, prog_swieze_min: 30, prog_warto_h: 3, prog_sklady_min: 90 });
    const zm = await wywolaj(z, "PUT", "/admin/ustawienia", { kod: ADMIN, body: { limit_odswiezen: 5 } });
    expect(zm.json.ustawienia.limit_odswiezen).toBe(5);
    expect((await wywolaj(z, "PUT", "/admin/ustawienia", { kod: ADMIN, body: { limit_odswiezen: -1 } })).status).toBe(400);
    expect((await wywolaj(z, "PUT", "/admin/ustawienia", { kod: ADMIN, body: { cos: 1 } })).status).toBe(400);
    await wywolaj(z, "PUT", "/admin/ustawienia", { kod: ADMIN, body: { limit_odswiezen: 3 } });
  });
});
