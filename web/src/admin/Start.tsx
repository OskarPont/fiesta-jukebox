import { getLocale, t } from '@/lib/i18n';
import { useRef, useState, type CSSProperties } from 'react';
import { ChevronDown, Play, Plus } from 'lucide-react';
import { useGlide } from '@/components/glide';
import { play, Reveal, Spinner, Swap, Tick } from '@/components/motion';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Panel } from './Live';
import { rulePanels } from './Settings';
import { act } from './util';
import { PresetDialog, presetText, rules, type PresetDraft } from './PresetDialog';

// columnas para que «Nuevo preset» (la última tarjeta) nunca quede sola en su fila
const fit = (total: number, options: number[]) => Math.min(total, options.find((c) => total % c !== 1) ?? options[0]);

/** El color se deshace en sombra mientras cruza y vuelve a ser nítido al llegar. Si se cambia de idea a medias, sigue desde como esté.
 *  El desenfoque se abre hacia fuera, así que la forma se encoge lo mismo (`--in`) y la sombra nunca ocupa más que una tarjeta. */
function shade(paint: HTMLElement | null) {
  const box = paint?.parentElement;
  if (!paint || !box) return;
  const { filter, opacity } = getComputedStyle(paint); const inset = getComputedStyle(box).getPropertyValue('--in');
  for (const a of [...paint.getAnimations(), ...box.getAnimations()]) if (a.id === 'shade') a.cancel();
  const o = { id: 'shade', duration: 560 };
  play(paint, [{ filter: filter === 'none' ? 'blur(0px)' : filter, opacity }, { filter: 'blur(14px)', opacity: 0.85, offset: 0.32 }, { filter: 'blur(11px)', opacity: 0.9, offset: 0.6 }, { filter: 'blur(0px)', opacity: 1 }], o);
  play(box, [{ '--in': inset }, { '--in': '17px', offset: 0.32 }, { '--in': '13px', offset: 0.6 }, { '--in': '0px' }], o);
}

const card = 'flex min-h-11 flex-col justify-start rounded-lg border-2 p-4 text-left break-words';
const Preset = ({ p }: { p: any }) => <>
  <span className="flex items-center justify-between gap-2"><b className="poster text-2xl">{presetText(p).name}</b><Tick className="size-6 shrink-0" /></span>
  {presetText(p).desc}<span className="mt-2 block text-sm">{rules(p.settings)}</span>
</>;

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
  const paint = useRef<HTMLDivElement>(null);
  const glide = useGlide<HTMLDivElement>(preset?.id, () => shade(paint.current));
  const grid = 'grid auto-rows-fr gap-3 sm:grid-cols-[repeat(var(--cs),minmax(0,1fr))] lg:grid-cols-[repeat(var(--cl),minmax(0,1fr))] xl:grid-cols-[repeat(var(--cx),minmax(0,1fr))]';
  const start = async () => { setBusy(true); await act('party/start', 'POST', { name, settings }, t('admin.partyStarted')); setBusy(false); };
  return (
    <Panel id="sec-party" title={t('admin.setUpYourParty')}>
      <form className="flex flex-col gap-5" onSubmit={(e) => { e.preventDefault(); if (!busy) start(); }}>
        <label><span className="mb-2 block font-semibold">{t('admin.partyName')}</span><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} /></label>
        <div><h3 id="preset-label" className="mb-2 font-semibold">{t('admin.partyType')}</h3>
          {!presets.length && <p>{t('admin.noPresets')}<Button type="button" variant="link" onClick={onProfile}>{t('admin.createOneInProfile')}</Button></p>}
          <div ref={glide} className={cn('glide cards moves', grid)} style={{ '--cs': fit(presets.length + 1, [2, 3]), '--cl': fit(presets.length + 1, [4, 3, 5]), '--cx': fit(presets.length + 1, [5, 4, 3]) } as CSSProperties}>
            <div role="radiogroup" aria-labelledby="preset-label" className="contents" onKeyDown={(e) => {
              const dir = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
              if (!dir) return;
              e.preventDefault();
              const radios = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role=radio]'));
              const next = radios[(radios.indexOf(e.target as HTMLButtonElement) + dir + radios.length) % radios.length];
              next.focus(); next.click();
            }}>
              {presets.map((p) => <button key={p.id} type="button" role="radio" aria-checked={preset.id === p.id} tabIndex={preset.id === p.id ? 0 : -1} onClick={() => choose(p.id)} className={cn(card, 'cursor-pointer')}><Preset p={p} /></button>)}
            </div>
            <Button type="button" variant="outline" className="h-auto min-h-24 flex-col rounded-lg border-2 border-dashed p-4" onClick={() => setEdit({ settings: preset?.settings ?? st.settings })}><Plus className="size-8" aria-hidden="true" />{t('admin.newPreset')}</Button>
            {/* debajo el color y encima las mismas tarjetas en tinta, recortados los dos a la elegida */}
            {preset && <div ref={paint} className="paint" aria-hidden="true"><span className="mark bg-song" /></div>}
            <div className={cn('mark text-song-ink', grid)} aria-hidden="true">
              {presets.map((p) => <div key={p.id} data-state={preset.id === p.id ? 'checked' : 'unchecked'} className={cn(card, 'border-transparent')}><Preset p={p} /></div>)}<span />
            </div>
          </div>
        </div>
        <div>
          <Button type="button" className="h-auto min-h-11 py-2 whitespace-normal" variant="secondary" aria-expanded={open} onClick={() => setOpen(!open)}>{t('admin.adjustSettingsBeforeYouStart')}<ChevronDown aria-hidden="true" /></Button>
          <Reveal open={open}><div className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-8 gap-y-5 pt-5 lg:grid-cols-2">{rulePanels({ flat: true, v: settings, set: (k, val) => setEdits((prev) => ({ id: preset?.id, values: { ...(prev.id === preset?.id && prev.values), [k]: val } })), ios: !!st.player.isIphone, active: st.activeGuests })}</div>
            {changed && <Button type="button" variant="secondary" className="mt-5" onClick={() => setEdit({ settings })}>{t('admin.saveAsANewPreset')}</Button>}</Reveal>
        </div>
        <p className="-mb-2 text-soft">{t('admin.startHint')}</p>
        <div className="flex flex-wrap items-center gap-3"><Button type="submit" variant="song" size="lg" aria-busy={busy}><Swap on={busy} off={<><Play className="fill-current" aria-hidden="true" />{t('admin.startParty')}</>}><Spinner />{t('admin.starting')}</Swap></Button>
          {!!st.admin.parties.length && <Button type="button" variant="link" onClick={onPast}>{t('admin.viewPastParties')}</Button>}
        </div>
      </form>
      {edit && <PresetDialog st={st} preset={edit} onClose={() => setEdit(null)} />}
    </Panel>
  );
}
