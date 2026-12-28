import { Button } from '@/components/ui/button';
import { useGlide } from '@/components/glide';
import { useT } from '@/lib/i18n';

export function LanguageSwitch() {
  const { t, lang, setLang } = useT();
  const glide = useGlide<HTMLDivElement>(lang);
  return <div ref={glide} role="group" aria-label={t('common.language')} className="glide moves flex w-fit items-center"><span className="spot bg-raised" aria-hidden="true" />
    {(['en', 'es'] as const).map((l) => <span key={l}>{l === 'es' && <span aria-hidden="true"> · </span>}<Button type="button" lang={l} variant="ghost" className="min-h-11 min-w-11" aria-pressed={lang === l} onClick={() => setLang(l)}>{l.toUpperCase()}</Button></span>)}
  </div>;
}
