import { obsluz, sprzataj, uruchomNalezneZlecenia, type Zaleznosci } from "./app";
import { uruchomPobieranie } from "./pobieranie";
import type { Env } from "./typy";

const zaleznosci: Zaleznosci = {
  teraz: () => new Date(),
  fetch: (input, init) => fetch(input, init),
  pamiec: new Map(),
};

export default {
  fetch(req: Request, env: Env): Promise<Response> {
    return obsluz(req, env, zaleznosci);
  },
  async scheduled(_c: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(
      Promise.all([
        uruchomNalezneZlecenia(env, zaleznosci.fetch, new Date()).then((w) => console.log(`Zlecenia kuponów apki: ${w}`)),
        uruchomPobieranie(env, zaleznosci).then((w) => console.log(`Pobieranie danych: ${w}`)),
        sprzataj(env.DB, new Date()),
      ]),
    );
  },
} satisfies ExportedHandler<Env>;
