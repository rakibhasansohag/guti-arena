import { useLocation, useNavigate } from 'react-router';
import { pathIn, setLang, useLang, type Lang } from '@/i18n';
import { cn } from '@/lib/utils';

/** Bangla / English toggle. Each label is written in its own language. */
export function LangSwitch({ className }: { className?: string }) {
  const lang = useLang();
  const { pathname, search, hash } = useLocation();
  const navigate = useNavigate();
  const choose = (l: Lang) => {
    setLang(l);
    // Move to that language's URL, so the address (and a shared link) matches what is on screen.
    const to = pathIn(l, pathname);
    if (to !== pathname) {
      const query = new URLSearchParams(search);
      query.delete('lang');
      const q = query.toString();
      void navigate(`${to}${q ? `?${q}` : ''}${hash}`, { replace: true, preventScrollReset: true });
    }
  };
  return (
    <div
      role="group"
      aria-label="ভাষা / Language"
      className={cn('inline-flex rounded-full bg-chalk/70 p-1 shadow-clay', className)}
    >
      {(['bn', 'en'] as const).map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          aria-pressed={lang === l}
          onClick={() => choose(l)}
          className="relative rounded-full px-3 py-1 text-sm after:absolute after:inset-x-0 after:-inset-y-2 font-display font-extrabold transition-[background-color,color,scale] duration-[200ms,200ms,300ms] ease-clay hover:bg-chalk active:scale-95 aria-pressed:bg-charcoal aria-pressed:text-chalk"
        >
          {l === 'bn' ? 'বাংলা' : 'English'}
        </button>
      ))}
    </div>
  );
}
