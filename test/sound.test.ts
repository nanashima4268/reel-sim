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
