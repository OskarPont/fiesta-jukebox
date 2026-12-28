import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion, useIsPresent } from 'motion/react';
import { Check, Copy, LoaderCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export const OUT = 'cubic-bezier(.16, 1, .3, 1)';
/** Animación suelta de un elemento; con «reducir movimiento» no hace nada. */
export const play = (el: Element | null, frames: Keyframe[], o: KeyframeAnimationOptions) => (el && !matchMedia('(prefers-reduced-motion: reduce)').matches ? el.animate(frames, o) : null);

/** Avisa cuando un valor cambia, no la primera vez. */
export function useChange<T>(value: T, onChange: (old: T) => void) {
  const was = useRef(value);
  useLayoutEffect(() => { const old = was.current; was.current = value; if (old !== value) onChange(old); }, [value]);
}

/** Tick que se dibuja cuando su padre tiene `data-state="checked"`. */
export const Tick = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={cn('tick', className)}><path className="draw" pathLength="1" d="M4.5 12.5 9.5 17.5 19.5 6.5" /></svg>
);

const slide = { from: (d: number) => ({ y: `${110 * d}%`, opacity: 0 }), to: (d: number) => ({ y: `${-110 * d}%`, opacity: 0 }), on: { y: '0%', opacity: 1 } };
function Digit({ n, dir }: { n: number; dir: number }) {
  const here = useIsPresent();
  return <motion.span custom={dir} variants={slide} initial="from" animate="on" exit="to" transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }} aria-hidden={here ? undefined : true}>{n}</motion.span>;
}
/** Contador: el número nuevo empuja al viejo, hacia arriba si sube y hacia abajo si baja. */
export function Roll({ n, className }: { n: number; className?: string }) {
  const [state, setState] = useState({ n, dir: 1 });
  if (state.n !== n) setState({ n, dir: n > state.n ? 1 : -1 });
  return <span className={cn('roll', className)}><AnimatePresence initial={false} custom={state.dir}><Digit key={n} n={n} dir={state.dir} /></AnimatePresence></span>;
}

/** Valor de un deslizador: da un golpe corto en el sentido en que cambia. */
export function Bump({ n, children }: { n: number; children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  useChange(n, (old) => play(ref.current, [{ translate: `0 ${n > old ? 7 : -7}px`, opacity: 0.4 }, { translate: '0', opacity: 1 }], { duration: 170, easing: OUT }));
  return <span ref={ref} className="inline-block whitespace-nowrap">{children}</span>;
}

/** Dos contenidos para un botón, uno encima del otro: al cambiar, el botón no cambia de ancho. */
export const Swap = ({ on, off, children }: { on: boolean; off: ReactNode; children: ReactNode }) => (
  <span className="swap"><span aria-hidden={on}>{off}</span><span aria-hidden={!on}>{children}</span></span>
);
export const Spinner = () => <LoaderCircle className="spin" aria-hidden="true" />;

/** Botón de copiar: confirma en el propio botón. */
export function CopyButton({ onCopy, label, done, ...props }: Omit<React.ComponentProps<typeof Button>, 'onCopy'> & { onCopy: () => Promise<unknown>; label: string; done: string }) {
  const [copied, setCopied] = useState(0);
  useEffect(() => { if (!copied) return; const timer = setTimeout(() => setCopied(0), 1600); return () => clearTimeout(timer); }, [copied]);
  return <>
    <Button type="button" variant="secondary" {...props} onClick={async () => { if (await onCopy().then(() => true, () => false)) setCopied(Date.now()); }}>
      <Swap on={!!copied} off={<><Copy aria-hidden="true" />{label}</>}><Check aria-hidden="true" />{done}</Swap>
    </Button>
    <span role="status" className="sr-only">{copied ? done : ''}</span>
  </>;
}

/** Bloque que se despliega. Al cerrarse conserva lo que enseñaba hasta que termina. */
export function Reveal({ open, className, children }: { open: boolean; className?: string; children: ReactNode }) {
  const [phase, setPhase] = useState<'closed' | 'moving' | 'open'>(open ? 'open' : 'closed');
  const kept = useRef(children);
  if (open) kept.current = children;
  if (open && phase === 'closed') setPhase('moving');
  useEffect(() => {
    if (!open && phase === 'closed') return;
    if (!open) setPhase('moving');
    const timer = setTimeout(() => setPhase(open ? 'open' : 'closed'), open ? 220 : 160);
    return () => clearTimeout(timer);
  }, [open]);
  if (!open && phase === 'closed') return null;
  return <div className={cn('fold', className)} data-open={open} data-rest={open && phase === 'open'} inert={!open}><div>{kept.current}</div></div>;
}
