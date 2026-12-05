import { toast } from 'sonner';
import { UserRound, Copy, Keyboard, ListMusic, ListStart, LogOut, Monitor, Pause, PinOff, Play, RefreshCw, SkipForward, Users } from 'lucide-react';
import { BASE, copyText } from '@/lib/api';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { act, joinLink, navigation, type View } from './util';

interface Props { st: any; open: boolean; onOpenChange: (o: boolean) => void; onView: (v: View) => void; onToggle: () => void; onSkip: () => void; onKeys: () => void; onLogout: () => void }

/** Paleta de acciones (cmdk): Ctrl K. */
export function Palette({ st, open, onOpenChange, onView, onToggle, onSkip, onKeys, onLogout }: Props) {
  const Item = ({ icon: Icon, children, run }: any) => <CommandItem className="min-h-12 gap-3 rounded-md px-3 text-base [&_svg]:size-5!" onSelect={() => { onOpenChange(false); setTimeout(run, 60); }}><Icon aria-hidden="true" />{children}</CommandItem>;
  const on = st.party.active; const np = st.nowPlaying;
  const pending = st.queue.filter((q: any) => !q.fed);
  const toTop = pending.filter((q: any, i: number) => !q.pinned || i > 0);
  const pinned = pending.filter((q: any) => q.pinned);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false} className="overflow-hidden p-0 sm:max-w-xl">
        <DialogTitle className="sr-only">Buscar acción</DialogTitle><DialogDescription className="sr-only">Escribe para filtrar las acciones del panel</DialogDescription>
        <Command className="bg-card [&_[data-slot=command-input-wrapper]]:h-16 [&_[data-slot=command-input-wrapper]]:px-5">
          <CommandInput placeholder="¿Qué quieres hacer?" className="text-lg" />
          <CommandList className="max-h-[26rem] p-2">
            <CommandEmpty>No hay ninguna acción con ese nombre.</CommandEmpty>
            {on && <CommandGroup heading="Música">
              <Item icon={np?.isPlaying ? Pause : Play} run={onToggle}>{np?.isPlaying ? 'Pausar la música' : 'Seguir con la música'}</Item>
              <Item icon={SkipForward} run={onSkip}>Saltar canción</Item>
            </CommandGroup>}
            {on && <CommandGroup heading="Fiesta">
              <Item icon={Copy} run={async () => { await copyText(joinLink(st)); toast.success('Enlace copiado'); }}>Copiar enlace para invitados</Item>
              <Item icon={RefreshCw} run={() => act('party/pin', 'POST', { kickAll: false }, 'PIN nuevo')}>Generar un PIN nuevo</Item>
              <Item icon={Monitor} run={() => act('summary/show', 'POST', { on: !st.admin.showSummary })}>{st.admin.showSummary ? 'Quitar el resumen de la pantalla' : 'Mostrar el resumen en la pantalla'}</Item>
            </CommandGroup>}
            <CommandGroup heading="Ir a">
              {navigation(on).map(([v, label, icon]) => <Item key={v} icon={icon} run={() => onView(v)}>{label}</Item>)}
              {on && <><Item icon={ListMusic} run={() => onView('queue')}>Cola</Item><Item icon={Users} run={() => onView('guests')}>Gente</Item></>}
              <Item icon={UserRound} run={() => onView('profile')}>Perfil</Item>
              <Item icon={Monitor} run={() => window.open(`${BASE}pantalla/`, '_blank', 'noopener')}>Abrir la pantalla</Item>
            </CommandGroup>
            {on && toTop.length > 0 && <CommandGroup heading="Poner la siguiente">{toTop.map((q: any) => <Item key={q.qid} icon={ListStart} run={() => act(`queue/${encodeURIComponent(q.qid)}/top`)}>{q.name}</Item>)}</CommandGroup>}
            {on && pinned.length > 0 && <CommandGroup heading="Quitar chincheta">{pinned.map((q: any) => <Item key={q.qid} icon={PinOff} run={() => act(`queue/${encodeURIComponent(q.qid)}/unpin`)}>Quitar chincheta: {q.name}</Item>)}</CommandGroup>}
            <CommandGroup heading="Panel"><Item icon={Keyboard} run={onKeys}>Atajos de teclado</Item><Item icon={LogOut} run={onLogout}>Salir</Item></CommandGroup>
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
}

const KEYS: [string, string][] = [['Ctrl K', 'Buscar cualquier acción'], ['Espacio', 'Pausar o seguir'], ['N o →', 'Saltar canción'], ['P', 'Ir a PIN y QR'], ['C', 'Ir a la cola'], ['I', 'Ir a invitados'], ['?', 'Mostrar esta lista']];
export const Shortcuts = ({ active, open, onOpenChange }: { active: boolean; open: boolean; onOpenChange: (o: boolean) => void }) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent><DialogTitle className="poster text-3xl">Atajos de teclado</DialogTitle><DialogDescription className="text-base">No funcionan mientras escribes en un campo.</DialogDescription>
      <dl>{KEYS.filter(([k]) => active || k === 'Ctrl K' || k === '?').map(([k, d]) => <div key={k} className="flex items-center justify-between border-b py-2.5 last:border-0"><dt><kbd className="rounded-sm bg-raised-2 px-2.5 py-1 font-semibold">{k}</kbd></dt><dd>{d}</dd></div>)}</dl>
    </DialogContent>
  </Dialog>
);
