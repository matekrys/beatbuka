// Pole „Min. kurs”: wspólne dla ekranów Typy i Kupony, każdy ekran trzyma własną wartość.
// Przecinek albo kropka, 1,01–5,00; błędny wpis zostaje w polu (NaN w stanie), komunikat pokazuje ekran.
import { useEffect, useState } from 'preact/hooks';
import { czytajLiczbe } from '../kupony/filtr';
import { minKursPoprawny } from '../logika/minKurs';

const kursTekst = (k: number) => k.toLocaleString('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function PoleMinKursu({ id, etykieta, wartosc, bladId, onZmiana }: { id: string; etykieta: string; wartosc: number; bladId: string; onZmiana: (k: number) => void }) {
  const [t, setT] = useState(Number.isFinite(wartosc) ? kursTekst(wartosc) : '');
  useEffect(() => {
    // „Przywróć domyślne” zmienia wartość z zewnątrz
    if (Number.isFinite(wartosc) && czytajLiczbe(t) !== wartosc) setT(kursTekst(wartosc));
  }, [wartosc]);
  const zly = !minKursPoprawny(wartosc);
  return (
    <span class="pole-kursu pole-min-kursu">
      <label for={id}>{etykieta}</label>
      <input
        id={id}
        class="num"
        inputMode="decimal"
        autoComplete="off"
        value={t}
        aria-invalid={zly}
        aria-describedby={zly ? bladId : undefined}
        onInput={(e) => {
          const v = (e.target as HTMLInputElement).value;
          setT(v);
          onZmiana(czytajLiczbe(v));
        }}
      />
    </span>
  );
}
