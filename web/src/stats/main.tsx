import '@/index.css';
import '@/lib/song-color';
import { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import { Reveal } from '@/components/motion';
import { Button } from '@/components/ui/button';
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart';
import { Input } from '@/components/ui/input';
import { Logo } from '@/components/bits';
import { LanguageSwitch } from '@/components/LanguageSwitch';
import { api, ApiError, BASE } from '@/lib/api';
import { getLocale, initPage, useT } from '@/lib/i18n';

// Uso de esta instalación, para quien tiene la clave del servidor: tres números por día.
type Kind = 'parties' | 'guests' | 'songs';
type Day = Record<Kind, number>;
interface Usage { today: string; days: Record<string, Day> }
const kinds: Kind[] = ['parties', 'guests', 'songs'];
const SHOWN = 30;

const at = (day: string) => new Date(day + 'T12:00:00Z');
const dayName = (day: string, year = false) => at(day).toLocaleDateString(getLocale(), { day: 'numeric', month: 'short', ...(year && { year: 'numeric' }), timeZone: 'UTC' });

function Measure({ kind, usage }: { kind: Kind; usage: Usage }) {
  const { t, lang } = useT();
  const label = t(`stats.${kind}`);
  const number = (n: number) => n.toLocaleString(lang === 'es' ? 'es-ES' : 'en-GB');
  const data = useMemo(() => Array.from({ length: SHOWN }, (_, i) => {
    const day = new Date(at(usage.today).getTime() - (SHOWN - 1 - i) * 86400000).toISOString().slice(0, 10);
    return { day, value: usage.days[day]?.[kind] ?? 0 };
  }), [usage, kind]);
  const total = Object.values(usage.days).reduce((n, d) => n + d[kind], 0);
  const recent = t('stats.recent', { days: SHOWN, total: number(data.reduce((n, d) => n + d.value, 0)) });
  return <section aria-labelledby={kind} className="min-w-0 rounded-xl bg-card p-5">
    <h2 id={kind} className="text-lg font-semibold">{label}</h2>
    <p className="poster mt-1 text-6xl tabular-nums">{number(total)}</p>
    <p className="mt-1 text-soft">{recent}</p>
    <ChartContainer config={{ value: { label, color: 'var(--song)' } }} className="mt-4 aspect-auto h-36 w-full" role="img" aria-label={`${label}. ${recent}`}>
      <BarChart data={data} margin={{ left: 0, right: 0, top: 4, bottom: 0 }} barCategoryGap={2} maxBarSize={24} accessibilityLayer={false}>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis dataKey="day" tickLine={false} axisLine={false} ticks={[data[0].day, data[SHOWN - 1].day]} interval="preserveStartEnd" tick={{ fill: 'var(--soft)', fontSize: 13 }} tickFormatter={(day: string) => dayName(day)} />
        <YAxis orientation="right" width={36} tickLine={false} axisLine={false} allowDecimals={false} tickCount={3} domain={[0, 'auto']} tick={{ fill: 'var(--soft)', fontSize: 13 }} />
        <ChartTooltip cursor={{ fill: 'var(--raised)' }} content={<ChartTooltipContent labelFormatter={(_, items) => dayName(String(items?.[0]?.payload?.day), true)} formatter={(value) => <span className="text-sm">{label}: <b>{number(Number(value))}</b></span>} />} />
        <Bar dataKey="value" fill="var(--song)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
      </BarChart>
    </ChartContainer>
  </section>;
}

function Stats() {
  const { t } = useT();
  const [usage, setUsage] = useState<Usage | null>();
  const [key, setKey] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const message = (e: unknown) => e instanceof Error ? e.message : t('common.somethingWentWrongTryAgain');
  useEffect(() => {
    api<Usage>('stats').then(setUsage, (e) => { setUsage(null); if (!(e instanceof ApiError && e.status === 401)) setError(message(e)); });
  }, []);
  async function enter() {
    setBusy(true); setError('');
    try { setUsage(await api<Usage>('stats', 'POST', { key })); setKey(''); }
    catch (e) { setError(message(e)); }
    finally { setBusy(false); }
  }
  const days = usage ? Object.keys(usage.days).sort().reverse() : [];
  return (
    <div className="mx-auto flex min-h-dvh max-w-7xl flex-col px-4 lg:px-8">
      <header className="flex items-center justify-between gap-4 py-4">
        <a href={BASE + 'inicio/'} aria-label={t('account.back')}><Logo className="text-3xl" /></a>
        <LanguageSwitch />
      </header>
      <main className="grid flex-1 grid-cols-[minmax(0,1fr)] content-start gap-8 pt-6 pb-16 lg:pt-10">
        <h1 className="poster text-[clamp(2.75rem,11vw,5rem)] leading-[.95]">{t('stats.title')}</h1>
        {usage === null && <form className="grid max-w-md gap-3" onSubmit={(e) => { e.preventDefault(); void enter(); }}>
          <label htmlFor="key" className="text-lg font-semibold">{t('stats.key')}</label>
          <Input id="key" type="password" autoComplete="current-password" required value={key} onChange={(e) => setKey(e.target.value)}
            aria-invalid={!!error || undefined} aria-describedby={error ? 'key-error' : 'key-hint'} className="h-14" />
          <p id="key-hint" className="text-soft">{t('stats.keyHint')}</p>
          <Reveal open={!!error}><p id="key-error" role="alert" className="font-semibold text-danger">{error}</p></Reveal>
          <Button variant="song" size="lg" disabled={busy}>{t('stats.enter')}</Button>
        </form>}
        {usage && <>
          <div className="grid gap-4 lg:grid-cols-3">{kinds.map((kind) => <Measure key={kind} kind={kind} usage={usage} />)}</div>
          {days.length ? <details className="rounded-xl bg-card px-5">
            <summary className="min-h-11 cursor-pointer py-4 text-lg font-semibold">{t('stats.table')}</summary>
            <div className="overflow-x-auto pb-5" tabIndex={0} role="group" aria-label={t('stats.table')}>
              <table className="w-full text-right tabular-nums max-[380px]:text-sm">
                <thead><tr><th scope="col" className="py-2 text-left font-semibold">{t('stats.day')}</th>{kinds.map((kind) => <th key={kind} scope="col" className="py-2 pl-3 font-semibold">{t(`stats.${kind}Short`)}</th>)}</tr></thead>
                <tbody>{days.map((day) => <tr key={day} className="border-t"><th scope="row" className="py-2 text-left font-normal whitespace-nowrap">{dayName(day, day.slice(0, 4) !== usage.today.slice(0, 4))}</th>{kinds.map((kind) => <td key={kind} className="py-2 pl-3">{usage.days[day][kind]}</td>)}</tr>)}</tbody>
              </table>
            </div>
          </details> : <p className="text-lg text-soft">{t('stats.empty')}</p>}
        </>}
      </main>
    </div>
  );
}

initPage('stats');
createRoot(document.getElementById('root')!).render(<Stats />);
