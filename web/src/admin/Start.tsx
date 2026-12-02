import { useState } from 'react';
import { Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Panel } from './Live';
import { rulePanels } from './Settings';
import { act } from './util';

function rules(s: Record<string, any>) {
  const skip = s.skipMode === 'direct' ? 'Salto directo' : s.skipMode === 'admin' ? 'Solo tú saltas' : s.skipVoteMode === 'fixed' ? `Salto con ${s.skipVoteFixed} ${s.skipVoteFixed === 1 ? 'voto' : 'votos'}` : `Salto con el ${s.skipVotePct} %`;
  const queue = s.ordering === 'fifo' ? 'Orden de llegada' : `${s.maxQueuedPerGuest} ${s.maxQueuedPerGuest === 1 ? 'canción' : 'canciones'} por persona`;
  return [queue, skip, !s.allowExplicit && 'Sin explícitas'].filter(Boolean).join(' · ');
}

export function Start({ st, onNight }: { st: any; onNight: () => void }) {
  const [name, setName] = useState(st.party.name || 'Fiesta');
  const presets = st.admin.presets;
  const [choice, setChoice] = useState('casa');
  const preset = presets.find((p) => p.id === choice) ?? presets.find((p) => p.id === 'casa') ?? presets[0];
  const [edits, setEdits] = useState<{ id?: string; values: Record<string, any> }>({ values: {} });
  const settings = { ...(preset?.settings ?? st.settings), ...(edits.id === preset?.id && edits.values) };
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const start = async () => { setBusy(true); await act('party/start', 'POST', { name, settings }, '¡Fiesta en marcha!'); setBusy(false); };
  return (
    <Panel id="sec-party" title="Prepara tu fiesta">
      <form className="flex flex-col gap-5" onSubmit={(e) => { e.preventDefault(); if (!busy) start(); }}>
        <label><span className="mb-2 block font-semibold">Nombre de la fiesta</span><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} className="h-13 rounded-lg px-4 text-lg md:text-lg" /></label>
        <fieldset><legend className="mb-2 font-semibold">Tipo de fiesta</legend>
          {!presets.length && <p>No tienes presets. Créalos en Perfil</p>}
          <div className="grid gap-3 lg:grid-cols-4">
            {presets.map((p) => (
              <label key={p.id} className="flex cursor-pointer items-start gap-3 rounded-lg border-2 p-4 has-checked:border-song has-checked:bg-raised focus-within:ring-2 focus-within:ring-ring">
                <input type="radio" name="preset" checked={preset?.id === p.id} onChange={() => { setChoice(p.id); setEdits({ values: {} }); }} className="mt-1.5 accent-song" />
                <span><b className="block text-lg">{p.name}</b>{p.desc}<span className="mt-2 block text-sm text-soft">{rules(p.settings)}</span></span>
              </label>
            ))}
          </div>
        </fieldset>
        <Button type="button" className="self-start" variant="secondary" aria-expanded={open} onClick={() => setOpen(!open)}>Ajustar antes de empezar</Button>
        {open && <div className="grid items-start gap-5 lg:grid-cols-2">{rulePanels({ v: settings, set: (k, val) => setEdits((prev) => ({ id: preset?.id, values: { ...(prev.id === preset?.id && prev.values), [k]: val } })), ios: !!st.player.isIphone, active: st.activeGuests })}</div>}
        <div className="flex flex-wrap items-center gap-3"><Button type="submit" variant="song" size="lg" disabled={busy}><Play className="fill-current" aria-hidden="true" />{busy ? 'Empezando…' : 'Empezar fiesta'}</Button>
          {!!st.admin.parties.length && <Button type="button" variant="link" onClick={onNight}>Ver fiestas anteriores</Button>}
        </div>
      </form>
    </Panel>
  );
}
