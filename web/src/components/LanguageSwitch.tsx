import { Button } from '@/components/ui/button';
import { useT } from '@/lib/i18n';

export function LanguageSwitch() {
  const { t, lang, setLang } = useT();
  return <div role="group" aria-label={t('common.language')} className="flex items-center">
    {(['en', 'es'] as const).map((l) => <span key={l}>{l === 'es' && <span aria-hidden="true"> · </span>}<Button type="button" lang={l} variant={lang === l ? 'secondary' : 'ghost'} className="min-h-11 min-w-11" aria-pressed={lang === l} onClick={() => setLang(l)}>{l.toUpperCase()}</Button></span>)}
  </div>;
}
