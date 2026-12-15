import { useEffect, useState } from 'react';
import { Gauge, X } from 'lucide-react';
import { safariRate, screen } from '../bridge.ts';
import { update } from '../../pwa/update.ts';
import { useStore } from '../hooks/use-store.ts';

const key = 'rs.ui.safariHintClosed';

export function SafariHint() {
  const rate = useStore(safariRate);
  const other = useStore(screen);
  const [hidden, setHidden] = useState(() => {
    try { return localStorage.getItem(key) === '1'; } catch { return false; }
  });
  const updating = useStore(update).ready; // its notice takes the same place
  const show = rate?.low && !hidden && other === 'none' && !updating;
  useEffect(() => {
    if (!show) return;
    const timer = window.setTimeout(() => setHidden(true), 15000);
    return () => clearTimeout(timer);
  }, [show]);
  if (!show) return null;
  const dismiss = () => {
    setHidden(true);
    try { localStorage.setItem(key, '1'); } catch { /* this visit only */ }
  };
  return (
    <div className="float fixed top-[calc(env(safe-area-inset-top)+84px)] left-[calc(env(safe-area-inset-left)+12px)] z-[4] flex items-center rounded-xl text-sm short:top-2 short:left-36"
      onKeyDown={e => e.stopPropagation()}>
      <button className="flex h-11 items-center gap-2 pl-3" type="button"
        onClick={() => { dismiss(); screen.set('settings'); }}>
        <Gauge className="size-4" />120fpsのヒント
      </button>
      <button type="button" aria-label="120fpsのヒントを閉じる" className="grid size-11 place-items-center" onClick={dismiss}>
        <X className="size-4" />
      </button>
    </div>
  );
}

export function SafariGuide() {
  const rate = useStore(safariRate);
  const [expanded] = useState(rate?.low ?? false);
  if (!rate) return null;
  return (
    <details open={expanded} className="rounded-lg bg-card p-4 text-sm leading-relaxed">
      <summary className="cursor-pointer font-bold">120fpsのヒント{rate.fps > 0 && <span className="ml-3 font-gauge text-base font-normal">現在 {rate.fps}fps</span>}</summary>
      <p className="mt-2">120Hz対応画面で、Safariの描画が60fps前後になるときにお試しください。</p>
      <ol className="mt-2 list-decimal space-y-1 pl-5">
        {rate.platform === 'mobile' ? <>
          <li>低電力モードと「設定 → アクセシビリティ → 動作 → フレームレートを制限」がオフか確認します。</li>
          <li>「設定 → アプリ → Safari → 詳細 → Feature Flags」を開きます。</li>
        </> : <>
          <li>Macの「システム設定 → ディスプレイ」でProMotionまたは120Hzを選びます。</li>
          <li>Safariの「設定 → 詳細」でWebデベロッパ用の機能を表示し、「機能フラグ（Feature Flags）」を開きます。</li>
        </>}
        <li><strong lang="en">Prefer Page Rendering Updates near 60fps</strong> があればオフにし、Safariを開き直します。</li>
      </ol>
      <p className="mt-2 text-xs text-muted-foreground">この変更は他のサイトにも影響します。端末やOSによって項目がなく、描画負荷によっては120fpsに届かないことがあります。</p>
    </details>
  );
}
