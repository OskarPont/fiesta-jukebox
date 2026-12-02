import { toast } from 'sonner';
import { api } from '@/lib/api';

export type View = 'live' | 'queue' | 'guests' | 'night' | 'settings';
export const fail = (e: any) => toast.error(e?.message || 'Algo ha fallado', { duration: 5000 });
/** Hace la petición y avisa si falla. Devuelve null si no salió. */
export const act = async (path: string, method: any = 'POST', body?: unknown, ok?: string): Promise<any> => {
  try { const r = await api(`admin/${path}`, method, body); if (ok) toast.success(ok); return r ?? {}; } catch (e) { fail(e); return null; }
};
export const undo = (text: string, path: string, done: string) =>
  toast(text, { duration: 8000, action: { label: 'Deshacer', onClick: () => act(path, 'POST', undefined, done) } });
export const joinLink = (st: any) => `${st.publicUrl}/?p=${st.admin.pin}`;
