import type { Meta, StoryObj } from '@storybook/react-vite';
import { Heart, Plus, SkipForward } from 'lucide-react';
import { useState } from 'react';
import { Choice } from '@/components/choice';
import { Tabs } from '@/components/glide';
import { Seg } from '@/admin/Settings';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { Cover, Eq, Logo, Progress, Tip } from '@/components/bits';

const meta: Meta = { title: 'fiesta/Piezas' };
export default meta;
type S = StoryObj;

const np = { durationMs: 194000, progressMs: 84000, isPlaying: false, at: 0 };
const tint = (h: number, k = 1) => ({ '--h': h, '--k': k }) as React.CSSProperties;

export const Marca: S = { render: () => <Logo className="text-8xl" /> };
export const Botones: S = {
  render: () => (
    <div className="flex flex-wrap gap-3">
      <Button variant="song" size="lg"><Plus />Pon una canción</Button><Button>Principal</Button><Button variant="secondary">Secundario</Button><Button variant="outline">Contorno</Button>
      <Button variant="ghost">Discreto</Button><Button variant="destructive">Terminar fiesta</Button><Button variant="song" disabled>Desactivado</Button>
    </div>
  ),
};
export const BloqueDeCancion: S = {
  render: () => (
    <section className="slab max-w-sm rounded-xl p-6">
      <Cover className="w-32" />
      <p className="mt-4 flex items-center gap-2 font-semibold"><Eq playing />Ahora suena</p>
      <h2 className="poster text-5xl">Ciudad Lejano</h2><p className="mb-4 font-semibold">Mara Quintana</p>
      <Progress np={np} />
      <div className="mt-4 flex gap-3"><Button variant="ink"><SkipForward />Saltar 1/3</Button><Button variant="inkline"><Heart />5</Button></div>
    </section>
  ),
};
/** El mismo bloque con distintos tonos de carátula: el contraste se mantiene en todos. */
export const Colores: S = {
  render: () => (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {[0, 45, 90, 140, 200, 260, 310].map((h) => (
        <div key={h} className="tono rounded-xl p-5" style={tint(h)}><p className="poster text-4xl">Tono {h}</p><p>Texto sobre el color</p></div>
      ))}
      <div className="tono rounded-xl p-5" style={tint(60, 0.15)}><p className="poster text-4xl">Gris</p><p>Carátula sin color</p></div>
    </div>
  ),
};
function Elegir() {
  const [view, setView] = useState('live'); const [skip, setSkip] = useState('vote'); const [order, setOrder] = useState('new');
  return <>
    <Tabs label="Secciones" value={view} items={[['live', 'En directo'], ['night', 'La noche'], ['settings', 'Ajustes']]} onPick={setView} />
    <Seg label="Saltar canción" value={skip} onChange={setSkip} options={[['direct', 'Directo'], ['vote', 'Por votos'], ['admin', 'Solo yo']]} />
    <Choice label="Orden" value={order} onChange={setOrder} options={[['new', 'Recientes primero'], ['old', 'Antiguas primero'], ['likes', 'Más likes primero']]} />
  </>;
}
export const Controles: S = {
  render: () => (
    <div className="flex max-w-sm flex-col gap-6">
      <Elegir />
      <Input aria-label="Nombre" placeholder="Nombre" />
      <label className="flex items-center gap-3"><Checkbox defaultChecked />Incluir esta canción</label>
      <Slider defaultValue={[60]} aria-label="Volumen" aria-valuetext="60 %" />
      <label className="flex items-center justify-between">Cola abierta<Switch defaultChecked aria-label="Cola abierta" /></label>
      <Tip label="Saltar canción"><Button variant="secondary" size="icon" aria-label="Saltar canción"><SkipForward /></Button></Tip>
    </div>
  ),
};
