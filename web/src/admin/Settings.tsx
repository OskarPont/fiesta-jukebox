import { t } from '@/lib/i18n';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Panel } from './Live';
import { act } from './util';

export function Seg({ label, value, onChange, options, disabled }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][]; disabled?: boolean }) {
  return (
    <ToggleGroup type="single" value={value} onValueChange={(v) => v && onChange(v)} aria-label={label} disabled={disabled} className="w-full rounded-full bg-raised p-1">
      {options.map(([v, t]) => <ToggleGroupItem key={v} value={v} className="h-11 flex-1 cursor-pointer rounded-full! px-2 text-[15px] font-semibold whitespace-normal leading-tight data-[state=on]:bg-foreground data-[state=on]:text-background">{t}</ToggleGroupItem>)}
    </ToggleGroup>
  );
}

const sec = (n: number) => (n === 0 ? t('admin.noWait') : n >= 60 ? `${Math.floor(n / 60)} min${n % 60 ? ` ${n % 60} s` : ''}` : `${n} s`);
const Row = ({ label, desc, out, children }: { label: string; desc?: string; out?: ReactNode; children: ReactNode }) => (
  <div className="border-b py-4 last:border-0"><p className="flex justify-between gap-4"><span className="font-semibold">{label}</span>{out && <output className="font-bold text-song-text tabular-nums">{out}</output>}</p>{desc && <p className="text-soft">{desc}</p>}<div className="mt-2">{children}</div></div>
);

export function Settings({ st }: { st: any }) {
  // lo que acabas de tocar manda hasta que el servidor lo confirma
  const [draft, setDraft] = useState<Record<string, any>>({});
  const pending = useRef<Record<string, any>>({}); const timer = useRef<any>(null);
  const v = { ...st.settings, ...draft };
  useEffect(() => { if (!Object.keys(pending.current).length) setDraft({}); }, [st.settings]);
  const set = (k: string, val: any) => {
    setDraft((d) => ({ ...d, [k]: val })); pending.current[k] = val;
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => { const body = pending.current; pending.current = {}; const r = await act('settings', 'PUT', body, t('admin.settingsSaved')); if (!r) setDraft({}); }, 500);
  };
  return <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-2">{rulePanels({ v, set, ios: !!st.player.isIphone, active: st.activeGuests })}</div>;
}

/** Los dos paneles de reglas, por separado para que cada pantalla los coloque (Ajustes e inicio de fiesta). */
export function rulePanels({ v, set, ios, active }: { v: Record<string, any>; set: (k: string, val: any) => void; ios: boolean; active: number }) {
  const range = (k: string, label: string, desc: string | undefined, min: number, max: number, step: number, fmt: (n: number) => string) => (
    <Row key={k} label={label} desc={desc} out={fmt(v[k])}><Slider value={[v[k]]} min={min} max={max} step={step} onValueChange={(x) => set(k, x[0])} aria-label={label} aria-valuetext={fmt(v[k])} /></Row>
  );
  const sw = (k: string, label: string, desc?: string) => (
    <label key={k} className="flex min-h-14 cursor-pointer items-center justify-between gap-4 border-b py-3 last:border-0"><span><b className="font-semibold">{label}</b>{desc && <span className="block text-soft">{desc}</span>}</span><Switch checked={!!v[k]} onCheckedChange={(x) => set(k, x)} aria-label={label} /></label>
  );
  const vote = v.skipMode === 'vote'; const direct = v.pauseMode === 'direct' || v.skipMode === 'direct';
  const needed = v.skipVoteMode === 'fixed' ? Math.max(1, Math.min(v.skipVoteFixed, active)) : Math.max(1, Math.ceil((active * v.skipVotePct) / 100));
  const liveText = active === 0 ? t('admin.noActiveVoters') : active === 1 ? t('admin.singleVoter')
    : needed >= active ? t('admin.allGuestsMustVote', { active, limit: v.skipVoteMode === 'fixed' && v.skipVoteFixed > active ? t('admin.voteCap', { requested: v.skipVoteFixed, active }) : '' }) : t('admin.votesNeededNow', { needed, unit: t('common.voteLabel', { n: needed }), active });

  return [
      <Panel key="queue" title={t('admin.queueRules')}>
        {sw('allowAdd', t('admin.openQueue'), t('admin.closeTheQueueToStopNewRequests'))}
        <Row label={t('admin.queueOrder')}><Seg label={t('admin.queueOrder')} value={v.ordering} onChange={(x) => set('ordering', x)} options={[['votes', t('admin.byVotes')], ['fifo', t('admin.firstComeFirstServed')]]} /></Row>
        {range('maxQueuedPerGuest', t('admin.songsPerGuest'), t('admin.quotaHint'), 1, 20, 1, (n) => `${n}`)}
        {range('addCooldownSec', t('admin.timeBetweenRequests'), t('admin.perGuestHint'), 0, 300, 5, sec)}
        {range('maxDurationMin', t('admin.maximumSongLength'), undefined, 1, 60, 1, (n) => `${n} min`)}
        {range('noRepeatMin', t('admin.repeatRequests'), t('admin.repeatHint'), 0, 240, 5, (n) => (n === 0 ? t('admin.repeatsAllowed') : `${n} min`))}
        {sw('allowExplicit', t('admin.allowExplicitSongs'))}
      </Panel>,
      <Panel key="guests" title={t('admin.guestControls')}>
        <Row label={t('admin.pauseAndResume')} desc={ios ? t('admin.iphonePauseHint') : t('admin.whoCanPauseTheMusic')}><Seg label={t('admin.pauseAndResume')} value={v.pauseMode} disabled={ios} onChange={(x) => set('pauseMode', x)} options={[['direct', t('admin.anyone')], ['admin', t('admin.justMe')]]} /></Row>
        <Row label={t('admin.skipSong')}><Seg label={t('admin.skipSong')} value={v.skipMode} onChange={(x) => set('skipMode', x)} options={[['direct', t('admin.directSkip')], ['vote', t('admin.byVotes')], ['admin', t('admin.justMe')]]} /></Row>
        {vote && <Row label={t('admin.howManyVotesDoesItTake')} desc={t('admin.activeGuestsHint')}><Seg label={t('admin.votesNeededToSkip')} value={v.skipVoteMode} onChange={(x) => set('skipVoteMode', x)} options={[['pct', t('admin.percentageOfGuests')], ['fixed', t('admin.fixedNumber')]]} /></Row>}
        {vote && v.skipVoteMode === 'pct' && range('skipVotePct', t('admin.percentageNeeded'), undefined, 10, 100, 5, (n) => t('admin.percent', { n }))}
        {vote && v.skipVoteMode === 'fixed' && range('skipVoteFixed', t('admin.votesNeeded'), undefined, 1, 20, 1, (n) => `${n} ${t('common.voteLabel', { n: n })}`)}
        {vote && <p role="status" className="my-4 rounded-lg bg-raised px-4 py-3">{liveText}</p>}
        {direct && range('controlCooldownSec', t('admin.waitBetweenPausesOrSkips'), t('admin.directWaitHint'), 0, 600, 5, sec)}
        {direct && range('globalControlCooldownSec', t('admin.globalWait'), t('admin.globalWaitHint'), 0, 300, 1, sec)}
      </Panel>,
  ];
}
