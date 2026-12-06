import { initPage, t, useT, type Message } from '@/lib/i18n';
import '@/index.css';
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MotionConfig } from 'motion/react';
import { toast } from 'sonner';
import { Toaster } from '@/components/ui/sonner';
import { api, ApiError, useLive } from '@/lib/api';
import { Join, type JoinInfo } from './Join';
import { Party } from './Party';

const EXPIRED = 'guest.sessionExpired';
const banned = (e: unknown) => e instanceof ApiError && e.code === 'banned';

function App() {
  useT();
  const [me, setMe] = useState<{ id: string; name: string } | null>(null);
  const [ready, setReady] = useState(false);
  const [info, setInfo] = useState<JoinInfo>({ notice: '', farewell: null, banned: false });

  const leave = (notice: Message, extra: Partial<JoinInfo> = {}) => { setMe(null); setInfo({ notice, farewell: null, banned: false, ...extra }); };
  useEffect(() => {
    api('me').then((r) => setMe(r.guest)).catch((e) => { if (banned(e)) leave(e.message, { banned: true }); }).finally(() => setReady(true));
  }, []);

  const { state, setState, online } = useLive({
    path: 'events?view=guest', enabled: !!me, probe: () => api('me'),
    onToast: (t) => {
      // solo lo que afecta a este invitado: con mucha gente, lo demás es ruido
      if (t.kind === 'skip' || t.kind === 'control' || (t.kind === 'now' && t.by === me?.id)) toast(t.text);
    },
    onKicked: async () => {
      if (state && !state.party.active) return;
      try { await api('me'); } catch (e) { if (banned(e)) { leave((e as Error).message, { banned: true }); return; } }
      leave({ key: 'guest.theHostRemovedYouFromTheParty' });
    },
    onUnauthorized: () => leave({ key: EXPIRED }),
  });

  useEffect(() => {
    if (!state) return;
    if (!state.party.active) leave({ key: 'guest.partyEnded' }, { farewell: state.farewell || null });
    else if (!state.me) leave({ key: EXPIRED });
  }, [state]);

  if (!ready) return null;
  if (!me) return <Join info={info} onJoin={(g) => { setInfo({ notice: '', farewell: null, banned: false }); setMe(g); }} onBanned={(m) => leave(m, { banned: true })} />;
  if (!state?.me) return <main className="grid min-h-dvh place-items-center text-soft" aria-busy="true">{t('guest.joining')}</main>;
  return <Party st={state} setState={setState} online={online} />;
}

initPage('guest');
createRoot(document.getElementById('root')!).render(
  <MotionConfig reducedMotion="user">
    <App />
    <Toaster position="bottom-center" duration={2800} visibleToasts={2} offset={{ bottom: 124 }} mobileOffset={{ bottom: 124 }} />
  </MotionConfig>,
);
