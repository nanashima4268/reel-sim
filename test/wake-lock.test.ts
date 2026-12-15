import { expect, it } from 'vitest';
import { screenKeeper } from '../src/ui/wake-lock.ts';

const settle = () => new Promise((r) => setTimeout(r));
function device() {
  const page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  const locks: { released: boolean; release(): Promise<void> }[] = [];
  const d = {
    page,
    refuse: false,
    asked: 0,
    held: () => locks.filter((l) => !l.released).length,
    /** hiding the page drops the lock, as browsers do */
    show(on: boolean) {
      page.visibilityState = on ? 'visible' : 'hidden';
      if (!on) for (const l of locks) l.released = true;
      page.dispatchEvent(new Event('visibilitychange'));
    },
    wakeLock: {
      request: async () => {
        d.asked++;
        if (d.refuse) throw new Error('NotAllowedError');
        const lock = { released: false, release: async () => void (lock.released = true) };
        locks.push(lock);
        return lock;
      },
    },
  };
  return d;
}

it('holds the screen only while wanted, and takes it again after the page was hidden', async () => {
  const d = device();
  const keep = screenKeeper(d.page, d.wakeLock);
  d.show(false);
  d.show(true);
  await settle();
  expect(d.asked).toBe(0);
  keep(true);
  await settle();
  expect(d.held()).toBe(1);
  d.show(false);
  expect(d.held()).toBe(0);
  d.show(true);
  await settle();
  expect(d.held()).toBe(1);
  keep(false);
  d.show(false);
  d.show(true);
  await settle();
  expect(d.held()).toBe(0);
  expect(d.asked).toBe(2);
});

it('leaves no lock behind when stopped or restarted before the answer', async () => {
  const d = device();
  const keep = screenKeeper(d.page, d.wakeLock);
  keep(true);
  keep(false);
  await settle();
  expect(d.held()).toBe(0);
  keep(true);
  keep(false);
  keep(true);
  await settle();
  expect(d.held()).toBe(1);
});

it('gives up quietly when refused or unsupported', async () => {
  const d = device();
  d.refuse = true;
  const keep = screenKeeper(d.page, d.wakeLock);
  keep(true);
  await settle();
  expect(d.held()).toBe(0);
  d.refuse = false;
  d.show(false);
  d.show(true);
  await settle();
  expect(d.held()).toBe(1);
  expect(() => screenKeeper(d.page, undefined)(true)).not.toThrow();
});
