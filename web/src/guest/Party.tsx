import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import confetti from 'canvas-confetti';
import { toast } from 'sonner';
import { ArrowUp, CircleHelp, Heart, ListOrdered, Lock, Music2, Pause, Pin, Play, Plus, SkipForward, Trash2, TriangleAlert, UserRound } from 'lucide-react';
import { cn } from '@/lib/utils';
import { api, artists, fmtAgo, plural, serverTime, store, useTick } from '@/lib/api';
import { useSongColor } from '@/lib/song-color';
import { Cover, Eq, Progress } from '@/components/bits';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { BorderBeam } from '@/components/ui/border-beam';
import { Carousel, CarouselContent, CarouselItem } from '@/components/ui/carousel';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { SearchSheet } from './SearchSheet';

const DOWN = ['no_device', 'disconnected', 'not_configured', 'premium_required'];
const err = (e: any) => toast.error(e.message);
const secsTo = (t: number) => Math.max(0, Math.ceil((t - serverTime()) / 1000));
// sin worker: la CSP no deja crear blobs
const burst = () => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = confetti.create(undefined, { resize: true, useWorker: false });
  c({ particleCount: 110, spread: 80, origin: { y: 0.35 } });
};

export function Party({ st, setState, online }: { st: any; setState: (f: any) => void; online: boolean }) {
  const [search, setSearch] = useState(false);
  const searchTrigger = useRef<HTMLButtonElement>(null);
  const openSearch = (button: HTMLButtonElement) => { searchTrigger.current = button; setSearch(true); };
  const [rename, setRename] = useState(false);
  const [help, setHelp] = useState(() => !store.get('fiesta.help.seen'));
  const np = st.nowPlaying;
  useSongColor(np?.image);
  const status = st.player.status;
  const banner = !online ? 'Reconectando…' : status === 'rate_limited' ? 'Spotify va saturado, un momento…' : DOWN.includes(status) ? 'La música está parada, avisando al anfitrión…' : '';
  const closeHelp = (o: boolean) => { setHelp(o); if (!o) store.set('fiesta.help.seen', '1'); };

  return (
    <div className="mx-auto max-w-[34rem] pb-32 lg:grid lg:max-w-6xl lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:gap-10 lg:px-8 lg:pt-6 lg:pb-12">
      <div className="contents lg:sticky lg:top-6 lg:block lg:self-start">
        <div className="slab rounded-b-[2rem] px-5 pt-[max(.75rem,env(safe-area-inset-top))] pb-6 lg:rounded-[2rem]">
          <header className="flex items-center gap-2">
            <p className="min-w-0 flex-1 truncate font-semibold"><span className="poster mr-2 text-2xl">fiesta.</span>{st.party.name}</p>
            <button type="button" onClick={() => setRename(true)} className="flex h-11 max-w-36 cursor-pointer items-center gap-1.5 rounded-full px-3 font-semibold hover:bg-song-ink/10"><UserRound className="size-5 shrink-0" aria-hidden="true" /><span className="sr-only">Cambiar mi nombre: </span><span className="truncate">{st.me.name}</span></button>
            <button type="button" onClick={() => setHelp(true)} aria-label="Cómo funciona" className="grid size-11 cursor-pointer place-items-center rounded-full hover:bg-song-ink/10"><CircleHelp className="size-6" aria-hidden="true" /></button>
          </header>
          <Now st={st} setState={setState} />
        </div>
        <p role="status" className="mx-5 mt-4 flex items-center gap-2 rounded-lg bg-warn/15 px-4 py-3 font-semibold text-warn empty:hidden">{banner && <><TriangleAlert className="size-5 shrink-0" aria-hidden="true" />{banner}</>}</p>
      </div>

      <main className="px-5">
        <div className="hidden lg:block"><AddSong st={st} onOpen={openSearch} /></div>
        <Queue st={st} setState={setState} />
        <Played st={st} />
      </main>

      <Dock st={st} onOpen={openSearch} />
      <SearchSheet st={st} open={search} onOpenChange={setSearch} onCloseFocus={() => searchTrigger.current?.focus()} />
      <Rename open={rename} onOpenChange={setRename} name={st.me.name} />
      <Help open={help} onOpenChange={closeHelp} st={st} />
    </div>
  );
}

function Now({ st, setState }: any) {
  const np = st.nowPlaying; const s = st.settings;
  const own = np?.fromQueue?.addedBy.id === st.me.id;
  const mine = st.queue.findIndex((q: any) => q.mine && !q.fed);
  const [busy, setBusy] = useState(false);
  const likeBusy = useRef(false);
  const celebrated = useRef<string | null>(null);
  useTick(1000);
  useEffect(() => {
    if (own && np && celebrated.current !== np.trackId) { celebrated.current = np.trackId; burst(); }
  }, [own, np?.trackId]);

  const cd = secsTo(st.me.controlCooldownUntil);
  const down = st.player.status !== 'ok' && st.player.status !== 'rate_limited';
  const showPause = !st.player.isIphone && s.pauseMode !== 'admin';
  const showSkip = s.skipMode !== 'admin';
  const off = busy || !np || down;
  const note = cd > 0 && (s.pauseMode === 'direct' || s.skipMode === 'direct');

  const run = async (fn: () => Promise<unknown>) => { if (busy) return; setBusy(true); try { await fn(); } catch (e) { err(e); } finally { setBusy(false); } };
  const pause = () => run(() => api(np.isPlaying ? 'control/pause' : 'control/resume', 'POST'));
  const skip = () => run(async () => {
    if (s.skipMode === 'vote' && st.me.skipVoted) { await api('control/skip', 'DELETE'); toast('Has retirado tu voto'); return; }
    const r = await api('control/skip', 'POST');
    if (s.skipMode === 'vote' && !r.skipped) toast.success(`Voto registrado (${r.votes}/${r.needed})`);
  });
  const patch = (id: string, f: (n: any) => any) => setState((p: any) => (p?.nowPlaying?.trackId === id ? { ...p, nowPlaying: { ...p.nowPlaying, ...f(p.nowPlaying) } } : p));
  const like = async () => {
    if (likeBusy.current) return;
    likeBusy.current = true;
    const on = !np.liked; const id = np.trackId;
    patch(id, (n) => ({ liked: on, likes: (n.likes || 0) + (on ? 1 : -1) }));
    try { const r = await api('nowplaying/like', on ? 'POST' : 'DELETE'); patch(id, () => r); }
    catch (e) { err(e); patch(id, (n) => ({ liked: !on, likes: n.likes + (on ? -1 : 1) })); }
    finally { likeBusy.current = false; }
  };

  return (
    <section aria-label="Ahora suena" className="mt-4 lg:grid lg:grid-cols-[46%_minmax(0,1fr)] lg:gap-x-4">
      <div className="flex items-center gap-3 lg:contents">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div key={np?.trackId || 'none'} initial={{ opacity: 0, rotate: -8, scale: 0.85 }} animate={{ opacity: 1, rotate: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }} transition={{ type: 'spring', stiffness: 200, damping: 20 }} className="relative shrink-0 rounded-lg max-lg:w-[34%] lg:col-start-1 lg:row-start-1">
            <Cover src={np?.image} className="w-full rounded-lg" />
            {own && <BorderBeam size={90} duration={4} borderWidth={4} colorFrom="#fff" colorTo="#fff" />}
          </motion.div>
        </AnimatePresence>
        <div className="min-w-0 flex-1 lg:col-span-2 lg:row-start-2">
          <p className="flex items-center gap-2 font-semibold lg:mt-5"><Eq playing={!!np?.isPlaying} />{own ? '¡Suena tu canción!' : np && !np.isPlaying ? 'En pausa' : 'Ahora suena'}</p>
          <h1 className="poster mt-1 text-[clamp(1.75rem,8.5vw,2.4rem)] break-words max-lg:line-clamp-2 lg:text-[clamp(2.6rem,13vw,4.25rem)]">{np ? np.name : 'Nada suena todavía'}</h1>
          <p className="mt-1 leading-snug font-semibold lg:mt-2 lg:text-lg lg:leading-snug">{np ? artists(np.artists) : 'Añade una canción a la cola'}</p>
          {np && <p className="leading-snug">{own ? 'La has pedido tú' : np.fromQueue ? `Pedida por ${np.fromQueue.addedBy.name}` : 'Relleno: playlist del anfitrión'}</p>}
          {!own && mine >= 0 && <p className="font-semibold lg:hidden">Tu canción: {mine === 0 ? 'la siguiente' : `n.º ${mine + 1}`}</p>}
        </div>
      </div>
      {np && <div className="mt-4 lg:col-span-2"><Progress np={np} scale={st.timeScale} /></div>}
      <div className="mt-3 flex items-center gap-2 empty:hidden lg:contents">
        {np && (
          <motion.button type="button" whileTap={{ scale: 0.9 }} onClick={like} disabled={own} aria-pressed={own ? undefined : !!np.liked}
            className={cn('flex min-h-11 cursor-pointer items-center justify-center gap-1 rounded-full border-2 border-song-ink px-3 disabled:cursor-default lg:col-start-2 lg:row-start-1 lg:gap-2 lg:rounded-lg lg:px-0', np.liked || own ? 'bg-song-ink text-song-text' : 'hover:bg-song-ink/10')}>
            <span className="sr-only">{own ? 'Likes a tu canción: ' : np.liked ? 'Quitar me gusta, likes: ' : 'Me gusta esta canción, likes: '}</span>
            <Heart className={cn('size-5 lg:size-9', (np.liked || own) && 'fill-current')} aria-hidden="true" />
            <motion.span key={np.likes} initial={{ scale: 1.5 }} animate={{ scale: 1 }} className="poster text-xl tabular-nums lg:text-5xl">{np.likes || 0}</motion.span>
          </motion.button>
        )}
        {(showPause || showSkip) && <div className="contents lg:col-span-2 lg:mt-4 lg:flex lg:gap-3">
          {showPause && <Button variant="inkline" size="lg" className="min-w-0 flex-1 max-lg:gap-1 max-lg:px-1 max-lg:text-base lg:px-3" onClick={pause} disabled={off || (s.pauseMode === 'direct' && cd > 0)}>{np?.isPlaying ? <Pause className="fill-current" aria-hidden="true" /> : <Play className="fill-current" aria-hidden="true" />}{np?.isPlaying ? 'Pausa' : 'Seguir'}</Button>}
          {showSkip && (
            <Button variant="ink" size="lg" className="min-w-0 flex-1 max-lg:gap-1 max-lg:px-1 max-lg:text-base lg:px-3 tabular-nums" onClick={skip} disabled={off || (s.skipMode === 'direct' && cd > 0)} aria-pressed={s.skipMode === 'vote' ? !!st.me.skipVoted : undefined}>
              <SkipForward className="fill-current" aria-hidden="true" />
              {s.skipMode === 'vote' ? `${st.me.skipVoted ? 'Votado' : 'Saltar'} ${np ? np.skipVotes : 0}/${np ? np.skipNeeded : 0}` : 'Saltar'}
            </Button>
          )}
        </div>}
      </div>
      {note && <p className="mt-2 font-semibold tabular-nums lg:col-span-2">Espera {cd} s para volver a usar los controles</p>}
    </section>
  );
}

function Queue({ st, setState }: any) {
  const [removeId, setRemoveId] = useState<string | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const selected = removeId && st.queue.find((q: any) => q.qid === removeId && q.mine && !q.fed);
  useEffect(() => { if (removeId && !selected) setRemoveId(null); }, [removeId, selected]);
  // el título conserva el nombre mientras el diálogo se cierra
  const shown = useRef<any>(null);
  if (selected) shown.current = selected;
  const vote = async (q: any) => {
    const on = !q.voted;
    const apply = (v: boolean) => setState((p: any) => p && { ...p, queue: p.queue.map((x: any) => (x.qid === q.qid && x.voted !== v ? { ...x, voted: v, votes: x.votes + (v ? 1 : -1) } : x)) });
    apply(on);
    try { await api(`queue/${encodeURIComponent(q.qid)}/vote`, on ? 'POST' : 'DELETE'); } catch (e) { apply(!on); err(e); }
  };
  const del = (q: any) => api(`queue/${encodeURIComponent(q.qid)}`, 'DELETE').catch(err);

  return (
    <section aria-labelledby="qh" className="mt-8">
      <h2 id="qh" className="poster text-4xl">Lo que viene</h2>
      {!st.queue.length && <p className="mt-3 text-lg text-soft">La cola está vacía. ¡Pon algo!</p>}
      <ol className="mt-3">
        <AnimatePresence initial={false}>
          {st.queue.map((q: any, i: number) => (
            <motion.li key={q.qid} layout="position" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: -40 }} transition={{ type: 'spring', stiffness: 320, damping: 32 }} className="flex items-center gap-3 border-b py-3 last:border-0">
              <span className={cn('poster w-8 shrink-0 text-center text-4xl tabular-nums', q.mine ? 'text-song' : 'text-soft')} aria-hidden="true">{i + 1}</span>
              <Cover src={q.thumb || q.image} className="w-13 rounded-sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-lg leading-tight font-bold">{q.pinned && <Pin aria-hidden="true" className="mr-1 inline size-4 text-song" />}{q.explicit && <abbr title="Explícita" className="mr-1.5 rounded-sm bg-raised-2 px-1.5 text-sm no-underline">E</abbr>}{q.name}</p>
                <p className="truncate leading-tight text-soft">{artists(q.artists)}</p>
                <p className={cn('truncate text-[15px] leading-tight', q.mine && !q.fed ? 'font-bold text-song-text' : 'text-soft')}>
                  {q.fed ? `Ya va a sonar · de ${q.addedBy.name}` : q.pinned ? (q.mine ? 'Tu canción · fijada por el anfitrión' : `Fijada por el anfitrión · de ${q.addedBy.name}`) : q.mine ? (i === 0 ? 'Tu canción · la siguiente' : `Tu canción · n.º ${i + 1}`) : `de ${q.addedBy.name}`}
                </p>
              </div>
              {q.mine && !q.fed && <Button variant="ghost" size="icon" onClick={(e) => { trigger.current = e.currentTarget; setRemoveId(q.qid); }} aria-label={`Quitar ${q.name}`}><Trash2 aria-hidden="true" /></Button>}
              {q.fed ? <Lock className="mx-3 size-5 text-soft" role="img" aria-label="Ya va a sonar: no se puede votar ni quitar" />
                : q.mine ? <span className="flex w-12 items-center justify-center gap-1 font-bold tabular-nums text-soft"><ArrowUp className="size-5" aria-hidden="true" />{q.votes}<span className="sr-only"> votos a tu canción</span></span>
                : (
                  <motion.button type="button" whileTap={{ scale: 0.88 }} onClick={() => vote(q)} aria-pressed={q.voted}
                    className={cn('flex h-12 min-w-16 cursor-pointer items-center justify-center gap-1 rounded-full border-2 px-3 text-lg font-bold tabular-nums', q.voted ? 'border-song bg-song text-song-ink' : 'border-line hover:bg-raised')}>
                    <span className="sr-only">{q.voted ? 'Quitar mi voto' : 'Votar para que suene antes'}: {q.name}, votos: </span><ArrowUp className="size-5" strokeWidth={2.75} aria-hidden="true" />{q.votes}
                  </motion.button>
                )}
            </motion.li>
          ))}
        </AnimatePresence>
      </ol>
      <AlertDialog open={!!selected} onOpenChange={(o) => { if (!o) setRemoveId(null); }}>
        <AlertDialogContent className="rounded-xl bg-card" onCloseAutoFocus={(e) => { e.preventDefault(); trigger.current?.focus(); }}>
          <AlertDialogHeader><AlertDialogTitle className="poster text-3xl">¿Quitar «{shown.current?.name}»?</AlertDialogTitle><AlertDialogDescription className="text-base">Si la vuelves a pedir, irá al final de la cola.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel variant="secondary">Cancelar</AlertDialogCancel><AlertDialogAction variant="destructive" onClick={() => { if (selected) del(selected); }}>Quitar</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

/** Lo que ya sonó: carrusel deslizable (Embla). */
function Played({ st }: any) {
  const items = st.history.slice(0, 20);
  if (!items.length) return null;
  return (
    <section aria-labelledby="ph" className="mt-10">
      <h2 id="ph" className="poster text-4xl">Ya ha sonado</h2>
      <Carousel opts={{ align: 'start', dragFree: true }} className="-mx-5 mt-4" aria-label="Canciones que ya han sonado" tabIndex={0}>
        <CarouselContent className="ml-2 pr-5">
          {items.map((h: any) => (
            <CarouselItem key={`${h.playedAt}-${h.trackId}`} className="basis-36 pl-3">
              <Cover src={h.image} className="w-full" />
              <p className="mt-2 truncate leading-tight font-bold">{h.name}</p>
              <p className="truncate text-[15px] text-soft">{h.addedBy ? `de ${h.addedBy}` : artists(h.artists)}</p>
              <p className="text-[15px] text-soft">{fmtAgo(h.playedAt)}</p>
            </CarouselItem>
          ))}
        </CarouselContent>
      </Carousel>
    </section>
  );
}

function AddSong({ st, onOpen }: { st: any; onOpen: (button: HTMLButtonElement) => void }) {
  const n = st.me.quota; const open = st.settings.allowAdd;
  const text = !open ? 'La cola está cerrada por ahora' : n <= 0 ? 'Has llegado a tu límite: espera a que suene alguna tuya' : `Te ${n === 1 ? 'queda' : 'quedan'} ${plural(n, 'canción', 'canciones')}`;
  return (
    <>
      <Button variant="song" size="lg" className="w-full text-xl" onClick={(e) => onOpen(e.currentTarget)}><Plus className="size-6" strokeWidth={2.75} aria-hidden="true" />Pon una canción</Button>
      <p className="mt-1.5 text-center text-[15px] text-soft">{text}</p>
    </>
  );
}

/** La acción principal, siempre bajo el pulgar. */
function Dock({ st, onOpen }: any) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-background lg:hidden">
      <div className="mx-auto max-w-[34rem] px-5 pt-3 pb-[max(.75rem,env(safe-area-inset-bottom))]">
        <AddSong st={st} onOpen={onOpen} />
      </div>
    </div>
  );
}

function Rename({ open, onOpenChange, name }: any) {
  const [v, setV] = useState(name); const [error, setError] = useState('');
  useEffect(() => { if (open) { setV(name); setError(''); } }, [open]);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!v.trim()) return;
    try { const r = await api('join', 'POST', { pin: '', name: v.trim() }); store.set('fiesta.name', r.guest.name); toast.success('Nombre cambiado'); onOpenChange(false); }
    catch (x: any) { setError(x.message); }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader className="text-left"><DialogTitle className="poster text-3xl">Cambiar mi nombre</DialogTitle><DialogDescription className="sr-only">Escribe cómo quieres que te vean los demás</DialogDescription></DialogHeader>
        <form onSubmit={save} className="flex flex-col gap-4">
          <Input value={v} onChange={(e) => setV(e.target.value)} maxLength={24} aria-label="Nuevo nombre" autoComplete="off" className="h-14 rounded-lg px-4 text-lg md:text-lg" />
          <p role="alert" className="font-semibold text-danger empty:hidden">{error}</p>
          <Button type="submit" variant="song" size="lg">Guardar</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Help({ open, onOpenChange, st }: any) {
  const s = st.settings; const n = st.skipNeeded;
  const rows: [any, string, string][] = [[Music2, 'Pon tus canciones', `Hasta ${s.maxQueuedPerGuest} a la vez en la cola`]];
  rows.push(s.ordering === 'fifo' ? [ListOrdered, 'La cola va por orden', 'Suenan en el orden en que se piden'] : [ArrowUp, 'Vota con la flecha', 'Las más votadas suenan antes']);
  if (s.ordering === 'votes') rows.push([Pin, 'Chincheta', 'El anfitrión la ha puesto la siguiente']);
  if (s.skipMode === 'vote') rows.push([SkipForward, 'Salta entre todos', n ? `Con ${plural(n, 'voto', 'votos')} se pasa a la siguiente` : 'Con los votos de la gente se pasa a la siguiente']);
  else if (s.skipMode === 'direct') rows.push([SkipForward, 'Salta cuando quieras', 'Cualquiera puede pasar a la siguiente']);
  if (s.pauseMode === 'direct' && !st.player.isIphone) rows.push([Pause, 'Pausa si hace falta', 'Cualquiera puede pausar la música']);
  rows.push([Heart, 'Dale like a lo que suena', 'Cuenta para la canción de la noche']);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader className="text-left"><DialogTitle className="poster text-4xl">Cómo funciona</DialogTitle><DialogDescription className="sr-only">Las reglas de esta fiesta</DialogDescription></DialogHeader>
        <ul className="flex flex-col gap-4">
          {rows.map(([Icon, t, d]) => <li key={t} className="flex items-center gap-4"><span className="slab grid size-12 shrink-0 place-items-center rounded-full"><Icon className="size-6" aria-hidden="true" /></span><span><b className="block text-lg leading-tight">{t}</b><span className="text-soft">{d}</span></span></li>)}
        </ul>
        <Button variant="song" size="lg" className="mt-2" onClick={() => onOpenChange(false)}>Entendido</Button>
      </DialogContent>
    </Dialog>
  );
}
