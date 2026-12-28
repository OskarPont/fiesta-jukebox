import '@/index.css';
import '@/lib/song-color';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Check, Copy, Play } from 'lucide-react';
import { Swap } from '@/components/motion';
import { Button } from '@/components/ui/button';
import { Logo } from '@/components/bits';
import { LanguageSwitch } from '@/components/LanguageSwitch';
import { api, BASE, copyText } from '@/lib/api';
import { initPage, useT } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import phoneEn from '../../../docs/screenshots/en/guest-party.png';
import phoneEs from '../../../docs/screenshots/es/guest-party.png';

// Portada del modo público, para quien va a una fiesta y para quien la organiza.
interface Access { accounts: boolean; signedIn: boolean }
interface Party { code: string; hostKey: string; url: string }

function Home() {
  const { t, lang } = useT();
  const [access, setAccess] = useState<Access>();
  const [settled, setSettled] = useState(false);
  const [party, setParty] = useState<Party>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const loadAccess = useCallback(async () => { const a = await api<Access>('access'); setAccess(a); return a; }, []);
  useEffect(() => { loadAccess().catch(() => {}).finally(() => setSettled(true)); }, [loadAccess]);
  const confirmation = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (party) confirmation.current?.focus(); }, [party]);

  const hostUrl = (a: Access) => BASE + (a.signedIn ? 'panel/' : 'cuenta/?new=1');
  // sin saber si hay cuentas (falló la carga), se vuelve a preguntar al pulsar
  async function host() {
    setBusy(true); setError('');
    let known = access;
    try {
      known ??= await loadAccess();
      if (known.accounts) location.assign(hostUrl(known));
      else setParty(await api<Party>('parties', 'POST', { lang }));
    } catch (e) { setError(known && e instanceof Error ? e.message : t('home.hostFailed')); }
    finally { setBusy(false); }
  }
  const steps = ['home.step1', 'home.step2', 'home.step3'] as const;
  return (
    <div className="mx-auto flex min-h-dvh max-w-7xl flex-col px-4 lg:px-8">
      <header className="flex min-h-19 items-center gap-2 py-4">
        <Logo className="mr-auto text-3xl sm:text-4xl" />
        <Button asChild variant="ghost" className="hidden sm:inline-flex"><a href={BASE + 'unirse/'}>{t('home.join')}</a></Button>
        {access?.accounts && <Button asChild variant="secondary"><a href={BASE + (access.signedIn ? 'panel/' : 'cuenta/')}>{t(access.signedIn ? 'home.panel' : 'account.login')}</a></Button>}
        <div className="max-sm:hidden"><LanguageSwitch /></div>
      </header>

      <main className="grid flex-1 content-start gap-14 pb-10 lg:gap-20">
        {party ? <section aria-labelledby="host-title" className="w-full max-w-xl justify-self-center rounded-xl bg-card p-5 sm:p-8">
          <h1 id="host-title" tabIndex={-1} ref={confirmation} className="text-lg font-semibold outline-none">{t('home.yourCode')}</h1>
          <p className="poster mt-1 text-6xl tracking-wider uppercase">{party.code}</p>
          <p className="mt-5 font-semibold">{t('home.key')}</p>
          <code className="mt-1 block rounded-lg bg-raised px-3 py-2 font-mono text-sm break-all">{party.hostKey}</code>
          <p className="mt-2">{t('home.warning')}</p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Button asChild variant="song" size="lg"><a href={party.url}><Play className="fill-current" aria-hidden="true" />{t('home.go')}</a></Button>
            <Button variant="secondary" size="lg" onClick={() => copyText(party.hostKey).then(() => setCopied(true), () => setError(t('common.somethingWentWrongTryAgain')))}><Swap on={copied} off={<><Copy aria-hidden="true" />{t('home.copyKey')}</>}><Check aria-hidden="true" />{t('home.copied')}</Swap></Button>
          </div>
          {error && <p role="alert" className="mt-3 font-semibold text-danger">{error}</p>}
        </section>
        : <section aria-labelledby="title" className="slab grid gap-10 overflow-hidden rounded-xl px-5 pt-7 sm:px-10 sm:pt-12 md:grid-cols-[minmax(0,1fr)_auto] lg:gap-16 lg:px-16 lg:pt-16">
          <div className="md:self-center md:pb-12 lg:pb-16">
            <h1 id="title" className="poster text-[clamp(3.25rem,14vw,4.5rem)] leading-[.9] lg:text-[clamp(4.5rem,7vw,6rem)]">{t('home.headline')}</h1>
            <p className="mt-5 max-w-[34ch] text-lg text-pretty lg:text-2xl">{t('home.sub')}</p>
            <div className="mt-7 grid gap-3 sm:flex sm:flex-wrap">
              <Button asChild variant="ink" size="lg"><a href={BASE + 'unirse/'}>{t('home.join')}</a></Button>
              {access?.accounts
                ? <Button asChild variant="inkline" size="lg"><a href={hostUrl(access)}>{t(access.signedIn ? 'home.goPanel' : 'home.create')}</a></Button>
                : <Button variant="inkline" size="lg" className={cn(!settled && 'invisible')} disabled={busy} onClick={host}>{t('home.create')}</Button>}
            </div>
            {error && <p role="alert" className="mt-4 rounded-lg border-2 border-current p-3 font-semibold">{error}</p>}
          </div>
          <img src={lang === 'es' ? phoneEs : phoneEn} alt={t('home.phoneAlt')} width={780} height={1688}
            className="mx-auto -mb-40 h-auto w-64 rounded-[2rem] border-8 border-foreground bg-background md:-mb-28 lg:w-80" />
        </section>}

        <section aria-labelledby="how" className="grid gap-6 lg:grid-cols-[1fr_2fr] lg:gap-16">
          <h2 id="how" className="poster text-4xl lg:text-6xl">{t('home.howItWorks')}</h2>
          <div>
            <ol>{steps.map((key, i) => <li key={key} className="flex items-start gap-5 border-t py-5 first:border-0 first:pt-0">
              <span className="poster w-8 shrink-0 text-5xl text-song tabular-nums" aria-hidden="true">{i + 1}</span>
              <span className="min-w-0"><b className="block text-xl lg:text-2xl">{t(key)}</b>
                <span className="mt-1 block max-w-[60ch] text-lg text-pretty text-soft">{t(`${key}Text`)}</span></span>
            </li>)}</ol>
          </div>
        </section>
      </main>
      <footer className="flex flex-wrap items-center justify-between gap-2 border-t py-4 text-soft">
        <a className="inline-flex min-h-11 items-center underline underline-offset-4 hover:text-foreground" href="https://github.com/OskarPont/fiesta-jukebox" rel="noopener">{t('home.github')}</a>
        <a className="inline-flex min-h-11 items-center underline underline-offset-4 hover:text-foreground sm:mr-auto sm:ml-6" href={BASE + 'privacidad/'}>{t('privacy.title')}</a>
        <div className="sm:hidden"><LanguageSwitch /></div>
      </footer>
    </div>
  );
}

initPage('home');
createRoot(document.getElementById('root')!).render(<Home />);
