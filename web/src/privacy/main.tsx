import '@/index.css';
import '@/lib/song-color';
import { useEffect, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { Logo } from '@/components/bits';
import { LanguageSwitch } from '@/components/LanguageSwitch';
import { api, BASE } from '@/lib/api';
import { getLocale, initPage, useT } from '@/lib/i18n';
import { FACTS } from './facts';

// Página de privacidad: cuenta lo que hace el código. Los plazos salen de facts.ts y una prueba los compara con el servidor.
interface Server { accounts: boolean; contact: string | null; retentionDays: number | null; visitLogs: boolean }

const link = 'font-semibold underline underline-offset-4 hover:text-song-text';

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return <section aria-labelledby={id} className="grid gap-4 border-t pt-8">
    <h2 id={id} className="poster text-3xl lg:text-4xl">{title}</h2>
    {children}
  </section>;
}
const List = ({ items }: { items: string[] }) => <ul className="grid list-disc gap-3 pl-5 marker:text-song-text">
  {items.map((text) => <li key={text} className="pl-1 text-pretty">{text}</li>)}
</ul>;

function Privacy() {
  const { t } = useT();
  const [server, setServer] = useState<Server>();
  const [failed, setFailed] = useState(false);
  useEffect(() => { api<Server>('privacy').then(setServer, () => setFailed(true)); }, []);
  const accounts = server?.accounts;
  const parties = t('privacy.host5', { n: FACTS.parties, days: FACTS.namesDays });
  const cookies: [string, string, string][] = [
    ...(accounts ? [['fiesta_session', t('privacy.cookieSession'), t('privacy.days', { n: FACTS.sessionDays })]] as [string, string, string][]
      : [['fiesta_admin', t('privacy.cookieAdmin'), t('privacy.days', { n: FACTS.sessionDays })]] as [string, string, string][]),
    ['fiesta_guest', t('privacy.cookieGuest'), t('privacy.hours', { n: FACTS.guestHours })],
    ...(accounts ? [['fiesta_tv', t('privacy.cookieTv'), t('privacy.days', { n: FACTS.tvDays })], ['fiesta_flow_…', t('privacy.cookieFlow'), t('privacy.minutes', { n: FACTS.flowMinutes })]] as [string, string, string][] : []),
  ];
  const contact = server?.contact;
  const href = contact && (/^https:\/\//.test(contact) ? contact : /^[^\s@]+@[^\s@]+$/.test(contact) ? 'mailto:' + contact : null);
  return (
    <div className="mx-auto flex min-h-dvh max-w-3xl flex-col px-4 lg:px-8">
      <header className="flex items-center justify-between gap-4 py-4">
        <a href={BASE + 'inicio/'} aria-label={t('account.back')}><Logo className="text-3xl" /></a>
        <LanguageSwitch />
      </header>
      <main className="grid flex-1 content-start gap-10 pt-6 pb-16 text-lg lg:pt-10">
        <div>
          <h1 className="poster text-[clamp(3.25rem,14vw,6rem)] leading-[.9]">{t('privacy.title')}</h1>
          <p className="mt-4 text-xl text-pretty text-soft">{t('privacy.lead')}</p>
        </div>
        {failed && <p role="alert" className="font-semibold text-danger">{t('common.somethingWentWrongTryAgain')}</p>}
        {server && <>
          <section aria-labelledby="spotify" className="slab grid gap-4 rounded-xl p-5 sm:p-8">
            <h2 id="spotify" className="poster text-4xl lg:text-5xl">{t('privacy.spotifyTitle')}</h2>
            <p className="text-pretty">{t('privacy.spotify1')}</p>
            <p className="text-pretty">{t('privacy.spotify2')}</p>
            <p className="text-pretty">{t('privacy.spotify3')}{' '}
              <a className="font-semibold underline underline-offset-4" href="https://www.spotify.com/account/apps/" target="_blank" rel="noopener">{t('privacy.spotifyApps')}</a>.</p>
          </section>

          <Section id="guests" title={t('privacy.guestTitle')}>
            <List items={[t('privacy.guest1'), t('privacy.guest2'), t('privacy.guest3'), t('privacy.guest6', { days: FACTS.namesDays }), t('privacy.guest4', { days: FACTS.namesDays }),
              t('privacy.guest5', { n: FACTS.parties }), t('privacy.guest7', { hours: FACTS.idleHours })]} />
          </Section>

          <Section id="hosts" title={t('privacy.hostTitle')}>
            {accounts
              ? <><List items={[t('privacy.host1'), t('privacy.host2'), t('privacy.host3', { days: FACTS.sessionDays, minutes: FACTS.linkMinutes }), t('privacy.hostTv', { days: FACTS.tvDays, minutes: FACTS.tvMinutes }), t('privacy.host4'), parties]} />
                <p className="text-pretty">{t('privacy.host6')}</p>
                <p className="text-pretty">{t('privacy.host7', { days: FACTS.accountDays })}</p></>
              : <List items={[t('privacy.hostKey'), t('privacy.host4'), parties]} />}
          </Section>

          <Section id="browser" title={t('privacy.browserTitle')}>
            <p className="text-pretty">{t('privacy.browser1')}</p>
            <dl className="grid gap-4">
              {cookies.map(([name, use, time]) => <div key={name}>
                <dt className="font-semibold"><code className="font-mono text-base">{name}</code> · {time}</dt>
                <dd className="text-pretty text-soft">{use}</dd>
              </div>)}
            </dl>
            <p className="text-pretty">{t('privacy.browser2')}</p>
          </Section>

          <Section id="others" title={t('privacy.othersTitle')}>
            <List items={[t('privacy.others1'), ...(accounts ? [t('privacy.others2'), t('privacy.others3')] : [])]} />
          </Section>

          <Section id="server" title={t('privacy.serverTitle')}>
            <List items={[t('privacy.server1'), t(server.visitLogs ? 'privacy.server2' : 'privacy.server2NoVisits'),
              server.retentionDays ? t('privacy.server3', { n: server.retentionDays }) : t('privacy.server3Unknown')]} />
          </Section>

          <Section id="count" title={t('privacy.countTitle')}><p className="text-pretty">{t('privacy.count')}</p></Section>

          <Section id="contact" title={t('privacy.contactTitle')}>
            <p className="text-pretty">{contact
              ? <>{t('privacy.contact')}{' '}{href ? <a className={link + ' break-all'} href={href} rel="noopener">{contact.replace(/^https:\/\//, '')}</a> : contact}.</>
              : t('privacy.contactUnknown')}</p>
            <p className="text-pretty">{t('privacy.authority')}</p>
          </Section>
          <p className="text-base text-soft">{t('privacy.updated', { date: new Date(FACTS.updated + 'T12:00:00').toLocaleDateString(getLocale(), { day: 'numeric', month: 'long', year: 'numeric' }) })}</p>
        </>}
      </main>
    </div>
  );
}

initPage('privacy');
createRoot(document.getElementById('root')!).render(<Privacy />);
