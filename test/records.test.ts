import { expect, it } from 'vitest';
import { collect, fileName, type KeyValue, pack, type Records, replace, summarize, unpack } from '../src/ui/records.ts';

/** a Storage that holds `room` characters */
const storage = (r: Records, room = Infinity): KeyValue & { all: () => Records } => {
  const m = new Map(Object.entries(r));
  return {
    get length() { return m.size; },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => {
      let used = v.length;
      for (const [a, b] of m) if (a !== k) used += b.length;
      if (used > room) throw new DOMException('full', 'QuotaExceededError');
      m.set(k, v);
    },
    removeItem: (k) => void m.delete(k),
    all: () => Object.fromEntries(m),
  };
};
const SAVE = JSON.stringify({ v: 2, seed: 123456789, set: 0, hall: 'even', log: '001020'.repeat(300), ver: 'x' });
const RECORDS: Records = { 'rs.session': SAVE, 'rs.session.m2': '', 'rs.history': JSON.stringify([{ at: '', machine: 'm1', games: 10, setting: 6 }]), 'rs.counter.m1': '{"v":1,"days":[]}', 'rs.yen': '1', 'rs.last': 'm1' };
const at = new Date('2026-12-16T03:00:00Z');

it('survives the way to a file and back', async () => {
  const text = await pack(RECORDS, at);
  expect(await unpack(text)).toEqual({ ok: true, at: at.toISOString(), records: RECORDS });
  expect(await unpack(`﻿${text.replace(/\n/g, '\r\n')}`)).toMatchObject({ ok: true });
});

it('does not show the seed to someone who opens the file', async () => {
  const text = await pack(RECORDS, at);
  expect(text).not.toContain('123456789');
  expect(atob(text.split('\n')[1])).not.toContain('123456789');
});

it('takes the player\'s keys and leaves the browser\'s own', () => {
  expect(collect(storage({ ...RECORDS, 'rs.soundlab': '{}', 'rs.imported': '1', 'rs.notice': '1', other: 'x' }))).toEqual(RECORDS);
});

it('refuses what it cannot trust', async () => {
  const text = await pack(RECORDS, at);
  expect(await unpack('hello')).toEqual({ ok: false, why: 'other' });
  expect(await unpack('')).toEqual({ ok: false, why: 'other' });
  expect(await unpack(text.replace('records 1', 'records 2'))).toEqual({ ok: false, why: 'newer' });
  expect(await unpack(text.slice(0, -40))).toEqual({ ok: false, why: 'broken' });
  expect(await unpack(`${text.slice(0, 60)}${text[60] === 'A' ? 'B' : 'A'}${text.slice(61)}`)).toEqual({ ok: false, why: 'broken' });
  const bad: Records[] = [{ evil: '1' }, { 'rs.notice': '1' }, { 'rs.session': '{"seed":1}' }, { 'rs.session': 'x' }, { 'rs.history': '{}' }, { 'rs.history': '[null]' }, { 'rs.counter.m1': '[]' }, { 'rs.yen': 1 as unknown as string }, { 'rs.yen': 'x'.repeat(5_000_000) }];
  for (const r of bad) expect(await unpack(await pack(r, at)), Object.keys(r)[0]).toEqual({ ok: false, why: 'broken' });
});

it('says what the records hold without a seed or a setting', () => {
  expect(summarize(RECORDS)).toEqual({ playing: [{ machine: 'm1', games: 300 }], past: 1 });
  expect(summarize({})).toEqual({ playing: [], past: 0 });
});

it('replaces everything, or nothing when it does not fit', () => {
  const s = storage({ 'rs.session.m3': SAVE, 'rs.notice': '1', other: 'x' });
  expect(replace(s, RECORDS, 5)).toBe(true);
  expect(s.all()).toEqual({ ...RECORDS, 'rs.notice': '1', other: 'x', 'rs.imported': '5' });
  const old = { 'rs.session': '{"a":1}', 'rs.yen': '0' };
  const full = storage(old, 200);
  expect(replace(full, RECORDS, 5)).toBe(false);
  expect(full.all()).toEqual(old);
});

it('names the file by the day', () => {
  expect(fileName(new Date(2026, 0, 5))).toBe('kaido-yugi-20260105.txt');
});
