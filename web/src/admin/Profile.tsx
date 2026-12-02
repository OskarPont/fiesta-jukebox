import { useEffect, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Copy, Link2, Pencil, RefreshCw, Speaker, Trash2, Unplug } from 'lucide-react';
import { cn } from '@/lib/utils';
import { api, API, copyText } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Confirm, Panel } from './Live';
import { act, fail } from './util';
import { PresetDialog, rules, type PresetDraft } from './PresetDialog';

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

export function Profile({ st, onLogout }: { st: any; onLogout: () => void }) {
  const [edit, setEdit] = useState<PresetDraft | null>(null);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-2">
      <div className="grid gap-5"><Spotify st={st} /><Device st={st} /></div>
      <div className="grid gap-5">
        <Panel title="Presets" actions={<Button variant="secondary" onClick={() => setEdit({ settings: st.settings })}>+ Nuevo preset</Button>}>
          <ul>{st.admin.presets.map((p) => <li key={p.id} className="border-b py-4">
            <h3 className="poster text-2xl break-words">{p.name}</h3><p className="break-words">{p.desc}</p><p className="text-soft">{rules(p.settings)}</p>
            <div className="mt-2 flex gap-2"><Button variant="secondary" onClick={() => setEdit(p)}><Pencil aria-hidden="true" />Editar</Button><Confirm trigger={<Button variant="destructive"><Trash2 aria-hidden="true" />Borrar</Button>} title={`¿Borrar «${p.name}»?`} text="Este preset desaparecerá de tu perfil." ok="Borrar" onOk={() => act(`presets/${encodeURIComponent(p.id)}`, 'DELETE', undefined, 'Preset borrado')} /></div>
          </li>)}</ul>
          <Confirm trigger={<Button className="mt-4" variant="secondary">Restaurar presets de fábrica</Button>} title="¿Restaurar presets de fábrica?" text="Se borran tus presets y vuelven los 4 de fábrica." ok="Restaurar" onOk={() => act('presets/reset', 'POST', {}, 'Presets restaurados')} />
        </Panel>
        <Panel title="Sesión"><Button variant="secondary" onClick={onLogout}>Cerrar sesión</Button></Panel>
      </div>
      {edit && <PresetDialog st={st} preset={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}
