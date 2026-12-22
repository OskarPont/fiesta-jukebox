import { LanguageSwitch } from '@/components/LanguageSwitch';
import { messageText, t, type Message } from '@/lib/i18n';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { motion, useAnimationControls } from 'motion/react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Carousel, CarouselContent, CarouselItem } from '@/components/ui/carousel';
import { NumberTicker } from '@/components/ui/number-ticker';
import { Cover, Eq, Logo } from '@/components/bits';
import { useSongColor } from '@/lib/song-color';
import { api, API, ApiError, BASE, artists, likesVotes, store } from '@/lib/api';

export interface JoinInfo { notice: Message; farewell: any; banned: boolean }

/** El PIN de la URL del QR se lee una vez y se borra de la barra de direcciones. */
const pinFromUrl = (() => {
  const p = new URLSearchParams(location.search).get('p');
  if (!p) return '';
  history.replaceState(null, '', location.pathname);
  return p.replace(/\D/g, '').slice(0, 4);
})();

export function Join({ info, onJoin, onBanned }: { info: JoinInfo; onJoin: (g: any) => void; onBanned: (m: string) => void }) {
  const [party, setParty] = useState<any>(null);
  const [pin, setPin] = useState(pinFromUrl);
  const [name, setName] = useState(store.get('fiesta.name') || '');
  const [error, setError] = useState<Message>('');
  const [busy, setBusy] = useState(false);
  const shake = useAnimationControls();
  const nameRef = useRef<HTMLInputElement>(null);
  const pinRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (party?.ended) return;
    let alive = true;
    const load = () => api('party').then((p) => alive && setParty(p)).catch((e) => {
      if (alive && e instanceof ApiError && e.code === 'party_ended') setParty({ ended: e.message });
    });
    load();
    const t = setInterval(load, 15000);
    return () => { alive = false; clearInterval(t); };
  }, [info, party?.ended]);

  const needsPin = party?.needsPin !== false;
  const active = !!party?.active && !info.banned;
  useEffect(() => { if (active) (!needsPin || pin.length === 4 ? nameRef : pinRef).current?.focus({ preventScroll: true }); }, [active]);
  const farewell = active ? null : info.farewell || party?.farewell;
  useSongColor(farewell?.songOfNight?.image);

  const fail = (m: Message) => { setError(m); shake.start({ x: [0, -9, 9, -6, 6, 0], transition: { duration: 0.36 } }); };
  async function submit(e: FormEvent) {
    e.preventDefault();
    const n = name.trim();
    if (needsPin && !/^\d{4}$/.test(pin)) return fail({ key: 'guest.enterThe4DigitPin' });
    if (!n) return fail({ key: 'guest.enterYourName' });
    setError(''); setBusy(true);
    try {
      const r = await api('join', 'POST', needsPin ? { pin, name: n } : { name: n });
      store.set('fiesta.name', n);
      onJoin(r.guest);
    } catch (err: any) {
      if (err.code === 'banned') return onBanned(err.message);
      fail(err.message);
      if (err.code === 'party_ended') setParty({ ended: err.message });
      if (err.code === 'no_party') setParty({ active: false });
    } finally { setBusy(false); }
  }

  if (farewell) return <Farewell f={farewell} />;

  return (
    <main className="mx-auto flex min-h-dvh max-w-[34rem] flex-col lg:grid lg:max-w-none lg:grid-cols-2">
      <header className="slab flex flex-1 flex-col justify-end rounded-b-[2rem] px-6 pt-[max(2rem,env(safe-area-inset-top))] pb-8 lg:rounded-r-[2rem] lg:rounded-bl-none lg:p-14">
        <motion.h1 initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 140, damping: 18 }} className="poster text-[clamp(5rem,29vw,10rem)] leading-[.8] lg:text-[clamp(10rem,15vw,15rem)]">fiesta.</motion.h1>
        <p className="mt-5 text-xl leading-snug font-semibold lg:max-w-[32ch] lg:text-2xl">
          {active && party.name ? <>{t('guest.invitation')}<strong className="font-extrabold">{party.name}</strong>{t('guest.youPickTheMusic')}</> : t('guest.joinTagline')}
        </p>
      </header>
      <div className="px-6 pt-7 pb-[max(1.75rem,env(safe-area-inset-bottom))] lg:mx-auto lg:w-full lg:max-w-md lg:self-center">
        <p role="status" className="mb-5 rounded-lg bg-raised px-4 py-3 font-semibold empty:hidden">{messageText(info.notice)}</p>
        {active && (
          <motion.form animate={shake} onSubmit={submit} noValidate autoComplete="off" className="flex flex-col gap-5">
            {needsPin && <label className="block">
              <span className="mb-2 block font-semibold">{t('guest.partyPin')}</span>
              <span className="relative block">
                <input ref={pinRef} value={pin} onChange={(e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 4); setPin(v); if (v.length === 4) nameRef.current?.focus(); }}
                  inputMode="numeric" pattern="[0-9]*" maxLength={4} autoComplete="off" aria-describedby="joinError" aria-invalid={!!error}
                  className="peer absolute inset-0 z-10 w-full cursor-text bg-transparent text-transparent caret-transparent outline-none" />
                <span aria-hidden="true" className="grid grid-cols-4 gap-2.5 [--cur:var(--line)] peer-focus-visible:[--cur:var(--song)]">
                  {[0, 1, 2, 3].map((i) => (
                    <span key={i} className="poster grid h-20 place-items-center rounded-lg border-2 bg-card text-5xl tabular-nums" style={{ borderColor: i === Math.min(pin.length, 3) ? 'var(--cur)' : 'var(--line)' }}>{pin[i] || ''}</span>
                  ))}
                </span>
              </span>
            </label>}
            <label className="block">
              <span className="mb-2 block font-semibold">{t('guest.yourName')}</span>
              <Input ref={nameRef} value={name} onChange={(e) => setName(e.target.value)} maxLength={24} placeholder={t('guest.namePlaceholder')} autoComplete="given-name" enterKeyHint="go" className="h-14 rounded-lg border-2 border-line bg-card px-4 text-lg md:text-lg dark:bg-card" />
            </label>
            <p id="joinError" role="alert" className="font-semibold text-danger empty:hidden">{messageText(error)}</p>
            <Button type="submit" variant="song" size="lg" disabled={busy}>{busy ? t('guest.joining') : t('guest.join')}</Button>
          </motion.form>
        )}
        {party && !party.active && !info.banned && (
          party.ended ? <div role="status"><p className="text-lg">{party.ended}</p>
            <Button asChild className="mt-4"><a href={API + '../../../unirse/'}>{t('home.join')}</a></Button></div>
            : <div className="flex items-center gap-4"><Eq playing={false} className="text-3xl text-song" /><p className="text-lg">{t('guest.noParty')}</p></div>
        )}
        <p className="mt-6 text-soft">{t('guest.joinHint')}</p>
        <div className="flex flex-wrap items-center gap-x-4">
          <LanguageSwitch />
          {/* en la instalación personal no hay página de privacidad: solo en /p/<código>/ */}
          {/\/p\/[^/]+\/$/.test(BASE) && <a className="inline-flex min-h-11 items-center underline underline-offset-4 hover:text-foreground text-soft" href={BASE + '../../privacidad/'}>{t('privacy.title')}</a>}
        </div>
      </div>
    </main>
  );
}

const Slide = ({ title, children }: { title: string; children: ReactNode }) => (
  <CarouselItem className="basis-[86%] pl-3 lg:basis-1/3">
    <section className="flex h-full min-h-80 flex-col justify-between rounded-xl bg-song-ink p-6 text-song-text"><h2 className="text-lg font-semibold">{title}</h2><div>{children}</div></section>
  </CarouselItem>
);

function Farewell({ f }: { f: any }) {
  const s = f.songOfNight; const m = f.mine;
  return (
    <main className="slab min-h-dvh">
      <div className="mx-auto flex min-h-dvh max-w-[34rem] flex-col justify-between gap-8 overflow-hidden px-6 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))] lg:max-w-5xl">
        <header className="lg:text-center">
          {f.name && <p className="text-lg font-semibold">{f.name}</p>}
          <h1 className="poster mt-2 text-[clamp(3rem,15vw,5rem)]">{t('guest.partyEnded')}</h1>
        </header>
        <Carousel opts={{ align: 'start' }} aria-label={t('guest.yourNightInReview')} tabIndex={0} className="-mr-6 lg:mr-0">
          <CarouselContent className="-ml-3 items-stretch">
            {m && (
              <Slide title={t('guest.yourNight')}>
                {m.songs ? <>
                  <p className="poster text-8xl"><NumberTicker value={m.songs} /></p>
                  <p className="poster text-4xl">{t('guest.yourPicks', { n: m.songs })}</p>
                  {m.pending > 0 && <p className="text-lg">{t('guest.pending', { n: m.pending })}</p>}
                  <p className="mt-3 text-lg">{likesVotes(m.likes, m.votes)}</p>
                  {m.best && <p className="text-lg">{t('guest.yourMostPopularPick')}<b>{m.best.name}</b></p>}
                </> : <p className="poster text-4xl">{m.pending > 0 ? t('guest.unplayed', { n: m.pending }) : t('guest.noRequests')}</p>}
              </Slide>
            )}
            {s && (
              <Slide title={t('common.songOfTheNight')}>
                <Cover src={s.image} className="mb-4 w-28" />
                <p className="poster text-4xl">{s.name}</p>
                <p className="mt-2 text-lg">{artists(s.artists)}{s.addedBy ? t('common.addedBy', { addedBy: s.addedBy }) : ''}</p>
                <p className="text-lg">{likesVotes(s.likes, s.votes)}</p>
              </Slide>
            )}
            {f.dj && <Slide title={t('common.djOfTheNight')}><p className="poster text-6xl break-words">{f.dj.name}</p><p className="mt-3 text-lg">{likesVotes(f.dj.likes, f.dj.votes)}</p></Slide>}
          </CarouselContent>
        </Carousel>
        <footer className="lg:text-center">
          <p className="font-semibold">{t('guest.totalPlayed', { n: f.songs })}</p>
          <p>{t('guest.nextPartyHint')}</p>
        </footer>
      </div>
    </main>
  );
}
