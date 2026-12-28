import { useState, type FormEvent } from 'react';
import { Monitor } from 'lucide-react';
import { t } from '@/lib/i18n';
import { api, BASE } from '@/lib/api';
import { Reveal } from '@/components/motion';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

export const openScreen = () => window.open(`${BASE}pantalla/`, '_blank', 'noopener');

/** Dos caminos a la tele: su propio navegador, con un código, o la pantalla de este ordenador. */
export function TvDialog({ st, open, onOpenChange }: { st: any; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [code, setCode] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [done, setDone] = useState(false);
  const change = (next: boolean) => { if (next) { setCode(''); setError(''); setDone(false); } onOpenChange(next); };
  const link = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError('');
    // la tele se vincula a la cuenta, fuera del espacio de esta fiesta
    try { await api('../../../api/tv/link', 'POST', { code }); setDone(true); setCode(''); } catch (x: any) { setError(x.message); } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogTitle className="poster text-3xl">{t('admin.showOnATv')}</DialogTitle>
        <DialogDescription className="text-base">{t('admin.tvKeepPanel')}</DialogDescription>
        <section aria-labelledby="tv-own" className="grid gap-3">
          <h3 id="tv-own" className="poster text-2xl">{t('admin.tvOwnBrowser')}</h3>
          {done ? <><p role="status" className="font-bold text-ok">{t('admin.tvLinked')}</p><Button variant="secondary" onClick={() => setDone(false)}>{t('admin.tvAnother')}</Button></> : (
            <form onSubmit={link} className="grid gap-3">
              <p>{t('admin.tvOpen')} <b className="break-all">{st.publicHost.replace(/\/p\/[^/]+$/, '/tv')}</b></p>
              <div><label className="grid gap-1.5"><span className="font-semibold">{t('admin.tvCode')}</span>
                <Input value={code} onChange={(e) => { setCode(e.target.value.replace(/\D/g, '').slice(0, 6)); setError(''); }} inputMode="numeric" autoComplete="off" required minLength={6} aria-invalid={!!error} aria-describedby={error ? 'tv-error' : undefined}
                  className="poster h-16 text-4xl tracking-widest tabular-nums" /></label>
                <Reveal open={!!error}><p id="tv-error" role="alert" className="pt-1.5 font-semibold text-danger">{error}</p></Reveal></div>
              <Button type="submit" variant="song" disabled={busy}>{t('admin.tvLink')}</Button>
            </form>
          )}
        </section>
        <section aria-labelledby="tv-cable" className="grid gap-3 border-t pt-4">
          <h3 id="tv-cable" className="poster text-2xl">{t('admin.tvCable')}</h3>
          <p>{t('admin.tvCableHint')}</p>
          <Button variant="secondary" onClick={() => { openScreen(); onOpenChange(false); }}><Monitor aria-hidden="true" />{t('admin.openScreen')}</Button>
        </section>
      </DialogContent>
    </Dialog>
  );
}
