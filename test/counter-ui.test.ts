import { describe, expect, it } from 'vitest';
import { COUNTER_KEYS, idle, IDLE_RETURN_MS, initialUi, pressKey } from '../src/front/counter-ui.ts';

const lim = { days: 4, hits: 13 };

describe('counter buttons', () => {
  it('opens a page from the menu and goes back', () => {
    let s = pressKey(initialUi(), 'menu', 1, lim);
    expect(s.page).toBe('menu');
    s = pressKey(s, 'right', 2, lim);
    s = pressKey(s, 'right', 3, lim);
    s = pressKey(s, 'ok', 4, lim);
    expect(s.page).toBe('days');
    s = pressKey(s, 'back', 5, lim);
    expect(s.page).toBe('menu');
    s = pressKey(s, 'back', 6, lim);
    expect(s.page).toBe('main');
  });

  it('steps through days within the saved range and pages through history', () => {
    let s = initialUi();
    for (let i = 0; i < 6; i++) s = pressKey(s, 'left', i, lim);
    expect(s.day).toBe(3);
    s = pressKey(s, 'back', 10, lim);
    expect(s.day).toBe(0);
    s = pressKey(s, 'ok', 11, lim);
    expect(s.page).toBe('history');
    for (let i = 0; i < 5; i++) s = pressKey(s, 'right', 12 + i, lim);
    expect(s.scroll).toBe(2); // 13 hits, 6 per screen
  });

  it('toggles the call lamp with its guide', () => {
    let s = pressKey(initialUi(), 'call', 1, lim);
    expect(s).toMatchObject({ call: true, page: 'guide' });
    s = pressKey(s, 'call', 2, lim);
    expect(s).toMatchObject({ call: false, page: 'main' });
  });

  it('returns to today after a while without input, but keeps the guide up', () => {
    let s = pressKey(initialUi(), 'menu', 1000, lim);
    expect(idle(s, 1000 + IDLE_RETURN_MS - 1).page).toBe('menu');
    expect(idle(s, 1000 + IDLE_RETURN_MS).page).toBe('main');
    s = pressKey(s, 'call', 2000, lim);
    expect(idle(s, 2000 + IDLE_RETURN_MS * 2).page).toBe('guide');
  });

  it('uses keys that play does not use', () => {
    const play = [' ', 'arrowup', 'enter', 'j', 'k', 'l', '1', '2', '3', 'arrowleft', 'arrowdown', 'arrowright', 'b'];
    for (const k of Object.keys(COUNTER_KEYS)) expect(play).not.toContain(k);
  });
});
