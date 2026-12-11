// Ekran Mecze (strona startowa) wg wzorców ScreenWeb / ScreenMobile / MatchRow / FilterChips design systemu BeatBuka:
// nagłówek ligi, zakładki dni, chipy filtrów, lista meczów pogrupowana po lidze, insight „Najlepsze pokrycie”.
// Od 1200 px po lewej menu lig (bb-side), od 1024 px po prawej kupon (podgląd zaznaczonych kursów, etap 3 go rozbuduje).
import { useEffect, useMemo, useState } from 'preact/hooks';
import { Ikona } from '../komponenty/Ikona';
import { KuponWlasny } from '../komponenty/KuponWlasny';
import { Okno } from '../komponenty/Okno';
import { PasekSwiezosci } from '../komponenty/PasekSwiezosci';
import { Szkielet } from '../komponenty/Stany';
import { PustyStan } from '../komponenty/Wspolne';
import { dzienNaglowek, etykietaDnia, godzina, kiedyDS, kurs, procent } from '../logika/format';
import { dniMeczow, grupujPoLidze, krajILiga, maPokrycie, menuLig, pasujeFiltr, typyMeczow, wierszeMeczow, type FiltrMeczow, type KrajMenu, type WierszMeczu } from '../logika/mecze';
import { nazwaLigi } from '../logika/etykieta';
import { KLASA_DS, poziomPewnosci, poziomPokryc } from '../logika/progi';
import { indeks, modelKuponow, przelaczKurs, wybrane, zaladujIndeks } from '../stan';
import { T } from '../teksty';
import type { Indeks } from '../typy';

const M = T.mecze;
const WYBORY = ['1', 'X', '2'] as const;

// ---------------------------------------------------------------- menu lig (bb-side)

function MenuLig({ menu, liga, wszystkich, onWybor }: { menu: KrajMenu[]; liga?: string; wszystkich: number; onWybor?: () => void }) {
  return (
    <nav class="bb-side menu-lig" aria-label={M.ligi}>
      <a href="#/" aria-current={!liga ? 'page' : undefined} onClick={onWybor}>
        <Ikona n="mecze" klasa="bb-ico" />
        <span class="menu-lig__nazwa">{M.wszystkie}</span>
        <span class="menu-lig__n">{wszystkich}</span>
      </a>
      <a href="#/pokrycia" onClick={onWybor}>
        <Ikona n="plomien" klasa="bb-ico" />
        <span class="menu-lig__nazwa">{M.najlepsze}</span>
      </a>
      {menu.map((k) => (
        <div class="menu-lig__kraj" key={k.kraj} role="group" aria-labelledby={`kraj-${k.kraj}`}>
          <span class="menu-lig__etykieta" id={`kraj-${k.kraj}`}>{k.kraj}</span>
          {k.ligi.map((l) => (
            <a key={l.id} href={`#/liga/${encodeURIComponent(l.id)}`} aria-current={liga === l.id ? 'page' : undefined} onClick={onWybor}>
              <span class="menu-lig__nazwa">{l.nazwa}</span>
              <span class="menu-lig__n">{l.n}</span>
            </a>
          ))}
        </div>
      ))}
    </nav>
  );
}

// ---------------------------------------------------------------- wiersz meczu (MatchRow)

function Insight({ w }: { w: WierszMeczu }) {
  const i = w.insight;
  if (!i) return null;
  const pp = i.pokrycie ? poziomPokryc(i.pokrycie[0], i.pokrycie[1]) : null;
  return (
    <div class="bb-match__insight" title={M.insightOpis}>
      <Ikona n="pokrycia" klasa="bb-ico" />
      <span class="insight__tekst">
        {M.insight}: <b>{i.nazwa}</b>
      </span>
      <span class="insight__liczby">
        <span class={`bb-pct ${KLASA_DS[poziomPewnosci(i.pewnosc)]}`} aria-label={M.pewnosc(procent(i.pewnosc))}>{procent(i.pewnosc)}</span>
        {i.pokrycie && (
          <span class={`insight__pokrycie ${pp ?? ''}`} aria-label={M.pokrycie(i.pokrycie[0], i.pokrycie[1])}>
            {i.pokrycie[0]}/{i.pokrycie[1]}
          </span>
        )}
        <span class="insight__kurs">@ {kurs(i.kurs)}</span>
      </span>
    </div>
  );
}

function Wiersz({ w, czas }: { w: WierszMeczu; czas: 'godzina' | 'pelny' }) {
  const m = w.m;
  const nazwa = `${m.gospodarz} – ${m.gosc}`;
  const href = `#/mecz/${m.id}`;
  const zazn = wybrane.value.find((x) => x.mecz === m.id)?.wybor;
  return (
    <article class="bb-card bb-match mecz-wiersz" aria-label={nazwa}>
      <a class="bb-match__teams mecz-wiersz__druzyny" href={href} aria-label={M.otworzMecz(nazwa)}>
        <span class="bb-match__top">
          <span class="bb-meta num">{czas === 'godzina' ? godzina(m.start_utc) : kiedyDS(m.start_utc)}</span>
          {w.betbuilder && <span class="bb-badge bb-badge--brand" title={M.betbuilderOpis}>{M.betbuilder}</span>}
        </span>
        <span class="bb-match__team">{m.gospodarz}</span>
        <span class="bb-match__team">{m.gosc}</span>
      </a>
      <div class="bb-match__odds" role="group" aria-label={`1X2: ${nazwa}`}>
        {WYBORY.map((wy, i) => {
          const k = m.kursy_1x2[i];
          const opis = wy === 'X' ? T.kuponWlasny.remis : T.kuponWlasny.wygrana(wy === '1' ? m.gospodarz : m.gosc);
          if (k == null)
            return (
              <button key={wy} type="button" class="bb-odds" disabled aria-label={M.kursBrak(opis)}>
                <span class="bb-odds__lbl">{M.kursy1x2[wy]}</span>
                <span class="bb-odds__val"><Ikona n="klodka" klasa="bb-ico" /></span>
              </button>
            );
          return (
            <button
              key={wy}
              type="button"
              class="bb-odds"
              aria-pressed={zazn === wy}
              aria-label={M.kurs(opis, kurs(k))}
              onClick={() => przelaczKurs({ mecz: m.id, wybor: wy, kurs: k, pewnosc: m.pewnosci_1x2[i] })}
            >
              <span class="bb-odds__lbl">{M.kursy1x2[wy]}</span>
              <span class="bb-odds__val">{kurs(k)}</span>
            </button>
          );
        })}
        {w.wiecej > 0 ? (
          <a class="bb-match__more mecz-wiersz__wiecej" href={href} aria-label={M.wiecejOpis(w.wiecej, nazwa)} title={M.wiecejOpis(w.wiecej, nazwa)}>
            {M.wiecej(w.wiecej)}
          </a>
        ) : (
          <span class="mecz-wiersz__wiecej" aria-hidden="true" />
        )}
      </div>
      <Insight w={w} />
    </article>
  );
}

// ---------------------------------------------------------------- ekran

function Ladowanie() {
  return (
    <div class="mecze-lista" aria-busy="true" aria-label={T.aplikacja.wczytywanie}>
      {Array.from({ length: 6 }, (_, i) => (
        <Szkielet key={i} h={132} r={16} />
      ))}
    </div>
  );
}

function Lista({ ind, liga }: { ind: Indeks; liga?: string }) {
  const model = modelKuponow.value;
  const [filtr, setFiltr] = useState<FiltrMeczow>('wszystko');
  const [dzien, setDzien] = useState<string | null>(null);
  const [ligiOtwarte, setLigiOtwarte] = useState(false);
  const poMeczu = useMemo(() => typyMeczow(ind), [ind]);
  const wszystkie = useMemo(() => wierszeMeczow(ind, model, new Date(), poMeczu), [ind, model, poMeczu]);
  const menu = useMemo(() => menuLig(ind, wszystkie), [ind, wszystkie]);
  const wLidze = liga ? wszystkie.filter((w) => w.m.liga === liga) : wszystkie;
  const dni = dniMeczow(wLidze);
  const dzienAkt = dzien && dni.some((d) => d.dzien === dzien) ? dzien : (dni[0]?.dzien ?? null);
  const wDniu = wLidze.filter((w) => w.dzien === dzienAkt);
  const lista = wDniu.filter((w) => pasujeFiltr(w, filtr));
  const nPokrycie = wDniu.filter(maPokrycie).length;
  const nBB = wDniu.filter((w) => w.betbuilder).length;
  const grupy = liga ? null : grupujPoLidze(lista, menu);
  useEffect(() => setDzien(null), [liga]);

  const nazwa = liga ? nazwaLigi(ind.ligi, liga) : null;
  const { kraj, liga: nazwaKrotka } = nazwa ? krajILiga(nazwa) : { kraj: '', liga: '' };
  useEffect(() => {
    document.title = `${nazwa ? nazwaKrotka : T.nawigacja.mecze} · BeatBuka`;
  }, [nazwa]);

  const chip = (id: FiltrMeczow, tekst: string, n?: number, opis?: string) => (
    <button type="button" class="bb-chip" aria-pressed={filtr === id} title={opis} onClick={() => setFiltr(id)}>
      {tekst}
      {n != null && <span class="bb-chip__n">{n}</span>}
    </button>
  );

  const ruszDzien = (e: KeyboardEvent) => {
    const i = dni.findIndex((d) => d.dzien === dzienAkt);
    const n = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? dni.length - 1 : null;
    if (n == null || !dni[n]) return;
    e.preventDefault();
    setDzien(dni[n]!.dzien);
    requestAnimationFrame(() => document.getElementById(`dzien-${dni[n]!.dzien}`)?.focus());
  };

  return (
    <div class="mecze-uklad">
      <aside class="mecze-uklad__bok" aria-label={M.ligi}>
        <MenuLig menu={menu} liga={liga} wszystkich={wszystkie.length} />
      </aside>

      <div class="mecze-uklad__srodek">
        <header class="mecze-glowa">
          <span class="bb-meta">{M.pilka}{kraj ? ` / ${kraj}` : ''}</span>
          <h1 class="bb-display mecze-glowa__tytul">{nazwa ? nazwaKrotka : M.wszystkie}</h1>
          {dni.length > 0 && (
            <div class="bb-tabs" role="tablist" aria-label={M.dni} onKeyDown={ruszDzien}>
              {dni.map((d) => (
                <button
                  key={d.dzien}
                  id={`dzien-${d.dzien}`}
                  type="button"
                  class="bb-tab"
                  role="tab"
                  aria-selected={d.dzien === dzienAkt}
                  aria-controls="lista-meczow"
                  tabIndex={d.dzien === dzienAkt ? 0 : -1}
                  onClick={() => setDzien(d.dzien)}
                >
                  {etykietaDnia(d.dzien)}
                  <span class="bb-tab__n">{d.n}</span>
                </button>
              ))}
            </div>
          )}
        </header>

        <div class="bb-chips mecze-chipy" role="group" aria-label={M.filtry}>
          {chip('wszystko', M.fWszystko, wDniu.length)}
          {chip('pokrycie', M.fPokrycie, nPokrycie, M.fPokrycieOpis)}
          {chip('betbuilder', M.fBetbuilder, nBB, M.betbuilderOpis)}
          <button type="button" class="bb-chip mecze-chipy__ligi" aria-pressed={!!liga} aria-haspopup="dialog" onClick={() => setLigiOtwarte(true)}>
            <Ikona n="lista" klasa="bb-ico" />
            {nazwa ? nazwaKrotka : M.ligi}
            <Ikona n="dol" klasa="bb-ico" />
          </button>
        </div>

        <PasekSwiezosci />

        <section id="lista-meczow" role="tabpanel" aria-labelledby={dzienAkt ? `dzien-${dzienAkt}` : undefined} class="mecze-lista">
          {wszystkie.length === 0 ? (
            <PustyStan tytul={M.pustaOferta} opis={M.pustaOfertaOpis} />
          ) : wLidze.length === 0 ? (
            <PustyStan tytul={M.brakLigi} opis={M.brakLigiOpis}>
              <a class="bb-btn bb-btn--secondary bb-btn--sm" href="#/">{M.pokazWszystkie}</a>
            </PustyStan>
          ) : lista.length === 0 ? (
            <PustyStan tytul={M.pustyFiltr} opis={M.pustyFiltrOpis}>
              <button type="button" class="bb-btn bb-btn--secondary bb-btn--sm" onClick={() => setFiltr('wszystko')}>{M.pokazWszystkie}</button>
            </PustyStan>
          ) : grupy ? (
            grupy.map((g) => (
              <section class="mecze-grupa" key={g.liga.id} aria-labelledby={`liga-${g.liga.id}`}>
                <h2 class="mecze-grupa__glowa" id={`liga-${g.liga.id}`}>
                  <a href={`#/liga/${encodeURIComponent(g.liga.id)}`}>
                    <span class="bb-display">{g.liga.nazwa}</span>
                    <span class="bb-meta">{g.kraj !== 'Inne' ? `${g.kraj} · ` : ''}{M.meczow(g.mecze.length)}</span>
                    <Ikona n="dalej" klasa="bb-ico" />
                  </a>
                </h2>
                {g.mecze.map((w) => <Wiersz key={w.m.id} w={w} czas="godzina" />)}
              </section>
            ))
          ) : (
            <section class="mecze-grupa" aria-labelledby="dzien-glowa">
              <h2 class="mecze-grupa__glowa" id="dzien-glowa">
                <span class="bb-display">{dzienAkt ? dzienNaglowek(`${dzienAkt}T12:00:00Z`) : ''}</span>
                <span class="bb-meta">{M.meczow(lista.length)}</span>
              </h2>
              {lista.map((w) => <Wiersz key={w.m.id} w={w} czas="godzina" />)}
            </section>
          )}
        </section>
      </div>

      <div class="mecze-uklad__kupon">
        <KuponWlasny />
      </div>

      <Okno otwarte={ligiOtwarte} tytul={M.wybierzLige} onZamknij={() => setLigiOtwarte(false)}>
        <MenuLig menu={menu} liga={liga} wszystkich={wszystkie.length} onWybor={() => setLigiOtwarte(false)} />
      </Okno>
    </div>
  );
}

export function EkranMecze({ liga }: { liga?: string }) {
  const w = indeks.value;
  if (w.stan === 'ladowanie') return <Ladowanie />;
  if (w.stan === 'blad')
    return (
      <PustyStan tytul={M.bladTytul} opis={w.blad} blad>
        <button type="button" class="bb-btn bb-btn--secondary bb-btn--sm" onClick={() => void zaladujIndeks(true)}>
          <Ikona n="odswiez" klasa="bb-ico" /> {T.aplikacja.sprobujPonownie}
        </button>
      </PustyStan>
    );
  return <Lista ind={w.dane} liga={liga} />;
}
