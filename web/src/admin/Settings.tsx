import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Copy, Link2, RefreshCw, Speaker, Unplug } from 'lucide-react';
import { cn } from '@/lib/utils';
import { api, API, copyText } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Confirm, Panel } from './Live';
import { act, fail } from './util';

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
  const [queue, guests] = rulePanels({ v, set, ios: !!st.player.isIphone, active: st.activeGuests });
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-2">
      <div className="flex flex-col gap-5">
        <Device st={st} />
        <Spotify st={st} />
        {queue}
      </div>
      {guests}
    </div>
  );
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

function Device({ st }: { st: any }) {
  const on = st.admin.spotify.connected;
  const [list, setList] = useState<any[] | null>(null); const [error, setError] = useState('');
  const load = async () => { if (!on) return; try { setList((await api('admin/devices')).devices); setError(''); } catch (e: any) { setList([]); setError(e.message); } };
  useEffect(() => { load(); }, [on, st.admin.chosenDeviceId]);
  const chosen = st.admin.chosenDeviceId || list?.find((d) => d.active)?.id;
  const [focused, setFocused] = useState<string | null>(null);
  const tabIndex = Math.max(0, list?.findIndex((d) => d.id === (focused ?? chosen)) ?? -1);
  return (
    <Panel title="Altavoz" actions={on && <Button variant="ghost" onClick={load}><RefreshCw aria-hidden="true" />Actualizar</Button>}>
      {!on && <p className="text-soft">Conecta Spotify para ver los dispositivos.</p>}
      {error && <p className="text-danger">{error}</p>}
      {on && list && !list.length && !error && <p className="text-soft">No hay dispositivos disponibles ahora mismo.</p>}
      <div role="radiogroup" aria-label="Altavoz de la fiesta" className="flex flex-col gap-2" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setFocused(null); }} onKeyDown={(e) => {
        const dir = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
        if (!dir) return;
        e.preventDefault();
        const radios = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role=radio]'));
        const i = radios.indexOf(e.target as HTMLButtonElement);
        radios[(i + dir + radios.length) % radios.length].focus();
      }}>
        {(on && list || []).map((d, i) => (
          <button key={d.id} type="button" role="radio" aria-checked={d.id === chosen} tabIndex={i === tabIndex ? 0 : -1} onFocus={() => setFocused(d.id)} onClick={async () => { await act('device', 'POST', { deviceId: d.id }, `Dispositivo: ${d.name}`); load(); }}
            className={cn('flex min-h-16 cursor-pointer items-center gap-4 rounded-lg border-2 px-4 py-2 text-left', d.id === chosen ? 'border-song bg-raised' : 'hover:bg-raised')}>
            <Speaker className="size-6 shrink-0" aria-hidden="true" /><span className="min-w-0 flex-1"><b className="block truncate text-lg leading-tight">{d.name}</b><span className="text-soft">{d.isIphone ? `${d.type} · sin volumen, pausa solo tuya` : `${d.type}${d.volume != null ? ` · volumen ${d.volume}%` : ''}`}</span></span>{d.active && <span className="font-bold text-ok">Activo</span>}
          </button>
        ))}
      </div>
      {on && <p className="mt-3 text-soft">Abre Spotify en el dispositivo de la fiesta y dale a play una vez si no aparece.</p>}
    </Panel>
  );
}

function Spotify({ st }: { st: any }) {
  const sp = st.admin.spotify;
  const [id, setId] = useState(''); const [secret, setSecret] = useState(''); const [edit, setEdit] = useState(false);
  const save = async (e: FormEvent) => { e.preventDefault(); if (await act('spotify/credentials', 'POST', { clientId: id, clientSecret: secret }, 'Credenciales guardadas. Ahora pulsa «Conectar Spotify».')) { setId(''); setSecret(''); setEdit(false); } };
  const form = !sp.configured || edit;
  return (
    <Panel title="Spotify" sub={<span className={sp.connected ? 'font-bold text-ok' : 'font-bold text-warn'}>{!sp.configured ? 'Sin credenciales' : !sp.connected ? 'Sin conectar' : `Conectado${sp.userName ? ` como ${sp.userName}` : ''}`}</span>}>
      {sp.mock && <p className="mb-3">Modo de prueba: Spotify es simulado.</p>}
      {sp.connected && sp.authorizedAt && <p className="mb-3 text-soft">La conexión caduca el {new Date(sp.expiresAt).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })} ({sp.daysLeft} días). Hay que reconectar antes.</p>}
      {!sp.configured && (
        <ol className="mb-5 list-decimal space-y-2 pl-6">
          <li>Entra en <a className="font-bold underline underline-offset-4" href="https://developer.spotify.com/dashboard" target="_blank" rel="noopener">developer.spotify.com/dashboard</a> con tu cuenta Premium y pulsa «Create app».</li>
          <li>Nombre: fiesta. Descripción: lo que quieras. API: marca «Web API».</li>
          <li>En «Redirect URI» pega esta dirección exacta y pulsa «Add»: <span className="mt-2 flex flex-wrap items-center gap-2"><code className="rounded-sm bg-raised px-2 py-1 break-all">{sp.redirectUri}</code><Button size="sm" variant="secondary" onClick={async () => { try { await copyText(sp.redirectUri); toast.success('Copiado'); } catch (e) { fail(e); } }}><Copy aria-hidden="true" />Copiar</Button></span></li>
          <li>Guarda, abre «Settings» y copia el Client ID y el Client secret aquí abajo.</li>
        </ol>
      )}
      {sp.configured && (
        <div className="flex flex-wrap gap-2">
          <Button asChild variant={sp.connected ? 'secondary' : 'song'}><a href={`${API}spotify/login`}><Link2 aria-hidden="true" />{sp.connected ? 'Reconectar' : 'Conectar Spotify'}</a></Button>
          {sp.connected && <Confirm trigger={<Button variant="destructive"><Unplug aria-hidden="true" />Desconectar</Button>} title="¿Desconectar Spotify?" text="La fiesta deja de controlar la música hasta que vuelvas a conectarlo." ok="Desconectar" onOk={() => act('spotify/disconnect')} />}
          <Button variant="ghost" aria-expanded={edit} onClick={() => setEdit(!edit)}>Cambiar credenciales</Button>
        </div>
      )}
      {form && (
        <form onSubmit={save} className="mt-4 flex flex-col gap-4" autoComplete="off">
          <label><span className="mb-1.5 block font-semibold">Client ID</span><Input value={id} onChange={(e) => setId(e.target.value)} spellCheck={false} className="h-12 rounded-lg px-4 text-base md:text-base" /></label>
          <label><span className="mb-1.5 block font-semibold">Client secret</span><Input type="password" value={secret} onChange={(e) => setSecret(e.target.value)} className="h-12 rounded-lg px-4 text-base md:text-base" /></label>
          <Button type="submit" variant="default">Guardar credenciales</Button>
        </form>
      )}
      <p className="mt-4 text-soft">Durante la fiesta no añadas canciones a la cola desde la app de Spotify: las de los invitados irían detrás de las tuyas.</p>
    </Panel>
  );
}
