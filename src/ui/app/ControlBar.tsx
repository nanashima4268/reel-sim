import { BarChart3, Info, Menu, Monitor, RefreshCw, Settings, Store as StoreIcon, Volume2, VolumeX } from 'lucide-react';
import { memo, useState } from 'react';
import { Button } from '@/ui/components/ui/button';
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle, DrawerTrigger } from '@/ui/components/ui/drawer';
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/components/ui/popover';
import { Switch } from '@/ui/components/ui/switch';
import { actions, dataOpen, play, screen, type ViewMode } from '../bridge.ts';
import { useMedia, useStore } from '../hooks/use-store.ts';

const VIEW_NAME: Record<ViewMode, string> = { focus: '拡大', full: '全体', counter: '台上' };

/** the control bar below the cabinet: data, auto, view, menu */
export const ControlBar = memo(function ControlBar() {
  const v = useStore(play);
  const dataShown = useStore(dataOpen);
  const phone = useMedia('(max-width: 730px)');
  const [menu, setMenu] = useState(false);
  const menuButton = (
    <Button variant="console" size="bar" aria-label="メニュー" aria-expanded={menu} aria-haspopup="dialog">
      <Menu aria-hidden />
      <span>メニュー</span>
    </Button>
  );
  return (
    <nav aria-label="遊技の操作" className="console-bar console-bar-bottom [.tuning_&]:hidden fixed inset-x-0 bottom-0 z-[1] flex h-(--foot) items-center justify-end gap-1.5 px-[2vw] pb-[env(safe-area-inset-bottom)] max-[1050px]:justify-center max-[730px]:gap-1 max-[730px]:px-1">
      <Button variant="console" size="bar" aria-pressed={dataShown} onClick={() => dataOpen.set(!dataShown)}>
        <BarChart3 aria-hidden />
        <span>データ</span>
      </Button>
      <Button variant="console" size="bar" aria-pressed={v.auto} onClick={() => actions.toggleAuto()}>
        <RefreshCw aria-hidden />
        <span>{v.auto ? 'オート中' : 'オート'}</span>
      </Button>
      <Button variant="console" size="bar" aria-label={`視点を切り替える（今は${VIEW_NAME[v.view]}）`} onClick={() => actions.cycleView()}>
        <Monitor aria-hidden />
        <span>視点：{VIEW_NAME[v.view]}</span>
      </Button>
      {phone ? (
        <Drawer open={menu} onOpenChange={setMenu}>
          <DrawerTrigger asChild>
            {menuButton}
          </DrawerTrigger>
          <DrawerContent>
            <DrawerHeader className="text-left">
              <DrawerTitle className="font-display text-ivory">{v.machineName}</DrawerTitle>
              <DrawerDescription className="sr-only">メニュー</DrawerDescription>
            </DrawerHeader>
            <MenuItems close={() => setMenu(false)} phone />
          </DrawerContent>
        </Drawer>
      ) : (
        <Popover open={menu} onOpenChange={setMenu}>
          <PopoverTrigger asChild>{menuButton}</PopoverTrigger>
          <PopoverContent side="top" align="end" className="w-72 border border-brass/40 p-1.5">
            <MenuItems close={() => setMenu(false)} />
          </PopoverContent>
        </Popover>
      )}
    </nav>
  );
});

function MenuItems({ close, phone }: { close: () => void; phone?: boolean }) {
  const v = useStore(play);
  const row = 'h-11 w-full justify-start gap-3 px-3 text-sm font-normal' + (phone ? ' h-12 text-base' : '');
  const open = (s: 'pick' | 'settings' | 'about') => () => {
    close();
    screen.set(s);
  };
  return (
    <div className={phone ? 'flex flex-col px-2 pb-[calc(env(safe-area-inset-bottom)+12px)]' : 'flex flex-col'}>
      <Button variant="ghost" className={row} onClick={open('pick')}>
        <StoreIcon aria-hidden />
        台を選ぶ
      </Button>
      <Button variant="ghost" className={row} onClick={open('settings')}>
        <Settings aria-hidden />
        設定
      </Button>
      <label className={`flex items-center gap-3 rounded-lg px-3 ${phone ? 'h-12 text-base' : 'h-11 text-sm'} hover:bg-muted/50`}>
        {v.muted ? <VolumeX aria-hidden className="size-4" /> : <Volume2 aria-hidden className="size-4" />}
        <span className="mr-auto">音を消す</span>
        <Switch checked={v.muted} onCheckedChange={(m) => actions.setMuted(m)} />
      </label>
      <Button variant="ghost" className={row} onClick={open('about')}>
        <Info aria-hidden />
        このサイトについて
      </Button>
      {!phone && (
        <p className="mt-1 border-t px-3 pt-2 pb-1 text-xs leading-6 text-muted-foreground">
          <span className="whitespace-nowrap"><Kbd>B</Kbd> ベット</span>　<span className="whitespace-nowrap"><Kbd>Space</Kbd> レバー</span>　<span className="whitespace-nowrap"><Kbd>J</Kbd> <Kbd>K</Kbd> <Kbd>L</Kbd> 停止</span>
          <br />
          シード {v.seed}
        </p>
      )}
    </div>
  );
}

const Kbd = ({ children }: { children: React.ReactNode }) => <kbd className="rounded border border-[#494952] bg-[#0a0c13] px-1.5 py-0.5 font-sans text-[11px] text-ivory">{children}</kbd>;
