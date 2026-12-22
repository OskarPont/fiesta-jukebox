import { t } from '@/lib/i18n';
import { ChevronRight, CircleCheck, Music2, Plus, Speaker } from 'lucide-react';
import { Cover } from '@/components/bits';
import { Button } from '@/components/ui/button';
import { plural } from '@/lib/api';
import { Panel, Setup } from './Live';
import { day } from './util';

const details = (p: any) => `${day(p.startedAt)} · ${plural(p.songs, 'songs')}`;

export function Home({ st, onNew, onPast, onProfile }: { st: any; onNew: () => void; onPast: (id: string) => void; onProfile: () => void }) {
  const sp = st.admin.spotify; const last = st.admin.parties[0];
  if (!sp.configured || !sp.connected) return <Setup st={st} onSettings={onProfile} />;
  return (
    <div className="grid gap-5">
      <section className="slab rounded-xl p-6 sm:p-8 lg:p-12">
        <h2 className="poster max-w-[16ch] text-[clamp(3.5rem,8vw,7rem)] leading-[.95] break-words">{sp.userName ? t('admin.greeting', { name: sp.userName.split(" ")[0] }) : t('admin.readyToThrowAParty')}</h2>
        {sp.userName && <p className="mt-3 text-2xl font-semibold">{t('admin.readyToThrowAParty')}</p>}
        <div className="my-5 flex flex-wrap gap-2 font-semibold">
          <span className="inline-flex items-center gap-2 rounded-full bg-song-ink/10 px-3 py-1"><CircleCheck className="size-4 shrink-0" aria-hidden="true" />{t('admin.spotifyConnected')}</span>
          <span className="inline-flex min-w-0 items-center gap-2 rounded-full bg-song-ink/10 px-3 py-1"><Speaker className="size-4 shrink-0" aria-hidden="true" /><span className="break-words">{(st.player.status !== 'no_device' || st.admin.chosenDeviceId) && st.player.deviceName ? t('admin.speaker', { deviceName: st.player.deviceName }) : t('admin.noActiveSpeaker')}</span></span>
        </div>
        <Button size="lg" variant="ink" onClick={onNew}><Plus aria-hidden="true" />{t('admin.newParty')}</Button>
      </section>
      {last && <Panel title={t('admin.lastParty')}><div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center">
        <Cover src={last.songOfNight?.image} className="w-32 lg:w-40" />
        <div className="min-w-0 flex-1"><h3 className="poster text-4xl break-words">{last.name}</h3><p className="mt-1 text-soft">{details(last)}</p>
          <p className="mt-3 text-sm font-semibold">{t('common.songOfTheNight')}</p><p className="text-xl font-bold break-words">{last.songOfNight?.name || t('common.noLikesOrVotesYet')}</p>
        </div>
        <Button variant="secondary" onClick={() => onPast(last.id)}>{t('admin.viewRecap')}<ChevronRight aria-hidden="true" /></Button>
      </div>
      </Panel>}
    </div>
  );
}

export function Past({ parties, onOpen }: { parties: any[]; onOpen: (id: string) => void }) {
  return <Panel title={t('admin.pastParties')}>{parties.length ? <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
    {parties.map((p) => <li key={p.id}><button type="button" className="flex h-full w-full cursor-pointer items-center gap-3 rounded-lg border p-3 text-left hover:bg-raised focus-visible:ring-2 focus-visible:ring-ring" onClick={() => onOpen(p.id)}>
      {p.songOfNight?.image ? <Cover src={p.songOfNight.image} className="size-16" /> : <span className="grid size-16 shrink-0 place-items-center rounded-md bg-raised-2 text-soft"><Music2 aria-hidden="true" /></span>}
      <span className="min-w-0 flex-1"><b className="poster block text-2xl break-words">{p.name}</b><span className="text-sm text-soft">{details(p)}{p.likes != null && ` · ${plural(p.likes, 'likes')}`}</span></span>
      <ChevronRight className="size-5 shrink-0" aria-hidden="true" />
    </button></li>)}
  </ul> : <p>{t('admin.pastEmpty')}</p>}</Panel>;
}
