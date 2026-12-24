import '@/index.css';
import '@/lib/song-color';
import { useState, useEffect, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { QrCode, Smartphone, Speaker } from 'lucide-react';
import { LanguageSwitch } from '@/components/LanguageSwitch';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { BASE, api, ApiError } from '@/lib/api';
import { initPage, useT } from '@/lib/i18n';
import { FACTS } from '@/privacy/facts';

interface Account {
  providers: string[];
  user: null | {
    email: string;
    password: boolean;
    identities: string[];
    sessions: { id: string; device: string; expires: number; current: boolean }[];
    tvs: { id: string; linked: number }[];
  };
}

window.addEventListener('hashchange', () => {
  if (location.hash) location.reload();
});
const query = new URLSearchParams(location.search);
const [link, token] = [...new URLSearchParams(location.hash.slice(1))][0] || [];
const finishing = !!token && ['register', 'reset', 'email'].includes(link);
history.replaceState(null, '', location.pathname + (query.has('profile') ? '?profile=1' : ''));

// logotipos que piden las guías de «Iniciar sesión con…» de cada proveedor
const Logo = ({ provider }: { provider: string }) => provider === 'google'
  ? <svg viewBox="0 0 18 18" className="size-5" aria-hidden="true">
      <path fill="#4285F4" d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844a4.14 4.14 0 0 1-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.874 2.684-6.615z" />
      <path fill="#34A853" d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z" />
      <path fill="#FBBC05" d="M3.964 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.042l3.007-2.332z" />
      <path fill="#EA4335" d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z" />
    </svg>
  : <svg viewBox="0 0 24 24" className="size-5 fill-current" aria-hidden="true">
      <path d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701" />
    </svg>;

function App() {
  const { t, lang } = useT();
  const [data, setData] = useState<Account>();
  const [mode, setMode] = useState(finishing ? 'finish' : query.has('new') ? 'register' : 'login');
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  async function panel() {
    const result = await api('parties', 'POST', {});
    location.replace(result.url);
  }
  async function run(fn: () => Promise<void>) {
    setError('');
    setNote('');
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 0;
      // 429 también es «no caben más anfitriones»: eso lo explica el servidor
      setError(e instanceof ApiError && e.code === 'full' ? e.message :
        t(
          status === 429
            ? 'account.limit'
            : status === 401
              ? 'account.denied'
              : status === 400
                ? 'account.invalid'
                : 'account.retry',
        ),
      );
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void run(async () => {
      const state = await api<Account>('account');
      if (query.has('error')) setError(t('account.error'));
      // con sesión abierta se va directo al panel; el perfil solo se enseña si se pide o si el panel falla
      else if (state.user && !finishing && !query.has('profile')) {
        try { await panel(); return; }
        catch (e) { setData(state); throw e; }
      }
      setData(state);
    });
  }, []);
  const u = data?.user;
  async function submit(action: string, body: Record<string, string>) {
    await run(async () => {
      await api('account/' + action, 'POST', body);
      if (action === 'register' || action === 'forgot' || action === 'email') {
        setNote(t('account.sent'));
        return;
      }
      if (action === 'login' || action === 'finish') {
        await panel();
        return;
      }
      const state = await api<Account>('account');
      if (!state.user) {
        location.replace(BASE + 'cuenta/');
        return;
      }
      setData(state);
      setNote(t('account.updated'));
    });
  }
  function form(action: string, label: string, fields: ('email' | 'new' | 'password')[]) {
    return (
      <form
        key={action}
        className="grid gap-4"
        onSubmit={(e: FormEvent<HTMLFormElement>) => {
          e.preventDefault();
          const f = e.currentTarget;
          const body = Object.fromEntries(new FormData(f)) as Record<string, string>;
          if (action === 'finish') body.token = token;
          void submit(action, body);
          f.reset();
        }}
      >
        {fields.map((v) => (
          <label key={v} className="grid gap-2 font-semibold">
            {t(v === 'email' ? 'account.email' : v === 'new' ? 'account.new' : 'account.password')}
            <Input
              required
              type={v === 'email' ? 'email' : 'password'}
              name={v === 'email' ? 'email' : 'password'}
              minLength={v === 'new' ? 10 : undefined}
              maxLength={v === 'email' ? 254 : 512}
              autoComplete={v === 'email' ? 'email' : v === 'new' ? 'new-password' : 'current-password'}
              className="h-12 px-4"
            />
          </label>
        ))}
        <Button disabled={busy} type="submit" variant={action === 'delete' ? 'destructive' : 'default'} className="h-auto min-h-11 py-2 whitespace-normal">
          {label}
        </Button>
      </form>
    );
  }
  const providers = data?.providers.map((p) => {
    const linked = u?.identities.includes(p);
    const name = p === 'google' ? 'Google' : 'Apple';
    if (linked)
      return (
        <Button
          key={p}
          variant="secondary"
          disabled={busy || (!u?.password && u?.identities.length === 1)}
          onClick={() => submit('unlink', { provider: p })}
        >
          {t('account.unlink')} {name}
        </Button>
      );
    return (
      <Button key={p} asChild variant="secondary">
        <a href={BASE + 'cuenta/' + p + (u ? '?link=1' : '')}>
          <Logo provider={p} />{t(u ? 'account.link' : 'account.provider')} {name}
        </a>
      </Button>
    );
  });
  const guestView = !u && mode !== 'finish';
  // hasta saber si hay sesión no se enseña nada: con ella se pasa al panel
  const loading = !data && !error && !finishing;
  const steps = [[Speaker, 'home.step1'], [QrCode, 'home.step2'], [Smartphone, 'home.step3']] as const;
  return (
    <div className={'mx-auto px-4 pb-14 ' + (guestView ? 'max-w-lg lg:max-w-5xl' : 'max-w-lg')}>
      <header className="flex items-center justify-between py-6">
        <a href={BASE} aria-label={t('account.back')} className="poster text-4xl">
          fiesta<span className="text-song">.</span>
        </a>
        <LanguageSwitch />
      </header>
      {loading ? <main aria-busy="true" /> : <main className={guestView ? 'grid items-center gap-8 lg:grid-cols-2 lg:gap-14 lg:pt-8' : ''}>
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5 rounded-3xl bg-card p-5 sm:p-8 lg:order-2">
        <h1 className="poster text-5xl">{t(guestView ? 'home.hostTitle' : 'account.account')}</h1>
        {error && (
          <p role="alert" className="text-danger">
            {error}
          </p>
        )}
        {note && (
          <p role="status" className="text-song-text">
            {note}
          </p>
        )}
        {mode === 'finish' ? (
          <>
            {form('finish', t(link === 'email' ? 'account.confirm' : 'account.save'), link === 'email' ? [] : ['new'])}
            <a className="underline" href={BASE + 'cuenta/'}>
              {t('account.login')}
            </a>
          </>
        ) : u ? (
          <>
            <p className="break-all text-soft">{u.email}</p>
            <Button onClick={() => run(panel)} disabled={busy}>
              {t('account.panel')}
            </Button>
            {providers}
            {form('email', t('account.change'), ['email'])}
            {form('password', t('account.save'), ['new'])}
            <h2 className="poster text-3xl">{t('account.sessions')}</h2>
            {u.sessions.map((s) => (
              <div key={s.id} className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  {s.device} {s.current && ' · ' + t('account.current')}
                  <p className="text-sm text-soft">
                    {t('account.expires')} {new Date(s.expires).toLocaleDateString(lang)}
                  </p>
                </div>
                <Button variant="secondary" disabled={busy} onClick={() => submit('revoke', { id: s.id })}>
                  {t('account.revoke')}
                </Button>
              </div>
            ))}
            {u.tvs.map((tv) => (
              <div key={tv.id} className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  {t('account.tv')}
                  <p className="text-sm text-soft">{t('account.tvSince', { date: new Date(tv.linked).toLocaleDateString(lang) })}</p>
                </div>
                <Button variant="secondary" disabled={busy} onClick={() => submit('revoke', { id: tv.id })}>
                  {t('account.tvUnlink')}
                </Button>
              </div>
            ))}
            <Button disabled={busy} variant="secondary" onClick={() => submit('revoke', { id: 'all' })}>
              {t('account.all')}
            </Button>
            <details>
              <summary className="cursor-pointer py-3 text-danger">{t('account.delete')}</summary>
              <p className="mb-4 text-soft">{t('account.warn')}</p>
              {form('delete', t('account.delete'), ['email'])}
            </details>
            <p className="text-soft">{t('account.expiry', { days: FACTS.accountDays })}</p>
          </>
        ) : (
          data && (
            <>
              <div role="group" aria-label={t('account.account')} className="flex gap-1 rounded-full bg-raised p-1">
                {['login', 'register'].map((m) => (
                  <Button
                    variant={mode === m ? 'default' : 'ghost'}
                    className="flex-auto px-2 text-[15px] sm:flex-1 sm:text-base"
                    aria-pressed={mode === m}
                    key={m}
                    onClick={() => {
                      setMode(m);
                      setNote('');
                      setError('');
                    }}
                  >
                    {t(m === 'login' ? 'account.login' : 'account.register')}
                  </Button>
                ))}
              </div>
              {providers}
              {!!providers?.length && <p className="text-center text-soft">{t('account.or')}</p>}
              {mode === 'register' && <p className="text-soft">{t('account.info')}</p>}
              {form(
                mode,
                t(mode === 'login' ? 'account.enter' : mode === 'register' ? 'account.verify' : 'account.recover'),
                mode === 'login' ? ['email', 'password'] : ['email'],
              )}
              {mode === 'login' && (
                <Button
                  variant="ghost"
                  className="h-auto min-h-11 py-2 whitespace-normal"
                  onClick={() => {
                    setMode('forgot');
                    setError('');
                  }}
                >
                  {t('account.forgot')}
                </Button>
              )}
            </>
          )
        )}
      </div>
      {guestView && <section aria-labelledby="how" className="grid gap-5">
        <h2 id="how" className="poster text-3xl lg:text-5xl">{t('home.howItWorks')}</h2>
        <ol className="grid gap-4">
          {steps.map(([Icon, key]) => <li key={key} className="flex items-start gap-4">
            <span className="grid size-12 shrink-0 place-items-center rounded-full bg-raised text-song-text"><Icon className="size-6" aria-hidden="true" /></span>
            <span className="min-w-0"><b className="block text-lg">{t(key)}</b><span className="text-pretty text-soft">{t(`${key}Text`)}</span></span>
          </li>)}
        </ol>
        <p className="text-soft">{t('account.guest')}{' '}
          <a className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4 hover:text-foreground" href={BASE + 'unirse/'}>{t('home.join')}</a></p>
      </section>}
      </main>}
      <footer className="mt-auto pt-6 text-soft"><a className="inline-flex min-h-11 items-center underline underline-offset-4 hover:text-foreground" href={BASE + 'privacidad/'}>{t('privacy.title')}</a></footer>
    </div>
  );
}
initPage('account');
createRoot(document.getElementById('root')!).render(<App />);
