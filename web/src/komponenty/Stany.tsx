import type { ComponentChildren } from 'preact';
import { T } from '../teksty';
import { Ikona } from './Ikona';

export function Pusty(p: { tytul: string; opis?: ComponentChildren; ikona?: string; children?: ComponentChildren }) {
  return (
    <div class="stan" role="status">
      <div class="ikona">
        <Ikona n={p.ikona ?? 'pusto'} />
      </div>
      <h2>{p.tytul}</h2>
      {p.opis && <p>{p.opis}</p>}
      {p.children}
    </div>
  );
}

export function Blad(p: { opis: string; onPonow?: () => void }) {
  return (
    <div class="stan blad" role="alert">
      <div class="ikona">
        <Ikona n="uwaga" />
      </div>
      <h2>{T.bledy.ogolny}</h2>
      <p>{p.opis}</p>
      {p.onPonow && (
        <button class="przycisk" onClick={p.onPonow}>
          <Ikona n="odswiez" /> {T.aplikacja.sprobujPonownie}
        </button>
      )}
    </div>
  );
}

export function Szkielet({ w = '100%', h = 16, r }: { w?: string | number; h?: number; r?: number }) {
  return <div class="szkielet" style={{ width: w, height: h, borderRadius: r }} aria-hidden="true" />;
}

export function SzkieletLista({ ile = 6, h = 96 }: { ile?: number; h?: number }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }} aria-busy="true" aria-label={T.aplikacja.wczytywanie}>
      {Array.from({ length: ile }, (_, i) => (
        <Szkielet key={i} h={h} r={12} />
      ))}
    </div>
  );
}
