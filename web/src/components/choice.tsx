import { useRef } from 'react';
import { OUT, play, useChange } from '@/components/motion';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

/** Desplegable para elegir una opción de una lista. */
export function Choice({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (v: string) => void }) {
  const text = useRef<HTMLSpanElement>(null);
  useChange(value, () => play(text.current, [{ translate: '0 9px', opacity: 0 }, { translate: '0', opacity: 1 }], { duration: 260, easing: OUT }));
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label}><SelectValue><span ref={text} className="block truncate">{options.find(([v]) => v === value)?.[1]}</span></SelectValue></SelectTrigger>
      <SelectContent>{options.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
    </Select>
  );
}
