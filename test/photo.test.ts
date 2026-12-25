import { readFileSync } from 'node:fs';
import { Vector3, Vector4 } from 'three';
import { describe, expect, it } from 'vitest';
import { between, shares } from '../src/front/pachi/photo.ts';
import { type Cam, toSheet } from '../src/front/pachi/photo-files.ts';

// the cameras of tools/blender/bake.py: yaw and pitch
const LEVEL = (Math.atan(0.12) * 180) / Math.PI;
const TURNS = [...readFileSync('tools/blender/bake.py', 'utf8').match(/^CAMS = \{([\s\S]*?)^\}/m)![1].matchAll(/'(\w+)': \((-?[\d.]+), (LEVEL|-?[\d.]+)\)/g)].map((m): [number, number] => [Number(m[2]), m[3] === 'LEVEL' ? LEVEL : Number(m[3])]);
const eyeAt = ([yaw, pitch]: [number, number]) => new Vector3().setFromSphericalCoords(2050, ((90 - pitch) * Math.PI) / 180, (yaw * Math.PI) / 180);

describe('the cameras the photographed machine is looked at through', () => {
  const from = (yaw: number, pitch: number) => shares(between(new Vector3(), TURNS.map(eyeAt), eyeAt([yaw, pitch])));
  it('stand all round the player\'s own view, which comes first', () => {
    expect(TURNS.length).toBeGreaterThan(15);
    expect(TURNS[0]).toEqual([0, LEVEL]);
  });
  it('covers every way the player can turn it, without a jump', () => {
    let before: number[] | null = null;
    for (let pitch = -13; pitch <= 60; pitch += 0.5) {
      for (let yaw = -60; yaw <= 60; yaw += 0.5) {
        const share = from(yaw, pitch);
        const all = TURNS.map((_, i) => share.filter(([k]) => k === i).reduce((s, [, w]) => s + w, 0));
        expect(all.reduce((s, w) => s + w, 0)).toBeCloseTo(1, 6);
        if (before && yaw > -60) expect(Math.max(...all.map((w, i) => Math.abs(w - before![i])))).toBeLessThan(0.3);
        before = all;
      }
      before = null;
    }
  });
  it('looks through one camera alone where that camera stood', () => {
    TURNS.forEach((t, i) => expect(from(...t).filter(([, w]) => w > 1e-3)).toEqual([[i, expect.closeTo(1, 3)]]));
  });
  it('keeps the sharp picture for a little turn', () => {
    for (const [yaw, pitch] of [[0, LEVEL], [5, LEVEL], [-5, LEVEL], [0, 13], [0, 1]]) expect(from(yaw, pitch)[0][0]).toBe(0);
  });
  it('is never far from where a picture was taken', () => {
    for (let pitch = -13; pitch <= 60; pitch += 2) for (let yaw = -60; yaw <= 60; yaw += 2) expect(Math.min(...between(new Vector3(), TURNS.map(eyeAt), eyeAt([yaw, pitch])))).toBeLessThan(21);
  });
});

describe('a place on a sheet', () => {
  const cam: Cam = { name: 'front', turn: [0, 0], eye: [0, -80, 2050], right: [1, 0, 0], up: [0, 1, 0], ahead: [0, 0, -1], size: [100, 100], shots: {} };
  const shot = { box: [-0.1, 0.1, -0.2, 0.2], rect: [0.5, 0, 1, 0.5] } as const;
  const at = (x: number, y: number, z: number) => {
    const v = new Vector4(x, y, z, 1).applyMatrix4(toSheet(cam, { box: [...shot.box], rect: [...shot.rect] }, 2050));
    return [v.x / v.w, v.y / v.w, v.z / v.w];
  };
  it('is where the camera saw it, counted from the upper left', () => {
    expect(at(0, -80, 0).slice(0, 2)).toEqual([expect.closeTo(0.75, 6), expect.closeTo(0.25, 6)]);
    expect(at(-205, 330, 0).slice(0, 2)).toEqual([expect.closeTo(0.5, 6), expect.closeTo(0, 6)]);
  });
  it('lies deeper the further back it is', () => {
    expect(at(0, 0, 100)[2]).toBeLessThan(at(0, 0, -100)[2]);
    expect(at(0, 0, 0)[2]).toBeGreaterThan(0);
    expect(at(0, 0, 0)[2]).toBeLessThan(1);
  });
});
