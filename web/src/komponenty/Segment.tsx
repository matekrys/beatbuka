export function Segment<T extends string>(p: { wartosc: T; opcje: { id: T; nazwa: string; plakietka?: string }[]; onZmiana: (v: T) => void; etykieta: string }) {
  return (
    <div class="segment" role="group" aria-label={p.etykieta}>
      {p.opcje.map((o) => (
        <button key={o.id} type="button" aria-pressed={p.wartosc === o.id} onClick={() => p.onZmiana(o.id)}>
          {o.nazwa}
          {o.plakietka && <span class="plakietka">{o.plakietka}</span>}
        </button>
      ))}
    </div>
  );
}
