import { useEffect, useRef } from 'preact/hooks';
import uPlot, { type AlignedData, type Options } from 'uplot';
import 'uplot/dist/uPlot.min.css';

import { token } from '../styl/kolory';

const FONT = '12px "Inter Variable", Inter, sans-serif';

export const osie = (x: Partial<uPlot.Axis> = {}, y: Partial<uPlot.Axis> = {}): uPlot.Axis[] => [
  { stroke: token('--ink-muted'), font: FONT, grid: { show: false }, ticks: { stroke: token('--line'), size: 4 }, ...x },
  { stroke: token('--ink-muted'), font: FONT, grid: { stroke: token('--line'), width: 1 }, ticks: { show: false }, size: 44, ...y },
];

/** Wrapper uPlot: dopasowuje szerokość do kontenera, przerysowuje przy zmianie danych. */
export function Wykres(p: { opcje: Omit<Options, 'width' | 'height'>; dane: AlignedData; wysokosc?: number; opis: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const plot = useRef<uPlot | null>(null);
  const h = p.wysokosc ?? 240;

  useEffect(() => {
    const el = ref.current!;
    plot.current?.destroy();
    plot.current = new uPlot({ ...p.opcje, width: el.clientWidth || 600, height: h } as Options, p.dane, el);
    const ro = new ResizeObserver(() => plot.current?.setSize({ width: el.clientWidth, height: h }));
    ro.observe(el);
    return () => {
      ro.disconnect();
      plot.current?.destroy();
      plot.current = null;
    };
  }, [p.dane, p.opcje, h]);

  return <div ref={ref} class="wykres" role="img" aria-label={p.opis} style={{ position: 'relative' }} />;
}
