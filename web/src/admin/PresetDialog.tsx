import { es } from '@/lib/i18n-dict';
import { t } from '@/lib/i18n';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogClose, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { rulePanels } from './Settings';

export interface PresetDraft { id?: string; name?: string; desc?: string; settings: Record<string, any> }

export function presetText(p: PresetDraft) {
  const id = p.id;
  if (id !== 'libre' && id !== 'casa' && id !== 'grande' && id !== 'cena') return p;
  const name = `admin.${id}Name` as const; const desc = `admin.${id}Desc` as const;
  return p.name === es[name] && p.desc === es[desc] ? { name: t(name), desc: t(desc) } : p;
}

export function rules(s: Record<string, any>) {
  const skip = s.skipMode === 'direct' ? t('admin.anyoneCanSkip') : s.skipMode === 'admin' ? t('admin.onlyYouCanSkip') : s.skipVoteMode === 'fixed' ? t('admin.skipThreshold', { skipVoteFixed: s.skipVoteFixed, unit: t('common.voteLabel', { n: s.skipVoteFixed }) }) : t('admin.skipPercentage', { skipVotePct: s.skipVotePct });
  const queue = s.ordering === 'fifo' ? t('admin.firstComeFirstServed') : t('admin.presetQuota', { maxQueuedPerGuest: s.maxQueuedPerGuest, unit: t('common.songLabel', { n: s.maxQueuedPerGuest }) });
  return [queue, skip, !s.allowExplicit && t('admin.noExplicitSongs')].filter(Boolean).join(' · ');
}

export function PresetDialog({ st, preset, onClose }: { st: any; preset: PresetDraft; onClose: () => void }) {
  const [opener] = useState(() => document.activeElement);
  const [original] = useState(() => presetText(preset));
  const [name, setName] = useState(original.name ?? ''); const [desc, setDesc] = useState(original.desc ?? '');
  const [settings, setSettings] = useState(preset.settings); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const save = async (e: FormEvent) => {
    e.preventDefault(); if (busy) return;
    setBusy(true); setError('');
    try {
      await api(preset.id ? `admin/presets/${encodeURIComponent(preset.id)}` : 'admin/presets', preset.id ? 'PUT' : 'POST', { name: name === original.name ? preset.name : name, desc: desc === original.desc ? preset.desc : desc, settings });
      onClose(); toast.success(t('admin.presetSaved'));
    } catch (e: any) { setError(e.message); setBusy(false); }
  };
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent aria-describedby={undefined} onCloseAutoFocus={(e) => { if (opener instanceof HTMLElement) { e.preventDefault(); opener.focus(); } }} className="flex max-h-[90dvh] flex-col gap-0 p-0 sm:max-w-4xl">
        <DialogTitle className="poster border-b p-4 pr-16 text-3xl sm:px-6">{preset.id ? t('admin.editPreset') : t('admin.newPreset')}</DialogTitle>
        {/* el pie queda fijo: solo se desplaza el contenido */}
        <form onSubmit={save} className="flex min-h-0 min-w-0 flex-col">
          <div className="grid min-h-0 min-w-0 gap-4 overflow-y-auto p-4 sm:px-6">
            <label><span className="mb-1 block font-semibold">{t('admin.name')}</span><Input required value={name} onChange={(e) => setName(e.target.value)} maxLength={30} className="h-12" /></label>
            <label><span className="mb-1 block font-semibold">{t('admin.description')}</span><Input value={desc} onChange={(e) => setDesc(e.target.value)} maxLength={80} className="h-12" /></label>
            <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-8 gap-y-4 lg:grid-cols-2">{rulePanels({ flat: true, v: settings, set: (k, val) => setSettings((s) => ({ ...s, [k]: val })), ios: !!st.player.isIphone, active: st.activeGuests })}</div>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-3 border-t p-4 sm:px-6">
            {error && <p role="alert" className="mr-auto text-danger">{error}</p>}
            <DialogClose asChild><Button type="button" variant="secondary" disabled={busy}>{t('common.cancel')}</Button></DialogClose>
            <Button type="submit" variant="song" disabled={busy}>{t('common.save')}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
