import { getLocale, t } from '@/lib/i18n';
import { useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, XAxis, YAxis } from 'recharts';
import { ArrowUp, Heart, Monitor, Music2 } from 'lucide-react';
import { api, artists, fmtAgo, likesVotes, plural } from '@/lib/api';
import { ArtBy, Cover } from '@/components/bits';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { NumberTicker } from '@/components/ui/number-ticker';
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Panel } from './Live';
import { Seg } from './Settings';
import { act, day, fail } from './util';

const trig = 'h-12! w-full rounded-lg border-border bg-card px-4 text-base dark:bg-card';

const focusTitle = (node: HTMLHeadingElement | null) => { node?.focus(); };

export function Night({ st, partyId, onStart, onBack }: { st: any; partyId?: string; onStart: () => void; onBack?: () => void }) {
  const a = st.admin;
  const opts: [string, string][] = [];
  if (st.party.active) opts.push(['current', t('admin.currentParty', { name: st.party.name })]);
  for (const p of a.parties) if (!(st.party.active && a.summary?.partyId === p.id)) opts.push([p.id, `${p.name} · ${day(p.startedAt)} · ${plural(p.songs, 'songs')}`]);
  const [pick, setPick] = useState('');
  const sel = partyId ?? (opts.some((o) => o[0] === pick) ? pick : opts[0]?.[0] || '');
  const [remote, setRemote] = useState<any>(null);
  const live = sel === 'current';
  useEffect(() => {
    if (!sel || live) return;
    let on = true;
    api(`admin/history/${encodeURIComponent(sel)}`).then((r) => on && setRemote(r)).catch(fail);
    return () => { on = false; };
  }, [sel, live]);

  const ok = live || remote?.party.id === sel;
  const hist: any[] = !ok ? [] : live ? a.history : remote.history;
  const sm = !ok ? null : live ? a.summary : remote.summary;
  const pname = live ? st.party.name : remote?.party?.name;

  const start = !st.party.active && <Button variant="secondary" onClick={onStart}>{t('admin.startAnotherParty')}</Button>;
  if (!opts.length) return <Panel title={t('admin.theNight')}><p className="text-lg text-soft">{t('admin.nightEmpty')}</p>{start}</Panel>;
  return (
    <div className="flex flex-col gap-5">
      {onBack && <Button variant="link" className="self-start" onClick={onBack}>{t('admin.backToPastParties')}</Button>}
      <div className="flex flex-wrap items-center gap-3">
        <h2 ref={focusTitle} tabIndex={-1} className="poster text-5xl">{t('admin.theNight')}</h2>
        {partyId && <span className="font-semibold break-words">{opts.find(([id]) => id === sel)?.[1]}</span>}{start}
        {st.party.active && opts.length > 1 && <div className="min-w-64 flex-1 sm:max-w-md"><Select value={sel} onValueChange={setPick}><SelectTrigger aria-label={t('admin.party')} className={trig}><SelectValue /></SelectTrigger><SelectContent>{opts.map(([v, t]) => <SelectItem key={v} value={v} className="min-h-11 text-base">{t}</SelectItem>)}</SelectContent></Select></div>}
        {(live || sel === a.summary?.partyId) && <Button className="sm:ml-auto" variant={a.showSummary ? 'song' : 'secondary'} disabled={!a.summary} aria-pressed={!!a.showSummary} onClick={() => act('summary/show', 'POST', { on: !a.showSummary })}><Monitor aria-hidden="true" />{a.showSummary ? t('admin.hideFromTv') : t('admin.showOnTv')}</Button>}
      </div>
      {!sm?.songs ? <Panel title={t('admin.recap')}><p className="text-lg text-soft">{t('admin.recapEmpty')}</p></Panel> : <Summary sm={sm} />}
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-2">
        <div className="flex flex-col gap-5">
          <Chart hist={hist} />
          <Panel title={t('admin.recentlyPlayed')} sub={plural(hist.length, 'songs')}>
            <ol className="max-h-[32rem] overflow-y-auto pr-2" tabIndex={0} aria-label={t('admin.songsPlayed')}>
              {hist.map((h) => (
                <li key={`${h.playedAt}-${h.trackId}`} className="flex items-center gap-3 border-b py-2.5 last:border-0">
                  <Cover src={h.image} className="w-12 rounded-sm" />
                  <div className="min-w-0 flex-1"><p className="truncate leading-tight font-bold">{h.name}</p><ArtBy className="text-[15px]" art={artists(h.artists) + (h.filler ? ` · ${t('admin.nobodyRequested')}` : '')} by={h.addedBy} /></div>
                  <span className="flex items-center gap-1 text-[15px] font-bold tabular-nums"><Heart className="size-4 fill-current" aria-label={t('common.likesLabel')} role="img" />{h.playLikes}<ArrowUp className="ml-1 size-4" aria-label={t('common.voteCountLabel')} role="img" />{h.queueLikes}</span>
                  <span className="w-20 text-right text-[15px] text-soft max-sm:hidden">{live ? fmtAgo(h.playedAt) : new Date(h.playedAt).toLocaleTimeString(getLocale(), { hour: '2-digit', minute: '2-digit' })}</span>
                </li>
              ))}
            </ol>
            {!hist.length && <p className="text-soft">{t('admin.historyEmpty')}</p>}
          </Panel>
        </div>
        <Playlist key={sel} partyId={sel} name={pname} hist={hist} />
      </div>
    </div>
  );
}

function Summary({ sm }: { sm: any }) {
  const s = sm.songOfNight;
  const st: [number, string][] = [[sm.songs, t('common.songLabel', { n: sm.songs })], [sm.playLikes, t('common.likeLabel', { n: sm.playLikes })], [sm.queueLikes, t('common.voteLabel', { n: sm.queueLikes })], [sm.joined || 0, t('common.guestLabel', { n: sm.joined })]];
  return (
    <section aria-label={t('admin.recap')} className="slab grid gap-6 rounded-xl p-6 lg:grid-cols-[auto_1fr_1fr] lg:items-center lg:gap-12 lg:p-8">
      <dl className="grid grid-cols-4 gap-3 lg:grid-cols-2 lg:gap-x-8 lg:gap-y-3">{st.map(([n, t]) => <div key={t} className="flex flex-col-reverse"><dt className="text-sm font-semibold sm:text-base">{t}</dt><dd className="poster text-5xl tabular-nums sm:text-6xl"><NumberTicker key={t} value={n} /></dd></div>)}</dl>
      <div className="flex min-w-0 items-center gap-4">{s && <Cover src={s.image} className="w-24" />}<div className="min-w-0"><h3 className="font-semibold">{t('common.songOfTheNight')}</h3><p className="poster text-3xl break-words">{s ? s.name : t('common.noLikesOrVotesYet')}</p>{s && <p>{s.addedBy ? t('admin.addedBy', { addedBy: s.addedBy }) : ''}{likesVotes(s.playLikes, s.queueLikes)}</p>}</div></div>
      <div className="min-w-0"><h3 className="font-semibold">{t('common.djOfTheNight')}</h3>{sm.forgotten ? <p>{t('admin.namesForgotten')}</p> : <p className="poster text-5xl break-words">{sm.bestDj ? sm.bestDj.name : t('common.nobodyYet')}</p>}{sm.bestDj && <p>{likesVotes(sm.bestDj.likes, sm.bestDj.votes)}</p>}</div>
    </section>
  );
}

/** Likes y votos que recibió cada persona con sus canciones. */
function Chart({ hist }: { hist: any[] }) {
  const data = useMemo(() => {
    const m = new Map<string, any>();
    for (const h of hist) if (h.addedBy) { const d = m.get(h.addedBy) || { name: h.addedBy, likes: 0, votes: 0, total: 0 }; d.likes += h.playLikes; d.votes += h.queueLikes; d.total = d.likes + d.votes; m.set(h.addedBy, d); }
    return [...m.values()].filter((d) => d.total).sort((x, y) => y.total - x.total).slice(0, 8);
  }, [hist]);
  if (!data.length) return null;
  return (
    <Panel title={t('admin.guestChart')} sub={t('admin.guestChartHint')}>
      <p className="mb-2 flex gap-5 text-[15px]" aria-hidden="true"><span className="flex items-center gap-2"><i className="size-3.5 rounded-sm bg-song" />{t('admin.likes')}</span><span className="flex items-center gap-2"><i className="size-3.5 rounded-sm bg-soft" />{t('admin.votesHeading')}</span></p>
      <ChartContainer config={{ likes: { label: t('admin.likes'), color: 'var(--song)' }, votes: { label: t('admin.votesHeading'), color: 'var(--soft)' } }} className="aspect-auto w-full" style={{ height: data.length * 48 + 8 }} role="img" aria-label={data.map((d) => `${d.name}: ${likesVotes(d.likes, d.votes)}`).join('. ')}>
        <BarChart data={data} layout="vertical" margin={{ left: 0, right: 0, top: 0, bottom: 0 }} barSize={26} accessibilityLayer={false}>
          <XAxis type="number" hide domain={[0, 'dataMax']} />
          <YAxis yAxisId="total" orientation="right" type="category" dataKey="name" width={32} tickLine={false} axisLine={false} tick={{ fill: 'var(--foreground)', fontSize: 15, fontWeight: 700 }} tickFormatter={(v: string) => String(data.find((d) => d.name === v)?.total ?? '')} />
          <YAxis type="category" dataKey="name" width={96} tickLine={false} axisLine={false} tick={{ fill: 'var(--foreground)', fontSize: 15, fontWeight: 600 }} tickFormatter={(v: string) => (v.length > 11 ? `${v.slice(0, 10)}…` : v)} />
          <ChartTooltip cursor={{ fill: 'var(--raised)' }} content={<ChartTooltipContent />} />
          <Bar dataKey="likes" stackId="a" fill="var(--song)" isAnimationActive={false} stroke="var(--card)" strokeWidth={2} />
          <Bar dataKey="votes" stackId="a" fill="var(--soft)" isAnimationActive={false} stroke="var(--card)" strokeWidth={2}></Bar>
        </BarChart>
      </ChartContainer>
    </Panel>
  );
}

const orders = (): [string, string][] => [['played_asc', t('admin.playbackOrderFirstToLast')], ['played_desc', t('admin.playbackOrderLastToFirst')], ['likes_desc', t('admin.mostLikesAndVotesFirst')], ['likes_asc', t('admin.fewestLikesAndVotesFirst')], ['added_asc', t('admin.oldestRequestsFirst')], ['added_desc', t('admin.mostRecentlyRequestedFirst')]];

function Playlist({ partyId, name, hist }: { partyId: string; name?: string; hist: any[] }) {
  const [o, setO] = useState({ filter: 'all', minLikes: 1, likeType: 'total', order: 'played_asc', includeFiller: true });
  const tracks = useMemo(() => [...new Map(hist.map((h) => [h.trackId as string, h])).values()], [hist]);
  const [selected, setSelected] = useState<string[] | null>(null);
  const trackIds = o.filter === 'manual' ? tracks.map((h) => h.trackId as string).filter((id) => !selected || selected.includes(id)) : undefined;
  const [title, setTitle] = useState('');
  const [pv, setPv] = useState<any>(null); const [error, setError] = useState('');
  const [made, setMade] = useState<any>(null); const [busy, setBusy] = useState(false);
  const body = () => ({ partyId, name: title, trackIds, likeType: o.likeType, order: o.order, minLikes: o.filter === 'min' ? o.minLikes : 0, includeFiller: o.includeFiller });
  useEffect(() => {
    let on = true;
    const t = setTimeout(() => api('admin/playlist/preview', 'POST', body()).then((r) => { if (on) { setPv(r); setError(''); } }).catch((e) => { if (on) { setPv(null); setError(e.message); } }), 300);
    return () => { on = false; clearTimeout(t); };
  }, [partyId, o, hist.length, JSON.stringify(trackIds)]);
  const create = async () => { setBusy(true); const r = await act('playlist', 'POST', body(), t('admin.playlistSavedToSpotify')); if (r) setMade(r); setBusy(false); };
  const Field = ({ label, children }: any) => <div><p className="mb-2 font-semibold">{label}</p>{children}</div>;
  return (
    <Panel title={t('admin.takeTheNightHome')} sub={t('admin.aPlaylistForYourSpotifyLibrary')}>
      <div className="flex flex-col gap-5">
        {Field({ label: t('admin.whichSongs'), children: <><Seg label={t('admin.whichSongs')} value={o.filter} onChange={(v) => setO({ ...o, filter: v })} options={[['all', t('admin.allSongs')], ['min', t('admin.crowdFavourites')], ['manual', t('admin.chooseSongs')]]} />
          {trackIds && <div className="mt-3">
            <div className="flex gap-2"><Button variant="secondary" onClick={() => setSelected(null)}>{t('admin.selectAll')}</Button><Button variant="secondary" onClick={() => setSelected([])}>{t('admin.clearSelection')}</Button></div>
            <div className="mt-2 max-h-80 overflow-y-auto">{tracks.map((h) => <label key={h.trackId} className="flex min-h-11 cursor-pointer items-center gap-3"><Checkbox className="size-6 border-line" checked={trackIds.includes(h.trackId)} onCheckedChange={(v) => setSelected(v === true ? [...trackIds, h.trackId] : trackIds.filter((id) => id !== h.trackId))} /><span>{h.name} <span className="text-soft">{artists(h.artists)}</span></span></label>)}</div>
          </div>}
          {o.filter === 'min' && <label className="mt-3 flex items-center gap-3">{t('admin.atLeast')}<Input type="number" min={1} max={999} value={o.minLikes} onChange={(e) => setO({ ...o, minLikes: Math.max(0, Math.min(999, parseInt(e.target.value, 10) || 0)) })} aria-label={t('admin.minimumLikesAndVotes')} className="h-11 w-20 rounded-lg text-base md:text-base" />{t('admin.scoreSuffix')}</label>}</> })}
        {Field({ label: t('admin.whatCounts'), children: <Seg label={t('admin.whatCounts')} value={o.likeType} onChange={(v) => setO({ ...o, likeType: v })} options={[['total', t('admin.likesAndVotes')], ['play', t('admin.likesOnly')], ['queue', t('admin.votesOnly')]]} /> })}
        {Field({ label: t('admin.sortOrder'), children: <Select value={o.order} onValueChange={(v) => setO({ ...o, order: v })}><SelectTrigger aria-label={t('admin.sortOrder')} className={trig}><SelectValue /></SelectTrigger><SelectContent>{orders().map(([v, t]) => <SelectItem key={v} value={v} className="min-h-11 text-base">{t}</SelectItem>)}</SelectContent></Select> })}
        <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4"><span><b className="font-semibold">{t('admin.includeSongsFromTheHostSPlaylist')}</b><span className="block text-soft">{t('admin.songsNobodyRequested')}</span></span><Switch checked={o.includeFiller} onCheckedChange={(v) => setO({ ...o, includeFiller: v })} aria-label={t('admin.includeHostPlaylistTracks')} /></label>
        {Field({ label: t('admin.name'), children: <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} aria-label={t('admin.playlistName')} placeholder={`${name || t('admin.party')} (${new Date().toLocaleDateString(getLocale())})`} className="h-12 rounded-lg px-4 text-base md:text-base" /> })}
        <div className="rounded-lg bg-raised p-4">
          {error && <p>{error}</p>}
          {pv && <><p className="font-bold">{t('admin.playlistCount', { n: pv.count })}</p><ol className="mt-1 list-decimal pl-6">{pv.items.map((i: any, k: number) => <li key={k}>{i.name} <span className="text-soft">{artists(i.artists)}</span></li>)}</ol>{pv.count > pv.items.length && <p className="text-soft">{t('admin.previewMore', { n: pv.count - pv.items.length })}</p>}</>}
        </div>
        <Button variant="song" size="lg" disabled={busy || !pv?.count} onClick={create}><Music2 aria-hidden="true" />{t('admin.createSpotifyPlaylist')}</Button>
        {made && <p role="status">{t('admin.playlistCreated', { songs: plural(made.added, 'songs') })}<a className="font-bold underline underline-offset-4" href={made.url} target="_blank" rel="noopener">{t('admin.openInSpotify')}</a></p>}
      </div>
    </Panel>
  );
}
