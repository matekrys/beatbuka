import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { T } from '../teksty';
import { Ikona } from './Ikona';

/** Okno na <dialog>: fokus w środku, Esc i kliknięcie tła zamykają. */
export function Okno(p: { otwarte: boolean; tytul: string; onZamknij: () => void; children: ComponentChildren; stopka?: ComponentChildren; klasa?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (p.otwarte && !d.open) d.showModal();
    if (!p.otwarte && d.open) d.close();
  }, [p.otwarte]);
  return (
    <dialog
      ref={ref}
      class={`okno${p.klasa ? ` ${p.klasa}` : ''}`}
      aria-labelledby="okno-tytul"
      onClose={p.onZamknij}
      onClick={(e) => {
        if (e.target === ref.current) p.onZamknij();
      }}
    >
      {p.otwarte && (
        <>
          <div class="glowa">
            <h2 id="okno-tytul">{p.tytul}</h2>
            <button class="zamknij" onClick={p.onZamknij} aria-label={T.aplikacja.zamknij}>
              <Ikona n="zamknij" />
            </button>
          </div>
          <div class="cialo">{p.children}</div>
          {p.stopka && <div class="stopka-okna">{p.stopka}</div>}
        </>
      )}
    </dialog>
  );
}
