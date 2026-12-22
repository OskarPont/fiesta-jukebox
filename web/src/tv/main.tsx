import { initPage, t as tr, useT } from '@/lib/i18n';
import '@/index.css';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { toast, Toaster } from 'sonner';
import { ArrowUp, Heart, Pin, TriangleAlert } from 'lucide-react';
import { cn } from '@/lib/utils';
import { api, API, ApiError, artists, BASE, likesVotes, useLive } from '@/lib/api';
import { useSongColor } from '@/lib/song-color';
import { ArtBy, Cover, Eq, Progress } from '@/components/bits';
import { Button } from '@/components/ui/button';
import { Marquee } from '@/components/ui/marquee';
import { NumberTicker } from '@/components/ui/number-ticker';
import { useRelay } from '@/lib/spotify-relay';

// Toda la escala va en vh: se lee igual en un monitor que en un proyector.
function App() {
  useT();
  const [auth, setAuth] = useState<'?' | 'ok' | 'locked'>('?');
  const [hint, setHint] = useState(true);
  useEffect(() => { api('admin/status').then(() => setAuth('ok')).catch((e) => setAuth(e instanceof ApiError && (e.status === 401 || e.code === 'no_party') ? 'locked' : 'ok')); }, []);
  const { state } = useLive({ path: 'events?view=admin', enabled: auth === 'ok', probe: () => api('admin/status'), onUnauthorized: () => setAuth('locked'), onToast: (t) => toast(t.text) });
  useRelay(state?.admin?.spotify);
  useEffect(() => {
    const full = () => { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {}); setHint(false); };
    let t: any;
    const move = () => { document.body.style.cursor = ''; clearTimeout(t); t = setTimeout(() => { document.body.style.cursor = 'none'; }, 4000); };
    document.addEventListener('click', full); document.addEventListener('mousemove', move);
    const h = setTimeout(() => setHint(false), 12000);
    return () => { document.removeEventListener('click', full); document.removeEventListener('mousemove', move); clearTimeout(h); };
  }, []);

  if (auth === 'locked') return <Poster text={tr('tv.hostOnly')}><Button asChild variant="ink" size="lg"><a href={`${BASE}admin/`}>{tr('tv.goToHostPanel')}</a></Button></Poster>;
  if (!state) return null;
  const sum = state.admin?.showSummary && state.admin.summary;
  return (
    <>
      {state.party.active ? <Stage st={state} sum={sum} /> : sum ? <Final s={sum} /> : <Poster text={tr('tv.waitingForHost')} />}
      {/* arriba en el centro: abajo tapaba la franja del resumen */}
      {hint && <p className={cn('fixed left-1/2 z-50 -translate-x-1/2 rounded-full bg-foreground px-5 py-2.5 font-semibold text-background', stopNote(state) ? 'top-[calc(9*var(--u))]' : 'top-[calc(2*var(--u))]')}>{tr('tv.clickForFullScreen')}</p>}
    </>
  );
}

function Poster({ text, children }: { text: string; children?: ReactNode }) {
  return (
    <main className="slab flex min-h-dvh flex-col justify-between overflow-hidden py-[calc(6*var(--u))]">
      <h1 className="sr-only">fiesta.</h1>
      <Marquee className="p-0 [--duration:40s] [--gap:4vw]" repeat={4} aria-hidden="true"><span className="poster text-[calc(46*var(--u))] leading-[.85]">fiesta.</span></Marquee>
      <div className="px-[6vw]"><p className="poster mb-6 max-w-[22ch] text-[calc(6*var(--u))]">{text}</p>{children}</div>
    </main>
  );
}

const stopNote = (st: any) => {
  const status = st.party?.active && st.player?.status;
  return status === 'rate_limited' ? tr('common.spotifyBusy') : status === 'host_offline' ? tr('common.hostAway') : ['no_device', 'disconnected', 'not_configured', 'premium_required'].includes(status) ? tr('common.musicStopped') : '';
};

function Stage({ st, sum }: { st: any; sum: any }) {
  const np = st.nowPlaying;
  useSongColor(np?.image);
  const note = stopNote(st);
  const name = np ? np.name : tr('tv.waitingForTheFirstSong');
  // títulos largos: menos cuerpo, nunca cortados
  const big = name.length > 34 ? 8 : name.length > 20 ? 11 : 15;
  const fit = sum ? big * 0.68 : big;
  return (
    <main className="grid h-dvh grid-rows-[minmax(0,1fr)_auto] overflow-hidden ">
      <div className="grid min-h-0 grid-cols-[1.65fr_1fr] portrait:grid-cols-1 portrait:grid-rows-[auto_minmax(0,1fr)]">
        <section className="slab flex min-h-0 min-w-0 flex-col justify-between gap-[calc(3*var(--u))] p-[calc(4.5*var(--u))]" aria-label={tr('common.nowPlaying')}>
          <div className="flex items-start justify-between gap-[calc(4*var(--u))]">
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.div key={np?.trackId || 'none'} initial={{ rotate: -10, scale: 0.8, opacity: 0 }} animate={{ rotate: 0, scale: 1, opacity: 1 }} exit={{ opacity: 0, scale: 0.9 }} transition={{ type: 'spring', stiffness: 120, damping: 17 }}>
                <Cover src={np?.image} className={cn('rounded-lg', sum ? 'w-[calc(26*var(--u))]' : 'w-[calc(44*var(--u))]')} />
              </motion.div>
            </AnimatePresence>
            {!!np?.likes && <motion.p key={np.likes} initial={{ scale: 1.3 }} animate={{ scale: 1 }} className="poster flex items-center gap-[calc(1.4*var(--u))] text-[calc(11*var(--u))] tabular-nums"><Heart className="size-[calc(9*var(--u))] fill-current" aria-hidden="true" />{np.likes}<span className="sr-only">{tr('tv.likes')}</span></motion.p>}
          </div>
          <div className="min-w-0">
            <p className="flex items-center gap-[calc(1.4*var(--u))] text-[calc(3*var(--u))] font-semibold"><Eq playing={!!np?.isPlaying} />{np && !np.isPlaying ? tr('common.paused') : tr('common.nowPlaying')}</p>
            <h1 className="poster mt-[calc(.6*var(--u))] break-words" style={{ fontSize: `calc(${fit} * var(--u))` }}>{name}</h1>
            <p className="mt-[calc(1.6*var(--u))] text-[calc(4.2*var(--u))] leading-tight font-semibold">{np ? artists(np.artists) : tr('tv.scanTheCodeAndAddASong')}</p>
            {np && <p className="text-[calc(3.2*var(--u))] leading-tight">{np.fromQueue ? tr('common.requestedBy', { name: np.fromQueue.addedBy.name }) : tr('common.hostPlaylist')}</p>}
            {np && <div className="mt-[calc(2.4*var(--u))] text-[calc(2.8*var(--u))]"><Progress np={np} scale={st.timeScale} thick="h-[calc(1.4*var(--u))]" /></div>}
          </div>
        </section>
        <aside className="flex min-h-0 min-w-0 flex-col gap-[calc(3*var(--u))] p-[calc(4.5*var(--u))]">
          <p className="truncate text-[calc(3.2*var(--u))] font-semibold"><span className="poster mr-[calc(1.5*var(--u))] text-[calc(5.4*var(--u))]">fiesta<span className="text-song">.</span></span>{st.party.name}</p>
          <Next queue={st.queue} />
          <Qr code={st.admin?.code} pin={st.admin?.pin} host={st.admin?.code ? st.publicHost.replace(/\/p\/[^/]+$/, '/unirse') : st.publicHost} />
        </aside>
      </div>
      {sum && <Band s={sum} />}
      {note && <p role="status" className="fixed top-[calc(2*var(--u))] left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-full bg-warn px-[calc(3*var(--u))] py-[calc(1.2*var(--u))] text-[calc(2.6*var(--u))] font-bold text-black"><TriangleAlert className="size-[calc(3*var(--u))]" aria-hidden="true" />{note}</p>}
    </main>
  );
}

/** Solo las canciones que caben enteras; el resto se cuenta. */
function Next({ queue }: { queue: any[] }) {
  const box = useRef<HTMLOListElement>(null);
  const [max, setMax] = useState(6);
  useLayoutEffect(() => {
    const f = () => { const el = box.current; if (el) setMax(Math.max(1, Math.floor(el.clientHeight / (Math.min(innerHeight, innerWidth * 0.9) * 0.102)))); };
    f();
    const ro = new ResizeObserver(f); if (box.current) ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  const shown = queue.slice(0, Math.min(max, 6)); const rest = queue.length - shown.length;
  const full = shown.length === max; // lleno: las filas se reparten el alto que sobra (sin hueco antes del QR)
  return (
    <section className="flex min-h-0 flex-1 flex-col" aria-labelledby="nx">
      <h2 id="nx" className="poster text-[calc(5*var(--u))]">{tr('tv.upNext')}</h2>
      {!queue.length && <p className="mt-[calc(2*var(--u))] text-[calc(3.2*var(--u))] leading-tight text-soft">{tr('tv.queueEmpty')}</p>}
      <ol ref={box} className="mt-[calc(1*var(--u))] flex min-h-0 flex-1 flex-col overflow-hidden">
        <AnimatePresence initial={false} mode="popLayout">
          {shown.map((q, i) => (
            <motion.li key={q.qid} layout initial={{ opacity: 0, x: 60 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -40 }} transition={{ type: 'spring', stiffness: 160, damping: 24 }} className={cn('flex min-h-[calc(10.2*var(--u))] items-center gap-[calc(2*var(--u))] border-b', full ? 'flex-1' : 'h-[calc(10.2*var(--u))]')}>
              <span className="poster w-[calc(5*var(--u))] shrink-0 text-center text-[calc(7*var(--u))] text-song tabular-nums" aria-hidden="true">{i + 1}</span>
              <div className="min-w-0 flex-1"><span className="block truncate text-[calc(3.5*var(--u))] leading-tight font-bold narrow">{q.pinned && <Pin aria-hidden="true" className="mr-[calc(1*var(--u))] inline size-[calc(3*var(--u))] text-song" />}{q.name}</span>
                <ArtBy className="text-[calc(2.6*var(--u))] leading-tight" art={q.fed ? tr('common.comingUpNext') : q.pinned ? tr('tv.pinnedByTheHost') : artists(q.artists)} by={q.addedBy.name} /></div>
              {!q.fed && q.votes > 0 && <span className="flex items-center gap-[calc(.6*var(--u))] text-[calc(3.6*var(--u))] font-bold text-song-text tabular-nums"><ArrowUp className="size-[calc(3.2*var(--u))]" strokeWidth={3} aria-hidden="true" />{q.votes}<span className="sr-only">{tr('common.queueVoteSuffix')}</span></span>}
            </motion.li>
          ))}
        </AnimatePresence>
      </ol>
      {rest > 0 && <p className="pt-[calc(1*var(--u))] text-[calc(2.6*var(--u))] text-soft">{tr('tv.queueOverflow', { n: rest })}</p>}
    </section>
  );
}

function Qr({ code, pin, host }: { code?: string; pin?: string; host: string }) {
  // se desplaza un poco cada tres minutos para no quemar la pantalla
  const [p, setP] = useState({ x: 0, y: 0 });
  useEffect(() => { const t = setInterval(() => setP({ x: (Math.random() * 2 - 1) * 1.5, y: (Math.random() * 2 - 1) * 1.2 }), 180000); return () => clearInterval(t); }, []);
  if (!code && !pin) return null;
  return (
    <section aria-label={tr('tv.howToJoin')} className="flex items-center gap-[calc(3*var(--u))] transition-transform duration-[3s]" style={{ transform: `translate(${p.x}vh, ${p.y}vh)` }}>
      <img src={`${API}admin/qr.svg?${code ? 'code=' + code : 'pin=' + pin}`} alt={tr('tv.qrAlt')} className="size-[calc(24*var(--u))] shrink-0 rounded-md bg-white" />
      <div className="min-w-0">
        <p className="poster text-[calc(3.8*var(--u))]">{tr('tv.scanToAddYourSong')}</p>
        <p className="mt-[calc(.8*var(--u))] text-[calc(2.3*var(--u))] leading-tight break-all text-soft">{host}</p>
        <p className="mt-[calc(.8*var(--u))] flex items-baseline gap-[calc(1.4*var(--u))] text-[calc(2.8*var(--u))] font-semibold">{code ? <b className="poster text-[calc(7*var(--u))] uppercase tracking-wide text-song">{code}</b> : <>{tr('tv.pin')}<b className="poster text-[calc(8.5*var(--u))] text-song tabular-nums">{pin}</b></>}</p>
      </div>
    </section>
  );
}

const stats = (s: any): [number, string][] => [[s.songs, tr('common.songLabel', { n: s.songs })], [s.playLikes, tr('common.likeLabel', { n: s.playLikes })], [s.queueLikes, tr('common.voteLabel', { n: s.queueLikes })], [s.joined || 0, tr('common.guestLabel', { n: s.joined })]];

function Band({ s }: { s: any }) {
  const song = s.songOfNight;
  return (
    <section aria-label={tr('tv.recap')} className="grid grid-cols-[1.1fr_1.5fr_1fr_1.4fr] items-center gap-[calc(4*var(--u))] border-t-[calc(.8*var(--u))] border-song bg-card px-[calc(4.5*var(--u))] py-[calc(2.6*var(--u))] portrait:grid-cols-2 portrait:gap-y-[calc(2*var(--u))]">
      <dl className="grid grid-cols-2 gap-x-[calc(3*var(--u))]">{stats(s).map(([n, t]) => <div key={t} className="flex flex-row-reverse items-baseline justify-end gap-[calc(1*var(--u))]"><dt className="text-[calc(2.2*var(--u))] text-soft">{t}</dt><dd className="poster text-[calc(5*var(--u))] tabular-nums"><NumberTicker value={n} /></dd></div>)}</dl>
      <div className="flex min-w-0 items-center gap-[calc(2*var(--u))]">{song ? <><Cover src={song.image} className="w-[calc(11*var(--u))]" /><div className="min-w-0"><h2 className="text-[calc(2.2*var(--u))] text-soft">{tr('common.songOfTheNight')}</h2><p className="poster truncate py-[calc(.3*var(--u))] text-[calc(3.8*var(--u))]">{song.name}</p><p className="truncate text-[calc(2.2*var(--u))] text-song-text">{song.addedBy ? tr('tv.addedBy', { addedBy: song.addedBy }) : artists(song.artists)} · {likesVotes(song.playLikes, song.queueLikes)}</p></div></> : <p className="text-[calc(2.6*var(--u))] text-soft">{tr('common.noLikesOrVotesYet')}</p>}</div>
      <div className="min-w-0"><h2 className="text-[calc(2.2*var(--u))] text-soft">{tr('common.djOfTheNight')}</h2><p className="poster truncate py-[calc(.3*var(--u))] text-[calc(3.8*var(--u))]">{s.bestDj ? s.bestDj.name : tr('common.nobodyYet')}</p>{s.bestDj && <p className="truncate text-[calc(2.2*var(--u))] text-song-text">{likesVotes(s.bestDj.likes, s.bestDj.votes)}</p>}</div>
      <Top list={s.top.slice(0, 3)} small />
    </section>
  );
}

function Top({ list, small }: { list: any[]; small?: boolean }) {
  return (
    <div className="min-w-0">
      <h2 className={small ? 'text-[calc(2.2*var(--u))] text-soft' : 'text-[calc(3*var(--u))] font-semibold'}>{tr('tv.mostLoved')}</h2>
      <ol className={small ? 'text-[calc(2.4*var(--u))]' : 'mt-[calc(1.5*var(--u))] text-[calc(3.6*var(--u))]'}>
        {list.map((t, i) => <li key={t.trackId} className="flex items-center gap-[calc(1.4*var(--u))] leading-snug"><span className="poster w-[1em] tabular-nums">{i + 1}</span><span className="min-w-0 flex-1 truncate font-bold">{t.name}</span><Heart className="size-[1em] fill-current" aria-label={tr('common.likesLabel')} role="img" /><span className="tabular-nums">{t.playLikes}</span><ArrowUp className="size-[1em]" aria-label={tr('common.voteCountLabel')} role="img" /><span className="tabular-nums">{t.queueLikes}</span></li>)}
        {!list.length && <li>{tr('common.noLikesOrVotesYet')}</li>}
      </ol>
    </div>
  );
}

function Final({ s }: { s: any }) {
  const song = s.songOfNight;
  useSongColor(song?.image);
  return (
    <main className="slab grid min-h-dvh grid-rows-[auto_1fr_auto] gap-[calc(4*var(--u))] p-[calc(6*var(--u))]">
      <header className="flex flex-wrap items-baseline justify-between gap-[calc(3*var(--u))]"><h1 className="poster text-[calc(12*var(--u))]">{tr('tv.recap')}</h1><p className="text-[calc(3.6*var(--u))] font-semibold">{s.name}</p></header>
      <div className="grid grid-cols-[1.4fr_1fr] items-center gap-[calc(6*var(--u))] portrait:grid-cols-1">
        {song && <section className="flex min-w-0 items-center gap-[calc(4*var(--u))]"><Cover src={song.image} className="w-[calc(34*var(--u))] rounded-lg" /><div className="min-w-0"><h2 className="text-[calc(3*var(--u))] font-semibold">{tr('common.songOfTheNight')}</h2><p className="poster mt-[calc(1*var(--u))] text-[calc(9*var(--u))] break-words">{song.name}</p><p className="mt-[calc(1.5*var(--u))] text-[calc(3.2*var(--u))]">{artists(song.artists)}{song.addedBy ? tr('common.addedBy', { addedBy: song.addedBy }) : ''}</p><p className="text-[calc(3.2*var(--u))]">{likesVotes(song.playLikes, song.queueLikes)}</p></div></section>}
        <section className="min-w-0"><h2 className="text-[calc(3*var(--u))] font-semibold">{tr('common.djOfTheNight')}</h2><p className="poster mt-[calc(.6*var(--u))] mb-[calc(4*var(--u))] text-[calc(8*var(--u))] break-words">{s.bestDj ? s.bestDj.name : tr('common.nobodyYet')}</p><Top list={s.top} /></section>
      </div>
      <dl className="grid grid-cols-4 border-t-[calc(.6*var(--u))] border-song-ink pt-[calc(3*var(--u))]">{stats(s).map(([n, t]) => <div key={t} className="flex flex-col-reverse"><dt className="text-[calc(3*var(--u))] font-semibold">{t}</dt><dd className="poster text-[calc(12*var(--u))] tabular-nums"><NumberTicker value={n} /></dd></div>)}</dl>
    </main>
  );
}

function TvToaster() {
  const { t } = useT();
  return <Toaster containerAriaLabel={t('common.notifications')} theme="dark" position="top-left" duration={5200} visibleToasts={3} toastOptions={{ style: { fontSize: '2.4vh', width: 'auto', padding: '1.6vh 2.6vh', background: 'var(--foreground)', color: 'var(--background)', border: 0, fontWeight: 700 } }} />;
}

initPage('tv');
createRoot(document.getElementById('root')!).render(
  <MotionConfig reducedMotion="user"><App /><TvToaster /></MotionConfig>,
);
