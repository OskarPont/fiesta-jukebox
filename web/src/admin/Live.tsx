import { useEffect, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ArrowDown, ArrowUp, Ban, Check, Copy, Ellipsis, GripVertical, Heart, ListStart, LogOut, Pause, Pin, PinOff, Play, RefreshCw, SkipForward, Trash2, Volume2, VolumeX } from 'lucide-react';
import { cn } from '@/lib/utils';
import { API, artists, copyText, plural } from '@/lib/api';
import { ArtBy, Cover, Eq, Progress, Tip } from '@/components/bits';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Slider } from '@/components/ui/slider';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { act, joinLink, undo } from './util';

export const Panel = ({ id, title, sub, actions, children, className }: { id?: string; title: string; sub?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) => (
  <section id={id} tabIndex={id ? -1 : undefined} aria-label={title} className={cn('rounded-xl bg-card p-5 outline-none lg:p-6', className)}>
    <header className="mb-4 flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1"><h2 className="poster text-3xl">{title}</h2>{sub && <span className="text-soft">{sub}</span>}<div className="ml-auto flex gap-1">{actions}</div></header>
    {children}
  </section>
);

export function Confirm({ trigger, title, text, ok, onOk, open, onOpenChange }: { trigger?: ReactNode; title: string; text: string; ok: string; onOk: () => void; open?: boolean; onOpenChange?: (o: boolean) => void }) {
  const [own, setOwn] = useState(false);
  const o = open ?? own; const set = onOpenChange ?? setOwn;
  return (
    <AlertDialog open={o} onOpenChange={set}>
      {trigger && <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger>}
      <AlertDialogContent className="rounded-xl bg-card">
        <AlertDialogHeader><AlertDialogTitle className="poster text-3xl">{title}</AlertDialogTitle><AlertDialogDescription className="text-base">{text}</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel asChild><Button variant="secondary">Cancelar</Button></AlertDialogCancel><Button variant="destructive" onClick={() => { set(false); onOk(); }}>{ok}</Button></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

// ---------- Reproducción ----------
export function Player({ st, onToggle, onSkip }: { st: any; onToggle: () => void; onSkip: () => void }) {
  const np = st.nowPlaying; const ios = !!st.player.isIphone;
  const noVol = ios || st.player.supportsVolume === false;
  const [vol, setVol] = useState<number>(st.player.volume ?? 50);
  const touched = useRef(0); const timer = useRef<any>(null);
  useEffect(() => { if (Date.now() - touched.current > 1500 && st.player.volume != null) setVol(st.player.volume); }, [st.player.volume]);
  const change = (v: number) => { setVol(v); touched.current = Date.now(); clearTimeout(timer.current); timer.current = setTimeout(() => act('volume', 'POST', { pct: v }), 250); };
  return (
    <section aria-label="Reproducción" className="slab rounded-xl p-5 lg:p-6">
      <div className="flex items-end gap-4">
        <Cover src={np?.image} className="w-32 rounded-lg" />
        {np && <p className="flex items-center gap-4 text-xl font-bold tabular-nums"><span className="flex items-center gap-1.5"><Heart className="size-6 fill-current" aria-hidden="true" />{np.playLikes || 0}<span className="sr-only">likes</span></span><span className="flex items-center gap-1"><ArrowUp className="size-6" strokeWidth={3} aria-hidden="true" />{np.queueLikes || 0}<span className="sr-only">votos</span></span></p>}
      </div>
      <p className="mt-4 flex items-center gap-2 font-semibold"><Eq playing={!!np?.isPlaying} />{np && !np.isPlaying ? 'En pausa' : 'Ahora suena'}</p>
      <h2 className="poster mt-1 text-5xl break-words">{np ? np.name : 'Nada suena'}</h2>
      {np && <><p className="mt-1.5 text-lg font-semibold">{artists(np.artists)}</p><p>{np.fromQueue ? `Pedida por ${np.fromQueue.addedBy.name}` : 'Relleno: playlist del anfitrión'}</p><div className="mt-4"><Progress np={np} scale={st.timeScale} /></div></>}
      <div className="mt-4 flex gap-3">
        <Button variant="ink" size="lg" className="flex-1" onClick={onToggle} aria-keyshortcuts="Space">{np?.isPlaying ? <Pause className="fill-current" aria-hidden="true" /> : <Play className="fill-current" aria-hidden="true" />}{np?.isPlaying ? 'Pausa' : 'Seguir'}</Button>
        <Button variant="inkline" size="lg" className="flex-1" onClick={onSkip} aria-keyshortcuts="N"><SkipForward className="fill-current" aria-hidden="true" />Saltar</Button>
      </div>
      <div className="mt-3 flex items-center gap-3 [&_[data-slot=slider-range]]:bg-song-ink [&_[data-slot=slider-thumb]]:border-song-ink [&_[data-slot=slider-thumb]]:bg-song-ink [&_[data-slot=slider-track]]:bg-song-ink/25">
        {noVol ? <VolumeX className="size-6 shrink-0" aria-hidden="true" /> : <Volume2 className="size-6 shrink-0" aria-hidden="true" />}
        {noVol ? <p className="py-2 text-[15px] font-semibold">{ios ? 'iPhone: cambia el volumen en el móvil. Deja Spotify abierto y el bloqueo automático en «Nunca».' : 'Este dispositivo no deja cambiar el volumen desde fuera.'}</p>
          : <><Slider value={[vol]} onValueChange={(v) => change(v[0])} aria-label="Volumen" aria-valuetext={`${vol} %`} /><output className="w-12 text-right font-semibold tabular-nums">{vol}%</output></>}
      </div>
      {st.player.deviceName && <p className="mt-1 truncate font-semibold">Suena en {st.player.deviceName}</p>}
    </section>
  );
}

// ---------- Fiesta ----------
export function PartyCard({ st }: { st: any }) {
  const [kick, setKick] = useState(false);
  const n = st.activeGuests;
  const leaving = n === 0 ? 'No hay invitados activos.' : n === 1 ? 'Sale el único invitado activo.' : `Salen los ${n} invitados activos.`;
  return (
    <Panel id="sec-party" title="Entrada" sub={st.party.name}>
      <div className="flex items-center gap-5">
        <img src={`${API}admin/qr.svg?pin=${st.admin.pin}`} alt="QR de la fiesta" className="w-32 rounded-md bg-white" />
        <p><span className="block font-semibold text-soft">PIN</span><b data-testid="pin" className="poster text-7xl text-song tabular-nums">{st.admin.pin}</b></p>
      </div>
      <div className="mt-5 flex flex-wrap gap-2">
        <Button variant="secondary" onClick={async () => { await copyText(joinLink(st)); toast.success('Enlace copiado'); }}><Copy aria-hidden="true" />Copiar enlace</Button>
        {/* con «expulsar a todos» marcado tiene el mismo efecto que terminar para los invitados: se confirma igual (#78) */}
        {kick
          ? <Confirm trigger={<Button variant="secondary"><RefreshCw aria-hidden="true" />Nuevo PIN</Button>} title="¿PIN nuevo y sacar a todos?" text={`${leaving} Tendrán que volver a entrar con el PIN nuevo.`} ok="Cambiar PIN y sacar a todos" onOk={() => act('party/pin', 'POST', { kickAll: true }, 'PIN nuevo')} />
          : <Button variant="secondary" onClick={() => act('party/pin', 'POST', { kickAll: false }, 'PIN nuevo')}><RefreshCw aria-hidden="true" />Nuevo PIN</Button>}
      </div>
      <label className="mt-2 flex min-h-11 cursor-pointer items-center gap-3"><Checkbox checked={kick} onCheckedChange={(v) => setKick(v === true)} className="size-6 border-line" />Al cambiar el PIN, expulsar a todos</label>
      <Confirm trigger={<Button variant="destructive" className="mt-3 w-full">Terminar fiesta</Button>} title="¿Terminar la fiesta?" text={`${leaving} La cola se vacía. El historial se guarda. No se puede deshacer.`} ok="Terminar fiesta" onOk={() => act('party/stop', 'POST', { kickAll: true }, 'Fiesta terminada')} />
    </Panel>
  );
}

// ---------- Cola ----------
function Row({ q, i, n, fifo, firstPending, onMove }: { q: any; i: number; n: number; fifo: boolean; firstPending: boolean; onMove: (from: number, to: number) => void }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: q.qid, disabled: !fifo || q.fed });
  const id = encodeURIComponent(q.qid);
  const canTop = !q.pinned || !firstPending;
  const del = async () => { if (await act(`queue/${id}`, 'DELETE')) undo(`Quitada: ${q.name}`, `queue/${id}/restore`, 'Restaurada'); };
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={cn('flex items-center gap-3 border-b bg-card py-2.5 last:border-0 max-sm:gap-1', isDragging && 'relative z-10 rounded-lg bg-raised')}>
      {fifo && !q.fed
        ? <button type="button" data-grip ref={setActivatorNodeRef} {...attributes} {...listeners} aria-label={`Mover ${q.name}`} className="grid h-11 w-8 shrink-0 cursor-grab touch-none place-items-center text-soft max-sm:w-11"><GripVertical className="size-6" aria-hidden="true" /></button>
        : <span className={cn('poster w-8 shrink-0 text-center text-3xl tabular-nums', q.fed ? 'text-song' : 'text-soft')} aria-hidden="true">{i + 1}</span>}
      <Cover src={q.thumb || q.image} className="w-12 rounded-sm max-sm:hidden" />
      <div className="min-w-0 flex-1"><p className="truncate text-lg leading-tight font-bold">{q.pinned && <Pin aria-hidden="true" className="mr-1 inline size-4 text-song" />}{q.name}</p><ArtBy art={q.fed ? 'Ya va a sonar' : (q.pinned ? 'Fijada · ' : '') + artists(q.artists)} by={q.addedBy.name} /></div>
      {q.votes > 0 && <span className="flex items-center gap-0.5 font-bold text-song-text tabular-nums"><ArrowUp className="size-5" strokeWidth={2.75} aria-hidden="true" />{q.votes}<span className="sr-only"> votos</span></span>}
      {!q.fed && <>
        {canTop && <Tip label="Poner la siguiente"><Button variant="ghost" size="icon" className="max-sm:hidden" aria-label={`Poner la siguiente: ${q.name}`} onClick={() => act(`queue/${id}/top`)}><ListStart aria-hidden="true" /></Button></Tip>}
        <Tip label="Quitar"><Button variant="ghost" size="icon" className="max-sm:hidden" aria-label={`Quitar de la cola: ${q.name}`} onClick={del}><Trash2 aria-hidden="true" /></Button></Tip>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className={cn(!fifo && !q.pinned && 'sm:hidden')} aria-label={`Más acciones: ${q.name}`}><Ellipsis aria-hidden="true" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-52 [&_[role=menuitem]]:min-h-11 [&_[role=menuitem]]:text-base">
            {canTop && <DropdownMenuItem onSelect={() => act(`queue/${id}/top`)}><ListStart />Poner la siguiente</DropdownMenuItem>}
            {q.pinned && <DropdownMenuItem onSelect={() => act(`queue/${id}/unpin`)}><PinOff />Quitar chincheta</DropdownMenuItem>}
            {fifo && i > 0 && <DropdownMenuItem onSelect={() => onMove(i, i - 1)}><ArrowUp />Subir un puesto</DropdownMenuItem>}
            {fifo && i < n - 1 && <DropdownMenuItem onSelect={() => onMove(i, i + 1)}><ArrowDown />Bajar un puesto</DropdownMenuItem>}
            <DropdownMenuItem onSelect={del}><Trash2 />Quitar</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </>}
    </li>
  );
}

export function Queue({ st }: { st: any }) {
  const fifo = st.settings.ordering === 'fifo';
  // orden provisional tras arrastrar, hasta que llega el del servidor
  const [local, setLocal] = useState<any[] | null>(null);
  useEffect(() => setLocal(null), [st.queue]);
  const list: any[] = local || st.queue;
  const firstPending = list.findIndex((q) => !q.fed);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const move = (from: number, to: number) => {
    if (list[to]?.fed) return;
    const next = arrayMove(list, from, to);
    setLocal(next);
    act('queue/reorder', 'POST', { qids: next.filter((q) => !q.fed).map((q) => q.qid) }).then((r) => { if (!r) setLocal(null); });
  };
  const end = ({ active, over }: DragEndEvent) => { if (over && active.id !== over.id) move(list.findIndex((q) => q.qid === active.id), list.findIndex((q) => q.qid === over.id)); };
  const name = (id: any) => list.find((q) => q.qid === id)?.name;
  const pos = (id: any) => list.findIndex((q) => q.qid === id) + 1;
  const clear = async () => { const r = await act('queue/clear'); if (r?.cleared) undo(`Cola vaciada: ${plural(r.cleared, 'canción', 'canciones')}`, 'queue/clear/restore', 'Cola restaurada'); };
  return (
    <Panel id="sec-queue" title="Cola" sub={plural(list.length, 'canción', 'canciones')} actions={list.length > 0 && <Button variant="ghost" onClick={clear}><Trash2 aria-hidden="true" />Vaciar</Button>}>
      {!list.length && <p className="text-lg text-soft">La cola está vacía. Cuando alguien pida una canción aparecerá aquí.</p>}
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={end} accessibility={{
        screenReaderInstructions: { draggable: 'Pulsa espacio para coger la canción, flechas para moverla y espacio para soltarla. Escape cancela.' },
        announcements: {
          onDragStart: ({ active }) => `${name(active.id)} cogida, puesto ${pos(active.id)} de ${list.length}`,
          onDragOver: ({ active, over }) => (over ? `${name(active.id)}, puesto ${pos(over.id)} de ${list.length}` : undefined),
          onDragEnd: ({ active, over }) => `${name(active.id)}, puesto ${pos(over ? over.id : active.id)} de ${list.length}`,
          onDragCancel: ({ active }) => `${name(active.id)} vuelve a su sitio`,
        },
      }}>
        <SortableContext items={list.map((q) => q.qid)} strategy={verticalListSortingStrategy}>
          <ol>{list.map((q, i) => <Row key={q.qid} q={q} i={i} n={list.length} fifo={fifo} firstPending={i === firstPending} onMove={move} />)}</ol>
        </SortableContext>
      </DndContext>
      {list.length > 0 && <p className="mt-4 text-soft">{fifo ? 'Por orden de llegada. Arrastra el asa para cambiar el orden.' : 'Ordenada por votos. Con «Poner la siguiente» una canción pasa delante de todas.'}</p>}
    </Panel>
  );
}

// ---------- Invitados ----------
const norm = (t: string) => t.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

function Guest({ g }: { g: any }) {
  const [ask, setAsk] = useState<'kick' | 'ban' | null>(null);
  const id = encodeURIComponent(g.id);
  return (
    <li className="flex items-center gap-3 border-b py-2 last:border-0">
      <span className={cn('poster grid size-11 shrink-0 place-items-center rounded-full text-xl', g.banned ? 'bg-danger/15 text-danger' : g.active ? 'slab' : 'bg-raised-2 text-soft')} aria-hidden="true">{[...g.name][0]?.toUpperCase()}</span>
      <div className="min-w-0 flex-1"><p className="truncate text-lg leading-tight font-bold">{g.name}</p><p className="truncate text-[15px] text-soft">{g.banned ? 'Baneado' : <>{g.active ? <span className="sr-only">Activo, </span> : 'Inactivo · '}{plural(g.added, 'pedida', 'pedidas')} · {g.queued} en cola</>}</p></div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label={`Acciones para ${g.name}`}><Ellipsis aria-hidden="true" /></Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-44 [&_[role=menuitem]]:min-h-11 [&_[role=menuitem]]:text-base">
          {g.banned ? <DropdownMenuItem onSelect={() => act(`guests/${id}/unban`, 'POST', undefined, 'Invitado desbaneado')}><Check />Desbanear</DropdownMenuItem>
            : <><DropdownMenuItem onSelect={() => setAsk('kick')}><LogOut />Expulsar</DropdownMenuItem><DropdownMenuItem onSelect={() => setAsk('ban')}><Ban />Banear</DropdownMenuItem></>}
        </DropdownMenuContent>
      </DropdownMenu>
      <Confirm open={!!ask} onOpenChange={(o) => !o && setAsk(null)} title={ask === 'ban' ? `¿Banear a ${g.name}?` : `¿Expulsar a ${g.name}?`} ok={ask === 'ban' ? 'Banear' : 'Expulsar'}
        text={ask === 'ban' ? 'Sale de la fiesta y se quitan sus canciones. Con el PIN podría volver desde otro navegador: cámbialo después.' : 'Sale de la fiesta, pero puede volver a entrar con el PIN.'}
        onOk={() => act(`guests/${id}/${ask}`, 'POST', undefined, ask === 'ban' ? 'Invitado baneado' : 'Invitado expulsado')} />
    </li>
  );
}

export function Guests({ st }: { st: any }) {
  const [q, setQ] = useState('');
  const gs: any[] = st.admin.guests;
  const many = gs.length > 10;
  const rank = (g: any) => (g.banned ? 2 : g.active ? 0 : 1);
  const vis = gs.filter((g) => !many || norm(g.name).includes(norm(q.trim()))).sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'es'));
  return (
    <Panel id="sec-guests" title="Gente" sub={`${st.activeGuests} activos de ${gs.filter((g) => !g.banned).length}`}>
      {many && <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar invitado" aria-label="Buscar invitado" className="mb-2 h-12 rounded-lg px-4 text-base md:text-base" />}
      {!gs.length && <p className="text-lg text-soft">Todavía no ha entrado nadie. Comparte el QR o el enlace.</p>}
      {gs.length > 0 && !vis.length && <p className="text-soft">Ningún invitado se llama así.</p>}
      <ul>{vis.map((g) => <Guest key={g.id} g={g} />)}</ul>
    </Panel>
  );
}

// ---------- Puesta en marcha ----------
export function Setup({ st, onSettings }: { st: any; onSettings: () => void }) {
  return (
    <section className="slab max-w-4xl rounded-xl p-8 lg:p-12">
      <h2 className="poster text-[clamp(3rem,8vw,6rem)]">Conecta tu Spotify y empieza.</h2>
      <p className="mt-4 max-w-[46ch] text-xl">Hace falta Spotify Premium. Después eliges el altavoz, le pones nombre a la fiesta y compartes el QR.</p>
      <div className="mt-7 flex flex-wrap gap-3">
        {st.admin.spotify.configured ? <Button asChild variant="ink" size="lg"><a href={`${API}spotify/login`}>Conectar Spotify</a></Button> : <Button variant="ink" size="lg" onClick={onSettings}>Configurar Spotify</Button>}
        {st.admin.spotify.configured && <Button variant="inkline" size="lg" onClick={onSettings}>Ver perfil</Button>}
      </div>
      {st.admin.spotify.mock && <p className="mt-5 font-semibold">Modo de prueba: Spotify es simulado y conecta al momento.</p>}
    </section>
  );
}
