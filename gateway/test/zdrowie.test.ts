import { describe, expect, it } from "vitest";
import { wywolaj, zaleznosci } from "./pomoc";

describe("zdrowie i CORS", () => {
  it("GET /zdrowie odpowiada ok", async () => {
    const r = await wywolaj(zaleznosci(), "GET", "/zdrowie");
    expect(r.status).toBe(200);
    expect(r.json.ok).toBe(true);
    expect(r.res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("dozwolony origin dostaje nagłówki CORS", async () => {
    const r = await wywolaj(zaleznosci(), "GET", "/zdrowie", { naglowki: { Origin: "https://matekrys.github.io" } });
    expect(r.res.headers.get("Access-Control-Allow-Origin")).toBe("https://matekrys.github.io");
    expect(r.res.headers.get("Vary")).toContain("Origin");
  });

  it("lokalny podgląd na dowolnym porcie jest dozwolony", async () => {
    for (const o of ["http://localhost:5173", "http://127.0.0.1:4173", "http://localhost"]) {
      const r = await wywolaj(zaleznosci(), "GET", "/zdrowie", { naglowki: { Origin: o } });
      expect(r.res.headers.get("Access-Control-Allow-Origin")).toBe(o);
    }
  });

  it("obcy origin nie dostaje CORS", async () => {
    for (const o of ["https://zly.example", "https://matekrys.github.io.zly.example", "http://localhost.zly.example"]) {
      const r = await wywolaj(zaleznosci(), "GET", "/zdrowie", { naglowki: { Origin: o } });
      expect(r.res.headers.get("Access-Control-Allow-Origin")).toBeNull();
    }
  });

  it("preflight OPTIONS zwraca 204 z dozwolonymi metodami", async () => {
    const r = await wywolaj(zaleznosci(), "OPTIONS", "/kupony", {
      naglowki: { Origin: "https://matekrys.github.io", "Access-Control-Request-Method": "POST" },
    });
    expect(r.status).toBe(204);
    expect(r.res.headers.get("Access-Control-Allow-Methods")).toContain("POST");
    expect(r.res.headers.get("Access-Control-Allow-Headers")).toContain("Authorization");
  });

  it("nieznana ścieżka to 404 z komunikatem po polsku", async () => {
    const r = await wywolaj(zaleznosci(), "GET", "/nie-ma-takiej");
    expect(r.status).toBe(404);
    expect(r.json.blad).toBe("nie_znaleziono");
  });
});
