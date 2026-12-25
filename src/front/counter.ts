/**
 * The data counter in 3D, in millimetres on the cabinet's axes (+X right, +Y up, +Z toward the player).
 * Proportions follow the measured class of hybrid counters (docs/research/counter.md): a 460 × 206 face,
 * one-piece smoked front panel, housing behind it, a hinge on a 280 × 75 base plate, face tilted 15°.
 * The face print and 7-segment windows come from counter-face.ts, the LCD from counter-lcd.ts.
 * Part ids: CTR.base, CTR.stay, CTR.body, CTR.face, CTR.lcd, CTR.call, CTR.key.*, CTR.light.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { HitKind } from './counter-data.ts';
import { CALL_RECT, FACE_H, FACE_PX, FACE_W, KEY_RECTS, LCD_ACTIVE, LCD_OPEN } from './counter-face.ts';
import { LCD_H, LCD_W } from './counter-lcd.ts';
import type { CounterKey } from './counter-ui.ts';

/** where the counter stands: top of the cabinet's crown (y), base plate centre (z), face tilt (top toward the player, as in halls) */
export const MOUNT = { y: 424, z: -46, tilt: (15 * Math.PI) / 180, lift: 18 };

export interface CounterRig {
  group: THREE.Group;
  /** show a newly drawn picture (RGBA pixels, top row first) */
  print(what: 'face' | 'lcd', pixels: Uint8ClampedArray<ArrayBuffer>): void;
  targets: { obj: THREE.Object3D; key: CounterKey }[];
  press(key: CounterKey, now: number): void;
  /** edge light and call button: `kind` is the hit whose signal is on */
  tick(now: number, light: { kind: HitKind | null; call: boolean }): void;
  /** world-space centre and top of the face, for camera framing */
  center: THREE.Vector3;
  top: number;
}

const LIGHT_COLOR: Record<HitKind, THREE.Color> = { BB: new THREE.Color('#ff2a2a'), RB: new THREE.Color('#ffc21a'), AT: new THREE.Color('#ff7a12') };

const CALL_COLOR = new THREE.Color('#ff3030');

/** chamfered rectangle shape centred on the origin */
function chamfer(w: number, h: number, c: number): THREE.Shape {
  const s = new THREE.Shape();
  const x = w / 2;
  const y = h / 2;
  s.moveTo(-x + c, -y);
  s.lineTo(x - c, -y);
  s.lineTo(x, -y + c);
  s.lineTo(x, y - c);
  s.lineTo(x - c, y);
  s.lineTo(-x + c, y);
  s.lineTo(-x, y - c);
  s.lineTo(-x, -y + c);
  s.closePath();
  return s;
}
/** a picture that arrives as pixels (counter-paint.ts) */
function picture(w: number, h: number): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8ClampedArray(w * h * 4), w, h);
  t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = true;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}
function textTexture(text: string, w: number, h: number, color: string, size: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = Math.round(w * 8);
  c.height = Math.round(h * 8);
  const g = c.getContext('2d')!;
  g.scale(8, 8);
  g.font = `700 ${size}px CtrGothic, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = color;
  g.shadowColor = color;
  g.shadowBlur = size * 0.3;
  g.fillText(text, w / 2, h / 2 + size * 0.05);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildCounter(): CounterRig {
  const group = new THREE.Group();
  group.name = 'CTR';
  group.position.set(0, MOUNT.y, MOUNT.z);

  const steel = new THREE.MeshPhysicalMaterial({ color: '#2a2c31', metalness: 0.6, roughness: 0.45 });
  const abs = new THREE.MeshPhysicalMaterial({ color: '#141519', metalness: 0, roughness: 0.62 });
  const box = (id: string, mat: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, r: number, parent: THREE.Object3D) => {
    const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, r), mat);
    m.name = id;
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  // base plate and a hinge block at its back
  box('CTR.base', steel, 280, 5, 75, 0, 2.5, 0, 1.2, group);
  box('CTR.stay.block', steel, 200, 18, 34, 0, 14, -14, 3, group);
  for (const sx of [-1, 1]) box('CTR.stay.arm.' + sx, steel, 10, MOUNT.lift, 30, sx * 90, MOUNT.lift / 2 + 5, -14, 2, group);
  const pivot = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 196, 20), steel);
  pivot.name = 'CTR.stay.pivot';
  pivot.rotation.z = Math.PI / 2;
  pivot.position.set(0, MOUNT.lift + 4, -14);
  group.add(pivot);

  // the head: face at z = 0, bottom edge at y = 0, tilted forward around the hinge
  const head = new THREE.Group();
  head.name = 'CTR.head';
  head.position.set(0, MOUNT.lift, 12);
  head.rotation.x = MOUNT.tilt;
  group.add(head);
  const fx = (x: number) => x - FACE_W / 2;
  const fy = (y: number) => FACE_H - y;

  box('CTR.body', abs, 446, 194, 44, 0, FACE_H / 2, -30, 8, head);
  for (let i = 0; i < 9; i++) box('CTR.body.vent.' + i, new THREE.MeshPhysicalMaterial({ color: '#050506', roughness: 0.9 }), 120, 3, 2, 0, 60 + i * 9, -52.5, 1, head);
  // front panel: a black acrylic slab; the printed face sits on its front with the LCD opening clear
  const slab = new THREE.MeshPhysicalMaterial({ color: '#050406', metalness: 0, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.06 });
  box('CTR.face.slab', slab, FACE_W, FACE_H, 6, 0, FACE_H / 2, -7.4, 4, head);

  const faceTex = picture(FACE_W * FACE_PX, FACE_H * FACE_PX);
  const faceMat = new THREE.MeshPhysicalMaterial({
    map: faceTex, emissiveMap: faceTex, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 1.1,
    roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05, transparent: true, alphaTest: 0.5,
  });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(FACE_W, FACE_H), faceMat);
  face.name = 'CTR.face';
  face.position.set(0, FACE_H / 2, -1.9);
  head.add(face);

  // LCD: black bezel in the opening, screen 1.5 mm behind the printed face, a thin cover glass on top
  const lcdTex = picture(LCD_W, LCD_H);
  const bezel = new THREE.Mesh(new THREE.PlaneGeometry(LCD_OPEN.w, LCD_OPEN.h), new THREE.MeshPhysicalMaterial({ color: '#070709', roughness: 0.5 }));
  bezel.name = 'CTR.lcd.bezel';
  bezel.position.set(fx(LCD_OPEN.x + LCD_OPEN.w / 2), fy(LCD_OPEN.y + LCD_OPEN.h / 2), -4.1);
  head.add(bezel);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(LCD_ACTIVE.w, LCD_ACTIVE.h), new THREE.MeshBasicMaterial({ map: lcdTex, toneMapped: false }));
  screen.name = 'CTR.lcd';
  screen.position.set(fx(LCD_ACTIVE.x + LCD_ACTIVE.w / 2), fy(LCD_ACTIVE.y + LCD_ACTIVE.h / 2), -3.4);
  head.add(screen);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(LCD_OPEN.w, LCD_OPEN.h),
    new THREE.MeshPhysicalMaterial({ color: '#ffffff', transparent: true, opacity: 0.08, roughness: 0.04, clearcoat: 1, depthWrite: false }));
  glass.name = 'CTR.lcd.glass';
  glass.position.set(bezel.position.x, bezel.position.y, -1.8);
  head.add(glass);

  // call button: milky chamfered cap standing 5 mm proud, lit from behind
  const callMat = new THREE.MeshPhysicalMaterial({ color: '#e8edf5', emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.35, roughness: 0.4, clearcoat: 0.6 });
  const callGeo = new THREE.ExtrudeGeometry(chamfer(CALL_RECT.w, CALL_RECT.h, 5), { depth: 4, bevelEnabled: true, bevelThickness: 1, bevelSize: 1, bevelSegments: 2 });
  const call = new THREE.Group();
  call.name = 'CTR.call';
  call.position.set(fx(CALL_RECT.x + CALL_RECT.w / 2), fy(CALL_RECT.y + CALL_RECT.h / 2), -2);
  call.add(new THREE.Mesh(callGeo, callMat));
  const callText = new THREE.Mesh(new THREE.PlaneGeometry(CALL_RECT.w, CALL_RECT.h), new THREE.MeshBasicMaterial({ map: textTexture('呼出', CALL_RECT.w, CALL_RECT.h, '#20232b', 15), transparent: true }));
  callText.position.z = 5.2;
  call.add(callText);
  head.add(call);

  // five keys under the LCD: dark caps with a lit legend and rim
  const keyGroups: Record<string, THREE.Group> = {};
  const legends: Record<string, string> = { menu: 'メニュー', left: '◀', right: '▶', ok: '決定', back: '戻る' };
  const keyRim = new THREE.MeshPhysicalMaterial({ color: '#0d0f14', emissive: new THREE.Color('#6f9cff'), emissiveIntensity: 0.55, roughness: 0.35 });
  const keyCap = new THREE.MeshPhysicalMaterial({ color: '#101218', roughness: 0.25, clearcoat: 0.8 });
  for (const k of KEY_RECTS) {
    const gk = new THREE.Group();
    gk.name = 'CTR.key.' + k.id;
    gk.position.set(fx(k.x + k.w / 2), fy(k.y + k.h / 2), -2);
    const rim = new THREE.Mesh(new THREE.ExtrudeGeometry(chamfer(k.w, k.h, 2.5), { depth: 2.4, bevelEnabled: false }), keyRim);
    const cap = new THREE.Mesh(new THREE.ExtrudeGeometry(chamfer(k.w - 1.6, k.h - 1.6, 2), { depth: 3, bevelEnabled: true, bevelThickness: 0.5, bevelSize: 0.4, bevelSegments: 1 }), keyCap);
    const txt = new THREE.Mesh(new THREE.PlaneGeometry(k.w, k.h), new THREE.MeshBasicMaterial({ map: textTexture(legends[k.id], k.w, k.h, '#d6e4ff', legends[k.id].length > 2 ? 4.4 : 7), transparent: true, toneMapped: false }));
    txt.position.z = 3.6;
    gk.add(rim, cap, txt);
    head.add(gk);
    keyGroups[k.id] = gk;
  }
  keyGroups.call = call;

  // edge light: small LEDs behind a light guide along the top and both sides
  const ledPos: THREE.Vector3[] = [];
  for (let i = 0; i < 46; i++) ledPos.push(new THREE.Vector3(fx(5 + i * 10), FACE_H + 1.2, -4));
  for (const sx of [-1, 1]) for (let i = 0; i < 20; i++) ledPos.push(new THREE.Vector3(sx * (FACE_W / 2 + 1.2), FACE_H - 5 - i * 10, -4));
  /** how far along the strip an LED is from the middle of the top edge, 0 to 1 */
  const reach = FACE_W / 2 + FACE_H;
  const way = ledPos.map((p) => (Math.abs(p.y - (FACE_H + 1.2)) < 0.01 ? Math.abs(p.x) : FACE_W / 2 + FACE_H - p.y) / reach);
  // LEDs touch each other so the strip reads as one light guide; a milky cover softens the joints
  const leds = new THREE.InstancedMesh(new THREE.BoxGeometry(10.2, 10.2, 4.4), new THREE.MeshBasicMaterial({ toneMapped: false }), ledPos.length);
  const diffuser = new THREE.MeshPhysicalMaterial({ color: '#ffffff', transparent: true, opacity: 0.1, roughness: 0.6, depthWrite: false });
  box('CTR.light.cover.top', diffuser, FACE_W + 6, 4.2, 6, 0, FACE_H + 1.2, -4, 1.5, head);
  for (const sx of [-1, 1]) box('CTR.light.cover.' + sx, diffuser, 4.2, FACE_H - 2, 6, sx * (FACE_W / 2 + 1.2), FACE_H / 2, -4, 1.5, head);
  leds.name = 'CTR.light';
  // what the strip throws on the glossy front beside it and, less, on the air around it: one ribbon along the strip,
  // brightest on it and gone at both edges
  const ACROSS: [number, number][] = [[-13, 0], [-5, 0.12], [-1.2, 0.7], [1.2, 0.7], [4, 0.16], [9, 0]];
  const left = ledPos.map((p, i) => ({ p, i })).filter(({ p }) => p.x < -FACE_W / 2 && p.y < FACE_H - 13).reverse();
  const right = ledPos.map((p, i) => ({ p, i })).filter(({ p }) => p.x > FACE_W / 2 && p.y < FACE_H - 13);
  const across = ledPos.map((p, i) => ({ p, i })).slice(0, 46);
  const path = [
    ...left.map(({ p, i }) => ({ x: p.x, y: p.y, nx: -1, ny: 0, i })),
    { x: -FACE_W / 2 - 1.2, y: FACE_H + 1.2, nx: -1, ny: 1, i: 0 },
    ...across.map(({ p, i }) => ({ x: p.x, y: p.y, nx: 0, ny: 1, i })).slice(2, -2),
    { x: FACE_W / 2 + 1.2, y: FACE_H + 1.2, nx: 1, ny: 1, i: 45 },
    ...right.map(({ p, i }) => ({ x: p.x, y: p.y, nx: 1, ny: 0, i })),
  ];
  const ribbon = new THREE.BufferGeometry();
  ribbon.setAttribute('position', new THREE.Float32BufferAttribute(path.flatMap((q) => ACROSS.flatMap(([d]) => [q.x + q.nx * d, q.y + q.ny * d, -1.2])), 3));
  const lit = new THREE.Float32BufferAttribute(new Float32Array(path.length * ACROSS.length * 3), 3);
  ribbon.setAttribute('color', lit);
  const faces: number[] = [];
  for (let i = 0; i + 1 < path.length; i++) for (let j = 0; j + 1 < ACROSS.length; j++) {
    const v = i * ACROSS.length + j;
    faces.push(v, v + ACROSS.length, v + 1, v + 1, v + ACROSS.length, v + ACROSS.length + 1);
  }
  ribbon.setIndex(faces);
  const glow = new THREE.Mesh(ribbon, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
  glow.name = 'CTR.light.glow';
  const mtx = new THREE.Matrix4();
  ledPos.forEach((p, i) => {
    const top = Math.abs(p.y - (FACE_H + 1.2)) < 0.01;
    mtx.makeScale(top ? 1 : 0.28, top ? 0.28 : 1, 1).setPosition(p);
    leds.setMatrixAt(i, mtx);
    leds.setColorAt(i, new THREE.Color('#9aa7b8'));
  });
  head.add(leds, glow);

  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  /** what the strip was last lit for: at rest it does not change */
  let shown = '';
  const pressedUntil: Record<string, number> = {};
  const white = new THREE.Color('#c9d3e2');
  const c = new THREE.Color();
  group.updateMatrixWorld(true);
  const center = new THREE.Vector3(0, FACE_H / 2, 0).applyMatrix4(head.matrixWorld);
  const top = new THREE.Vector3(0, FACE_H + 4, 0).applyMatrix4(head.matrixWorld).y;

  return {
    group,
    print(what, pixels) {
      const t = what === 'face' ? faceTex : lcdTex;
      t.image.data = pixels;
      t.needsUpdate = true;
    },
    targets: [...Object.entries(keyGroups).map(([id, obj]) => ({ obj, key: id as CounterKey }))],
    press(key, now) {
      pressedUntil[key] = now + 110;
    },
    tick(now, light) {
      for (const [id, g] of Object.entries(keyGroups)) g.position.z = now < (pressedUntil[id] ?? 0) ? -3.2 : -2;
      const lamp = light.call ? 'call' : (light.kind ?? 'rest');
      if (lamp === 'rest' && shown === 'rest') return;
      shown = lamp;
      // only the hit's signal and the call button change the light; the pace is a design value
      const still = calm.matches;
      const blink = still ? 1 : 0.5 - 0.5 * Math.cos((now / 700) * Math.PI * 2);
      for (let i = 0; i < ledPos.length; i++) {
        if (light.call) c.copy(CALL_COLOR).multiplyScalar(0.12 + 1.3 * blink);
        else if (light.kind) {
          // two lights run from the middle of the top edge down both sides, each with a tail
          const u = (((now / 1100 - way[i]) % 0.5) + 0.5) % 0.5;
          c.copy(LIGHT_COLOR[light.kind]).multiplyScalar(still ? 0.8 : 0.28 + 1.1 * Math.min(1, u / 0.05) * Math.max(0, 1 - u / 0.34) ** 2);
        } else c.copy(white).multiplyScalar(0.16);
        leds.setColorAt(i, c);
      }
      path.forEach(({ i }, k) => {
        leds.getColorAt(i, c);
        c.multiplyScalar((lamp === 'rest' ? 0.5 : 1) * Math.min(1, k / 2, (path.length - 1 - k) / 2));
        ACROSS.forEach(([, g], j) => lit.setXYZ(k * ACROSS.length + j, c.r * g, c.g * g, c.b * g));
      });
      leds.instanceColor!.needsUpdate = lit.needsUpdate = true;
      callMat.emissiveIntensity = light.call ? 0.2 + 1.4 * blink : 0.35;
      callMat.emissive.set(light.call ? '#ff4a3a' : '#ffffff');
    },
    center,
    top,
  };
}
