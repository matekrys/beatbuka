// Ekran Mecze (strona startowa) wg wzorców ScreenWeb / ScreenMobile / MatchRow / FilterChips design systemu BeatBuka:
// nagłówek ligi, wspólny pasek filtrów (ten sam co na Pokryciach), widok „Ligi” (grupy lig) albo „Godziny” (terminarz chronologiczny
// z nagłówkami dni, rosnąco lub malejąco), chipy filtrów, insight „Najlepsze pokrycie”. Klik w kurs 1X2 dodaje
// zdarzenie do kuponu (drugi klik usuwa). Od 1200 px po lewej menu lig (bb-side), od 1024 px po prawej kupon. Poniżej
// 1200 px ligę wybiera się jednym przyciskiem obok tytułu (okno z tym samym menu), a filtru kilku lig nie ma.
import { useEffect, useMemo, useState } from 'preact/hooks';
import { Ikona } from '../komponenty/Ikona';
import { KuponWirtualny } from '../komponenty/Kupon';
import { PasekFiltrow } from '../komponenty/PasekFiltrow';
import { Segment } from '../komponenty/Segment';
import { Okno } from '../komponenty/Okno';
import { PasekSwiezosci } from '../komponenty/PasekSwiezosci';
import { Szkielet } from '../komponenty/Stany';
import { PustyStan } from '../komponenty/Wspolne';
import { etykietaDnia, godzina, kiedyDS, kurs, procent } from '../logika/format';
import { filtrujMecze, grupujPoLidze, krajILiga, maPokrycie, menuLig, pasujeFiltr, terminarz, typyMeczow, wierszeMeczow, type FiltrMeczow, type KrajMenu, type WierszMeczu } from '../logika/mecze';
import { pozycja1x2 } from '../logika/kupon';
import { FILTRY_DOMYSLNE, meczWOknie, type Okres } from '../logika/filtry';
import { nazwaLigi } from '../logika/etykieta';
import { KLASA_DS, poziomPewnosci, poziomPokryc } from '../logika/progi';
import { filtryMeczow, indeks, modelKuponow, przelaczWKuponie, widokMeczow, wKuponie, zaladujIndeks } from '../stan';
import { T } from '../teksty';
import type { Indeks, TypWIndeksie } from '../typy';

const M = T.mecze;
const WYBORY = ['1', 'X', '2'] as const;

/** Czy widać boczne menu lig (ten sam próg co w szkielet.css); reaguje na zmianę szerokości okna. */
const MENU_BOCZNE = '(min-width: 1200px)';
function useMenuBoczne(): boolean {
  const [jest, setJest] = useState(() => matchMedia(MENU_BOCZNE).matches);
  useEffect(() => {
    const q = matchMedia(MENU_BOCZNE);
    const zmiana = () => setJest(q.matches);
    zmiana();
    q.addEventListener('change', zmiana);
    return () => q.removeEventListener('change', zmiana);
  }, []);
  return jest;
}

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

function Wiersz({ w, czas, ind, typy, liga }: { w: WierszMeczu; czas: 'godzina' | 'pelny'; ind: Indeks; typy: TypWIndeksie[]; liga?: string }) {
  const m = w.m;
  const nazwa = `${m.gospodarz} – ${m.gosc}`;
  const href = `#/mecz/${m.id}`;
  const wk = wKuponie.value;
  return (
    <article class="bb-card bb-match mecz-wiersz" aria-label={nazwa}>
      <a class="bb-match__teams mecz-wiersz__druzyny" href={href} aria-label={M.otworzMecz(nazwa)}>
        <span class="bb-match__top">
          <span class="bb-meta num">{czas === 'godzina' ? godzina(m.start_utc) : kiedyDS(m.start_utc)}{liga ? ` · ${liga}` : ''}</span>
          {w.betbuilder && <span class="bb-badge bb-badge--brand" title={M.betbuilderOpis}>{M.betbuilder}</span>}
        </span>
        <span class="bb-match__team">{m.gospodarz}</span>
        <span class="bb-match__team">{m.gosc}</span>
      </a>
      <div class="bb-match__odds" role="group" aria-label={`1X2: ${nazwa}`}>
        {WYBORY.map((wy, i) => {
          const k = m.kursy_1x2[i];
          const opis = wy === 'X' ? T.kupon.remis : T.kupon.wygrana(wy === '1' ? m.gospodarz : m.gosc);
          if (k == null)
            return (
              <button key={wy} type="button" class="bb-odds" disabled aria-label={M.kursBrak(opis)}>
                <span class="bb-odds__lbl">{M.kursy1x2[wy]}</span>
                <span class="bb-odds__val"><Ikona n="klodka" klasa="bb-ico" /></span>
              </button>
            );
          const poz = pozycja1x2(m, wy, ind.rynki, typy);
          const jest = !!poz && wk.has(poz.klucz);
          return (
            <button
              key={wy}
              type="button"
              class="bb-odds"
              aria-pressed={jest}
              aria-label={`${M.kurs(opis, kurs(k))}. ${jest ? T.kupon.usunCo(opis) : T.kupon.dodajCo(opis)}`}
              onClick={() => void przelaczWKuponie(poz)}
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
  const { widok, kierunek } = widokMeczow.value;
  const [filtr, setFiltr] = useState<FiltrMeczow>('wszystko');
  const [szukaj, setSzukaj] = useState('');
  const f = filtryMeczow.value;
  const [ligiOtwarte, setLigiOtwarte] = useState(false);
  // filtr kilku lig tylko przy bocznym menu: bez niego wybór zapisany wcześniej nie może po cichu zawężać listy
  const filtrLig = useMenuBoczne() && !liga;
  const poMeczu = useMemo(() => typyMeczow(ind), [ind]);
  const wszystkie = useMemo(() => wierszeMeczow(ind, model, new Date(), poMeczu), [ind, model, poMeczu]);
  const menu = useMemo(() => menuLig(ind, wszystkie), [ind, wszystkie]);
  const wLidze = useMemo(() => (liga ? wszystkie.filter((w) => w.m.liga === liga) : wszystkie), [wszystkie, liga]);
  // Najpierw filtry bez okresu, potem okres: wiadomo, ile pasujących meczów zostaje dalej niż 72 h.
  const pasujace = useMemo(
    () => filtrujMecze(ind, wLidze, { ...f, okno: 'wszystkie' }, model, { szukaj, poMeczu, bezLig: !filtrLig }),
    [ind, wLidze, f, model, szukaj, poMeczu, filtrLig],
  );
  const teraz = new Date();
  const wOkresie = pasujace.filter((w) => meczWOknie(w.m, f.okno, teraz));
  const dalsze = f.okno === '72h' ? pasujace.length - wOkresie.length : 0;
  // „Wszystkie” tylko, gdy oferta sięga dalej niż 72 h (inaczej to to samo co „72 h”)
  const okna: Okres[] = f.okno === 'wszystkie' || wszystkie.some((w) => !meczWOknie(w.m, '72h', teraz)) ? ['dzis', '24h', '72h', 'wszystkie'] : ['dzis', '24h', '72h'];
  const lista = wOkresie.filter((w) => pasujeFiltr(w, filtr));
  const nPokrycie = wOkresie.filter(maPokrycie).length;
  const nBB = wOkresie.filter((w) => w.betbuilder).length;
  // „Godziny” (i widok jednej ligi): terminarz chronologiczny z nagłówkami dni; „Ligi”: grupy lig w kolejności menu
  const chronologicznie = !!liga || widok === 'godziny';
  const grupy = chronologicznie ? null : grupujPoLidze(lista, menu);
  const dniListy = chronologicznie ? terminarz(lista, kierunek) : null;
  const ligiKrotko = useMemo(() => Object.fromEntries(menu.flatMap((k) => k.ligi.map((l) => [l.id, l.nazwa]))), [menu]);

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

  const czasWiersza = chronologicznie || f.okno === 'dzis' ? 'godzina' : 'pelny';
  const pokazWszystkie = () => {
    filtryMeczow.value = { ...FILTRY_DOMYSLNE };
    setSzukaj('');
    setFiltr('wszystko');
  };
  const przyciskDalsze = dalsze > 0 && (
    <button type="button" class="bb-btn bb-btn--secondary bb-btn--sm mecze-dalsze" onClick={() => (filtryMeczow.value = { ...f, okno: 'wszystkie' })}>
      {M.dalsze(dalsze)}
    </button>
  );
  const wiersz = (w: WierszMeczu, zLiga: boolean) => (
    <Wiersz key={w.m.id} w={w} czas={czasWiersza} ind={ind} typy={poMeczu.get(w.m.id) ?? []} liga={zLiga ? ligiKrotko[w.m.liga] : undefined} />
  );

  return (
    <div class="mecze-uklad">
      <aside class="mecze-uklad__bok" aria-label={M.ligi}>
        <MenuLig menu={menu} liga={liga} wszystkich={wszystkie.length} />
      </aside>

      <div class="mecze-uklad__srodek">
        <header class="mecze-glowa">
          {kraj && kraj !== 'Inne' && <span class="bb-meta">{kraj}</span>}
          <div class="mecze-glowa__rzad">
            <h1 class="bb-display mecze-glowa__tytul">{nazwa ? nazwaKrotka : M.wszystkie}</h1>
            <button type="button" class="bb-btn bb-btn--secondary mecze-glowa__ligi" aria-haspopup="dialog" aria-label={`${M.wybierzLige}: ${nazwa ?? M.wszystkieLigi}`} onClick={() => setLigiOtwarte(true)}>
              <span>{nazwa ? nazwaKrotka : M.wszystkieLigi}</span>
              <Ikona n="dol" klasa="bb-ico" />
            </button>
          </div>
        </header>

        <PasekFiltrow id="m" filtry={filtryMeczow} szukaj={szukaj} onSzukaj={setSzukaj} ligi={filtrLig ? ind : null} okna={okna} />

        <div class="mecze-narzedzia">
          {!liga && (
            <Segment
              etykieta={M.widok}
              wartosc={widok}
              opcje={[{ id: 'ligi', nazwa: M.widokLigi }, { id: 'godziny', nazwa: M.widokGodziny }]}
              onZmiana={(v) => (widokMeczow.value = { ...widokMeczow.value, widok: v })}
            />
          )}
          {chronologicznie && (
            <button
              type="button"
              class="bb-btn bb-btn--sm mecze-narzedzia__sort"
              aria-label={kierunek === 'rosnaco' ? M.sortRosnacoOpis : M.sortMalejacoOpis}
              title={kierunek === 'rosnaco' ? M.sortRosnacoOpis : M.sortMalejacoOpis}
              onClick={() => (widokMeczow.value = { ...widokMeczow.value, kierunek: kierunek === 'rosnaco' ? 'malejaco' : 'rosnaco' })}
            >
              <Ikona n="zegar" klasa="bb-ico" />
              {M.sortGodzina}
              <span aria-hidden="true">{kierunek === 'rosnaco' ? '↑' : '↓'}</span>
            </button>
          )}
          <div class="bb-chips mecze-chipy" role="group" aria-label={M.filtry}>
            {chip('wszystko', M.fWszystko, wOkresie.length)}
            {chip('pokrycie', M.fPokrycie, nPokrycie, M.fPokrycieOpis)}
            {chip('betbuilder', M.fBetbuilder, nBB, M.betbuilderOpis)}
          </div>
        </div>

        <PasekSwiezosci />

        <section id="lista-meczow" aria-label={M.tytul} class="mecze-lista">
          {wszystkie.length === 0 ? (
            <PustyStan tytul={M.pustaOferta} opis={M.pustaOfertaOpis} />
          ) : wLidze.length === 0 ? (
            <PustyStan tytul={M.brakLigi} opis={M.brakLigiOpis}>
              <a class="bb-btn bb-btn--secondary bb-btn--sm" href="#/">{M.pokazWszystkie}</a>
            </PustyStan>
          ) : lista.length === 0 ? (
            <PustyStan tytul={szukaj.trim() ? M.pustySzukaj(szukaj.trim()) : M.pustyFiltr} opis={M.pustyFiltrOpis}>
              <button type="button" class="bb-btn bb-btn--secondary bb-btn--sm" onClick={pokazWszystkie}>{M.pokazWszystkie}</button>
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
                {g.mecze.map((w) => wiersz(w, false))}
              </section>
            ))
          ) : (
            dniListy!.map((d) => (
              <section class="mecze-grupa" key={d.dzien} aria-labelledby={`dzien-glowa-${d.dzien}`}>
                <h2 class="mecze-grupa__glowa" id={`dzien-glowa-${d.dzien}`}>
                  <span class="bb-display">{etykietaDnia(d.dzien)}</span>
                  <span class="bb-meta">{M.meczow(d.mecze.length)}</span>
                </h2>
                {d.mecze.map((w) => wiersz(w, !liga))}
              </section>
            ))
          )}
          {przyciskDalsze}
        </section>
      </div>

      <div class="mecze-uklad__kupon">
        <KuponWirtualny />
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
