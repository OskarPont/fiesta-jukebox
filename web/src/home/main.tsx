import '@/index.css';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Check, Copy, Play, QrCode } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { LanguageSwitch } from '@/components/LanguageSwitch';
import { api, BASE, copyText } from '@/lib/api';
import { initPage, useT } from '@/lib/i18n';

// Portada del modo público: entrar en una fiesta con su código.
interface Party { code: string; hostKey: string; url: string }

function Home() {
  const { t, lang } = useT();
  // 'failed': no se sabe si hay cuentas; el código sigue funcionando y se ofrece reintentar
  const [accounts, setAccounts] = useState<boolean | 'failed'>();
  const loadAccess = useCallback(() => { setAccounts(undefined); api('access').then((r) => setAccounts(r.accounts), () => setAccounts('failed')); }, []);
  useEffect(loadAccess, [loadAccess]);
  const [party, setParty] = useState<Party>();
  const [code, setCode] = useState('');
  const [error, setError] = useState<{ on: 'join' | 'host'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const confirmation = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (party) confirmation.current?.focus(); }, [party]);
  async function act(on: 'join' | 'host', fn: () => Promise<void>) {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError({ on, text: e instanceof Error ? e.message : t('common.somethingWentWrongTryAgain') }); }
    finally { setBusy(false); }
  }
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-xl items-center justify-between gap-4 px-4 py-4">
        <p className="poster text-3xl" aria-hidden="true">fiesta<span className="text-song">.</span></p>
        <LanguageSwitch />
      </header>
      {/* la portada es del invitado: el código primero; organizar fiestas queda en segundo plano.
          Alineada arriba, para que el campo no se mueva cuando llega la parte del anfitrión */}
      <main className="mx-auto grid w-full max-w-xl flex-1 content-start gap-6 px-4 pt-[clamp(.5rem,10vh,7rem)] pb-6">
        <section aria-labelledby="join-title" className="slab rounded-xl p-5 sm:p-8">
          <h1 id="join-title" className="poster text-[clamp(3.25rem,15vw,5.5rem)] leading-[.9] break-words">{t('home.title')}</h1>
          <form className="mt-6 grid gap-3" onSubmit={(e) => {
            e.preventDefault();
            void act('join', async () => { const id = code.trim().toLowerCase(); await api('parties/' + encodeURIComponent(id)); location.assign(BASE + 'p/' + id + '/'); });
          }}>
            <label htmlFor="party-code" className="text-lg font-semibold">{t('home.code')}</label>
            <Input id="party-code" value={code} required minLength={6} maxLength={6} autoCapitalize="off" autoCorrect="off" autoComplete="off" spellCheck={false} enterKeyHint="go"
              aria-invalid={error?.on === 'join' || undefined} aria-describedby={error?.on === 'join' ? 'join-error' : 'join-hint'}
              onChange={(e) => setCode(e.target.value.replace(/\s/g, ''))} className="poster h-18 rounded-lg bg-background px-2 text-center text-4xl tracking-[.18em] text-foreground uppercase min-[380px]:text-5xl focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-song-ink focus-visible:outline-solid md:text-5xl dark:bg-background" />
            {error?.on === 'join' && <p id="join-error" role="alert" className="rounded-lg border-2 border-current p-3 font-semibold">{error.text}</p>}
            <Button variant="ink" size="lg" className="w-full" disabled={busy}>{t('home.join')}</Button>
          </form>
          <p id="join-hint" className="mt-4 flex items-center gap-3"><QrCode className="size-6 shrink-0" aria-hidden="true" />{t('home.scan')}</p>
        </section>

        {accounts === undefined && <div className="h-11" aria-hidden="true" />}
        {accounts === 'failed' && <div role="status" className="grid justify-items-center gap-2 text-center text-soft"><p>{t('home.hostFailed')}</p>
          <Button variant="secondary" onClick={loadAccess}>{t('guest.tryAgain')}</Button></div>}
        {accounts === true && <p className="text-center text-soft">{t('home.wantToHost')}{' '}
          <a className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4 hover:text-foreground" href={BASE + 'cuenta/?new=1'}>{t('home.hostLink')}</a></p>}

        {/* modo público sin cuentas: la fiesta se crea aquí y la clave se enseña una vez */}
        {accounts === false && <section aria-labelledby="host-title" className="rounded-xl bg-card p-5 sm:p-8">
          {party ? <>
            <h2 id="host-title" tabIndex={-1} ref={confirmation} className="text-lg font-semibold outline-none">{t('home.yourCode')}</h2>
            <p className="poster mt-1 text-6xl tracking-wider uppercase">{party.code}</p>
            <p className="mt-5 font-semibold">{t('home.key')}</p>
            <code className="mt-1 block rounded-lg bg-raised px-3 py-2 font-mono text-sm break-all">{party.hostKey}</code>
            <p className="mt-2">{t('home.warning')}</p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Button asChild variant="song" size="lg"><a href={party.url}><Play className="fill-current" aria-hidden="true" />{t('home.go')}</a></Button>
              <Button variant="secondary" size="lg" onClick={() => act('host', async () => { await copyText(party.hostKey); setCopied(true); })}>{copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}{t(copied ? 'home.copied' : 'home.copyKey')}</Button>
            </div>
          </> : <>
            <h2 id="host-title" className="poster text-3xl">{t('home.hostTitle')}</h2>
            <p className="mt-2 text-soft">{t('home.premium')}</p>
            <Button variant="secondary" size="lg" className="mt-4 w-full" disabled={busy}
              onClick={() => act('host', async () => { setParty(await api<Party>('parties', 'POST', { lang })); })}>{t('home.create')}</Button>
          </>}
          {error?.on === 'host' && <p role="alert" className="mt-3 font-semibold text-danger">{error.text}</p>}
        </section>}
      </main>
      <footer className="mx-auto w-full max-w-xl px-4 pb-6 text-center text-soft">
        <a className="inline-flex min-h-11 items-center underline underline-offset-4 hover:text-foreground" href="https://github.com/OskarPont/fiesta-jukebox" rel="noopener">{t('home.github')}</a>
      </footer>
    </div>
  );
}

initPage('home');
createRoot(document.getElementById('root')!).render(<Home />);
