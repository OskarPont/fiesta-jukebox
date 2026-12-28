import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const CHOSEN = '[aria-checked=true], [aria-current=page], [aria-pressed=true]';

/** Lleva la marca de una opción a otra. Va en el contenedor `.glide`; dentro, un `.mark` (copia pintada) o un `.spot` (solo fondo).
 *  La marca sigue a la opción elegida según sus atributos aria, o a lo que lleve `data-spot` dentro de ella. */
export function useGlide<T extends HTMLElement>(value: unknown, onMove?: () => void) {
  const ref = useRef<T>(null);
  const at = useRef<number[] | null>(null);
  const last = useRef(value);
  const moved = useRef(0);
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    const place = (move: boolean) => {
      const chosen = box.querySelector<HTMLElement>(CHOSEN);
      const el = chosen?.querySelector<HTMLElement>('[data-spot]') ?? chosen;
      box.toggleAttribute('data-empty', !el);
      if (!el) { at.current = null; return; }
      if (!el.offsetWidth) return; // escondida en este tamaño de pantalla
      let x = 0; let y = 0;
      for (let n: HTMLElement | null = el; n && n !== box; n = n.offsetParent as HTMLElement | null) { x += n.offsetLeft; y += n.offsetTop; }
      const to = [x, x + el.offsetWidth, y, y + el.offsetHeight]; const from = at.current;
      if (from && to.every((v, i) => v === from[i])) return;
      // si algo cambia de tamaño a media animación, sigue hacia el sitio nuevo en vez de saltar
      const go = !!from && (move || performance.now() - moved.current < 600);
      if (go && move) { moved.current = performance.now(); onMove?.(); }
      box.dataset.x = go && to[0] !== from[0] ? (to[0] > from[0] ? 'right' : 'left') : '';
      box.dataset.y = go && to[2] !== from[2] ? (to[2] > from[2] ? 'down' : 'up') : '';
      ['--l', '--r', '--tp', '--bt'].forEach((k, i) => box.style.setProperty(k, `${to[i]}px`));
      at.current = to;
    };
    place(last.current !== value);
    last.current = value;
    const watch = new ResizeObserver(() => place(false));
    watch.observe(box);
    box.querySelectorAll('button').forEach((b) => watch.observe(b));
    return () => watch.disconnect();
  }, [value]);
  return ref;
}

/** Copia de las opciones para la marca. El texto va en un atributo: así no sale dos veces al buscar en la página. */
export const Mark = ({ labels, className, item }: { labels: string[]; className?: string; item: string }) => (
  <span className={cn('mark flex bg-foreground text-background', className)} aria-hidden="true">{labels.map((l, i) => <span key={i} className={item} data-label={l} />)}</span>
);

/** Fila de botones de los que uno está elegido. Como menú marca la página actual; como grupo, el botón pulsado. */
export function Tabs<V extends string>({ label, value, items, onPick, group, variant = 'ghost', className, item }: {
  label: string; value: V | undefined; items: readonly (readonly [V, ReactNode & string])[]; onPick: (v: V) => void; group?: boolean; variant?: 'ghost' | 'secondary'; className?: string; item?: string;
}) {
  const ref = useGlide<HTMLElement>(value);
  const Tag = group ? 'div' : 'nav';
  return (
    <Tag ref={ref as any} role={group ? 'group' : undefined} aria-label={label} className={cn('glide moves flex gap-1', className)}>
      {items.map(([v, l]) => <Button key={v} type="button" variant={variant} className={item} aria-current={!group && v === value ? 'page' : undefined} aria-pressed={group ? v === value : undefined} onClick={() => onPick(v)}>{l}</Button>)}
      <Mark labels={items.map(([, l]) => l)} className={cn('gap-1', className)} item={cn('inline-flex h-11 items-center justify-center px-5 text-center text-base font-semibold whitespace-nowrap', item)} />
    </Tag>
  );
}
