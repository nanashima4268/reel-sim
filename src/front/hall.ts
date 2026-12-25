import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Chassis } from './chassis.ts';
import { chute, LENDER, lender, type LiveLender, liveLender } from './hall-lender.ts';
import { LENDER_AT } from './lender-chute.ts';
import { merge, props, stool } from './hall-props.ts';
import type { Neighbour } from './neighbours.ts';
import { DETAIL } from './graphics.ts';
import { coat } from './materials.ts';
import type { Shaders, View } from './shaders.ts';

/**
 * The hall around the machine: the island it stands in, its neighbours, the floor and the ceiling.
 * It is drawn into a picture of its own, and only when the camera has moved; during play the cabinet is
 * drawn over that one picture, so the hall costs a single textured quad. What stands against the machine
 * is sharp and the rest softens with distance from it.
 * The neighbours are this cabinet at rest (neighbours.ts), the rest is original; nothing here follows the
 * game (docs/specs/cabinet.md).
 */
export interface HallLook {
  /** boards of the island: fascia behind the counters, fillers between machines, plinth */
  fascia: string;
  filler: string;
  plinth: string;
  trim: string;
  floor: { a: string; b: string; tile: number; rough: number };
  ceiling: string;
  wall: string;
  /** colour of the ceiling lights and how much of it reaches the boards */
  light: string;
  ambient: number;
  spot: number;
  /** ceiling fittings: round downlights or lines along the aisle */
  fitting: 'round' | 'line';
  /** strip of light along the top of the island */
  cove: { color: string; power: number };
  /** pattern of the boards: speckled laminate, plain, or wood grain */
  grain: 'speckle' | 'plain' | 'wood';
  /** brightness of the neighbours against this machine, and the colour their fronts throw on the island */
  glow: number;
  spill: string;
  /** the lending unit's lamp, and whether it hands out medals */
  lamp: string;
  medals: boolean;
  /** a unit that lends balls: it stands at the left of its machine */
  balls?: boolean;
  /** covers of the stools and banners, medal boxes, and whether there are ashtrays on the ledge */
  seat: string;
  box: string;
  ashtrays: boolean;
  /** what the plating and the gloss show (finishes.ts): this machine's front as the opposite row, how bright unlit surfaces are, and the gain that keeps the mean */
  mirror: { front: Record<'frame' | 'sign' | 'screen' | 'lower' | 'side', string>; base: number; gain: number };
}

/** one hall for each machine (decision 0028): a bright one, a dark one, and a warm one of about 2010 */
export const HALL_LOOKS: Record<string, HallLook> = {
  m1: {
    fascia: '#a9a194', filler: '#857c70', plinth: '#54493f', trim: '#b9b6ae',
    floor: { a: '#958b7a', b: '#817665', tile: 450, rough: 0.28 },
    ceiling: '#d8d2c8', wall: '#c9bda9', light: '#ffe9cf', ambient: 1.35, spot: 1.05, fitting: 'round',
    cove: { color: '#ffe2bd', power: 1.4 }, glow: 0.66, spill: '#7f9dff', grain: 'speckle', lamp: '#35e07c', medals: true,
    seat: '#b3262e', box: '#c8281e', ashtrays: false,
    mirror: { front: { frame: '#a9a7ae', sign: '#c8303a', screen: '#2c4fd6', lower: '#5b74d8', side: '#8d8c96' }, base: 0.3, gain: 0.892 },
  },
  m2: {
    fascia: '#30303a', filler: '#24242b', plinth: '#1b1b20', trim: '#6a6c78',
    floor: { a: '#4a3350', b: '#241b2b', tile: 700, rough: 0.85 },
    ceiling: '#1b1c22', wall: '#20202a', light: '#dfe8ff', ambient: 0.7, spot: 0.9, fitting: 'line',
    cove: { color: '#6a7dff', power: 1.2 }, glow: 0.66, spill: '#ff8a5c', grain: 'plain', lamp: '#4aa8ff', medals: false,
    seat: '#3b3f8f', box: '#3b3f8f', ashtrays: false,
    mirror: { front: { frame: '#1c1c20', sign: '#c4702c', screen: '#5c6c98', lower: '#b8482c', side: '#b01e36' }, base: 0.5, gain: 2.016 },
  },
  m3: {
    fascia: '#8d5f3c', filler: '#4a2f22', plinth: '#3a241b', trim: '#a88a58',
    floor: { a: '#6e2a26', b: '#43171b', tile: 700, rough: 0.92 },
    ceiling: '#b7a184', wall: '#8a6a4a', light: '#ffd09a', ambient: 1, spot: 1.5, fitting: 'round',
    cove: { color: '#ffc27a', power: 1.4 }, glow: 0.66, spill: '#ff9a78', grain: 'wood', lamp: '#ff7a2a', medals: true,
    seat: '#8f2f1c', box: '#d06a1a', ashtrays: true,
    mirror: { front: { frame: '#3a2468', sign: '#c08a34', screen: '#b0486c', lower: '#8a3c78', side: '#c23020' }, base: 0.3, gain: 1.599 },
  },
  // the first pachinko machine's: a bright hall of today (decision 0042)
  p1: {
    fascia: '#a7acb2', filler: '#959ba2', plinth: '#565d66', trim: '#b9bec4',
    floor: { a: '#a39f97', b: '#8f8b84', tile: 600, rough: 0.28 },
    ceiling: '#d6dadd', wall: '#c4c6c6', light: '#f6f8ff', ambient: 1.3, spot: 1.05, fitting: 'line',
    cove: { color: '#cfe6ff', power: 1.5 }, glow: 0.66, spill: '#6ab0ff', grain: 'speckle', lamp: '#35d8a0', medals: false, balls: true,
    seat: '#1f4f8f', box: '#1f4f8f', ashtrays: false,
    mirror: { front: { frame: '#8b939c', sign: '#3a78d0', screen: '#24508c', lower: '#1a2c54', side: '#2f9ad0' }, base: 0.3, gain: 0.761 },
  },
};

/** What a machine needs of the island it stands in. Millimetres on the cabinet's axes. */
export interface Site {
  top: number;
  bottom: number;
  /** the machine's own width, between the boards, and from one machine to the next */
  width: number;
  pitch: number;
  /** the upper corner of the lending unit that serves the machine */
  lender: { x: number; y: number; z: number };
  /** how far out the island is drawn sharply, and how much farther out than at a slot machine the stools stand */
  reach: number;
  stool: number;
  /** builds what belongs to one machine, over and under it and up to the next */
  bay(kit: Kit): void;
  /** the parts of the lending unit that stand before the machine: the player's own are drawn with the machine */
  before?(look: HallLook): T.Mesh[];
  /** where cups stand, and what the banners say */
  cup: { x: number; z: number };
  banner: string;
}
/** what the parts of an island are made with; everything goes into the bay that is repeated */
export type Kit = ReturnType<typeof buildHall>['kit'];

/** the slot machines' place */
export function slotSite(look: HallLook, ch: Chassis): Site {
  return {
    top: ch.top, bottom: ch.bottom, width: 475, pitch: 620, lender: { x: LENDER_AT.x, y: ch.top - LENDER_AT.down, z: LENDER_AT.z },
    reach: 100, stool: 0, bay: slotBay, ...(look.medals && { before: () => [chute()] }), cup: { x: 110.5, z: 14 }, banner: 'SLOT',
  };
}
const BELOW = 640;
const HEADROOM = 2900;
/** bays to each side */
const LAST = 6;

function canvas(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
/** a colour picture and the same marks as roughness: boards are never one flat tone */
function board(color: string, grain: HallLook['grain']) {
  const size = 512;
  let seed = 7;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const t = canvas(size, size, (g) => {
    g.fillStyle = color;
    g.fillRect(0, 0, size, size);
    if (grain === 'wood')
      for (let i = 0; i < 420; i++) {
        const y = rnd() * size;
        g.strokeStyle = rnd() < 0.6 ? `rgba(20,8,2,${0.05 + rnd() * 0.16})` : `rgba(255,214,160,${0.03 + rnd() * 0.07})`;
        g.lineWidth = 0.6 + rnd() * 2.2;
        const bend = (rnd() - 0.5) * 14;
        for (const dy of [-size, 0, size]) {
          g.beginPath();
          g.moveTo(0, y + dy);
          g.bezierCurveTo(size * 0.3, y + dy + bend, size * 0.7, y + dy - bend, size, y + dy);
          g.stroke();
        }
      }
    else
      for (let i = 0; i < (grain === 'speckle' ? 5200 : 1400); i++) {
        g.fillStyle = rnd() < 0.5 ? `rgba(0,0,0,${rnd() * 0.09})` : `rgba(255,255,255,${rnd() * 0.08})`;
        g.fillRect(rnd() * size, rnd() * size, 1, 1);
      }
  });
  t.wrapS = t.wrapT = T.RepeatWrapping;
  return t;
}

function buildHall(look: HallLook, site: Site, environment: T.Texture) {
  const { pitch: PITCH, width: WIDTH } = site;
  const room = new T.Scene();
  /** where new parts go: the room, or the bay that is made once and repeated */
  let into: T.Object3D = room;
  room.environment = environment;
  room.environmentIntensity = 0.35;
  const unit = new T.BoxGeometry();
  const matte = (color: string, roughness = 0.7, metalness = 0) => new T.MeshPhysicalMaterial({ color, roughness, metalness });
  const lit = (color: T.ColorRepresentation, k: number, map?: T.Texture) => new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(k), map: map ?? null });
  const box = (mat: T.Material, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, parent: T.Object3D = into) => {
    const m = new T.Mesh(unit, mat);
    m.scale.set(x1 - x0, y1 - y0, z1 - z0);
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    parent.add(m);
    return m;
  };
  const { top, bottom } = site;
  const floorY = bottom - BELOW;
  const ceilingY = floorY + HEADROOM;
  const end = (LAST + 0.5) * PITCH;

  // --- shell
  const { a, b, tile, rough } = look.floor;
  const tiles = canvas(1024, 1024, (g) => {
    let seed = 11;
    const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const stone = rough < 0.5;
    g.fillStyle = b;
    g.fillRect(0, 0, 1024, 1024);
    if (stone) {
      for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        g.fillStyle = (x + y) % 2 ? a : b;
        g.fillRect(x * 512, y * 512, 512, 512);
      }
      for (let i = 0; i < 26000; i++) {
        g.fillStyle = rnd() < 0.55 ? `rgba(40,30,20,${rnd() * 0.2})` : `rgba(255,250,240,${rnd() * 0.22})`;
        g.fillRect(rnd() * 1024, rnd() * 1024, 1 + rnd() * 3, 1 + rnd() * 3);
      }
      g.fillStyle = '#4a4238';
      for (const at of [0, 512]) (g.fillRect(at, 0, 4, 1024), g.fillRect(0, at, 1024, 4));
    } else {
      // carpet: broad ribbons that meet at the edges of the repeat, then the pile
      g.strokeStyle = a;
      for (let i = -1; i < 5; i++) {
        g.lineWidth = i % 2 ? 26 : 74;
        const x = i * 256;
        g.beginPath();
        g.moveTo(x, 0);
        g.bezierCurveTo(x + 330, 260, x - 74, 700, x + 256, 1024);
        g.stroke();
      }
      g.strokeStyle = look.trim;
      g.globalAlpha = 0.35;
      g.lineWidth = 5;
      for (let i = -1; i < 5; i++) {
        const x = i * 256 + 60;
        g.beginPath();
        g.moveTo(x, 0);
        g.bezierCurveTo(x + 330, 260, x - 74, 700, x + 256, 1024);
        g.stroke();
      }
      g.globalAlpha = 1;
      for (let i = 0; i < 60000; i++) {
        g.fillStyle = rnd() < 0.6 ? `rgba(0,0,0,${rnd() * 0.3})` : `rgba(255,230,210,${rnd() * 0.12})`;
        g.fillRect(rnd() * 1024, rnd() * 1024, 2, 3);
      }
    }
  });
  tiles.wrapS = tiles.wrapT = T.RepeatWrapping;
  tiles.repeat.set(16000 / tile / 2, 10000 / tile / 2);
  const ground = new T.MeshPhysicalMaterial({ map: tiles, roughness: rough });
  /** what a polished floor shows; drawn by installHall */
  const mirror = rough < 0.5 && DETAIL ? { map: { value: null as T.Texture | null }, size: { value: new T.Vector2(1, 1) } } : null;
  if (mirror) {
    ground.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { mirrorMap: mirror.map, mirrorSize: mirror.size });
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D mirrorMap;\nuniform vec2 mirrorSize;')
        .replace('#include <opaque_fragment>', `
          float glance = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 4.0);
          vec2 at = gl_FragCoord.xy / mirrorSize;
          // polish is not a mirror: sharp near the foot of things, soft above
          vec3 image = 0.5 * textureLod(mirrorMap, at, 1.5).rgb + 0.5 * textureLod(mirrorMap, at, 3.5).rgb;
          outgoingLight += min(image, vec3(4.0)) * (0.07 + 0.6 * glance);
          #include <opaque_fragment>`);
    };
  }
  const floor = new T.Mesh(new T.PlaneGeometry(16000, 10000), ground);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, floorY, 0);
  room.add(floor);
  const ceiling = matte(look.ceiling, 0.95);
  // faces down only: the camera may rise above it, and then looks through
  const overhead = (mat: T.Material, w: number, d: number, x: number, y: number, z: number) => {
    const m = new T.Mesh(new T.PlaneGeometry(w, d), mat);
    m.rotation.x = Math.PI / 2;
    m.position.set(x, y, z);
    room.add(m);
  };
  overhead(ceiling, 16000, 10500, 0, ceilingY, -1750);
  box(matte(look.wall, 0.9), -8000, 8000, floorY, ceilingY, -7020, -7000);
  for (const s of [-1, 1]) box(matte(look.wall, 0.9), s * 8000 - 10, s * 8000 + 10, floorY, ceilingY, -7000, 3500);

  // --- ceiling lights: seen themselves, and as light on the boards
  const bulb = lit(look.light, 7);
  for (const z of [900, -2600, -5200]) {
    if (look.fitting === 'line') overhead(bulb, 14000, 44, 0, ceilingY - 3, z);
    else for (let x = -6000; x <= 6000; x += 1500) overhead(bulb, 150, 150, x, ceilingY - 3, z); // round once blurred
  }
  room.add(new T.HemisphereLight(look.light, new T.Color(look.floor.a), look.ambient));
  for (const x of [-1500, 0, 1500]) {
    const s = new T.SpotLight(look.light, 1, 0, 0.95, 0.9, 0);
    s.position.set(x, ceilingY - 20, 900);
    if (!x) {
      // its shadows are drawn once: nothing in the hall moves
      s.castShadow = true;
      s.shadow.mapSize.set(2048, 2048);
      s.shadow.camera.near = 300;
      s.shadow.camera.far = 4000;
      s.shadow.radius = 5;
      s.shadow.bias = -0.0004;
      s.shadow.normalBias = 3;
      s.shadow.autoUpdate = false;
    }
    s.target.position.set(x, floorY, 700);
    // the middle one does most of the work, so that its shadows are not filled in by the others
    s.intensity = (x ? 0.45 : 1.8) * look.spot;
    room.add(s, s.target);
  }

  // --- the island
  const wood = (color: string, roughness: number) => {
    const m = new T.MeshPhysicalMaterial({ map: board(color, look.grain), roughness });
    // boards are laid out in the room, 700 mm to a repeat
    m.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
        vec4 place = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          place = instanceMatrix * place;
        #endif
        vec3 lie = abs(normal);
        vMapUv = (lie.z > 0.5 ? place.xy : lie.y > 0.5 ? place.xz : place.zy) / 700.0;`);
    };
    return m;
  };
  const fascia = wood(look.fascia, 0.42);
  const filler = wood(look.filler, 0.38);
  const plinth = wood(look.plinth, 0.5);
  const trim = matte(look.trim, 0.26, 0.9);
  const steel = matte('#a9abb0', 0.34, 1);
  const black = matte('#0d0d10', 0.4);
  const joint = matte('#020203', 1);
  /** with rounded edges, which is what catches the light */
  const soft = (mat: T.Material, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, r = 3) => {
    const m = new T.Mesh(new RoundedBoxGeometry(x1 - x0, y1 - y0, z1 - z0, 3, r), mat);
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    into.add(m);
    return m;
  };
  const plate = new T.PlaneGeometry(1, 1);
  const show = (mat: T.Material, w: number, h: number, x: number, y: number, z: number) => {
    const m = new T.Mesh(plate, mat);
    m.scale.set(w, h, 1);
    m.position.set(x, y, z);
    into.add(m);
    return m;
  };
  const screw = new T.SphereGeometry(4, 10, 6);
  const stud = (x: number, y: number, z: number) => {
    const m = new T.Mesh(screw, steel);
    m.scale.z = 0.35;
    m.position.set(x, y, z);
    into.add(m);
  };
  box(black, -end, end, floorY, floorY + 90, -520, -90); // toe space
  box(steel, -end, end, floorY + 4, floorY + 84, -92, -89);
  // the ledge the machines stand on
  if (site.bay === slotBay) {
    soft(trim, -end, end, bottom - 26, bottom, -560, 58, 8);
    soft(black, -end, end, bottom - 40, bottom - 26, -560, 44, 3);
  }
  soft(trim, -end, end, top + 300, top + 318, -570, -118, 6);
  box(lit(look.cove.color, look.cove.power), -end, end, top + 288, top + 297, -147, -140);
  box(filler, -end, end, bottom, top - 1, -560, -300);
  // the next island, seen over the top of this one
  box(fascia, -end, end, floorY, top + 312, -4600, -3600);
  box(lit(look.cove.color, look.cove.power * 0.8), -end, end, top + 230, top + 260, -3598, -3590);

  // soft shade where things stand against the boards: the light comes from above and in front
  const shade = (draw: (g: CanvasRenderingContext2D) => void, k = 1) => {
    const m = new T.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: k, depthWrite: false, alphaMap: canvas(64, 64, (g) => (g.fillStyle = '#000', g.fillRect(0, 0, 64, 64), draw(g))) });
    m.alphaMap!.colorSpace = T.NoColorSpace;
    return m;
  };
  const pool = shade((g) => {
    // without canvas filters, which Safari lacks
    for (let i = 0; i < 16; i++) {
      g.fillStyle = `rgba(255,255,255,${0.1})`;
      g.beginPath();
      g.roundRect(i, i, 64 - 2 * i, 64 - 2 * i, 16 - i);
      g.fill();
    }
  });
  const sides = shade((g) => {
    const p = g.createLinearGradient(0, 0, 64, 0);
    for (const [at, c] of [[0, '#e0e0e0'], [0.1, '#8a8a8a'], [0.3, '#303030'], [0.7, '#303030'], [0.9, '#8a8a8a'], [1, '#e0e0e0']] as const) p.addColorStop(at, c);
    g.fillStyle = p;
    g.fillRect(0, 0, 64, 64);
  });
  const fade = shade((g) => {
    const p = g.createLinearGradient(0, 0, 0, 64);
    p.addColorStop(0, '#d8d8d8');
    p.addColorStop(0.35, '#5a5a5a');
    p.addColorStop(1, '#000');
    g.fillStyle = p;
    g.fillRect(0, 0, 64, 64);
  });
  show(fade, 2 * end, 700, 0, floorY + 1, 256).rotation.x = -Math.PI / 2; // under the overhang of the island
  const kit = { look, site, floorY, end, box, soft, show, stud, matte, lit, wood, canvas, add: (o: T.Object3D) => void into.add(o), fascia, filler, plinth, trim, steel, black, joint, pool, sides, fade };
  const bay = new T.Group();
  into = bay;
  site.bay(kit);
  into = room;
  merge(bay);
  repeat(bay, room, PITCH);
  if (site.before) {
    const spouts = new T.Group();
    const parts = site.before(look);
    for (const one of parts) one.geometry.translate(site.lender.x, site.lender.y, site.lender.z);
    spouts.add(...parts);
    repeat(spouts, room, PITCH, true);
    // this machine's own is drawn before the hall, with what runs in it; here it only throws its shadow
    for (const one of parts) into.add(new T.Mesh(one.geometry, new T.MeshPhysicalMaterial({ colorWrite: false, depthWrite: false })));
  }
  // what each front throws on the ledge, the boards beside it and the floor
  for (let k = -2; k <= 2; k++) {
    const l = new T.PointLight(look.spill, 150, 1500, 1);
    l.position.set(k * PITCH, -230, 250);
    room.add(l);
  }
  props(room, look, { pitch: PITCH, width: WIDTH, last: LAST, top, bottom, floorY, ceilingY, cup: site.cup, banner: site.banner });
  merge(room);
  const seats = new T.Group();
  const one = stool(look);
  merge(one);
  for (let k = -LAST; k <= LAST; k++) {
    const c = one.clone();
    c.position.set(k * PITCH, floorY, site.stool);
    // turned a little, as people leave them
    c.rotation.y = 0;
    c.name = 'HALL.stool';
    seats.add(c);
  }
  room.add(seats);
  share(room);
  room.traverse((o) => {
    if (!(o instanceof T.Mesh)) return;
    const m = o.material as T.Material;
    o.receiveShadow = true;
    o.castShadow = !m.transparent && !(m instanceof T.MeshBasicMaterial);
  });
  return { room, seats: seats.children, floorY, mirror, kit };
}

/** one slot machine's part of the island */
function slotBay({ look, site, floorY, soft, box, show, stud, add, fascia, filler, plinth, trim, steel, joint, pool, sides, fade }: Kit) {
  const { top, bottom, pitch: PITCH, width: WIDTH, lender: at } = site;
  const x = 0;
  const gap = PITCH - WIDTH;
  const x0 = x + WIDTH / 2;
  const mid = x0 + gap / 2;
  const gapLeft = at.x - x0;
  // boards of one bay, with their joints
  soft(plinth, x - PITCH / 2 + 1.5, x + PITCH / 2 - 1.5, floorY + 92, bottom - 40, -60, -40, 2);
  box(joint, x + PITCH / 2 - 2, x + PITCH / 2 + 2, floorY + 90, bottom - 34, -70, -46);
  soft(fascia, x - PITCH / 2 + 1.5, x + PITCH / 2 - 1.5, top + 2, top + 284, -170, -150, 2);
  box(joint, x + PITCH / 2 - 2, x + PITCH / 2 + 2, top, top + 286, -170, -156);
  for (const [sx, y] of [[-1, 26], [1, 26], [-1, 262], [1, 262]]) stud(x + sx * (PITCH / 2 - 24), top + y, -149);
  show(fade, PITCH, 130, x, bottom - 105, -39.4); // under the ledge
  show(pool, 560, 330, x, top + 112, -149); // behind the counter
  show(fade, PITCH, 60, x, top + 254, -149.2); // under the cove rail
  // a small steel pocket let into the plinth, as island makers fit them
  soft(steel, mid - 46, mid + 46, bottom - 176, bottom - 128, -44, -37, 6);
  box(joint, mid - 34, mid + 34, bottom - 166, bottom - 138, -40, -36);
  soft(trim, x0 + 1, x0 + gap - 1, top - 12, top, -300, 8, 5); // the shelf goes on between the machines, which carry it
  // between this machine and the next: a board and the unit that lends medals
  soft(filler, x0 + 2, x0 + gap - 2, bottom + 1, top - 13, -300, -44, 3);
  show(sides, gap - 4, top - bottom - 16, mid, (top + bottom) / 2, -43.4);
  const service = lender(look);
  service.position.set(at.x, at.y, at.z);
  add(service);
  const wide = look.medals ? LENDER.medal.w : LENDER.card.w;
  // the narrow board beside the unit: two studs and a printed card in a frame
  const n = x0 + gapLeft + wide + (gap - gapLeft - wide) / 2;
  for (const y of [bottom + 30, top - 40]) stud(n, y, -43);
  // under the machine and its counter
  show(pool, 560, 250, x, bottom + 0.8, -40).rotation.x = -Math.PI / 2;
  show(pool, 330, 130, x, top + 0.8, -50).rotation.x = -Math.PI / 2;
}

const white = (colorSpace: T.ColorSpace) => {
  const t = new T.DataTexture(new Uint8Array(4).fill(255), 1, 1);
  t.colorSpace = colorSpace;
  t.needsUpdate = true;
  return t;
};

/**
 * Lets the lit parts share their programs (materials.ts): what a material or a part does without, it gets in white, and
 * every mesh is an instanced one. The hall is drawn only when the camera moves, so what this costs does not matter.
 */
export function share(room: T.Object3D) {
  const [colour, plain] = [white(T.SRGBColorSpace), white(T.NoColorSpace)];
  const alone: T.Mesh[] = [];
  room.traverse((o) => {
    if (!(o instanceof T.Mesh) || !(o.material instanceof T.MeshPhysicalMaterial)) return;
    const m = o.material;
    m.map ??= colour;
    m.emissiveMap ??= colour;
    m.roughnessMap = DETAIL ? (m.roughnessMap ?? plain) : null;
    m.clearcoatRoughnessMap = DETAIL ? (m.clearcoatRoughnessMap ?? plain) : null;
    m.clearcoat = coat(m.clearcoat);
    if (!DETAIL) m.sheen = 0;
    m.vertexColors = true;
    const g = o.geometry as T.BufferGeometry;
    if (!g.hasAttribute('color')) g.setAttribute('color', new T.BufferAttribute(new Uint8Array(g.attributes.position.count * 3).fill(255), 3, true));
    if (!(o instanceof T.InstancedMesh)) alone.push(o);
  });
  for (const o of alone) {
    const one = new T.InstancedMesh(o.geometry, o.material, 1);
    one.setMatrixAt(0, new T.Matrix4());
    one.position.copy(o.position);
    one.quaternion.copy(o.quaternion);
    one.scale.copy(o.scale);
    one.name = o.name;
    o.parent!.add(one);
    o.removeFromParent();
  }
}

/** one instance of each merged mesh of `bay` for every machine of the island, or for all but this one */
function repeat(bay: T.Object3D, room: T.Object3D, pitch: number, others = false) {
  const at = new T.Matrix4();
  for (const m of bay.children) {
    if (!(m instanceof T.Mesh)) continue; // emptied groups
    const bays = Array.from({ length: 2 * LAST + 1 }, (_, i) => i - LAST).filter((k) => k || !others);
    const all = new T.InstancedMesh(m.geometry, m.material, bays.length);
    bays.forEach((k, i) => all.setMatrixAt(i, at.makeTranslation(k * pitch, 0, 0)));
    all.computeBoundingSphere();
    room.add(all);
  }
}

const QUAD = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const BLUR = /* glsl */ `
  uniform sampler2D map;
  uniform vec2 stride;
  varying vec2 vUv;
  void main() {
    vec3 sum = vec3(0.0);
    float all = 0.0;
    for (int i = -6; i <= 6; i++) {
      float w = exp(-float(i * i) / 13.5);
      // a cap keeps one lamp from flooding the picture
      sum += w * min(texture2D(map, vUv + float(i) * stride).rgb, vec3(8.0));
      all += w;
    }
    gl_FragColor = vec4(sum / all, 1.0);
  }`;
/** picks between the sharp picture and two soft ones by the distance of each point from the machine */
const FOCUS = /* glsl */ `
  uniform sampler2D sharp;
  uniform sampler2D near;
  uniform sampler2D far;
  uniform sampler2D depth;
  uniform mat4 unproject;
  uniform vec2 heights;
  uniform float reach;
  varying vec2 vUv;
  void main() {
    vec4 p = unproject * vec4(vec3(vUv, texture2D(depth, vUv).r) * 2.0 - 1.0, 1.0);
    p.xyz /= p.w;
    vec3 off = vec3(max(abs(p.x) - 300.0, 0.0), max(max(p.y - heights.x, heights.y - p.y), 0.0), max(max(-160.0 - p.z, p.z - reach), 0.0));
    float d = length(off);
    float a = smoothstep(0.0, 160.0, d);
    float b = smoothstep(180.0, 1500.0, d);
    vec3 c = mix(texture2D(sharp, vUv).rgb, texture2D(near, vUv).rgb, a);
    gl_FragColor = vec4(mix(c, texture2D(far, vUv).rgb, b), 1.0);
  }`;
/** standard deviations of the two soft pictures, in millimetres at the machine's front */
const SOFT = [2.6, 9];

export interface Hall {
  /** puts the neighbours in; the hall is not drawn before */
  furnish(n: Neighbour): void;
  /** the unit at this machine */
  lender: LiveLender;
  /** the hall alone, as it is drawn; null without one */
  view: (View & { what: T.Scene }) | null;
}

function ownLender(look: HallLook, site: Site) {
  const own = liveLender(look);
  own.group.position.set(site.lender.x, site.lender.y, site.lender.z);
  if (look.balls) own.group.add(...(site.before?.(look) ?? []));
  return own;
}

/** The machine and its lending unit alone, before the page's own ground. */
export function noHall(scene: T.Scene, look: HallLook, site: Site): Hall {
  const own = ownLender(look, site);
  // the unit's body is a part of the hall otherwise
  const body = new T.Group();
  body.add(lender(look));
  merge(body);
  share(body);
  own.group.add(body);
  return { lender: own, view: null, furnish: () => void scene.add(own.group) };
}

/** Puts the hall behind `scene` as its background; redraws it when the camera or the size has changed. */
export function installHall(renderer: T.WebGLRenderer, shaders: Shaders, scene: T.Scene, look: HallLook, site: Site): Hall {
  const { room, seats, floorY, mirror } = buildHall(look, site, scene.environment!);
  const target = (more: T.RenderTargetOptions = {}) => new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, depthBuffer: false, ...more });
  const sharp = target({ samples: 4, depthBuffer: true, depthTexture: new T.DepthTexture(1, 1) });
  const blurs = SOFT.map(() => [target(), target()]);
  const result = target();
  const quad = (fragmentShader: string, uniforms: Record<string, T.IUniform>) =>
    new T.ShaderMaterial({ uniforms, vertexShader: QUAD, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false });
  const stride = new T.Vector2();
  const blur = quad(BLUR, { map: { value: null }, stride: { value: stride } });
  const unproject = new T.Matrix4();
  const focus = quad(FOCUS, {
    sharp: { value: sharp.texture }, near: { value: blurs[0][1].texture }, far: { value: blurs[1][1].texture }, depth: { value: sharp.depthTexture },
    unproject: { value: unproject }, heights: { value: new T.Vector2(site.top + 330, site.bottom - 60) }, reach: { value: site.reach },
  });
  // The cabinet is drawn over the hall, but the boards, units and neighbours before its sides must still hide
  // them, or it would seem to stand in front of the island: the hall's own depths go in first.
  const mask = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
    uniforms: { depth: { value: sharp.depthTexture } },
    vertexShader: QUAD,
    fragmentShader: 'uniform sampler2D depth; varying vec2 vUv; void main() { gl_FragColor = vec4(0.0); gl_FragDepth = texture2D(depth, vUv).r; }',
    colorWrite: false, depthFunc: T.AlwaysDepth,
  }));
  mask.name = 'HALL.mask';
  mask.renderOrder = -1000;
  mask.frustumCulled = false;
  // the same view from under the floor, for the polish; the clip plane cuts off what lies below it
  const below = mirror ? target({ depthBuffer: true, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter }) : null;
  const under = new T.PerspectiveCamera();
  const flip = new T.Matrix4().makeScale(1, -1, 1).setPosition(0, 2 * floorY, 0);
  if (mirror) mirror.map.value = below!.texture;
  const ray = new T.Ray();
  const box = new T.Box3();
  const hit = new T.Vector3();
  /** a stool is left out while it stands between the camera and this machine, or in the camera's face */
  const clear = (eye: T.Vector3, x: number) => {
    box.min.set(x - 225, floorY, 390 + site.stool);
    box.max.set(x + 225, floorY + 990, 880 + site.stool);
    if (box.distanceToPoint(eye) < 420) return false;
    for (const [tx, ty] of [[-225, site.bottom], [225, site.bottom], [-225, site.bottom + 330], [225, site.bottom + 330], [0, site.bottom]]) {
      ray.origin.copy(eye);
      ray.direction.set(tx, ty, 90).sub(eye).normalize();
      if (ray.intersectBox(box, hit)) return false;
    }
    return true;
  };
  const pass = new T.Mesh(new T.PlaneGeometry(2, 2), blur);
  pass.frustumCulled = false;
  const flat = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const size = new T.Vector2();
  const seen = new T.Matrix4();
  const now = new T.Matrix4();
  let ready = false;
  /** pictures in a row for which the camera was somewhere new */
  let travel = 0;
  /** a floor that mirrors is drawn with this plane in both pictures: without it in one of them, every shader of the room is built twice */
  const NO_CUT = 1e6;
  const cut = new T.Plane(new T.Vector3(0, 1, 0), NO_CUT);
  const draw = (material: T.ShaderMaterial, to: T.WebGLRenderTarget) => {
    pass.material = material;
    renderer.setRenderTarget(to);
    renderer.render(pass, flat);
  };
  // only the hall has lights that cast shadows, so the cabinet's shaders stay as they are
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  /** the renderer as the hall's pictures need it */
  const as = (run: () => void) => {
    const tone = renderer.toneMapping;
    renderer.toneMapping = T.NoToneMapping;
    if (mirror) renderer.clippingPlanes = [cut];
    run();
    renderer.clippingPlanes = [];
    renderer.toneMapping = tone;
  };
  // start on the hall's shaders now, while the rest still loads
  const view = { what: room, camera: new T.PerspectiveCamera(), target: sharp, as };
  shaders.ask(view);
  for (const material of [blur, focus]) {
    pass.material = material;
    shaders.ask({ what: pass, camera: flat, target: result, as });
  }
  scene.background = result.texture;
  scene.onBeforeRender = (_r, _s, camera) => {
    if (!ready || !(camera instanceof T.PerspectiveCamera)) return;
    now.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    // while the camera travels nobody sees the fine print: fewer pixels and no polish, and once it rests the full picture
    travel = now.equals(seen) ? 0 : travel + 1;
    const coarse = travel > 2;
    renderer.getDrawingBufferSize(size);
    const k = Math.min(1, (coarse ? 800 : 1600) / Math.max(size.x, size.y));
    const [w, h] = [Math.max(1, Math.round(size.x * k)), Math.max(1, Math.round(size.y * k))];
    if (now.equals(seen) && sharp.width === w && sharp.height === h) return;
    seen.copy(now);
    unproject.copy(now).invert();
    sharp.setSize(w, h);
    result.setSize(w, h);
    const before = renderer.getRenderTarget();
    const tone = renderer.toneMapping;
    renderer.toneMapping = T.NoToneMapping;
    if (mirror) renderer.clippingPlanes = [cut];
    for (const s of seats) s.visible = clear(camera.position, s.position.x);
    if (below && mirror && !coarse) {
      below.setSize(Math.ceil(w / 2), Math.ceil(h / 2));
      mirror.size.value.set(w, h);
      // reflecting the room instead of the camera keeps the picture the right way round
      under.projectionMatrix.copy(camera.projectionMatrix);
      under.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
      under.matrixAutoUpdate = under.matrixWorldAutoUpdate = false;
      under.matrixWorld.multiplyMatrices(flip, camera.matrixWorld);
      under.matrixWorldInverse.copy(under.matrixWorld).invert();
      cut.constant = -(floorY + 3);
      // the floor is cut off here, but it would still read the picture that is being drawn
      mirror.map.value = null;
      renderer.setRenderTarget(below);
      renderer.clear();
      renderer.render(room, under);
      mirror.map.value = below.texture;
      cut.constant = NO_CUT;
    }
    renderer.setRenderTarget(sharp);
    renderer.clear();
    renderer.render(room, camera);
    renderer.clippingPlanes = [];
    const mm = (2 * camera.position.length() * Math.tan((camera.fov * Math.PI) / 360)) / camera.zoom / h;
    let from = sharp.texture;
    blurs.forEach(([across, down], i) => {
      // the wider the blur, the fewer pixels it needs; taps then stay close enough not to show as stripes
      const taps = SOFT[i] / mm / 2.6;
      const less = Math.min(1, 1.2 / taps);
      const [bw, bh] = [Math.max(1, Math.round(w * less)), Math.max(1, Math.round(h * less))];
      across.setSize(bw, bh);
      down.setSize(bw, bh);
      const step = Math.max(0.3, taps * less);
      blur.uniforms.map.value = from;
      stride.set(step / bw, 0);
      draw(blur, across);
      blur.uniforms.map.value = across.texture;
      stride.set(0, step / bh);
      draw(blur, down);
      from = down.texture;
    });
    draw(focus, result);
    renderer.setRenderTarget(before);
    renderer.toneMapping = tone;
  };
  const own = ownLender(look, site);
  return {
    lender: own,
    view,
    furnish({ shape, photos, view, flanks }) {
      const skins = photos.map((map) => new T.ShaderMaterial({
        uniforms: { map: { value: map }, view: { value: view }, glow: { value: look.glow }, ...(flanks && { door: { value: new T.Color(flanks.door) }, body: { value: new T.Color(flanks.body) }, from: { value: flanks.from } }) },
        defines: flanks ? { FLANKS: 1 } : {},
        vertexShader: /* glsl */ `
          varying vec3 vAt;
          varying vec3 vEye;
          void main() {
            vAt = position;
            vEye = cameraPosition - (modelMatrix * vec4(position, 1.0)).xyz;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform sampler2D map;
          uniform float glow;
          uniform mat4 view;
          uniform vec3 door;
          uniform vec3 body;
          uniform float from;
          varying vec3 vAt;
          varying vec3 vEye;
          // three's ACESFilmicToneMapping (exposure 1) and sRGB, backwards
          vec3 scene(vec3 c) {
            c = mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
            c = mat3(0.64303825, 0.05926869, 0.00596190, 0.31118675, 0.93143649, 0.06392902, 0.04577546, 0.00929492, 0.93011838) * min(c, vec3(0.97));
            vec3 qa = 1.0 - 0.983729 * c;
            vec3 qb = 0.0245786 - 0.4329510 * c;
            vec3 qc = -0.000090537 - 0.238081 * c;
            c = (-qb + sqrt(max(qb * qb - 4.0 * qa * qc, 0.0))) / (2.0 * qa);
            return max(mat3(1.76474097, -0.14702785, -0.03633683, -0.67577768, 1.16025151, -0.16243644, -0.08896329, -0.01322366, 1.19877327) * c, 0.0) * 0.6;
          }
          void main() {
            vec3 n = normalize(cross(dFdx(vAt), dFdy(vAt)));
            n = faceforward(n, -vEye, n);
            // slopes away from the photo's camera are not in it: the colour a little inside their edge, darker
            float seen = smoothstep(0.02, 0.35, max(abs(n.z), n.y));
            vec2 vPhoto = (view * vec4(vAt - n * 18.0 * (1.0 - seen), 1.0)).xy * 0.5 + 0.5;
            #ifdef FLANKS
              vec3 flank = mix(body * (0.7 + 0.3 * step(3.0, mod(vAt.z, 6.0))), door, step(from, vAt.z)) * (0.55 + 0.45 * n.y);
              gl_FragColor = vec4(mix(flank, scene(texture2D(map, vPhoto).rgb), seen) * glow, 1.0);
            #else
            gl_FragColor = vec4(scene(texture2D(map, vPhoto).rgb) * glow * mix(0.35, 1.0, seen), 1.0);
            #endif
          }`,
        side: T.DoubleSide,
      }));
      shape.computeBoundingSphere();
      for (let k = -LAST; k <= LAST; k++) {
        if (!k) continue;
        const m = new T.Mesh(shape, skins[Math.abs(k > 0 ? k : k + 1) % skins.length]);
        m.position.x = k * site.pitch;
        m.castShadow = Math.abs(k) <= 3;
        room.add(m);
      }
      // this machine throws a shadow too, though it is not drawn here
      const shadow = new T.Mesh(shape, new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
      shadow.castShadow = true;
      room.add(shadow);
      room.traverse((o) => {
        if (o instanceof T.SpotLight && o.castShadow) o.shadow.needsUpdate = true;
      });
      ready = true;
      scene.add(mask, own.group);
      seen.set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
    },
  };
}
