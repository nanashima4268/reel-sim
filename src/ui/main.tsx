import { SafariHint } from './app/SafariHint.tsx';
import { lazy, StrictMode, Suspense, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ControlBar } from './app/ControlBar.tsx';
import { Hud } from './app/Hud.tsx';
import { dataOpen, screen, type Store } from './bridge.ts';
import { useStore } from './hooks/use-store.ts';
import './theme.css';

// loaded the first time they open, so the first load carries only the two bars (docs/ui/PLAN.md §5.1)
const DataPanel = lazy(() => import('./app/DataPanel.tsx').then((m) => ({ default: m.DataPanel })));
const MachinePicker = lazy(() => import('./app/MachinePicker.tsx').then((m) => ({ default: m.MachinePicker })));
const Settings = lazy(() => import('./app/Settings.tsx').then((m) => ({ default: m.Settings })));
const About = lazy(() => import('./app/About.tsx').then((m) => ({ default: m.About })));

/** mounts the HTML UI around the cabinet into #ui-root (docs/ui/PLAN.md §5.2) */
export function mountUi(el: HTMLElement) {
  createRoot(el).render(
    <StrictMode>
      <Hud />
      <ControlBar />
      <SafariHint />
      <Suspense fallback={null}>
        <Once when={dataOpen} is={true}>
          <DataPanel />
        </Once>
        <Once when={screen} is="pick">
          <MachinePicker />
        </Once>
        <Once when={screen} is="settings">
          <Settings />
        </Once>
        <Once when={screen} is="about">
          <About />
        </Once>
      </Suspense>
    </StrictMode>,
  );
}

/** renders its children from the first time `when` equals `is` on (so closing can animate) */
function Once<T>({ when, is, children }: { when: Store<T>; is: T; children: React.ReactNode }) {
  const v = useStore(when);
  const [seen, setSeen] = useState(false);
  if (!seen && v === is) setSeen(true);
  return seen || v === is ? children : null;
}
