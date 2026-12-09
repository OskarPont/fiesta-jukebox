import { t as tr } from '@/lib/i18n';
import { useEffect, useRef, useState } from 'react';
import { Command as Cmdk } from 'cmdk';
import { Dialog as D } from 'radix-ui';
import { toast } from 'sonner';
import { Check, LoaderCircle, Lock, Plus, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { api, artists, fmtTime, plural, serverTime, useTick } from '@/lib/api';
import { Cover } from '@/components/bits';
import { Button } from '@/components/ui/button';

type Kind = 'add' | 'done' | 'wait' | 'no';
function stateOf(t: any, st: any, pending: Set<string>): { kind: Kind; note: string } {
  if (pending.has(t.trackId) || st.queue.some((q: any) => q.trackId === t.trackId)) return { kind: 'done', note: tr('guest.alreadyInTheQueue') };
  if (t.blocked === 'explicit') return { kind: 'no', note: tr('guest.explicitBlocked') };
  if (t.blocked === 'long') return { kind: 'no', note: tr('guest.longerThanMin', { maxDurationMin: st.settings.maxDurationMin }) };
  if (t.recentlyPlayed) return { kind: 'no', note: tr('guest.playedRecently') };
  if (!st.settings.allowAdd) return { kind: 'no', note: tr('guest.queueClosed') };
  if (st.me.quota <= 0) return { kind: 'no', note: tr('guest.limitReached') };
  const cd = Math.max(0, Math.ceil((st.me.addCooldownUntil - serverTime()) / 1000));
  return cd > 0 ? { kind: 'wait', note: tr('guest.waitS', { cd }) } : { kind: 'add', note: '' };
}

/** Altura que deja libre el teclado del móvil. */
function useVisibleHeight(on: boolean) {
  const [h, setH] = useState<number | null>(null);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!on || !vv) return;
    const f = () => setH(vv.height);
    f(); vv.addEventListener('resize', f);
    return () => vv.removeEventListener('resize', f);
  }, [on]);
  return h;
}

export function SearchSheet({ st, open, onOpenChange, onCloseFocus }: { st: any; open: boolean; onOpenChange: (o: boolean) => void; onCloseFocus: () => void }) {
  const [q, setQ] = useState('');
  const [res, setRes] = useState<any[] | null>(null);
  const [term, setTerm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [pending, setPending] = useState<Set<string>>(new Set());
  const seq = useRef(0);
  const sending = useRef(false);
  const [desktop] = useState(() => matchMedia('(min-width: 1024px)'));
  const [wide, setWide] = useState(desktop.matches);
  useEffect(() => {
    const resize = () => setWide(desktop.matches);
    resize(); desktop.addEventListener('change', resize);
    return () => desktop.removeEventListener('change', resize);
  }, [desktop]);
  const height = useVisibleHeight(open && !wide);
  useTick(500);

  const search = async (t: string) => {
    const n = ++seq.current;
    setBusy(true); setError('');
    try { const r = await api(`search?q=${encodeURIComponent(t)}`); if (n === seq.current) { setRes(r.results); setTerm(t); } }
    catch (e: any) { if (n === seq.current) { setError(e.message); setRes(null); } }
    finally { if (n === seq.current) setBusy(false); }
  };
  useEffect(() => {
    const t = q.trim();
    if (t.length < 2) { seq.current++; setRes(null); setBusy(false); setError(''); return; }
    const id = setTimeout(() => search(t), 350);
    return () => clearTimeout(id);
  }, [q]);

  // con la búsqueda vacía: artistas de lo que suena y de la cola, para empezar con un toque
  const ideas = [...new Set([st.nowPlaying, ...(st.queue || [])].flatMap((x) => x?.artists || []))].slice(0, 6) as string[];

  const add = async (t: any) => {
    if (sending.current || stateOf(t, st, pending).kind !== 'add') return;
    sending.current = true;
    try {
      const r = await api('queue', 'POST', { uri: t.uri });
      const n = r?.position || 0;
      toast.success(n === 1 ? tr('guest.addedUpNext') : n > 1 ? tr('guest.addedInTheQueue', { n }) : tr('guest.addedToTheQueue'));
      setPending((p) => new Set(p).add(t.trackId));
      setTimeout(() => setPending((p) => { const c = new Set(p); c.delete(t.trackId); return c; }), 4000);
    } catch (e: any) { toast.error(e.message); } finally { sending.current = false; }
  };

  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        {wide && <D.Overlay className="fixed inset-0 z-40 bg-black/60" />}
        <D.Content aria-describedby={undefined} style={wide ? undefined : { height: height ?? '100dvh' }} onCloseAutoFocus={(e) => { e.preventDefault(); onCloseFocus(); }}
          className="fixed inset-x-0 top-0 z-40 mx-auto flex h-dvh max-w-[34rem] flex-col bg-background outline-none data-[state=closed]:animate-out max-lg:data-[state=closed]:slide-out-to-bottom data-[state=open]:animate-in max-lg:data-[state=open]:slide-in-from-bottom data-[state=open]:duration-300 lg:inset-auto lg:top-[8dvh] lg:left-1/2 lg:h-[80dvh]! lg:w-[42rem] lg:max-w-[calc(100vw-4rem)] lg:-translate-x-1/2 lg:overflow-hidden lg:rounded-xl lg:shadow-2xl lg:data-[state=closed]:fade-out-0 lg:data-[state=closed]:zoom-out-95 lg:data-[state=open]:fade-in-0 lg:data-[state=open]:zoom-in-95">
          <D.Title className="sr-only">{tr('guest.addASong')}</D.Title>
          <Cmdk shouldFilter={false} label={tr('guest.searchSongs')} className="flex min-h-0 flex-1 flex-col">
            <div className="slab flex items-center gap-1 rounded-b-xl py-3 pr-3 pl-5 pt-[max(.75rem,env(safe-area-inset-top))]">
              <Cmdk.Input value={q} onValueChange={setQ} autoFocus placeholder={tr('guest.songOrArtist')} enterKeyHint="search" autoCapitalize="off" className="poster h-14 min-w-0 flex-1 bg-transparent text-4xl leading-none outline-none placeholder:text-song-ink/75" />
              <D.Close asChild><button type="button" aria-label={tr('guest.closeSearch')} className="grid size-12 shrink-0 cursor-pointer place-items-center rounded-full hover:bg-song-ink/10"><X className="size-7" aria-hidden="true" /></button></D.Close>
            </div>
            <p role="status" className="flex h-11 items-center gap-2 px-5 text-soft">
              {busy ? <><LoaderCircle className="size-4 animate-spin" aria-hidden="true" />{tr('guest.searching')}</> : error ? '' : res ? (res.length ? plural(res.length, 'results') : tr('guest.noMatches', { term })) : q.trim() ? tr('guest.typeAtLeastTwoLetters') : tr('guest.searchHint')}
            </p>
            {error && <div className="px-5"><p role="alert" className="mb-3 font-semibold text-danger">{error}</p><Button variant="secondary" onClick={() => search(q.trim())}>{tr('guest.tryAgain')}</Button></div>}
            {!q.trim() && !!ideas.length && <div className="px-5 pb-4">
              <h3 className="mb-2 font-semibold">{tr('guest.searchIdeas')}</h3>
              <ul className="flex flex-wrap gap-2">{ideas.map((a) => <li key={a}><Button variant="secondary" aria-label={tr('guest.searchArtist', { name: a })} onClick={() => setQ(a)}>{a}</Button></li>)}</ul>
            </div>}
            <Cmdk.List className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-6" label={tr('guest.results')}>
              {(res || []).map((t) => {
                const s = stateOf(t, st, pending);
                return (
                  <Cmdk.Item key={t.trackId} value={t.trackId} onSelect={() => add(t)} aria-disabled={s.kind !== 'add'}
                    className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2.5 data-[selected=true]:bg-raised">
                    <Cover src={t.thumb || t.image} className="w-14 rounded-sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-lg leading-tight font-bold">{t.explicit && <abbr title={tr('guest.explicit')} className="mr-1.5 rounded-sm bg-raised-2 px-1.5 text-sm no-underline">{tr('guest.explicitBadge')}</abbr>}{t.name}</span>
                      <span className="block truncate text-soft">{artists(t.artists)} · {fmtTime(t.durationMs)}</span>
                      {s.note && <span className="block text-[15px] font-semibold text-song-text tabular-nums">{s.note}</span>}
                    </span>
                    <span aria-hidden="true" className={cn('grid size-12 shrink-0 place-items-center rounded-full', s.kind === 'add' ? 'bg-song text-song-ink' : 'bg-raised-2 text-soft')}>
                      {s.kind === 'add' ? <Plus className="size-6" strokeWidth={2.75} /> : s.kind === 'done' ? <Check className="size-6" /> : s.kind === 'wait' ? <LoaderCircle className="size-5" /> : <Lock className="size-5" />}
                    </span>
                  </Cmdk.Item>
                );
              })}
            </Cmdk.List>
          </Cmdk>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
