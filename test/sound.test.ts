import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SOUND, parseSoundSettings, SOUND_KEY, Sound, stepGain } from '../src/front/audio.ts';
import { BANK, CUES, SELECTED, filesOf } from '../src/front/sound-bank.ts';

describe('sound settings (rs.sound)', () => {
  it('falls back to defaults on missing or broken values', () => {
    expect(parseSoundSettings(null)).toEqual(DEFAULT_SOUND);
    expect(parseSoundSettings('not json')).toEqual(DEFAULT_SOUND);
    expect(parseSoundSettings('{"level":42,"music":-3,"muted":"yes"}')).toEqual({ v: 1, muted: false, level: 10, music: 0 });
    expect(parseSoundSettings('{"level":3.6,"muted":true}')).toEqual({ v: 1, muted: true, level: 4, music: DEFAULT_SOUND.music });
  });

  it('steps are 3 dB, 10 is 0 dB, 0 is silent', () => {
    expect(stepGain(10)).toBe(1);
    expect(stepGain(0)).toBe(0);
    expect(20 * Math.log10(stepGain(9))).toBeCloseTo(-3, 6);
    expect(20 * Math.log10(stepGain(1))).toBeCloseTo(-27, 6);
  });

  it('apply saves to the store and keeps values in range', () => {
    const mem = new Map<string, string>();
    const store = { get: (k: string) => mem.get(k) ?? null, set: (k: string, v: string) => void mem.set(k, v) };
    const s = new Sound(store);
    let told = 0;
    s.onChange = () => told++;
    s.apply({ level: 11 });
    s.apply({ muted: true });
    expect(JSON.parse(mem.get(SOUND_KEY)!)).toEqual({ v: 1, muted: true, level: 10, music: DEFAULT_SOUND.music });
    expect(new Sound(store).settings.muted).toBe(true);
    expect(told).toBe(2);
  });
});

describe('sound bank', () => {
  it('ships only the selected tracks and retains the chosen effect variants', () => {
    const selected = Object.fromEntries(CUES.flatMap(id => {
      const take = SELECTED[id];
      return take === undefined ? [] : [[id, BANK[id].takes[take].map(t => t.file)]];
    }));
    expect(selected).toEqual({
      'bet.medal': ['mech-coin-in'], lever: ['mech-lever'], start: ['el-start'],
      'pay.medal': ['el-pay-tick-alt'], 'fx.rock': ['fx-rock'],
      'bgm.pre': ['music/b7-suspense'], 'bgm.big': ['music/b8-pixel-sprinter'],
      'bgm.at': ['music/b8-pixel-sprinter'], 'bgm.reg': ['music/b10-the-rush'],
    });
    expect(filesOf({}).filter(f => f.startsWith('music/'))).toHaveLength(3);
    for (const file of filesOf({})) expect(existsSync(`public/sounds/${file}.mp3`), file).toBe(true);
  });
  it('every effect take points at a file in public/sounds', () => {
    // Only selected music ships. Effect variants are all available.
    for (const id of CUES) if (!('loop' in BANK[id])) for (const take of BANK[id].takes) for (const tk of take) expect(existsSync(`public/sounds/${tk.file}.mp3`), `${id}: ${tk.file}`).toBe(true);
  });
});

it('schedules brake samples and drops motor gain in physical stop order', () => {
  const sound = new Sound({ get: () => null, set: () => {} });
  const targets = new Map<number, number>();
  const starts: number[] = [];
  let end = 0;
  Object.assign(sound, {
    ctx: { currentTime: 10 },
    play: (_id: string, options: { when: number }) => {
      starts.push(options.when);
      return true;
    },
    motor: {
      brakes: [],
      gain: { gain: {
        cancelScheduledValues(at: number) {
          for (const t of targets.keys()) if (t >= at) targets.delete(t);
        },
        setTargetAtTime(value: number, time: number) { targets.set(time, value); },
      } },
      osc: { stop: (t: number) => { end = t; } },
    },
  });
  sound.rest(0, 0.18);
  sound.rest(1, 0.09);
  sound.rest(2, 0.13);
  sound.spinEnd();
  expect(starts).toEqual([0.18, 0.09, 0.13]);
  expect([...targets.keys()]).toEqual([10.09, 10.13, 10.18]);
  expect(targets.get(10.09)).toBeCloseTo(2 * targets.get(10.13)!, 6);
  expect(targets.get(10.13)).toBeGreaterThan(0);
  expect(targets.get(10.18)).toBe(0);
  expect(end).toBeCloseTo(10.26);
});

describe('the pause before a result', () => {
  const make = () => {
    const sound = new Sound({ get: () => null, set: () => {} });
    const ctx = { currentTime: 10 };
    let set: [value: number, time: number][] = [];
    const gain = {
      cancelScheduledValues: (at: number) => void (set = set.filter(([, t]) => t < at)),
      setTargetAtTime: (v: number, t: number) => void set.push([v, t]),
    };
    Object.assign(sound, { ctx, duckGain: { gain }, play: () => true });
    const result = (dur: number) => (sound as unknown as { duck(t: number, d: number): void }).duck(ctx.currentTime, dur);
    return { sound, ctx, result, music: () => set };
  };

  it('stops the music until the result sound ends', () => {
    const { sound, ctx, result, music } = make();
    sound.hold(700);
    expect(music()[0]).toEqual([0, 10]);
    ctx.currentTime = 10.72; // the result comes on a later frame
    result(2.8);
    expect(music().map(([v]) => v)).toEqual([0, 0, 1]);
    expect(music().at(-1)![1]).toBeCloseTo(13.52);
  });

  it('brings the music back by itself when no result sounds, and later notices only lower it', () => {
    const { sound, ctx, result, music } = make();
    sound.hold(700);
    expect(music().at(-1)![0]).toBe(1);
    expect(music().at(-1)![1]).toBeCloseTo(10.95);
    ctx.currentTime = 12;
    result(1);
    expect(music().slice(-2).map(([v]) => v)).toEqual([0.5, 1]);
  });
});

it('gives the rainbow band its own sound, and the other colours the shared one', () => {
  const sound = new Sound({ get: () => null, set: () => {} });
  const played: string[] = [];
  Object.assign(sound, { play: (id: string) => (played.push(id), true) });
  sound.leverShow({ fx: 'none', notice: 3 });
  sound.leverShow({ fx: 'none', notice: 5 });
  sound.leverShow({ fx: 'none', judgeTier: 4 });
  sound.leverShow({ fx: 'none', judgeTier: 5 });
  expect(played).toEqual(['notice', 'notice.rainbow', 'notice', 'notice.rainbow']);
});

it('has a sound for each pickaxe colour', () => {
  for (let k = 0; k <= 5; k++) expect(CUES).toContain(`fx.pick${k}`);
});
