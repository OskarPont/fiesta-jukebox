import '@/index.css';
import '@/lib/song-color';
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { QrCode } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Logo } from '@/components/bits';
import { LanguageSwitch } from '@/components/LanguageSwitch';
import { api, BASE } from '@/lib/api';
import { initPage, useT } from '@/lib/i18n';

// Entrada del invitado: solo el código. Es la dirección que enseña la tele.
function Join() {
  const { t } = useT();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function enter() {
    setBusy(true); setError('');
    const id = code.trim().toLowerCase();
    try { await api('parties/' + encodeURIComponent(id)); location.assign(BASE + 'p/' + id + '/'); }
    catch (e) { setError(e instanceof Error ? e.message : t('common.somethingWentWrongTryAgain')); }
    finally { setBusy(false); }
  }
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-xl items-center justify-between gap-4 px-4 py-4">
        <a href={BASE + 'inicio/'} aria-label={t('account.back')}><Logo className="text-3xl" /></a>
        <LanguageSwitch />
      </header>
      <main className="mx-auto grid w-full max-w-xl flex-1 content-start gap-6 px-4 pt-[clamp(.5rem,10vh,7rem)] pb-6">
        <section aria-labelledby="join-title" className="slab rounded-xl p-5 sm:p-8">
          <h1 id="join-title" className="poster text-[clamp(3.25rem,15vw,5.5rem)] leading-[.9] break-words">{t('home.title')}</h1>
          <form className="mt-6 grid gap-3" onSubmit={(e) => { e.preventDefault(); void enter(); }}>
            <label htmlFor="party-code" className="text-lg font-semibold">{t('home.code')}</label>
            <Input id="party-code" value={code} required minLength={6} maxLength={6} autoCapitalize="off" autoCorrect="off" autoComplete="off" spellCheck={false} enterKeyHint="go"
              aria-invalid={!!error || undefined} aria-describedby={error ? 'join-error' : 'join-hint'}
              onChange={(e) => setCode(e.target.value.replace(/\s/g, ''))} className="poster h-18 rounded-lg bg-background px-2 text-center text-4xl tracking-[.18em] text-foreground uppercase min-[380px]:text-5xl focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-song-ink focus-visible:outline-solid md:text-5xl dark:bg-background" />
            {error && <p id="join-error" role="alert" className="rounded-lg border-2 border-current p-3 font-semibold">{error}</p>}
            <Button variant="ink" size="lg" className="w-full" disabled={busy}>{t('home.join')}</Button>
          </form>
          <p id="join-hint" className="mt-4 flex items-center gap-3"><QrCode className="size-6 shrink-0" aria-hidden="true" />{t('home.scan')}</p>
        </section>
        <p className="text-center text-soft">{t('home.wantToHost')}{' '}
          <a className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4 hover:text-foreground" href={BASE + 'inicio/'}>{t('home.startHere')}</a></p>
      </main>
    </div>
  );
}

initPage('join');
createRoot(document.getElementById('root')!).render(<Join />);
