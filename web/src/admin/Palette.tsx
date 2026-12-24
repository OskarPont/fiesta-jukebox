import { t } from '@/lib/i18n';
import { toast } from 'sonner';
import { UserRound, Copy, Keyboard, ListMusic, ListStart, LogOut, Monitor, Pause, PinOff, Play, RefreshCw, SkipForward, Users } from 'lucide-react';
import { copyText } from '@/lib/api';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { act, joinLink, navigation, type Access, type View } from './util';

interface Props { st: any; open: boolean; onOpenChange: (o: boolean) => void; onView: (v: View) => void; onToggle: () => void; onSkip: () => void; onKeys: () => void; onTv: () => void; onLogout: () => void }

/** Paleta de acciones (cmdk): Ctrl K. */
export function Palette({ st, access, open, onOpenChange, onView, onToggle, onSkip, onKeys, onTv, onLogout }: Props & { access: Access }) {
  const Item = ({ icon: Icon, children, run }: any) => <CommandItem className="min-h-12 gap-3 rounded-md px-3 text-base [&_svg]:size-5!" onSelect={() => { onOpenChange(false); setTimeout(run, 60); }}><Icon aria-hidden="true" />{children}</CommandItem>;
  const on = st.party.active; const np = st.nowPlaying;
  const pending = st.queue.filter((q: any) => !q.fed);
  const toTop = pending.filter((q: any, i: number) => !q.pinned || i > 0);
  const pinned = pending.filter((q: any) => q.pinned);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false} className="overflow-hidden p-0 sm:max-w-xl">
        <DialogTitle className="sr-only">{t('admin.findAnAction')}</DialogTitle><DialogDescription className="sr-only">{t('admin.actionSearchHint')}</DialogDescription>
        <Command className="bg-card [&_[data-slot=command-input-wrapper]]:h-16 [&_[data-slot=command-input-wrapper]]:px-5">
          <CommandInput placeholder={t('admin.whatWouldYouLikeToDo')} className="text-lg" />
          <CommandList className="max-h-[26rem] p-2">
            <CommandEmpty>{t('admin.noMatchingActions')}</CommandEmpty>
            {on && <CommandGroup heading={t('admin.music')}>
              <Item icon={np?.isPlaying ? Pause : Play} run={onToggle}>{np?.isPlaying ? t('admin.pauseMusic') : t('admin.resumeMusic')}</Item>
              <Item icon={SkipForward} run={onSkip}>{t('admin.skipSong')}</Item>
            </CommandGroup>}
            {on && <CommandGroup heading={t('admin.party')}>
              <Item icon={Copy} run={async () => { await copyText(joinLink(st)); toast.success(t('admin.linkCopied')); }}>{t('admin.copyGuestLink')}</Item>
              {!st.admin.accounts && <Item icon={RefreshCw} run={() => act('party/pin', 'POST', { kickAll: false }, t('admin.pinChanged'))}>{t('admin.generateANewPin')}</Item>}
              <Item icon={Monitor} run={() => act('summary/show', 'POST', { on: !st.admin.showSummary })}>{st.admin.showSummary ? t('admin.hideTheRecapFromTheTv') : t('admin.showTheRecapOnTheTv')}</Item>
            </CommandGroup>}
            <CommandGroup heading={t('admin.goTo')}>
              {navigation(access).map(([v, label, icon]) => <Item key={v} icon={icon} run={() => onView(v)}>{label}</Item>)}
              {on && <><Item icon={ListMusic} run={() => onView('queue')}>{t('admin.queue')}</Item><Item icon={Users} run={() => onView('guests')}>{t('admin.guests')}</Item></>}
              <Item icon={UserRound} run={() => onView('profile')}>{t('admin.profile')}</Item>
              {on && <Item icon={Monitor} run={onTv}>{st.admin.accounts ? t('admin.showOnATv') : t('admin.openTvDisplay')}</Item>}
            </CommandGroup>
            {on && toTop.length > 0 && <CommandGroup heading={t('admin.pinAsNext')}>{toTop.map((q: any) => <Item key={q.qid} icon={ListStart} run={() => act(`queue/${encodeURIComponent(q.qid)}/top`)}>{q.name}</Item>)}</CommandGroup>}
            {on && pinned.length > 0 && <CommandGroup heading={t('admin.unpin')}>{pinned.map((q: any) => <Item key={q.qid} icon={PinOff} run={() => act(`queue/${encodeURIComponent(q.qid)}/unpin`)}>{t('admin.unpinPrefix')}{q.name}</Item>)}</CommandGroup>}
            <CommandGroup heading={t('admin.panel')}><Item icon={Keyboard} run={onKeys}>{t('admin.keyboardShortcuts')}</Item><Item icon={LogOut} run={onLogout}>{t('admin.signOut')}</Item></CommandGroup>
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
}

const shortcuts = (): [string, string][] => [[t('admin.ctrlK'), t('admin.findAnyAction')], [t('admin.space'), t('admin.pauseOrResume')], [t('admin.skipShortcut'), t('admin.skipSong')], ['P', t('admin.goToPinAndQrCode')], ['C', t('admin.goToQueue')], ['I', t('admin.goToGuests')], ['?', t('admin.showThisList')]];
export const Shortcuts = ({ active, open, onOpenChange }: { active: boolean; open: boolean; onOpenChange: (o: boolean) => void }) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent><DialogTitle className="poster text-3xl">{t('admin.keyboardShortcuts')}</DialogTitle><DialogDescription className="text-base">{t('admin.shortcutsAreDisabledWhileYouType')}</DialogDescription>
      <dl>{shortcuts().filter(([k]) => active || k === t('admin.ctrlK') || k === '?').map(([k, d]) => <div key={k} className="flex items-center justify-between border-b py-2.5 last:border-0"><dt><kbd className="rounded-sm bg-raised-2 px-2.5 py-1 font-semibold">{k}</kbd></dt><dd>{d}</dd></div>)}</dl>
    </DialogContent>
  </Dialog>
);
