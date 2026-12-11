import '@/index.css';
import { createRoot } from 'react-dom/client';
import { BASE } from '@/lib/api';
import { initPage, t } from '@/lib/i18n';
import { finishConnect } from '@/lib/spotify-relay';

initPage('admin');
const root = createRoot(document.getElementById('root')!);
let back = BASE + 'inicio/';
root.render(<main className="p-8">{t('admin.connectingSpotify')}</main>);
finishConnect(BASE, url => { back = url; }).catch(e => {
  root.render(<main className="mx-auto max-w-lg space-y-4 p-8">
    <h1 className="poster text-4xl">{t('admin.spotify')}</h1>
    <p role="alert">{e instanceof Error && [t('admin.authorisationFailedTryAgain'), t('admin.spotifyConnectionFailed'),
      t('admin.youCancelledSpotifyAuthorisation')].includes(e.message) ? e.message : t('admin.spotifyConnectionFailed')}</p>
    <a className="underline" href={back}>{t('admin.backToFiesta')}</a>
  </main>);
});
