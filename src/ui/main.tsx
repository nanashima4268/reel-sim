import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Dock } from './app/Dock.tsx';
import { Panel, preloadPages } from './app/Panel.tsx';
import { Readout } from './app/Readout.tsx';
import { SafariHint } from './app/SafariHint.tsx';
import { UpdateNotice } from './app/Update.tsx';
import './theme.css';

/** mounts the HTML UI over the canvas into #ui-root (docs/specs/ui.md) */
export function mountUi(el: HTMLElement) {
  createRoot(el).render(
    <StrictMode>
      <Readout />
      <Dock />
      <SafariHint />
      <UpdateNotice />
      <Panel />
    </StrictMode>,
  );
  setTimeout(preloadPages, 3000);
}
