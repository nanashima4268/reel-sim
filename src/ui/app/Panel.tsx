import { ArrowLeft, X } from 'lucide-react';
import { lazy, Suspense, useEffect, useLayoutEffect } from 'react';
import { Button } from '@/ui/components/ui/button';
import { actions, screen, type Screen } from '../bridge.ts';
import { PHONE, useMedia, useStore } from '../hooks/use-store.ts';
import { cn } from '../lib/utils.ts';

// loaded the first time they open: the first load carries only the readout and the dock
const Data = lazy(() => import('./Data.tsx'));
const Pick = lazy(() => import('./Pick.tsx'));
const Settings = lazy(() => import('./Settings.tsx'));
const About = lazy(() => import('./About.tsx'));
const Calibrate = lazy(() => import('./Calibrate.tsx'));
const Tune = lazy(() => import('./Tune.tsx'));

const PAGES: Record<Exclude<Screen, 'none'>, { title: string; body: React.ComponentType; from?: Screen }> = {
  data: { title: 'データ', body: Data },
  pick: { title: '台を選ぶ', body: Pick },
  settings: { title: '設定', body: Settings },
  about: { title: 'このサイトについて', body: About, from: 'settings' },
  calib: { title: '遅延補正を測る', body: Calibrate, from: 'settings' },
  tune: { title: 'リールの動き', body: Tune, from: 'settings' },
};

/**
 * Everything that isn't play opens here, one page at a time and never as a dialog: the cabinet
 * moves aside (wide) or keeps running behind the page (phone). Escape, ×, the same dock key and the
 * phone's back gesture all close it.
 */
export function Panel() {
  const at = useStore(screen);
  const phone = useMedia(PHONE);
  const open = at !== 'none';
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && !e.defaultPrevented && screen.set(PAGES[screen.get() as 'data']?.from ?? 'none');
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open]);
  useEffect(() => {
    if (!open || !phone) return;
    history.pushState({ panel: true }, '');
    const back = () => screen.set('none');
    window.addEventListener('popstate', back);
    return () => {
      window.removeEventListener('popstate', back);
      if (history.state?.panel) history.back();
    };
  }, [open, phone]);
  // the cabinet keeps clear of the panel and the dock
  useLayoutEffect(() => {
    document.documentElement.style.setProperty('--panel', open && !phone ? '412px' : '0px');
    actions.refit();
  }, [at, open, phone]);
  if (at === 'none') return null;
  const { title, body: Page, from } = PAGES[at];
  const low = at === 'tune';
  return (
    <aside
      aria-label={title}
      data-cover={(phone && !low) || undefined}
      data-edge={phone ? (low ? 'bottom' : undefined) : 'right'}
      className={cn(
        'fixed z-[5] flex flex-col overflow-hidden bg-popover',
        'top-4 right-4 bottom-4 w-[380px] animate-in rounded-xl shadow-[0_8px_40px_#0008] duration-200 fade-in-0 slide-in-from-right-8 motion-reduce:animate-none',
        'short:top-2 short:right-[calc(env(safe-area-inset-right)+84px)] short:bottom-2 short:w-[min(360px,48vw)]',
        'phone:inset-x-0 phone:bottom-[calc(env(safe-area-inset-bottom)+60px)] phone:w-auto phone:rounded-b-none phone:slide-in-from-right-0 phone:slide-in-from-bottom-4',
        // a page fills the phone; the readout stays on top of it, so auto play can be followed
        low ? 'phone:top-auto' : 'phone:top-0 phone:rounded-none phone:pt-[calc(env(safe-area-inset-top)+76px)]',
      )}
    >
      <header className="flex h-14 shrink-0 items-center gap-1 pr-2 pl-5 phone:pr-[max(8px,calc((100%-584px)/2))] phone:pl-[max(20px,calc((100%-560px)/2))]">
        {from && (
          <Button variant="ghost" size="icon-lg" className="-ml-3 size-11" aria-label="設定に戻る" onClick={() => screen.set(from)}>
            <ArrowLeft className="size-5" />
          </Button>
        )}
        <h2 className="mr-auto text-xl font-bold">{title}</h2>
        <Button variant="ghost" size="icon-lg" className="size-11" aria-label={`${title}を閉じる`} onClick={() => screen.set('none')}>
          <X className="size-5" />
        </Button>
      </header>
      <Suspense fallback={null}>
        <Page key={at} />
      </Suspense>
    </aside>
  );
}

/** a page's scrolling part; `foot` stays in reach below it */
export function Scroll({ children, foot }: { children: React.ReactNode; foot?: React.ReactNode }) {
  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-1 pb-6">
        <div className="mx-auto flex max-w-[560px] flex-col gap-7">{children}</div>
      </div>
      {foot && (
        <footer className="shrink-0 border-t px-5 py-3">
          <div className="mx-auto flex max-w-[560px] flex-col gap-2">{foot}</div>
        </footer>
      )}
    </>
  );
}
