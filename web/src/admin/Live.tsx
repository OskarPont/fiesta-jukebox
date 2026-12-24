import { SpotifyWizard } from './SpotifyWizard';
import { getLang, t } from '@/lib/i18n';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ArrowDown, ArrowUp, Ban, Check, Copy, Ellipsis, GripVertical, Heart, ListOrdered, LogOut, Pause, Pin, PinOff, Play, RefreshCw, SkipForward, Trash2, Volume2, VolumeX } from 'lucide-react';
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
        <AlertDialogFooter><AlertDialogCancel asChild><Button variant="secondary">{t('common.cancel')}</Button></AlertDialogCancel><Button variant="destructive" onClick={() => { set(false); onOk(); }}>{ok}</Button></AlertDialogFooter>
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
    <section aria-label={t('admin.playback')} className="slab rounded-xl p-5 lg:p-6">
      <div className="flex items-end gap-4">
        <Cover src={np?.image} className="w-32 rounded-lg" />
        {np && <p className="flex items-center gap-4 text-xl font-bold tabular-nums"><span className="flex items-center gap-1.5"><Heart className="size-6 fill-current" aria-hidden="true" />{np.playLikes || 0}<span className="sr-only">{t('common.likesLabel')}</span></span>{np.queueLikes > 0 && <span className="flex items-center gap-1"><ArrowUp className="size-6" strokeWidth={3} aria-hidden="true" />{np.queueLikes}<span className="sr-only">{t('common.voteCountLabel')}</span></span>}</p>}
      </div>
      <p className="mt-4 flex items-center gap-2 font-semibold"><Eq playing={!!np?.isPlaying} />{np && !np.isPlaying ? t('common.paused') : t('common.nowPlaying')}</p>
      <h2 className="poster mt-1 text-5xl break-words">{np ? np.name : t('admin.nothingPlaying')}</h2>
      {np && <><p className="mt-1.5 text-lg font-semibold">{artists(np.artists)}</p><p>{np.fromQueue ? t('common.requestedBy', { name: np.fromQueue.addedBy.name }) : t('common.hostPlaylist')}</p><div className="mt-4"><Progress np={np} scale={st.timeScale} /></div></>}
      <div className="mt-4 flex gap-3">
        <Button variant="ink" size="lg" className="flex-1 max-[22rem]:px-4" onClick={onToggle} aria-keyshortcuts="Space">{np?.isPlaying ? <Pause className="fill-current" aria-hidden="true" /> : <Play className="fill-current" aria-hidden="true" />}{np?.isPlaying ? t('common.pause') : t('common.resume')}</Button>
        <Button variant="inkline" size="lg" className="flex-1 max-[22rem]:px-4" onClick={onSkip} aria-keyshortcuts="N"><SkipForward className="fill-current" aria-hidden="true" />{t('common.skip')}</Button>
      </div>
      <div className="mt-3 flex items-center gap-3 [&_[data-slot=slider-range]]:bg-song-ink [&_[data-slot=slider-thumb]]:border-song-ink [&_[data-slot=slider-thumb]]:bg-song-ink [&_[data-slot=slider-track]]:bg-song-ink/25">
        {noVol ? <VolumeX className="size-6 shrink-0" aria-hidden="true" /> : <Volume2 className="size-6 shrink-0" aria-hidden="true" />}
        {noVol ? <p className="py-2 text-[15px] font-semibold">{ios ? t('admin.iphoneVolumeHint') : t('admin.localVolumeOnly')}</p>
          : <><Slider value={[vol]} onValueChange={(v) => change(v[0])} aria-label={t('admin.volume')} aria-valuetext={t('admin.volumePercent', { vol })} /><output className="w-12 text-right font-semibold tabular-nums">{vol}%</output></>}
      </div>
      {st.player.deviceName && <p className="mt-1 truncate font-semibold">{t('admin.playingOnDevice', { name: st.player.deviceName })}</p>}
    </section>
  );
}

// ---------- Fiesta ----------
export function PartyCard({ st }: { st: any }) {
  const [kick, setKick] = useState(false);
  const n = st.activeGuests;
  const leaving = n === 0 ? t('admin.noActiveGuests') : n === 1 ? t('admin.lastGuestWillLeave') : t('admin.guestsWillLeave', { n });
  return (
    <Panel id="sec-party" title={t('admin.joinTheParty')} sub={st.party.name}>
      <div className="flex items-center gap-5">
        <img src={`${API}admin/qr.svg?${st.admin.code ? "code=" + st.admin.code : "pin=" + st.admin.pin}`} alt={t('admin.partyQrCode')} className="w-28 rounded-md bg-white min-[360px]:w-32" />
        {st.admin.code ? <p><span className="block font-semibold text-soft">{t('home.code')}</span>
          <strong className="poster text-[clamp(2rem,10vw,3rem)] uppercase tracking-wide text-song">{st.admin.code}</strong></p>
          : <p><span className="block font-semibold text-soft">{t('admin.pin')}</span><b data-testid="pin" className="poster text-[clamp(3rem,16vw,4.5rem)] text-song tabular-nums">{st.admin.pin}</b></p>}
      </div>
      <div className="mt-5 flex flex-wrap gap-2">
        <Button variant="secondary" onClick={async () => { await copyText(joinLink(st)); toast.success(t('admin.linkCopied')); }}><Copy aria-hidden="true" />{t('admin.copyLink')}</Button>
        {/* con «expulsar a todos» marcado tiene el mismo efecto que terminar para los invitados: se confirma igual (#78) */}
        {st.admin.accounts && <Confirm trigger={<Button variant="secondary"><RefreshCw aria-hidden="true" />{t('admin.changeCode')}</Button>}
          title={t('admin.confirmCode')} text={t('admin.codeWarning')} ok={t('admin.changeCode')}
          onOk={() => act('party/code', 'POST', {}, t('admin.codeChanged'))} />}
        {!st.admin.accounts && (kick
          ? <Confirm trigger={<Button variant="secondary"><RefreshCw aria-hidden="true" />{t('admin.newPin')}</Button>} title={t('admin.confirmNewPin')} text={t('admin.newPinWarning', { leaving })} ok={t('admin.changePinAndSignEveryoneOut')} onOk={() => act('party/pin', 'POST', { kickAll: true }, t('admin.pinChanged'))} />
          : <Button variant="secondary" onClick={() => act('party/pin', 'POST', { kickAll: false }, t('admin.pinChanged'))}><RefreshCw aria-hidden="true" />{t('admin.newPin')}</Button>)}
      </div>
      {!st.admin.accounts && <label className="mt-2 flex min-h-11 cursor-pointer items-center gap-3"><Checkbox checked={kick} onCheckedChange={(v) => setKick(v === true)} className="size-6 border-line" />{t('admin.kickOnPinChange')}</label>}
      <Confirm trigger={<Button variant="destructive" className="mt-3 w-full">{t('admin.endParty')}</Button>} title={t('admin.endTheParty')} text={t('admin.endPartyWarning', { leaving })} ok={t('admin.endParty')} onOk={() => act('party/stop', 'POST', { kickAll: true }, t('admin.partyEnded'))} />
    </Panel>
  );
}

// ---------- Cola ----------
function Row({ q, i, n, fifo, firstPending, onMove }: { q: any; i: number; n: number; fifo: boolean; firstPending: boolean; onMove: (from: number, to: number) => void }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: q.qid, disabled: !fifo || q.fed });
  const id = encodeURIComponent(q.qid);
  const canTop = !q.pinned || !firstPending;
  const del = async () => { if (await act(`queue/${id}`, 'DELETE')) undo(t('admin.removed', { name: q.name }), `queue/${id}/restore`, t('admin.restored')); };
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={cn('flex items-center gap-3 border-b bg-card py-2.5 last:border-0 max-sm:gap-1', isDragging && 'relative z-10 rounded-lg bg-raised')}>
      {fifo && !q.fed
        ? <button type="button" data-grip ref={setActivatorNodeRef} {...attributes} {...listeners} aria-label={t('admin.move', { name: q.name })} className="grid h-11 w-8 shrink-0 cursor-grab touch-none place-items-center text-soft max-sm:w-11"><GripVertical className="size-6" aria-hidden="true" /></button>
        : <span className={cn('poster w-8 shrink-0 text-center text-3xl tabular-nums', q.fed ? 'text-song' : 'text-soft')} aria-hidden="true">{i + 1}</span>}
      <Cover src={q.thumb || q.image} className="w-12 rounded-sm max-sm:hidden" />
      <div className="min-w-0 flex-1"><p className="truncate text-lg leading-tight font-bold">{q.pinned && <Pin aria-hidden="true" className="mr-1 inline size-4 text-song" />}{q.name}</p><ArtBy art={q.fed ? t('common.comingUpNext') : (q.pinned ? t('admin.pinned') : '') + artists(q.artists)} by={q.addedBy.name} /></div>
      {q.votes > 0 && <span className="flex items-center gap-0.5 font-bold text-song-text tabular-nums"><ArrowUp className="size-5" strokeWidth={2.75} aria-hidden="true" />{q.votes}<span className="sr-only">{t('common.queueVoteSuffix')}</span></span>}
      {!q.fed && <>
        {/* el mismo alfiler que marca la canción fijada; con texto en cada fila se cortaban los títulos */}
        {canTop && <Tip label={t('admin.pinAsNext')}><Button variant="ghost" size="icon" className="max-sm:hidden" aria-label={t('admin.pinNamedSong', { name: q.name })} onClick={() => act(`queue/${id}/top`)}><Pin aria-hidden="true" /></Button></Tip>}
        <Tip label={t('common.remove')}><Button variant="ghost" size="icon" className="max-sm:hidden" aria-label={t('admin.removeFromQueue', { name: q.name })} onClick={del}><Trash2 aria-hidden="true" /></Button></Tip>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className={cn(!fifo && !q.pinned && 'sm:hidden')} aria-label={t('admin.moreActions', { name: q.name })}><Ellipsis aria-hidden="true" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-52 [&_[role=menuitem]]:min-h-11 [&_[role=menuitem]]:text-base">
            {canTop && <DropdownMenuItem onSelect={() => act(`queue/${id}/top`)}><Pin />{t('admin.pinAsNext')}</DropdownMenuItem>}
            {q.pinned && <DropdownMenuItem onSelect={() => act(`queue/${id}/unpin`)}><PinOff />{t('admin.unpin')}</DropdownMenuItem>}
            {fifo && i > 0 && <DropdownMenuItem onSelect={() => onMove(i, i - 1)}><ArrowUp />{t('admin.moveUpOnePlace')}</DropdownMenuItem>}
            {fifo && i < n - 1 && <DropdownMenuItem onSelect={() => onMove(i, i + 1)}><ArrowDown />{t('admin.moveDownOnePlace')}</DropdownMenuItem>}
            <DropdownMenuItem onSelect={del}><Trash2 />{t('common.remove')}</DropdownMenuItem>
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
  const clear = async () => { const r = await act('queue/clear'); if (r?.cleared) undo(t('admin.queueCleared', { songs: plural(r.cleared, 'songs') }), 'queue/clear/restore', t('admin.queueRestored')); };
  return (
    <Panel id="sec-queue" title={t('admin.queue')} sub={plural(list.length, 'songs')} actions={list.length > 0 && <Button variant="ghost" onClick={clear}><Trash2 aria-hidden="true" />{t('admin.clear')}</Button>}>
      {!list.length && <p className="text-lg text-soft">{t('admin.queueEmpty')}</p>}
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={end} accessibility={{
        screenReaderInstructions: { draggable: t('admin.dragInstructions') },
        announcements: {
          onDragStart: ({ active }) => t('admin.dragStart', { name: name(active.id), position: pos(active.id), length: list.length }),
          onDragOver: ({ active, over }) => (over ? t('admin.dragPosition', { name: name(active.id), position: pos(over.id), length: list.length }) : undefined),
          onDragEnd: ({ active, over }) => t('admin.dragPosition', { name: name(active.id), position: pos(over ? over.id : active.id), length: list.length }),
          onDragCancel: ({ active }) => t('admin.dragCancelled', { name: name(active.id) }),
        },
      }}>
        <SortableContext items={list.map((q) => q.qid)} strategy={verticalListSortingStrategy}>
          <ol>{list.map((q, i) => <Row key={q.qid} q={q} i={i} n={list.length} fifo={fifo} firstPending={i === firstPending} onMove={move} />)}</ol>
        </SortableContext>
      </DndContext>
      {list.length > 0 && <p className="mt-4 text-soft">{fifo ? t('admin.fifoHint') : t('admin.voteOrderHint')}</p>}
    </Panel>
  );
}

// En el móvil, bajo el reproductor: las primeras de la cola sin cambiar de vista
export function QueuePeek({ st, onAll }: { st: any; onAll: () => void }) {
  const list: any[] = st.queue;
  return (
    <Panel id="sec-peek" title={t('admin.upNext')} sub={plural(list.length, 'songs')}>
      {!list.length && <p className="text-lg text-soft">{t('admin.queueEmpty')}</p>}
      <ol>{list.slice(0, 3).map((q, i) => (
        <li key={q.qid} className="flex items-center gap-3 border-b py-2.5 last:border-0">
          <span className={cn('poster w-8 shrink-0 text-center text-3xl tabular-nums', q.fed ? 'text-song' : 'text-soft')} aria-hidden="true">{i + 1}</span>
          <div className="min-w-0 flex-1"><p className="truncate text-lg leading-tight font-bold">{q.pinned && <Pin aria-hidden="true" className="mr-1 inline size-4 text-song" />}{q.name}</p><ArtBy art={q.fed ? t('common.comingUpNext') : (q.pinned ? t('admin.pinned') : '') + artists(q.artists)} by={q.addedBy.name} /></div>
          {q.votes > 0 && <span className="flex items-center gap-0.5 font-bold text-song-text tabular-nums"><ArrowUp className="size-5" strokeWidth={2.75} aria-hidden="true" />{q.votes}<span className="sr-only">{t('common.queueVoteSuffix')}</span></span>}
        </li>
      ))}</ol>
      {list.length > 0 && <Button variant="secondary" className="mt-3 w-full" onClick={onAll}><ListOrdered aria-hidden="true" />{t('admin.seeWholeQueue', { n: list.length })}</Button>}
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
      <div className="min-w-0 flex-1"><p className="truncate text-lg leading-tight font-bold">{g.name}</p><p className="truncate text-[15px] text-soft">{g.banned ? t('admin.banned') : <>{g.active ? <span className="sr-only">{t('admin.active')}</span> : t('admin.inactive')}{plural(g.added, 'requests')} · {g.queued}{t('admin.inQueue')}</>}</p></div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label={t('admin.actionsFor', { name: g.name })}><Ellipsis aria-hidden="true" /></Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-44 [&_[role=menuitem]]:min-h-11 [&_[role=menuitem]]:text-base">
          {g.banned ? <DropdownMenuItem onSelect={() => act(`guests/${id}/unban`, 'POST', undefined, t('admin.guestUnbanned'))}><Check />{t('admin.unban')}</DropdownMenuItem>
            : <><DropdownMenuItem onSelect={() => setAsk('kick')}><LogOut />{t('admin.kickOut')}</DropdownMenuItem><DropdownMenuItem onSelect={() => setAsk('ban')}><Ban />{t('admin.ban')}</DropdownMenuItem></>}
        </DropdownMenuContent>
      </DropdownMenu>
      <Confirm open={!!ask} onOpenChange={(o) => !o && setAsk(null)} title={ask === 'ban' ? t('admin.confirmBan', { name: g.name }) : t('admin.confirmKick', { name: g.name })} ok={ask === 'ban' ? t('admin.ban') : t('admin.kickOut')}
        text={ask === 'ban' ? t('admin.banHint') : t('admin.kickHint')}
        onOk={() => act(`guests/${id}/${ask}`, 'POST', undefined, ask === 'ban' ? t('admin.guestBanned') : t('admin.guestKickedOut'))} />
    </li>
  );
}

export function Guests({ st }: { st: any }) {
  const [q, setQ] = useState('');
  const gs: any[] = st.admin.guests;
  const many = gs.length > 10;
  const rank = (g: any) => (g.banned ? 2 : g.active ? 0 : 1);
  const vis = gs.filter((g) => !many || norm(g.name).includes(norm(q.trim()))).sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, getLang()));
  return (
    <Panel id="sec-guests" title={t('admin.guests')} sub={t('admin.activeCount', { activeGuests: st.activeGuests, total: gs.filter((g) => !g.banned).length })}>
      {many && <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('admin.findAGuest')} aria-label={t('admin.findAGuest')} className="mb-2 h-12 rounded-lg px-4 text-base md:text-base" />}
      {!gs.length && <p className="text-lg text-soft">{t('admin.guestsEmpty')}</p>}
      {gs.length > 0 && !vis.length && <p className="text-soft">{t('admin.noGuestsMatchThatName')}</p>}
      <ul>{vis.map((g) => <Guest key={g.id} g={g} />)}</ul>
    </Panel>
  );
}

// ---------- Puesta en marcha ----------
export function Setup({ st, onSettings }: { st: any; onSettings: () => void }) {
  if (st.admin.spotify.mode === 'relay') return <section className="max-w-3xl space-y-4">
    <h2 className="poster text-4xl sm:text-6xl">{t('admin.connectSpotifyToGetStarted')}</h2>
    <SpotifyWizard sp={st.admin.spotify} />
  </section>;
  return (
    <section className="slab max-w-4xl rounded-xl p-8 lg:p-12">
      <h2 className="poster text-[clamp(3rem,8vw,6rem)]">{t('admin.connectSpotifyToGetStarted')}</h2>
      <p className="mt-4 max-w-[46ch] text-xl">{t('admin.setupHint')}</p>
      <div className="mt-7 flex flex-wrap gap-3">
        {st.admin.spotify.configured ? <Button asChild variant="ink" size="lg"><a href={`${API}spotify/login`}>{t('admin.connectSpotify')}</a></Button> : <Button variant="ink" size="lg" onClick={onSettings}>{t('admin.setUpSpotify')}</Button>}
        {st.admin.spotify.configured && <Button variant="inkline" size="lg" onClick={onSettings}>{t('admin.viewProfile')}</Button>}
      </div>
      {st.admin.spotify.mock && <p className="mt-5 font-semibold">{t('admin.demoSetup')}</p>}
    </section>
  );
}
