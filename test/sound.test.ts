import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SOUND, hopperDelay, PAY_MS, parseSoundSettings, SOUND_KEY, Sound, stepGain } from '../src/front/audio.ts';
import { HOPPER_START_MS, type Voice } from '../src/front/medal-sound.ts';
import { P1_BANK, P1_FILES } from '../src/front/pachi/sound.ts';
import { BANK, CUES, effectsOf, fileOf, musicFiles, type MachineNo } from '../src/front/sound-bank.ts';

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
  const machines: MachineNo[] = [1, 2, 3];
  const shipped = new Set([...machines.flatMap(effectsOf), ...musicFiles(), ...P1_FILES]);

  it('ships only the selected tracks', () => {
    expect(musicFiles().sort()).toEqual(['music/b10-the-rush', 'music/b7-suspense', 'music/b8-pixel-sprinter', 'music/m2-cz', 'music/m2-normal', 'music/m3-art', 'music/m3-big', 'music/m3-normal', 'music/m3-pre', 'music/m3-reg']);
  });
  it('machine #3 no longer borrows machine #2 announcements', () => {
    expect(effectsOf(3).filter((f) => f.startsWith('m2-'))).toEqual([]);
    expect(effectsOf(2).filter((f) => f.startsWith('m3-'))).toEqual([]);
  });
  it('has every file it needs and no file it does not', () => {
    const files = readdirSync('public/sounds', { recursive: true }).map((f) => String(f).replaceAll('\\', '/')).filter((f) => f.endsWith('.mp3'));
    expect(files.map((f) => f.slice(0, -4)).sort()).toEqual([...shipped].sort());
  });
  it('the pachinko machine names no outcome in its cues: the figures sound the same for every draw', () => {
    // the look-ahead sounds by looks and steps (test/pachi-omens.test.ts), which a loss can get as well as a win
    const omens = ['call', 'ice.1', 'ice.2', 'ice.3', 'in.1', 'in.2', 'in.3', 'order', 'order.0', 'order.1', 'order.2', 'order.3', 'through', 'turn.1', 'turn.2', 'turn.3', 'turn.4'];
    expect(Object.keys(P1_BANK).sort()).toEqual(['bgm.ahead', 'bgm.normal', 'confirm', 'deny', 'full', 'go', 'lend', 'reach', 'side', 'start', 'stop', 'stop1', ...omens].sort());
    for (const def of Object.values(P1_BANK)) expect(def.takes).toHaveLength(1);
  });
  it('gives each machine its own operation and win sounds', () => {
    for (const id of ['bet', 'start', 'stop', 'pay', 'payEnd', 'replay'] as const) {
      const files = machines.map((m) => fileOf(BANK[id].takes[0][0].file, m));
      expect(new Set(files).size, id).toBe(3);
    }
  });
  it('plays the same stop sound for every reel, so it tells nothing', () => {
    expect(BANK.stop.takes).toHaveLength(1);
  });
});

describe('payout', () => {
  const make = (machine: MachineNo) => {
    const sound = new Sound({ get: () => null, set: () => {} });
    sound.machine = machine;
    const cues: [id: string, when: number, length?: number][] = [];
    Object.assign(sound, { play: (id: string, o: { when?: number; length?: number } = {}) => (cues.push([id, o.when ?? 0, o.length]), true) });
    const runs: [medals: number, when: number][] = [];
    Object.assign(sound, { voices: (list: Voice[], after = 0) => runs.push([list.filter((v) => v.sound.startsWith('chute')).length, after]) });
    return { sound, cues, runs };
  };
  it('sounds one step per medal and ends on the last one', () => {
    const { sound, cues } = make(1);
    sound.pay(8);
    expect(cues).toEqual([['pay', 0, 0.665], ['payEnd', 0.665, undefined]]);
  });
  it('a single medal is only the last one', () => {
    const { sound, cues } = make(3);
    sound.pay(1);
    expect(cues).toEqual([['payEnd', 0, undefined]]);
  });
  it('medals past the credit limit fall after the credited ones, or are counted on a medalless machine', () => {
    const a = make(1);
    a.sound.pay(14, 10);
    // the hopper's motor starts so early that its first medal lands when the credit has taken its four
    expect(a.runs).toHaveLength(1);
    expect(a.runs[0][0]).toBe(10);
    expect(a.runs[0][1] * 1000 + HOPPER_START_MS).toBeCloseTo(hopperDelay(14, 10, PAY_MS[1]));
    expect(hopperDelay(14, 10, PAY_MS[1])).toBeCloseTo(380);
    // with the credit full from the start it cannot start before the win
    const c = make(3);
    c.sound.pay(8, 8);
    expect(c.runs).toEqual([[8, 0]]);
    const b = make(2);
    b.sound.pay(9, 3);
    expect(b.cues.at(-1)).toEqual(['count', 0.9, undefined]);
    expect(b.runs).toEqual([]);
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

it('has a sound for each pickaxe colour', () => {
  for (let k = 0; k <= 5; k++) expect(CUES).toContain(`fx.pick${k}`);
});
