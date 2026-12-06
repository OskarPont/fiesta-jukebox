import { t } from '@/lib/i18n';
import { cloneElement, useState, type ReactElement, type ReactNode } from 'react';
import { autoUpdate, flip, FloatingPortal, offset, shift, useDismiss, useFloating, useFocus, useHover, useInteractions, useRole } from '@floating-ui/react';
import { Disc3 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { fmtTime, liveProgress, useTick } from '@/lib/api';

export const Logo = ({ className }: { className?: string }) => <span className={cn('poster', className)}>fiesta<span className="text-song">.</span></span>;

export const ArtBy = ({ art, by, className }: { art: string; by?: string; className?: string }) => <p className={cn('art-by text-soft', className)}><span>{art}</span><span>{by ? t('common.by', { by }) : ''}</span></p>;

export const Eq = ({ playing, className }: { playing: boolean; className?: string }) => (
  <span className={cn('eq', className)} data-paused={!playing} aria-hidden="true"><i /><i /><i /></span>
);

export function Cover({ src, className }: { src?: string | null; className?: string }) {
  return (
    <span className={cn('grid aspect-square shrink-0 place-items-center overflow-hidden rounded-md text-soft', !src && 'bg-raised-2', className)}>
      {src ? <img src={src} alt="" className="size-full object-cover" /> : <Disc3 className="size-2/5" aria-hidden="true" />}
    </span>
  );
}

/** Barra de progreso en vivo. Hereda el color del bloque. */
export function Progress({ np, scale, thick = 'h-2' }: { np: any; scale?: number; thick?: string }) {
  useTick(250);
  const ms = liveProgress(np, scale || 1);
  return (
    <div>
      <div className={cn('overflow-hidden rounded-full bg-current/25', thick)}>
        <div className="h-full w-full origin-left bg-current" style={{ transform: `scaleX(${np?.durationMs ? Math.min(1, ms / np.durationMs) : 0})` }} />
      </div>
      <div className="mt-1.5 flex justify-between font-semibold tabular-nums"><span>{fmtTime(ms)}</span><span>{fmtTime(np?.durationMs || 0)}</span></div>
    </div>
  );
}

/** Etiqueta flotante (Floating UI) para botones de solo icono. */
export function Tip({ label, children }: { label: ReactNode; children: ReactElement<any> }) {
  const [open, setOpen] = useState(false);
  const { refs, floatingStyles, context } = useFloating({ open, onOpenChange: setOpen, placement: 'top', middleware: [offset(8), flip(), shift({ padding: 8 })], whileElementsMounted: autoUpdate });
  const { getReferenceProps, getFloatingProps } = useInteractions([
    useHover(context, { delay: { open: 350, close: 0 }, mouseOnly: true }), useFocus(context), useDismiss(context), useRole(context, { role: 'tooltip' }),
  ]);
  return (
    <>
      {cloneElement(children, getReferenceProps({ ref: refs.setReference, ...children.props }))}
      {open && <FloatingPortal><div ref={refs.setFloating} style={floatingStyles} {...getFloatingProps()} className="z-[70] rounded-md bg-foreground px-3 py-1.5 text-sm font-semibold text-background">{label}</div></FloatingPortal>}
    </>
  );
}
