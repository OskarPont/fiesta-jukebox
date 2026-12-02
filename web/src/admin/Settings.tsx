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

const sec = (n: number) => (n === 0 ? 'sin espera' : n >= 60 ? `${Math.floor(n / 60)} min${n % 60 ? ` ${n % 60} s` : ''}` : `${n} s`);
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
    timer.current = setTimeout(async () => { const body = pending.current; pending.current = {}; const r = await act('settings', 'PUT', body, 'Ajustes guardados'); if (!r) setDraft({}); }, 500);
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
  const liveText = active === 0 ? 'Ahora no hay invitados activos: con 1 voto se saltaría.' : active === 1 ? 'Ahora: basta con el voto del único invitado activo.'
    : needed >= active ? `Ahora: tienen que votar los ${active} invitados activos${v.skipVoteMode === 'fixed' && v.skipVoteFixed > active ? ` (pides ${v.skipVoteFixed}, pero solo hay ${active})` : ''}.` : `Ahora: ${needed} ${needed === 1 ? 'voto' : 'votos'} de ${active} invitados activos.`;

  return [
      <Panel key="queue" title="Reglas de la cola">
        {sw('allowAdd', 'Cola abierta', 'Si la cierras, nadie puede añadir canciones.')}
        <Row label="Orden de la cola"><Seg label="Orden de la cola" value={v.ordering} onChange={(x) => set('ordering', x)} options={[['votes', 'Por votos'], ['fifo', 'Orden de llegada']]} /></Row>
        {range('maxQueuedPerGuest', 'Canciones por invitado', 'Cuántas puede tener pendientes a la vez.', 1, 20, 1, (n) => `${n}`)}
        {range('addCooldownSec', 'Espera entre canciones añadidas', 'Por invitado.', 0, 300, 5, sec)}
        {range('maxDurationMin', 'Duración máxima', undefined, 1, 60, 1, (n) => `${n} min`)}
        {range('noRepeatMin', 'No repetir canciones', 'No se puede añadir algo que sonó hace menos de:', 0, 240, 5, (n) => (n === 0 ? 'se puede repetir' : `${n} min`))}
        {sw('allowExplicit', 'Permitir canciones explícitas')}
      </Panel>,
      <Panel key="guests" title="Qué pueden hacer los invitados">
        <Row label="Pausar y reanudar" desc={ios ? 'Bloqueado con iPhone: iOS duerme Spotify al pausar y no se podría reanudar.' : 'Quién puede pausar la música.'}><Seg label="Pausar y reanudar" value={v.pauseMode} disabled={ios} onChange={(x) => set('pauseMode', x)} options={[['direct', 'Cualquiera'], ['admin', 'Solo yo']]} /></Row>
        <Row label="Saltar canción"><Seg label="Saltar canción" value={v.skipMode} onChange={(x) => set('skipMode', x)} options={[['direct', 'Directo'], ['vote', 'Por votos'], ['admin', 'Solo yo']]} /></Row>
        {vote && <Row label="¿Cuántos votos hacen falta?" desc="Cuentan quienes tienen la app abierta o la han usado en los últimos 10 min."><Seg label="Cuántos votos hacen falta" value={v.skipVoteMode} onChange={(x) => set('skipVoteMode', x)} options={[['pct', 'Parte de la gente'], ['fixed', 'Número fijo']]} /></Row>}
        {vote && v.skipVoteMode === 'pct' && range('skipVotePct', 'Parte que tiene que votar', undefined, 10, 100, 5, (n) => `${n} %`)}
        {vote && v.skipVoteMode === 'fixed' && range('skipVoteFixed', 'Votos que hacen falta', undefined, 1, 20, 1, (n) => `${n} ${n === 1 ? 'voto' : 'votos'}`)}
        {vote && <p role="status" className="my-4 rounded-lg bg-raised px-4 py-3">{liveText}</p>}
        {direct && range('controlCooldownSec', 'Espera para pausar o saltar', 'Por invitado, en modo directo.', 0, 600, 5, sec)}
        {direct && range('globalControlCooldownSec', 'Espera global', 'Evita guerras de pausa entre invitados.', 0, 300, 1, sec)}
      </Panel>,
  ];
}
