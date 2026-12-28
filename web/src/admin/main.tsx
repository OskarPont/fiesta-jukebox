import { LanguageSwitch } from '@/components/LanguageSwitch';
import { initPage, messageText, t as tr, useT, type Message } from '@/lib/i18n';
import '@/index.css';
import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { MotionConfig } from 'motion/react';
import { toast } from 'sonner';
import { Command as CommandIcon, UserRound, LogOut, Monitor, TriangleAlert } from 'lucide-react';
import { cn } from '@/lib/utils';
import { api, ApiError, BASE, useLive } from '@/lib/api';
import { useSongColor } from '@/lib/song-color';
import { Logo, Tip } from '@/components/bits';
import { Tabs, useGlide } from '@/components/glide';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Toaster } from '@/components/ui/sonner';
import { Guests, PartyCard, Player, Queue, QueuePeek, Setup } from './Live';
import { Home, Past } from './Home';
import { useAccount, useRelay } from '@/lib/spotify-relay';
import { Profile } from './Profile';
import { Start } from './Start';
import { Settings } from './Settings';
import { Palette, Shortcuts } from './Palette';
import { openScreen, TvDialog } from './Tv';
import { act, isNewcomer, navigation, type Access, type View } from './util';

// el gráfico pesa: solo se carga al abrir «La noche»
const Night = lazy(() => import('./Night').then((m) => ({ default: m.Night })));

const SPOTIFY_MSG: Record<string, [string, boolean]> = {
  ok: [tr('admin.spotifyConnected'), true], denied: [tr('admin.youCancelledSpotifyAuthorisation'), false], state: [tr('admin.authorisationFailedTryAgain'), false],
  error: [tr('admin.spotifyConnectionFailed'), false], nocreds: [tr('admin.saveYourClientIdAndSecretFirst'), false],
};

async function checkSession() {
  try { return await api('admin/status'); }
  catch (error) {
    if (error instanceof ApiError && ['account_required', 'no_party'].includes(error.code || '')) location.replace(BASE + '../../cuenta/');
    throw error;
  }
}

function App() {
  useT();
  const [auth, setAuth] = useState<'?' | 'in' | 'out'>('?');
  const [msg, setMsg] = useState<Message>('');
  const check = () => checkSession().then(() => setAuth('in')).catch((e) => { if (!(e instanceof ApiError && e.status === 401)) setMsg(e.message); setAuth('out'); });
  useEffect(() => {
    check();
    const m = SPOTIFY_MSG[new URLSearchParams(location.search).get('spotify') || ''];
    if (m) { setTimeout(() => (m[1] ? toast.success(m[0]) : toast.error(m[0])), 100); history.replaceState(null, '', location.pathname); }
  }, []);
  if (auth === '?') return null;
  if (auth === 'out') return <Login msg={msg} onIn={() => { setMsg(''); setAuth('in'); }} />;
  return <Dash onOut={(m) => { setMsg(m); setAuth('out'); }} />;
}

function Login({ msg, onIn }: { msg: Message; onIn: () => void }) {
  const [key, setKey] = useState(''); const [error, setError] = useState(msg); const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true);
    try { await api('admin/login', 'POST', { key }); onIn(); } catch (x: any) { setError(x.message); } finally { setBusy(false); }
  };
  return (
    <main className="grid min-h-dvh lg:grid-cols-2">
      <div className="slab flex items-end p-8 lg:p-14"><h1 className="poster text-[clamp(5rem,18vw,15rem)] leading-[.8]">fiesta.</h1></div>
      <form onSubmit={submit} className="flex w-full max-w-md flex-col justify-center gap-5 p-8 lg:p-14" autoComplete="off">
        <h2 className="poster text-4xl">{tr('admin.hostPanel')}</h2>
        <label><span className="mb-2 block font-semibold">{tr('admin.adminKey')}</span>
          <Input type="password" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="current-password" placeholder={tr('admin.pasteYourKey')} required aria-describedby="loginError" /></label>
        <p id="loginError" role="alert" className="font-semibold text-danger empty:hidden">{messageText(error)}</p>
        <Button type="submit" variant="song" size="lg" disabled={busy}>{tr('admin.signIn')}</Button>
        <LanguageSwitch />
      </form>
    </main>
  );
}

/** Menú del móvil: la marca va detrás del icono. */
function BottomBar({ label, value, items, onPick }: { label: string; value: View; items: ReturnType<typeof navigation>; onPick: (v: View) => void }) {
  const glide = useGlide<HTMLElement>(value);
  return (
    <nav ref={glide} aria-label={label} className="glide moves fixed inset-x-0 bottom-0 z-40 grid auto-cols-fr grid-flow-col border-t bg-background pb-[env(safe-area-inset-bottom)] lg:hidden">
      <span className="spot bg-raised-2" aria-hidden="true" />
      {items.map(([v, l, Icon]) => <button key={v} type="button" onClick={() => onPick(v)} aria-current={v === value ? 'page' : undefined} className={cn('option flex h-17 cursor-pointer flex-col items-center justify-center gap-0.5 text-sm font-semibold narrow', v === value ? 'text-song-text' : 'text-soft')}>
        <span data-spot className="grid h-8 w-14 place-items-center"><Icon className="size-6" aria-hidden="true" /></span>{v === 'settings' ? tr('admin.settings') : l}</button>)}
    </nav>
  );
}

const typing = (t: EventTarget | null) => t instanceof Element && !!t.closest('input, textarea, select, [contenteditable], [role=slider], [role=combobox], [role=menu], [role=radio], [role=radiogroup], [data-grip]');

function Dash({ onOut }: { onOut: (m: Message) => void }) {
  const [selection, setView] = useState<View | 'assistant'>(() => new URLSearchParams(location.search).has('spotifyError') ? 'assistant' : 'home');
  const [pastId, setPastId] = useState<string | null>(null);
  const [palette, setPalette] = useState(false);
  const [keys, setKeys] = useState(false); const [tv, setTv] = useState(false);
  const adds = useRef({ names: new Set<string>(), n: 0, at: 0 });
  const { state: st, online } = useLive({
    enabled: true, path: 'events?view=admin', probe: checkSession, onUnauthorized: () => onOut({ key: 'admin.yourSessionHasExpired' }),
    onToast: (t) => {
      if (t.kind === 'join') return;
      if (t.kind !== 'add') { toast(t.text); return; }
      // varias canciones seguidas: un solo aviso que se actualiza
      const a = adds.current; const now = Date.now();
      if (now - a.at > 3500) { a.names = new Set(); a.n = 0; }
      a.at = now; a.n++; a.names.add((/^(.+?) (?:added|añadió) /.exec(t.text) || [])[1] || '');
      const [first, ...rest] = [...a.names];
      toast(a.n === 1 ? t.text : rest.length ? tr('admin.andOthersAddedSongs', { first, length: rest.length }) : tr('admin.addedSongs', { first, n: a.n }), { id: 'adds' });
    },
  });
  const relay = st?.admin?.spotify.mode === 'relay';
  const view = selection === 'assistant' ? (relay ? 'profile' : 'home') : selection;
  useRelay(st?.admin?.spotify);
  const account = useAccount(relay);
  useSongColor(st?.nowPlaying?.image);

  const on = st?.party.active;
  // Spotify cuenta como vinculado si suena (también desde otro dispositivo del anfitrión) o si este navegador tiene la cuenta
  const spot = st?.admin?.spotify;
  const linked = !!(spot && (relay ? spot.connected || account : spot.configured && spot.connected));
  const access: Access = { active: !!on, linked, hasPast: !!st?.admin?.parties?.length };
  const newcomer = isNewcomer(access);
  const previous = useRef<boolean | undefined>(undefined);
  useEffect(() => {
    if (on === undefined || previous.current === on) return;
    if (on) setView((v) => v === 'profile' || (relay && v === 'assistant') ? v : 'live');
    else if (previous.current) { setPastId(st.admin.summary?.partyId ?? null); setView((v) => v === 'profile' ? v : 'past'); }
    previous.current = on;
  }, [on]);

  const toggle = () => act(st.nowPlaying?.isPlaying ? 'control/pause' : 'control/resume');
  const skip = () => act('control/skip');
  const go = (v: View) => {
    if (v === 'past') setPastId(null);
    setView(v);
    const id = v === 'queue' ? 'sec-queue' : v === 'guests' ? 'sec-guests' : 'main';
    // una sección nueva empieza arriba, con el menú a la vista; Cola y Gente llevan a su panel
    if (id === 'main') scrollTo(0, 0);
    setTimeout(() => document.getElementById(id)?.focus({ preventScroll: id === 'main' }), 30);
  };
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (!newcomer) setPalette((o) => !o); return; }
      if (!st?.admin || e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.defaultPrevented || typing(e.target)) return;
      if (document.querySelector('[role=dialog], [role=alertdialog]')) return;
      const btn = e.target instanceof Element && e.target.closest('button, a');
      const k = e.key.toLowerCase();
      if (k === '?') { e.preventDefault(); setKeys(true); return; }
      if (!on) return;
      if (k === ' ' && !btn) { e.preventDefault(); toggle(); }
      else if (k === 'n' || k === 'arrowright') { e.preventDefault(); skip(); }
      else if (k === 'p') { e.preventDefault(); setView('live'); setTimeout(() => document.getElementById('sec-party')?.focus(), 30); }
      else if (k === 'c') { e.preventDefault(); go('queue'); }
      else if (k === 'i') { e.preventDefault(); go('guests'); }
    };
    document.addEventListener('keydown', f);
    return () => document.removeEventListener('keydown', f);
  });

  if (!st?.admin) return <main className="grid min-h-dvh place-items-center text-soft" aria-busy="true">{tr('admin.loading')}</main>;
  const sp = st.admin.spotify; const ready = sp.configured && sp.connected; const ps = st.player.status;
  // con la cuenta en este navegador, el canal con el servidor tarda un momento en abrirse: no es que falte conectar
  const attaching = relay && !!account && !sp.connected;
  const connecting = <p role="status" className="py-10 text-xl text-soft">{tr('admin.connectingSpotify')}</p>;
  const alerts = [...st.admin.alerts];
  if (!online) alerts.unshift({ level: 'warn', text: tr('common.reconnecting') });
  // con un altavoz elegido, Spotify lo despierta al empezar la fiesta: antes no hay nada que avisar
  if (sp.connected && ps === 'no_device' && (on || !(st.admin.chosenDeviceId && st.player.deviceName))) alerts.push({ level: 'warn', text: st.player.isIphone ? tr('admin.iphoneAsleep') : tr('admin.missingDevice') });
  if (sp.connected && ps === 'rate_limited') alerts.push({ level: 'warn', text: tr('admin.spotifyBusy') });

  const logout = async () => { try { await api('admin/logout', 'POST'); if(st.admin.accounts){ location.replace(BASE+'../../cuenta/'); return; } } catch { toast.error(tr('account.retry')); return; } onOut(''); };
  const nav = navigation(access);
  // en escritorio, «Cola» y «Gente» viven dentro de «En directo»
  const inLive = view === 'live' || view === 'queue' || view === 'guests';
  const section = inLive ? 'live' : view;

  return (
    <div className={nav.length ? 'pb-24 lg:pb-8' : 'pb-8'}>
      <header className="mx-auto flex max-w-[96rem] items-center gap-3 px-4 py-3 lg:px-8 lg:py-5">
        <h1 className="flex min-w-0 items-baseline gap-3">{relay ? <a href={BASE + '../../inicio/'} aria-label={tr('account.back')} {...(on && { target: '_blank', rel: 'noopener' })}><Logo className="text-4xl" /></a> : <Logo className="text-4xl" />}{!newcomer && <span className="truncate font-semibold text-soft">{on ? st.party.name : tr('admin.noActiveParty')}</span>}</h1>
        {nav.length > 0 && <div className="ml-6 hidden lg:block"><Tabs label={tr('admin.sections')} value={section} items={nav.map(([v, label]) => [v, label] as const)} onPick={go} /></div>}
        <div className="ml-auto flex shrink-0 gap-1">
          {!newcomer && <Button variant="secondary" className="hidden lg:inline-flex" onClick={() => setPalette(true)} aria-keyshortcuts="Control+K"><CommandIcon aria-hidden="true" />{tr('admin.findAnAction')}<kbd className="rounded-sm bg-raised-2 px-1.5 text-sm">{tr('admin.ctrlK')}</kbd></Button>}
          <Button variant={view === 'profile' ? 'default' : 'ghost'} aria-label={tr('admin.profile')} aria-current={view === 'profile' ? 'page' : undefined} onClick={() => go('profile')}><UserRound aria-hidden="true" /><span className="hidden lg:inline">{tr('admin.profile')}</span></Button>
          {/* la pantalla de TV solo tiene sentido con una fiesta en marcha */}
          {on && (st.admin.accounts
            ? <Tip label={tr('admin.showOnATv')}><Button variant="ghost" size="icon" onClick={() => setTv(true)} aria-label={tr('admin.showOnATv')}><Monitor aria-hidden="true" /></Button></Tip>
            : <Tip label={tr('admin.openScreen')}><Button asChild variant="ghost" size="icon"><a href={`${BASE}pantalla/`} target="_blank" rel="noopener" aria-label={tr('admin.openScreen')}><Monitor aria-hidden="true" /></a></Button></Tip>)}
          <Tip label={tr('admin.signOut')}><Button variant="ghost" size="icon" onClick={logout} aria-label={tr('admin.signOut')}><LogOut aria-hidden="true" /></Button></Tip>
        </div>
      </header>

      <div role="status" className="mx-auto flex max-w-[96rem] flex-col gap-2 px-4 empty:hidden lg:px-8">
        {alerts.map((a: any) => <p key={a.text} className={cn('mb-2 flex items-center gap-3 rounded-lg px-4 py-3 font-semibold', a.level === 'error' ? 'bg-danger/15 text-danger' : 'bg-warn/15 text-warn')}><TriangleAlert className="size-5 shrink-0" aria-hidden="true" />{a.text}</p>)}
      </div>

      <main id="main" tabIndex={-1} className="mx-auto max-w-[96rem] px-4 outline-none lg:px-8">
        {view === 'home' && !on && (attaching ? connecting : <Home st={st} onNew={() => go('new')} onPast={(id) => { setPastId(id); setView('past'); }} onProfile={() => go('profile')} />)}
        {view === 'new' && !on && ready && <Start st={st} onPast={() => go('past')} onProfile={() => go('profile')} />}
        {!ready && ((on && inLive) || view === 'new') && (attaching ? connecting : <Setup st={st} onSettings={() => go('profile')} />)}
        {view === 'profile' && <Profile st={st} onLogout={logout} />}
        {on && ready && inLive && <div className="mb-3 lg:hidden"><Tabs label={tr('admin.live')} value={view} variant="secondary" className="flex-wrap gap-2" onPick={go}
          items={[['live', tr('admin.player')], ['queue', tr('admin.queue')], ['guests', tr('admin.guests')]]} /></div>}
        {inLive && ready && on && (
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[minmax(20rem,25rem)_minmax(0,1fr)] xl:grid-cols-[25rem_minmax(0,1fr)_22rem]">
            <div className={cn('flex-col gap-5', view === 'live' ? 'flex' : 'hidden lg:flex')}>
              <Player st={st} onToggle={toggle} onSkip={skip} />
              <div className="lg:hidden"><QueuePeek st={st} onAll={() => go('queue')} /></div>
              <PartyCard st={st} />
            </div>
            <div className={view === 'queue' ? '' : 'hidden lg:block'}><Queue st={st} /></div>
            <div className={cn('lg:col-start-2 xl:col-start-3', view === 'guests' ? '' : 'hidden lg:block')}><Guests st={st} /></div>
          </div>
        )}
        {view === 'past' && !on && !pastId && <Past parties={st.admin.parties} onOpen={setPastId} />}
        {((on && view === 'night') || (!on && view === 'past' && pastId)) && <Suspense fallback={<p className="text-soft" aria-busy="true">{tr('admin.loading')}</p>}><Night key={on ? 'current' : pastId} st={st} partyId={on ? undefined : pastId} onBack={on ? undefined : () => go('past')} onStart={() => go('new')} /></Suspense>}
        {on && view === 'settings' && <Settings st={st} />}
      </main>

      {nav.length > 0 && <BottomBar label={tr('admin.sections')} value={section} items={nav} onPick={(v) => { go(v); scrollTo(0, 0); }} />}

      <Palette st={st} access={access} open={palette} onOpenChange={setPalette} onView={go} onToggle={toggle} onSkip={skip} onKeys={() => setKeys(true)} onTv={st.admin.accounts ? () => setTv(true) : openScreen} onLogout={logout} />
      <Shortcuts active={on} open={keys} onOpenChange={setKeys} />
      {st.admin.accounts && <TvDialog st={st} open={tv && on} onOpenChange={setTv} />}
    </div>
  );
}

initPage('admin');
createRoot(document.getElementById('root')!).render(
  <MotionConfig reducedMotion="user"><App /><Toaster position="bottom-center" duration={3000} visibleToasts={3} offset={24} mobileOffset={84} /></MotionConfig>,
);
