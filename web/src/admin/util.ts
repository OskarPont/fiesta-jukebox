import { getLocale, t } from '@/lib/i18n';
import { ChartColumn, History, House, Plus, Radio, Settings, type LucideIcon } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';

export const day = (t: number) => (t ? new Date(t).toLocaleDateString(getLocale(), { day: 'numeric', month: 'short', year: 'numeric' }) : '');
export type View = 'home' | 'new' | 'past' | 'profile' | 'live' | 'queue' | 'guests' | 'night' | 'settings';
/** Lo que el anfitrión puede hacer ahora: fiesta activa, Spotify vinculado y si ya tiene fiestas anteriores. */
export interface Access { active: boolean; linked: boolean; hasPast: boolean }
/** Quien acaba de llegar (sin Spotify ni fiestas) solo ve la puesta en marcha. */
export const isNewcomer = (a: Access) => !a.active && !a.linked && !a.hasPast;
export const navigation = (a: Access): [View, string, LucideIcon][] => a.active
  ? [['live', t('admin.live'), Radio], ['night', t('admin.theNight'), ChartColumn], ['settings', t('admin.partySettings'), Settings]]
  : isNewcomer(a) ? []
  : [['home', t('admin.home'), House], ...(a.linked ? [['new', t('admin.newParty'), Plus] as [View, string, LucideIcon]] : []), ...(a.hasPast ? [['past', t('admin.pastParties'), History] as [View, string, LucideIcon]] : [])];
export const fail = (e: any) => toast.error(e?.message || t('admin.somethingWentWrong'), { duration: 5000 });
/** Hace la petición y avisa si falla. Devuelve null si no salió. */
export const act = async (path: string, method: any = 'POST', body?: unknown, ok?: string): Promise<any> => {
  try { const r = await api(`admin/${path}`, method, body); if (ok) toast.success(ok); return r ?? {}; } catch (e) { fail(e); return null; }
};
export const undo = (text: string, path: string, done: string) =>
  toast(text, { duration: 8000, action: { label: t('admin.undo'), onClick: () => act(path, 'POST', undefined, done) } });
export const joinLink = (st: any) => st.admin.code ? st.publicUrl + '/' : `${st.publicUrl}/?p=${st.admin.pin}`;
