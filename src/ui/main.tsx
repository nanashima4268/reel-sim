import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Dock } from './app/Dock.tsx';
import { Panel } from './app/Panel.tsx';
import { Readout } from './app/Readout.tsx';
import { SafariHint } from './app/SafariHint.tsx';
import './theme.css';

/** mounts the HTML UI over the canvas into #ui-root (docs/ui/PLAN.md R3) */
export function mountUi(el: HTMLElement) {
  createRoot(el).render(
    <StrictMode>
      <Readout />
      <Dock />
      <SafariHint />
      <Panel />
    </StrictMode>,
  );
}
