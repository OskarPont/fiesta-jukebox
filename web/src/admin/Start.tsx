import { getLocale, t } from '@/lib/i18n';
import { useState, type CSSProperties } from 'react';
import { motion } from 'motion/react';
import { Check, Play, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Panel } from './Live';
import { rulePanels } from './Settings';
import { act } from './util';
import { PresetDialog, presetText, rules, type PresetDraft } from './PresetDialog';

// columnas para que «Nuevo preset» (la última tarjeta) nunca quede sola en su fila
const fit = (total: number, options: number[]) => Math.min(total, options.find((c) => total % c !== 1) ?? options[0]);

export function Start({ st, onPast, onProfile }: { st: any; onPast: () => void; onProfile: () => void }) {
  // un nombre neutro con la fecha, no el de la fiesta anterior
  const [name, setName] = useState(() => t('admin.defaultPartyName', { date: new Date().toLocaleDateString(getLocale(), { day: 'numeric', month: 'long' }) }));
  const presets = st.admin.presets;
  const [choice, setChoice] = useState('casa');
  const preset = presets.find((p) => p.id === choice) ?? presets.find((p) => p.id === 'casa') ?? presets[0];
  const [edits, setEdits] = useState<{ id?: string; values: Record<string, any> }>({ values: {} });
  const settings = { ...(preset?.settings ?? st.settings), ...(edits.id === preset?.id && edits.values) };
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState<PresetDraft | null>(null);
  const changed = Object.entries(settings).some(([k, v]) => v !== (preset?.settings ?? st.settings)[k]);
  const choose = (id: string) => { if (id !== preset?.id) { setChoice(id); setEdits({ values: {} }); } };
  const [busy, setBusy] = useState(false);
  const start = async () => { setBusy(true); await act('party/start', 'POST', { name, settings }, t('admin.partyStarted')); setBusy(false); };
  return (
    <Panel id="sec-party" title={t('admin.setUpYourParty')}>
      <form className="flex flex-col gap-5" onSubmit={(e) => { e.preventDefault(); if (!busy) start(); }}>
        <label><span className="mb-2 block font-semibold">{t('admin.partyName')}</span><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} className="h-13 rounded-lg px-4 text-lg md:text-lg" /></label>
        <div><h3 id="preset-label" className="mb-2 font-semibold">{t('admin.partyType')}</h3>
          {!presets.length && <p>{t('admin.noPresets')}<Button type="button" variant="link" onClick={onProfile}>{t('admin.createOneInProfile')}</Button></p>}
          <div className="grid auto-rows-fr gap-3 sm:grid-cols-[repeat(var(--cs),minmax(0,1fr))] lg:grid-cols-[repeat(var(--cl),minmax(0,1fr))] xl:grid-cols-[repeat(var(--cx),minmax(0,1fr))]" style={{ '--cs': fit(presets.length + 1, [2, 3]), '--cl': fit(presets.length + 1, [4, 3, 5]), '--cx': fit(presets.length + 1, [5, 4, 3]) } as CSSProperties}>
            <div role="radiogroup" aria-labelledby="preset-label" className="contents" onKeyDown={(e) => {
              const dir = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
              if (!dir) return;
              e.preventDefault();
              const radios = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role=radio]'));
              const next = radios[(radios.indexOf(e.target as HTMLButtonElement) + dir + radios.length) % radios.length];
              next.focus(); next.click();
            }}>
              {presets.map((p) => <motion.button layout key={p.id} type="button" role="radio" aria-checked={preset.id === p.id} tabIndex={preset.id === p.id ? 0 : -1} onClick={() => choose(p.id)}
                className={cn('flex min-h-11 cursor-pointer flex-col justify-start rounded-lg border-2 p-4 text-left break-words', preset.id === p.id ? 'slab border-transparent' : 'bg-card hover:bg-raised')}>
                <span className="flex items-center justify-between gap-2"><b className="poster text-2xl">{presetText(p).name}</b>{preset.id === p.id && <motion.span layoutId="preset-check" aria-hidden="true"><Check /></motion.span>}</span>
                {presetText(p).desc}<span className="mt-2 block text-sm">{rules(p.settings)}</span>
              </motion.button>)}
            </div>
            <Button type="button" variant="outline" className="h-auto min-h-24 flex-col rounded-lg border-2 border-dashed p-4" onClick={() => setEdit({ settings: preset?.settings ?? st.settings })}><Plus className="size-8" aria-hidden="true" />{t('admin.newPreset')}</Button>
          </div>
        </div>
        <Button type="button" className="self-start" variant="secondary" aria-expanded={open} onClick={() => setOpen(!open)}>{t('admin.adjustSettingsBeforeYouStart')}</Button>
        {open && <div className="grid items-start gap-x-8 gap-y-5 lg:grid-cols-2">{rulePanels({ flat: true, v: settings, set: (k, val) => setEdits((prev) => ({ id: preset?.id, values: { ...(prev.id === preset?.id && prev.values), [k]: val } })), ios: !!st.player.isIphone, active: st.activeGuests })}</div>}
        {open && changed && <Button type="button" variant="secondary" className="self-start" onClick={() => setEdit({ settings })}>{t('admin.saveAsANewPreset')}</Button>}
        <p className="-mb-2 text-soft">{t('admin.startHint')}</p>
        <div className="flex flex-wrap items-center gap-3"><Button type="submit" variant="song" size="lg" disabled={busy}><Play className="fill-current" aria-hidden="true" />{busy ? t('admin.starting') : t('admin.startParty')}</Button>
          {!!st.admin.parties.length && <Button type="button" variant="link" onClick={onPast}>{t('admin.viewPastParties')}</Button>}
        </div>
      </form>
      {edit && <PresetDialog st={st} preset={edit} onClose={() => setEdit(null)} />}
    </Panel>
  );
}
