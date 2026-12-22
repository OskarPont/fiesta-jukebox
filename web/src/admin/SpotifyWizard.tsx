import { useEffect, useRef, useState } from 'react';
import { Copy, ExternalLink, Link2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api, BASE, copyText, store } from '@/lib/api';
import { t } from '@/lib/i18n';
import { clientKey, connect, type RelayConfig } from '@/lib/spotify-relay';
import { issues, isIssue, registrationKey, validClientId, wizardStepKey } from '@/lib/spotify-setup';
import { fail } from './util';

const titles = ['wizard.before', 'wizard.create', 'wizard.id', 'wizard.connect'] as const;
// nombres cortos para la barra de pasos (los largos partían «Conecta tu cuenta» en dos líneas)
const short = ['wizard.short1', 'wizard.short2', 'wizard.short3', 'wizard.short4'] as const;

export function SpotifyWizard({ sp, initialStep, connectedId }: { sp: RelayConfig; initialStep?: number; connectedId?: string }) {
  const [issue, setIssue] = useState(() => {
    const code = new URLSearchParams(location.search).get('spotifyError');
    return isIssue(code) ? code : store.get(registrationKey) ? 'registration' : null;
  });
  const [id, setId] = useState(() => connectedId || sp.clientId || store.get(clientKey) || '');
  const valid = validClientId(id, sp.mock);
  const [step, setStep] = useState(() => {
    const saved = issue ? issues[issue].step : initialStep ?? Number(store.get(wizardStepKey));
    if (saved === 4 && !valid) return 3;
    return [1, 2, 3, 4].includes(saved) ? saved : 1;
  });
  const [copied, setCopied] = useState('');
  const [busy, setBusy] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(!!initialStep || !!issue);
  useEffect(() => {
    store.set(wizardStepKey, String(step));
    if (moved.current) heading.current?.focus();
  }, [step]);
  useEffect(() => {
    const url = new URL(location.href);
    if (url.searchParams.has('spotifyError')) {
      url.searchParams.delete('spotifyError');
      url.searchParams.delete('spotifyStep');
      history.replaceState(null, '', url);
    }
  }, []);
  const move = (next: number) => {
    moved.current = true;
    setIssue(null);
    setStep(next);
  };
  const fields = [
    { label: t('wizard.name'), value: t('wizard.appName') },
    { label: t('wizard.description'), value: t('wizard.appDescription') },
    { label: t('wizard.uri'), value: sp.redirectUri },
  ];
  async function start() {
    setBusy(true);
    store.set(clientKey, id.trim());
    try {
      if (sp.accounts) await api('admin/client-id','POST',{clientId:id.trim()});
      await connect(sp, id.trim());
    }
    catch { setIssue('generic'); setBusy(false); }
  }
  return <div className="slab grid min-w-0 gap-4 rounded-lg p-4 sm:p-6">
    {issue && <p role="alert" className="rounded-lg border-2 border-current p-3 font-semibold">{t(issues[issue].message)}</p>}
    <ol className="grid grid-cols-4 gap-2">
      {titles.map((title, i) => <li key={title} aria-current={step === i + 1 ? 'step' : undefined}
        className={'flex min-h-9 items-center justify-center gap-1.5 rounded-md border border-song-ink px-2 py-1 text-center text-sm leading-tight font-bold ' + (step === i + 1 ? 'bg-song-ink text-song' : '')}>
        {/* el nombre del paso se ve desde tablet; en el móvil solo el número (y el nombre para lectores de pantalla) */}
        <span className="text-base">{i + 1}</span>{' '}<span className="whitespace-nowrap max-md:sr-only">{t(short[i])}</span>
      </li>)}
    </ol>
    <section key={step} aria-labelledby="spotify-step" className="grid min-w-0 gap-3">
      <h3 ref={heading} id="spotify-step" tabIndex={-1} className="poster text-3xl">{t(titles[step - 1])}</h3>
      {step === 1 && <>
        <p>{t('wizard.premium')}</p>
        <Button asChild variant="ink" className="h-auto min-h-11 w-fit max-w-full py-2 whitespace-normal">
          <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noopener"><ExternalLink />{t('wizard.open')}</a>
        </Button>
        <p>{t('wizard.login')}</p>
        <p className="font-semibold">{t('wizard.computerTip')}</p>
      </>}
      {step === 2 && <>
        <p>{t('wizard.fill')}</p>
        <p>{t('wizard.existing')}</p>
        <div className="grid min-w-0 gap-4 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="grid min-w-0 gap-3">
            {fields.map(({ label, value }) => <div key={label} className="border-t border-song-ink/40 pt-2">
              <strong>{label}</strong><div className="flex flex-wrap items-center justify-between gap-2">
                <code className="min-w-0 break-all">{value}</code>
                <Button size="sm" variant="inkline" aria-label={t('wizard.copyField', { field: label })} onClick={async () => {
                  try { await copyText(value); setCopied(label); toast.success(t('admin.copied')); } catch (e) { fail(e); }
                }}><Copy />{t('admin.copy')}</Button>
              </div></div>)}
            <strong>{t('wizard.exact')}</strong>
          </div>
          <div aria-hidden="true" lang="en" className="grid min-w-0 grid-cols-[minmax(0,1fr)] max-md:hidden content-start gap-2 self-start rounded-lg bg-background p-3 text-sm text-foreground">
            {fields.map(({ label, value }) => <div key={label}>{label}<div className={'truncate rounded border px-2 py-1 ' +
              (label === copied ? 'border-song bg-song text-song-ink' : 'bg-raised')}>{value}</div></div>)}
            <span>☑ {t('wizard.termsLabel')}</span><b className="w-fit rounded-full bg-song px-3 text-song-ink">{t('wizard.save')}</b>
          </div>
        </div>
        <p>{t('wizard.api')}</p><p>{t('wizard.terms')}</p>
      </>}
      {step === 3 && <>
        <p>{t('wizard.findId')}</p>
        {sp.mock && <p>{t('wizard.mockId')}</p>}
        <label className="grid min-w-0 gap-1 font-semibold">{t('admin.clientId')}
          <Input className="bg-background text-foreground dark:bg-background" spellCheck={false} autoCapitalize="none" autoComplete="off" value={id}
            aria-invalid={!!id && !valid} aria-describedby={id && !valid ? 'client-id-error' : undefined}
            onChange={e => { const value = e.target.value.trim(); setId(value); store.set(clientKey, value); }} />
        </label>
        {id && !valid && <p id="client-id-error" role="alert">{t('wizard.invalidId')}</p>}
      </>}
      {step === 4 && <><p>{t('wizard.permissions')}{' '}
        <a className="font-semibold underline underline-offset-4" href={BASE + '../../privacidad/'} target="_blank" rel="noopener">{t('privacy.title')}</a></p><p className="border-l-4 border-song-ink pl-3">{t('wizard.invalidClient')}</p></>}
      <div className="mt-2 flex flex-wrap gap-2">
        {step > 1 && <Button variant="inkline" onClick={() => move(step - 1)}>{t('wizard.back')}</Button>}
        {step < 4 ? <Button variant="ink" disabled={step === 3 && !valid} onClick={() => move(step + 1)}>{t('wizard.next')}</Button> :
          <Button size="lg" variant="ink" disabled={!valid || busy} onClick={start}><Link2 />{t('admin.connectSpotify')}</Button>}
      </div>
    </section>
  </div>;
}
