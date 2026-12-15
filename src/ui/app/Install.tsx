import { Button } from '@/ui/components/ui/button';
import { useStore } from '../hooks/use-store.ts';
import { asApp, installPrompt, installWay } from '../install.ts';
import { Note, Section } from './parts.tsx';

/** how to keep the site as an app; nothing once it runs as one */
export function Install() {
  const prompt = useStore(installPrompt);
  if (useStore(asApp)) return null;
  const way = installWay(navigator.userAgent, navigator.maxTouchPoints);
  return (
    <Section title="アプリとして使う">
      {prompt ? (
        <Button
          variant="secondary"
          className="h-11"
          onClick={() => {
            installPrompt.set(null); // an offer works once; the browser makes another one later
            void prompt.prompt();
          }}
        >
          この端末に追加する
        </Button>
      ) : way === 'ios' ? (
        <ol className="list-decimal space-y-1 pl-5 text-sm leading-relaxed">
          <li>ブラウザの「共有」から「ホーム画面に追加」を選びます。</li>
          <li>「ウェブアプリとして開く」があればオンにして、「追加」を押します。</li>
        </ol>
      ) : way === 'mac' ? (
        <p className="text-sm leading-relaxed">画面上端のメニューの「ファイル」から「Dockに追加」を選びます。</p>
      ) : (
        <p className="text-sm leading-relaxed">ブラウザのメニューに、ホーム画面への追加かインストールがあれば、そこから追加できます。</p>
      )}
      <Note>
        アドレスバーのない広い画面で遊べます。
        {way !== 'menu' && 'ここまでの記録は自動では移りません。この下の「記録の保存と移動」で書き出し、追加したアプリで読み込んでください。'}
      </Note>
    </Section>
  );
}
