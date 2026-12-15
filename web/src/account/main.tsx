import '@/index.css';
import { useState, useEffect, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { LanguageSwitch } from '@/components/LanguageSwitch';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { BASE, api, ApiError } from '@/lib/api';
import { initPage, useT } from '@/lib/i18n';

interface Account {
  providers: string[];
  user: null | {
    email: string;
    password: boolean;
    identities: string[];
    sessions: { id: string; device: string; expires: number; current: boolean }[];
  };
}

window.addEventListener('hashchange', () => {
  if (location.hash) location.reload();
});
const query = new URLSearchParams(location.search);
const [link, token] = [...new URLSearchParams(location.hash.slice(1))][0] || [];
const finishing = !!token && ['register', 'reset', 'email'].includes(link);
history.replaceState(null, '', location.pathname + (query.has('profile') ? '?profile=1' : ''));

function App() {
  const { t, lang } = useT();
  const [data, setData] = useState<Account>();
  const [mode, setMode] = useState(finishing ? 'finish' : 'login');
  const [error, setError] = useState(query.has('error') ? t('account.error') : '');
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
      setError(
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
      setData(state);
      if (query.has('error')) setError(t('account.error'));
      else if (state.user && !finishing && !query.has('profile')) await panel();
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
        <Button disabled={busy} type="submit" variant={action === 'delete' ? 'destructive' : 'default'}>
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
          {t(u ? 'account.link' : 'account.provider')} {name}
        </a>
      </Button>
    );
  });
  return (
    <div className="mx-auto max-w-lg px-4 pb-14">
      <header className="flex items-center justify-between py-6">
        <a href={BASE} aria-label={t('account.back')} className="poster text-4xl">
          fiesta<span className="text-song">.</span>
        </a>
        <LanguageSwitch />
      </header>
      <main className="grid gap-5 rounded-3xl bg-card p-5 sm:p-8">
        <h1 className="poster text-5xl">{t('account.account')}</h1>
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
            <Button disabled={busy} variant="secondary" onClick={() => submit('revoke', { id: 'all' })}>
              {t('account.all')}
            </Button>
            <details>
              <summary className="cursor-pointer py-3 text-danger">{t('account.delete')}</summary>
              <p className="mb-4 text-soft">{t('account.warn')}</p>
              {form('delete', t('account.delete'), ['email'])}
            </details>
          </>
        ) : (
          data && (
            <>
              <div className="flex flex-wrap gap-2">
                {['login', 'register'].map((m) => (
                  <Button
                    variant={mode === m ? 'default' : 'secondary'}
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
                t(mode === 'login' ? 'account.panel' : mode === 'register' ? 'account.verify' : 'account.recover'),
                mode === 'login' ? ['email', 'password'] : ['email'],
              )}
              {mode === 'login' && (
                <Button
                  variant="ghost"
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
      </main>
    </div>
  );
}
initPage('home');
createRoot(document.getElementById('root')!).render(<App />);
