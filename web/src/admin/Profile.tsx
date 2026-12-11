import { LanguageSwitch } from '@/components/LanguageSwitch';
import { getLocale, t } from '@/lib/i18n';
import { useEffect, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Copy, Link2, Pencil, RefreshCw, Speaker, Trash2, Unplug } from 'lucide-react';
import { cn } from '@/lib/utils';
import { clientKey, connect, disconnect, useAccount, type RelayConfig } from '@/lib/spotify-relay';
import { api, API, copyText, store } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Confirm, Panel } from './Live';
import { act, fail } from './util';
import { PresetDialog, presetText, rules, type PresetDraft } from './PresetDialog';

function Device({ st }: { st: any }) {
  const on = st.admin.spotify.connected;
  const [list, setList] = useState<any[] | null>(null); const [error, setError] = useState('');
  const load = async () => { if (!on) return; try { setList((await api('admin/devices')).devices); setError(''); } catch (e: any) { setList([]); setError(e.message); } };
  useEffect(() => { load(); }, [on, st.admin.chosenDeviceId]);
  const chosen = st.admin.chosenDeviceId || list?.find((d) => d.active)?.id;
  const [focused, setFocused] = useState<string | null>(null);
  const tabIndex = Math.max(0, list?.findIndex((d) => d.id === (focused ?? chosen)) ?? -1);
  return (
    <Panel title={t('admin.speakerHeading')} actions={on && <Button variant="ghost" onClick={load}><RefreshCw aria-hidden="true" />{t('admin.refresh')}</Button>}>
      {!on && <p className="text-soft">{t('admin.connectSpotifyToSeeYourDevices')}</p>}
      {error && <p className="text-danger">{error}</p>}
      {on && list && !list.length && !error && <p className="text-soft">{t('admin.noDevicesAvailableRightNow')}</p>}
      <div role="radiogroup" aria-label={t('admin.partySpeaker')} className="flex flex-col gap-2" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setFocused(null); }} onKeyDown={(e) => {
        const dir = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
        if (!dir) return;
        e.preventDefault();
        const radios = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role=radio]'));
        const i = radios.indexOf(e.target as HTMLButtonElement);
        radios[(i + dir + radios.length) % radios.length].focus();
      }}>
        {(on && list || []).map((d, i) => (
          <button key={d.id} type="button" role="radio" aria-checked={d.id === chosen} tabIndex={i === tabIndex ? 0 : -1} onFocus={() => setFocused(d.id)} onClick={async () => { await act('device', 'POST', { deviceId: d.id }, t('admin.device', { name: d.name })); load(); }}
            className={cn('flex min-h-16 cursor-pointer items-center gap-4 rounded-lg border-2 px-4 py-2 text-left', d.id === chosen ? 'border-song bg-raised' : 'hover:bg-raised')}>
            <Speaker className="size-6 shrink-0" aria-hidden="true" /><span className="min-w-0 flex-1"><b className="block truncate text-lg leading-tight">{d.name}</b><span className="text-soft">{d.isIphone ? t('admin.iphoneControls', { type: d.type }) : `${d.type}${d.volume != null ? t('admin.deviceVolume', { volume: d.volume }) : ''}`}</span></span>{d.active && <span className="font-bold text-ok">{t('admin.activeDevice')}</span>}
          </button>
        ))}
      </div>
      {on && <p className="mt-3 text-soft">{t('admin.missingDeviceHint')}</p>}
    </Panel>
  );
}

function RelayProfile({ sp }: { sp: RelayConfig }) {
  const account = useAccount();
  const [id, setId] = useState(() => store.get(clientKey) || account?.clientId || (sp.mock ? 'mock' : ''));
  const [busy, setBusy] = useState(false);
  const start = async () => {
    setBusy(true);
    try { await connect(sp, id.trim()); }
    catch { toast.error(t('admin.spotifyConnectionFailed')); setBusy(false); }
  };
  return <Panel title={t('admin.spotify')} sub={account ? t('admin.connectedAs', { name: account.userName }) : t('admin.disconnected')}>
    {account ? <Button variant="destructive" onClick={disconnect}><Unplug />{t('admin.disconnect')}</Button> :
      <div className="grid gap-4">
        <label><span className="mb-1 block font-semibold">{t('admin.clientId')}</span>
          <Input value={id} onChange={e => { setId(e.target.value); store.set(clientKey, e.target.value); }} spellCheck={false} /></label>
        <div>{t('admin.redirectInstructions')}<div className="flex flex-wrap items-center gap-2">
          <code className="break-all">{sp.redirectUri}</code><Button variant="secondary" size="sm" onClick={() =>
            copyText(sp.redirectUri).then(() => toast.success(t('admin.copied'))).catch(fail)}><Copy />{t('admin.copy')}</Button>
        </div></div>
        <Button variant="song" disabled={!id.trim() || busy} onClick={start}><Link2 />{t('admin.connectSpotify')}</Button>
      </div>}
    <p className="mt-4 text-soft">{t('admin.keepHostOpen')}</p>
  </Panel>;
}

function Spotify({ st }: { st: any }) {
  const sp = st.admin.spotify;
  const [id, setId] = useState(''); const [secret, setSecret] = useState(''); const [edit, setEdit] = useState(false);
  const save = async (e: FormEvent) => { e.preventDefault(); if (await act('spotify/credentials', 'POST', { clientId: id, clientSecret: secret }, t('admin.credentialsSaved'))) { setId(''); setSecret(''); setEdit(false); } };
  const form = !sp.configured || edit;
  return (
    <Panel title={t('admin.spotify')} sub={<span className={sp.connected ? 'font-bold text-ok' : 'font-bold text-warn'}>{!sp.configured ? t('admin.noCredentials') : !sp.connected ? t('admin.disconnected') : sp.userName ? t('admin.connectedAs', { name: sp.userName }) : t('admin.connected')}</span>}>
      {sp.mock && <p className="mb-3">{t('admin.demoAccount')}</p>}
      {sp.connected && sp.authorizedAt && <p className="mb-3 text-soft">{t('admin.connectionExpires', { date: new Date(sp.expiresAt).toLocaleDateString(getLocale(), { day: 'numeric', month: 'long', year: 'numeric' }), days: sp.daysLeft })}</p>}
      {!sp.configured && (
        <ol className="mb-5 list-decimal space-y-2 pl-6">
          <li>{t('admin.signInTo')}<a className="font-bold underline underline-offset-4" href="https://developer.spotify.com/dashboard" target="_blank" rel="noopener">developer.spotify.com/dashboard</a>{t('admin.createAppInstructions')}</li>
          <li>{t('admin.appInstructions')}</li>
          <li>{t('admin.redirectInstructions')}<span className="mt-2 flex flex-wrap items-center gap-2"><code className="rounded-sm bg-raised px-2 py-1 break-all">{sp.redirectUri}</code><Button size="sm" variant="secondary" onClick={async () => { try { await copyText(sp.redirectUri); toast.success(t('admin.copied')); } catch (e) { fail(e); } }}><Copy aria-hidden="true" />{t('admin.copy')}</Button></span></li>
          <li>{t('admin.copyCredentials')}</li>
        </ol>
      )}
      {sp.configured && (
        <div className="flex flex-wrap gap-2">
          <Button asChild variant={sp.connected ? 'secondary' : 'song'}><a href={`${API}spotify/login`}><Link2 aria-hidden="true" />{sp.connected ? t('admin.reconnect') : t('admin.connectSpotify')}</a></Button>
          {sp.connected && <Confirm trigger={<Button variant="destructive"><Unplug aria-hidden="true" />{t('admin.disconnect')}</Button>} title={t('admin.disconnectSpotify')} text={t('admin.disconnectWarning')} ok={t('admin.disconnect')} onOk={() => act('spotify/disconnect')} />}
          <Button variant="ghost" aria-expanded={edit} onClick={() => setEdit(!edit)}>{t('admin.changeCredentials')}</Button>
        </div>
      )}
      {form && (
        <form onSubmit={save} className="mt-4 flex flex-col gap-4" autoComplete="off">
          <label><span className="mb-1.5 block font-semibold">{t('admin.clientId')}</span><Input value={id} onChange={(e) => setId(e.target.value)} spellCheck={false} className="h-12 rounded-lg px-4 text-base md:text-base" /></label>
          <label><span className="mb-1.5 block font-semibold">{t('admin.clientSecret')}</span><Input type="password" value={secret} onChange={(e) => setSecret(e.target.value)} className="h-12 rounded-lg px-4 text-base md:text-base" /></label>
          <Button type="submit" variant="default">{t('admin.saveCredentials')}</Button>
        </form>
      )}
      <p className="mt-4 text-soft">{t('admin.spotifyQueueWarning')}</p>
    </Panel>
  );
}

export function Profile({ st, onLogout }: { st: any; onLogout: () => void }) {
  const [edit, setEdit] = useState<PresetDraft | null>(null);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-2">
      <div className="grid gap-5">{st.admin.spotify.mode === 'relay' ? <RelayProfile sp={st.admin.spotify} /> : <Spotify st={st} />}<Device st={st} /></div>
      <div className="grid gap-5">
        <Panel title={t('common.language')}><LanguageSwitch /></Panel>
        <Panel title={t('admin.presets')} actions={<Button variant="secondary" onClick={() => setEdit({ settings: st.settings })}>{t('admin.addPreset')}</Button>}>
          <ul>{st.admin.presets.map((p) => <li key={p.id} className="border-b py-4">
            <h3 className="poster text-2xl break-words">{presetText(p).name}</h3><p className="break-words">{presetText(p).desc}</p><p className="text-soft">{rules(p.settings)}</p>
            <div className="mt-2 flex gap-2"><Button variant="secondary" onClick={() => setEdit(p)}><Pencil aria-hidden="true" />{t('admin.edit')}</Button><Confirm trigger={<Button variant="ghost"><Trash2 aria-hidden="true" />{t('admin.delete')}</Button>} title={t('admin.confirmDeletePreset', { name: presetText(p).name })} text={t('admin.deletePresetWarning')} ok={t('admin.delete')} onOk={() => act(`presets/${encodeURIComponent(p.id)}`, 'DELETE', undefined, t('admin.presetDeleted'))} /></div>
          </li>)}</ul>
          <Confirm trigger={<Button className="mt-4" variant="secondary">{t('admin.restoreFactoryPresets')}</Button>} title={t('admin.confirmFactoryReset')} text={t('admin.factoryResetWarning')} ok={t('admin.restoreAction')} onOk={() => act('presets/reset', 'POST', {}, t('admin.factoryRestored'))} />
        </Panel>
        <Panel title={t('admin.profileSession')}><Button variant="secondary" onClick={onLogout}>{t('admin.logOut')}</Button></Panel>
      </div>
      {edit && <PresetDialog st={st} preset={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}
