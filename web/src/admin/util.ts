import { getLocale, t } from '@/lib/i18n';
import { ChartColumn, History, House, Plus, Radio, Settings, type LucideIcon } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';

export const day = (t: number) => (t ? new Date(t).toLocaleDateString(getLocale(), { day: 'numeric', month: 'short', year: 'numeric' }) : '');
export type View = 'home' | 'new' | 'past' | 'profile' | 'live' | 'queue' | 'guests' | 'night' | 'settings';
export const navigation = (active: boolean): [View, string, LucideIcon][] => active
  ? [['live', t('admin.live'), Radio], ['night', t('admin.theNight'), ChartColumn], ['settings', t('admin.partySettings'), Settings]]
  : [['home', t('admin.home'), House], ['new', t('admin.newParty'), Plus], ['past', t('admin.pastParties'), History]];
export const fail = (e: any) => toast.error(e?.message || t('admin.somethingWentWrong'), { duration: 5000 });
/** Hace la petición y avisa si falla. Devuelve null si no salió. */
export const act = async (path: string, method: any = 'POST', body?: unknown, ok?: string): Promise<any> => {
  try { const r = await api(`admin/${path}`, method, body); if (ok) toast.success(ok); return r ?? {}; } catch (e) { fail(e); return null; }
};
export const undo = (text: string, path: string, done: string) =>
  toast(text, { duration: 8000, action: { label: t('admin.undo'), onClick: () => act(path, 'POST', undefined, done) } });
export const joinLink = (st: any) => `${st.publicUrl}/?p=${st.admin.pin}`;
