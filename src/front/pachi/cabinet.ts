import * as T from 'three';
import type { Board } from '../../engine/pachi/physics.ts';
import { breathe } from '../boot.ts';
import { hall } from '../finishes.ts';
import { HALL_LOOKS } from '../hall.ts';
import { Occlusion } from '../occlusion.ts';
import { Shaders } from '../shaders.ts';
import { ViewControl } from '../view-control.ts';
import { buildBoard } from './board.ts';
import { FRAME as F } from './chassis.ts';
import type { PachiLcd } from './lcd/picture.ts';
import { buildDeck } from './deck.ts';
import { buildFrame, stuff } from './frame.ts';

export type PachiView = 'focus' | 'aim' | 'full';
/** width, height and middle of what a view shows, mm */
const VIEWS: Record<PachiView, [number, number, number]> = {
  focus: [500, 740, -70],
  aim: [440, 470, 0],
  full: [560, F.top - F.bottom + 60, (F.top + F.bottom) / 2],
};

/** Machine p1 in the round (docs/specs/pachinko.md). Knows the balls and the doors, nothing of draws. */
export async function buildCabinet(canvas: HTMLCanvasElement, board: Board, picture: CanvasImageSource | null, lcd: PachiLcd) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.debug.checkShaderErrors = !import.meta.env.PROD;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  const scene = new T.Scene();
  scene.environment = hall(renderer, HALL_LOOKS.p1);
  await breathe();
  scene.add(new T.AmbientLight(0xffffff, 0.3), new T.HemisphereLight('#f2f6ff', '#1d2632', 1.2));
  // as strong as the slot machines' lights, which the materials are made for; whiter, as the pachinko hall's
  const key = new T.DirectionalLight(0xffffff, 1.4);
  key.position.set(-520, 380, 420);
  scene.add(key);
  const camera = new T.PerspectiveCamera(28, 1, 10, 8000);

  const s = stuff();
  const field = buildBoard(scene, s, board, picture, lcd.target.texture);
  await breathe();
  const frame = buildFrame(scene, s);
  await breathe();
  const deck = buildDeck(scene, s);
  await breathe();

  const occlusion = new Occlusion(-270, F.bottom - 20, 540, F.top - F.bottom + 40, 0.5, true);
  scene.updateMatrixWorld();
  occlusion.bake(renderer, scene);
  const moving = new Set<T.Object3D>([...field.moving, deck.balls]);
  occlusion.install(scene, (o) => {
    for (let p: T.Object3D | null = o; p; p = p.parent) if (moving.has(p)) return true;
    return false;
  });
  const shaders = new Shaders(renderer);
  shaders.ask({ what: scene, camera, scene });
  lcd.ask(shaders);

  const control = new ViewControl();
  let view: PachiView = 'focus';
  const aim = () => {
    const [w, h] = [canvas.clientWidth, canvas.clientHeight];
    camera.aspect = w / h;
    const [fw, fh, cy] = VIEWS[view];
    const half = Math.tan((camera.fov * Math.PI) / 360);
    const wide = fw / 2 / (half * camera.aspect);
    // on a tall screen the machine stands at the top, clear of the controls under it
    const spare = Math.max(0, wide * half - fh / 2);
    control.aim(camera, cy - spare * 0.8, Math.max(wide, fh / 2 / half) + 60, h, F.bottom);
  };
  const resize = () => {
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    aim();
  };
  const setView = (v: PachiView) => {
    control.reset();
    view = v;
    resize();
  };
  resize();

  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const blue = new T.Color(0.03, 0.2, 1.0), pale = new T.Color(0.12, 0.5, 1.0), green = new T.Color(0.02, 0.85, 0.36);
  let lit = -1;
  /** the frame at rest: blue ice with the aurora's green wandering slowly through it */
  const tick = (t: number) => {
    const step = calm.matches ? 0 : Math.floor(t / 50);
    if (step === lit) return;
    lit = step;
    const at = step * 0.05;
    frame.strip.set((u, c) => {
      const wave = 0.5 + 0.5 * Math.sin(u * 11 - at * 0.5);
      c.copy(blue).lerp(pale, 0.5 + 0.5 * Math.sin(u * 23 + at * 0.33));
      c.lerp(green, 0.85 * wave ** 5);
      c.multiplyScalar(0.8 + 0.25 * Math.sin(u * 37 + at * 0.8));
    });
  };
  tick(0);
  const prepare = async (tell: (share: number) => void) => {
    await shaders.built(tell);
    await shaders.draw({ what: scene, camera }, tell);
  };
  return { renderer, scene, camera, control, aim, resize, setView, tick, prepare, field, deck, frame };
}
export type PachiCabinet = Awaited<ReturnType<typeof buildCabinet>>;
