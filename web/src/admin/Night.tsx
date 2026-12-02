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
  if (st.party.active) opts.push(['current', `Fiesta actual · ${st.party.name}`]);
  for (const p of a.parties) if (!(st.party.active && a.summary?.partyId === p.id)) opts.push([p.id, `${p.name} · ${day(p.startedAt)} · ${plural(p.songs, 'canción', 'canciones')}`]);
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

  const start = !st.party.active && <Button variant="secondary" onClick={onStart}>Empezar otra fiesta</Button>;
  if (!opts.length) return <Panel title="La noche"><p className="text-lg text-soft">Cuando haya una fiesta, aquí verás qué sonó, qué gustó más y quién la animó.</p>{start}</Panel>;
  return (
    <div className="flex flex-col gap-5">
      {onBack && <Button variant="link" className="self-start" onClick={onBack}>← Fiestas anteriores</Button>}
      <div className="flex flex-wrap items-center gap-3">
        <h2 ref={focusTitle} tabIndex={-1} className="poster text-5xl">La noche</h2>
        {partyId && <span className="font-semibold break-words">{opts.find(([id]) => id === sel)?.[1]}</span>}{start}
        {st.party.active && opts.length > 1 && <div className="min-w-64 flex-1 sm:max-w-md"><Select value={sel} onValueChange={setPick}><SelectTrigger aria-label="Fiesta" className={trig}><SelectValue /></SelectTrigger><SelectContent>{opts.map(([v, t]) => <SelectItem key={v} value={v} className="min-h-11 text-base">{t}</SelectItem>)}</SelectContent></Select></div>}
        {(live || sel === a.summary?.partyId) && <Button className="sm:ml-auto" variant={a.showSummary ? 'song' : 'secondary'} disabled={!a.summary} aria-pressed={!!a.showSummary} onClick={() => act('summary/show', 'POST', { on: !a.showSummary })}><Monitor aria-hidden="true" />{a.showSummary ? 'Quitar de la pantalla' : 'Mostrar en la pantalla'}</Button>}
      </div>
      {!sm?.songs ? <Panel title="Resumen"><p className="text-lg text-soft">El resumen aparecerá cuando suenen canciones.</p></Panel> : <Summary sm={sm} />}
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-2">
        <div className="flex flex-col gap-5">
          <Chart hist={hist} />
          <Panel title="Lo que sonó" sub={plural(hist.length, 'canción', 'canciones')}>
            <ol className="max-h-[32rem] overflow-y-auto pr-2" tabIndex={0} aria-label="Canciones que sonaron">
              {hist.map((h) => (
                <li key={`${h.playedAt}-${h.trackId}`} className="flex items-center gap-3 border-b py-2.5 last:border-0">
                  <Cover src={h.image} className="w-12 rounded-sm" />
                  <div className="min-w-0 flex-1"><p className="truncate leading-tight font-bold">{h.name}</p><ArtBy className="text-[15px]" art={artists(h.artists)} by={h.addedBy} /></div>
                  <span className="flex items-center gap-1 text-[15px] font-bold tabular-nums"><Heart className="size-4 fill-current" aria-label="likes" role="img" />{h.playLikes}<ArrowUp className="ml-1 size-4" aria-label="votos" role="img" />{h.queueLikes}</span>
                  <span className="w-20 text-right text-[15px] text-soft max-sm:hidden">{live ? fmtAgo(h.playedAt) : new Date(h.playedAt).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}</span>
                </li>
              ))}
            </ol>
            {!hist.length && <p className="text-soft">Todavía no ha sonado nada.</p>}
          </Panel>
        </div>
        <Playlist key={sel} partyId={sel} name={pname} hist={hist} />
      </div>
    </div>
  );
}

function Summary({ sm }: { sm: any }) {
  const s = sm.songOfNight;
  const st: [number, string][] = [[sm.songs, sm.songs === 1 ? 'canción' : 'canciones'], [sm.playLikes, sm.playLikes === 1 ? 'like' : 'likes'], [sm.queueLikes, sm.queueLikes === 1 ? 'voto' : 'votos'], [sm.joined || 0, sm.joined === 1 ? 'invitado' : 'invitados']];
  return (
    <section aria-label="Resumen" className="slab grid gap-6 rounded-xl p-6 lg:grid-cols-[auto_1fr_1fr] lg:items-center lg:gap-12 lg:p-8">
      <dl className="grid grid-cols-4 gap-3 lg:grid-cols-2 lg:gap-x-8 lg:gap-y-3">{st.map(([n, t]) => <div key={t} className="flex flex-col-reverse"><dt className="text-sm font-semibold sm:text-base">{t}</dt><dd className="poster text-5xl tabular-nums sm:text-6xl"><NumberTicker key={t} value={n} /></dd></div>)}</dl>
      <div className="flex min-w-0 items-center gap-4">{s && <Cover src={s.image} className="w-24" />}<div className="min-w-0"><h3 className="font-semibold">Canción de la noche</h3><p className="poster text-3xl break-words">{s ? s.name : 'Sin likes ni votos todavía'}</p>{s && <p>{s.addedBy ? `La puso ${s.addedBy}. ` : ''}{likesVotes(s.playLikes, s.queueLikes)}</p>}</div></div>
      <div className="min-w-0"><h3 className="font-semibold">DJ de la noche</h3><p className="poster text-5xl break-words">{sm.bestDj ? sm.bestDj.name : 'Nadie todavía'}</p>{sm.bestDj && <p>{likesVotes(sm.bestDj.likes, sm.bestDj.votes)}</p>}</div>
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
    <Panel title="Quién animó la fiesta" sub="Likes y votos a sus canciones">
      <p className="mb-2 flex gap-5 text-[15px]" aria-hidden="true"><span className="flex items-center gap-2"><i className="size-3.5 rounded-sm bg-song" />Likes</span><span className="flex items-center gap-2"><i className="size-3.5 rounded-sm bg-soft" />Votos</span></p>
      <ChartContainer config={{ likes: { label: 'Likes', color: 'var(--song)' }, votes: { label: 'Votos', color: 'var(--soft)' } }} className="aspect-auto w-full" style={{ height: data.length * 48 + 8 }} role="img" aria-label={data.map((d) => `${d.name}: ${likesVotes(d.likes, d.votes)}`).join('. ')}>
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

const ORDERS: [string, string][] = [['played_asc', 'Como sonaron (de la primera a la última)'], ['played_desc', 'Como sonaron (de la última a la primera)'], ['likes_desc', 'Más likes y votos primero'], ['likes_asc', 'Menos likes y votos primero'], ['added_asc', 'Por cuándo se pidieron (antiguas primero)'], ['added_desc', 'Por cuándo se pidieron (recientes primero)']];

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
  const create = async () => { setBusy(true); const r = await act('playlist', 'POST', body(), 'Playlist guardada en Spotify'); if (r) setMade(r); setBusy(false); };
  const Field = ({ label, children }: any) => <div><p className="mb-2 font-semibold">{label}</p>{children}</div>;
  return (
    <Panel title="Llévate la noche" sub="Playlist en tu Spotify">
      <div className="flex flex-col gap-5">
        {Field({ label: 'Qué canciones', children: <><Seg label="Qué canciones" value={o.filter} onChange={(v) => setO({ ...o, filter: v })} options={[['all', 'Todas'], ['min', 'Las que gustaron'], ['manual', 'Elegir a mano']]} />
          {trackIds && <div className="mt-3">
            <div className="flex gap-2"><Button variant="secondary" onClick={() => setSelected(null)}>Marcar todas</Button><Button variant="secondary" onClick={() => setSelected([])}>Desmarcar todas</Button></div>
            <div className="mt-2 max-h-80 overflow-y-auto">{tracks.map((h) => <label key={h.trackId} className="flex min-h-11 cursor-pointer items-center gap-3"><Checkbox className="size-6 border-line" checked={trackIds.includes(h.trackId)} onCheckedChange={(v) => setSelected(v === true ? [...trackIds, h.trackId] : trackIds.filter((id) => id !== h.trackId))} /><span>{h.name} <span className="text-soft">{artists(h.artists)}</span></span></label>)}</div>
          </div>}
          {o.filter === 'min' && <label className="mt-3 flex items-center gap-3">Al menos <Input type="number" min={1} max={999} value={o.minLikes} onChange={(e) => setO({ ...o, minLikes: Math.max(0, Math.min(999, parseInt(e.target.value, 10) || 0)) })} aria-label="Mínimo de likes y votos" className="h-11 w-20 rounded-lg text-base md:text-base" /> likes y votos</label>}</> })}
        {Field({ label: 'Qué cuenta', children: <Seg label="Qué cuenta" value={o.likeType} onChange={(v) => setO({ ...o, likeType: v })} options={[['total', 'Likes y votos'], ['play', 'Solo likes'], ['queue', 'Solo votos']]} /> })}
        {Field({ label: 'Orden', children: <Select value={o.order} onValueChange={(v) => setO({ ...o, order: v })}><SelectTrigger aria-label="Orden" className={trig}><SelectValue /></SelectTrigger><SelectContent>{ORDERS.map(([v, t]) => <SelectItem key={v} value={v} className="min-h-11 text-base">{t}</SelectItem>)}</SelectContent></Select> })}
        <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4"><span><b className="font-semibold">Incluir canciones de relleno</b><span className="block text-soft">Las que no pidió nadie.</span></span><Switch checked={o.includeFiller} onCheckedChange={(v) => setO({ ...o, includeFiller: v })} aria-label="Incluir relleno" /></label>
        {Field({ label: 'Nombre', children: <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} aria-label="Nombre de la playlist" placeholder={`${name || 'Fiesta'} (${new Date().toLocaleDateString('es-ES')})`} className="h-12 rounded-lg px-4 text-base md:text-base" /> })}
        <div className="rounded-lg bg-raised p-4">
          {error && <p>{error}</p>}
          {pv && <><p className="font-bold">{pv.count === 1 ? 'Saldrá 1 canción' : `Saldrán ${pv.count} canciones`}</p><ol className="mt-1 list-decimal pl-6">{pv.items.map((i: any, k: number) => <li key={k}>{i.name} <span className="text-soft">{artists(i.artists)}</span></li>)}</ol>{pv.count > pv.items.length && <p className="text-soft">y {pv.count - pv.items.length} más</p>}</>}
        </div>
        <Button variant="song" size="lg" disabled={busy || !pv?.count} onClick={create}><Music2 aria-hidden="true" />Crear playlist en Spotify</Button>
        {made && <p role="status">Playlist creada con {plural(made.added, 'canción', 'canciones')}. <a className="font-bold underline underline-offset-4" href={made.url} target="_blank" rel="noopener">Abrir en Spotify</a></p>}
      </div>
    </Panel>
  );
}
