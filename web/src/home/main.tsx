import '@/index.css';
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Check, Copy, Play, QrCode, Smartphone, Speaker } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { LanguageSwitch } from '@/components/LanguageSwitch';
import { api, BASE, copyText } from '@/lib/api';
import { initPage, useT } from '@/lib/i18n';

// Portada del modo público: crear una fiesta o entrar en una con su código.
interface Party { code: string; hostKey: string; url: string }

function Home() {
  const { t, lang } = useT();
  const [accounts, setAccounts] = useState<boolean>();
  useEffect(() => { api('access').then(r=>setAccounts(r.accounts)).catch(()=>setError(t('account.retry'))); }, []);
  const [party, setParty] = useState<Party>();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const confirmation = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (party) confirmation.current?.focus(); }, [party]);
  async function act(fn: () => Promise<void>) {
    setBusy(true); setError('');
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : t('common.somethingWentWrongTryAgain')); }
    finally { setBusy(false); }
  }
  const steps: [typeof Speaker, string][] = [[Speaker, t('home.step1')], [QrCode, t('home.step2')], [Smartphone, t('home.step3')]];

  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4">
        <p className="poster text-3xl" aria-hidden="true">fiesta<span className="text-song">.</span></p>
        <LanguageSwitch />
      </header>
      {/* en el móvil las tarjetas van justo después del titular: quien llega desde un enlace quiere crear o entrar */}
      <main className="mx-auto grid max-w-6xl items-start gap-8 px-5 pt-6 pb-16 lg:grid-cols-[1.1fr_1fr] lg:gap-x-14 lg:pt-14">
        <section>
          <h1 className="poster text-[clamp(3.25rem,11vw,7rem)] leading-[.9] break-words">{t('home.title')}</h1>
          <p className="mt-5 max-w-[34ch] text-xl text-soft">{t('home.hero')}</p>
        </section>
        <ol aria-label={t('home.howItWorks')} className="grid gap-4 max-lg:order-2 lg:col-start-1">
            {steps.map(([Icon, text], i) => (
              <li key={i} className="flex items-center gap-4">
                <span className="grid size-12 shrink-0 place-items-center rounded-full bg-raised text-song-text"><Icon className="size-6" aria-hidden="true" /></span>
                <span className="text-lg">{text}</span>
              </li>
            ))}
        </ol>

        <div className="grid gap-5 max-lg:order-1 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <section aria-labelledby="host-title" className="slab rounded-xl p-6">
            {party ? <>
              <h2 id="host-title" tabIndex={-1} ref={confirmation} className="text-lg font-semibold outline-none">{t('home.yourCode')}</h2>
              <p className="poster mt-1 text-6xl tracking-wider uppercase">{party.code}</p>
              <p className="mt-5 font-semibold">{t('home.key')}</p>
              <code className="mt-1 block rounded-lg bg-song-ink/10 px-3 py-2 font-mono text-sm break-all">{party.hostKey}</code>
              <p className="mt-2">{t('home.warning')}</p>
              <div className="mt-5 flex flex-wrap gap-3">
                <Button asChild variant="ink" size="lg"><a href={party.url}><Play className="fill-current" aria-hidden="true" />{t('home.go')}</a></Button>
                <Button variant="inkline" size="lg" onClick={() => act(async () => { await copyText(party.hostKey); setCopied(true); })}>{copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}{t(copied ? 'home.copied' : 'home.copyKey')}</Button>
              </div>
            </> : <>
              <h2 id="host-title" className="poster text-4xl">{t('home.hostTitle')}</h2>
              <p className="mt-2 text-lg">{t('home.premium')}</p>
              {accounts === undefined ? <div className="mt-5 h-14" aria-busy="true" />
                : accounts ? <Button asChild variant="ink" size="lg" className="mt-5 w-full">
                  <a href={BASE + 'cuenta/'}>{t('account.account')}</a>
                </Button>
                : <Button variant="ink" size="lg" className="mt-5 w-full" disabled={busy}
                    onClick={() => act(async () => { setParty(await api<Party>('parties', 'POST', { lang })); })}>{t('home.create')}</Button>}
            </>}
          </section>

          <section aria-labelledby="join-title" className="rounded-xl bg-card p-6">
            <h2 id="join-title" className="poster text-4xl">{t('home.haveCode')}</h2>
            <form className="mt-4 grid gap-3" onSubmit={(e) => {
              e.preventDefault();
              void act(async () => { const id = code.trim().toLowerCase(); await api('parties/' + encodeURIComponent(id)); location.assign(BASE + 'p/' + id + '/'); });
            }}>
              <label htmlFor="party-code" className="font-semibold">{t('home.code')}</label>
              <Input id="party-code" value={code} required minLength={6} maxLength={6} autoCapitalize="off" autoComplete="off" spellCheck={false} enterKeyHint="go"
                onChange={(e) => setCode(e.target.value.replace(/\s/g, ''))} className="poster h-16 rounded-lg text-center text-4xl tracking-[.3em] uppercase md:text-4xl" />
              <Button variant="secondary" size="lg" disabled={busy}>{t('home.join')}</Button>
            </form>
            {error && <p role="alert" className="mt-3 font-semibold text-danger">{error}</p>}
          </section>
        </div>
      </main>
      <footer className="mx-auto max-w-6xl px-5 pb-8 text-soft">
        <a className="underline underline-offset-4 hover:text-foreground" href="https://github.com/OskarPont/fiesta-jukebox" rel="noopener">{t('home.github')}</a>
      </footer>
    </div>
  );
}

initPage('home');
createRoot(document.getElementById('root')!).render(<Home />);
