type Fetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

/** Jednorazowy test: czy SofaScore odpowiada serwerom Cloudflare. Zwraca tylko statusy HTTP i czasy. */
export async function testSofascore(f: Fetch, teraz: Date) {
  const dzien = teraz.toISOString().slice(0, 10);
  const adresy = [
    `https://api.sofascore.com/api/v1/sport/football/scheduled-events/${dzien}`,
    `https://www.sofascore.com/api/v1/sport/football/scheduled-events/${dzien}`,
  ];
  const wyniki = [];
  for (const url of adresy) {
    const start = Date.now();
    try {
      const r = await f(url, {
        headers: {
          Origin: "https://www.sofascore.com",
          Referer: "https://www.sofascore.com/",
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
          Accept: "application/json",
        },
      });
      const tekst = await r.text();
      let mecze: number | null = null;
      try {
        const j = JSON.parse(tekst);
        mecze = Array.isArray(j?.events) ? j.events.length : null;
      } catch {
        /* nie JSON */
      }
      wyniki.push({ host: new URL(url).host, status: r.status, ms: Date.now() - start, mecze });
    } catch (e) {
      wyniki.push({ host: new URL(url).host, status: 0, ms: Date.now() - start, mecze: null, blad: String(e).slice(0, 120) });
    }
  }
  return { sprawdzono: teraz.toISOString(), wyniki, werdykt: wyniki.some((w) => w.status === 200) ? "OK" : "ZABLOKOWANE" };
}
