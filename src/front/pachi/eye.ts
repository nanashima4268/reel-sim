import type * as T from 'three';
import { ViewControl } from '../view-control.ts';
import { FRAME as F } from './chassis.ts';

export type PachiView = 'focus' | 'aim' | 'full';
/** width, height and middle of what a view shows, mm */
const VIEWS: Record<PachiView, [number, number, number]> = {
  focus: [500, 740, -70],
  aim: [440, 470, 0],
  full: [560, F.top - F.bottom + 60, (F.top + F.bottom) / 2],
};

/** the player's eye: how each view is framed, and how fine the picture is */
export function bindCamera(canvas: HTMLCanvasElement, renderer: T.WebGLRenderer, camera: T.PerspectiveCamera) {
  const control = new ViewControl();
  let view: PachiView = 'focus';
  const aim = () => {
    const [w, h] = [canvas.clientWidth, canvas.clientHeight];
    camera.aspect = w / h;
    const [fw, fh, cy] = VIEWS[view];
    const half = Math.tan((camera.fov * Math.PI) / 360);
    const wide = fw / 2 / (half * camera.aspect);
    // on a tall screen the machine stands between the figures and the controls
    const spare = Math.max(0, wide * half - fh / 2);
    control.aim(camera, cy - spare * 0.35, Math.max(wide, fh / 2 / half) + 60, h, F.bottom);
  };
  const resize = () => {
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    aim();
  };
  /** upper limit of canvas pixels per CSS pixel */
  const setDensity = (limit: number) => {
    const ratio = Math.min(devicePixelRatio, limit);
    if (ratio !== renderer.getPixelRatio()) renderer.setPixelRatio(ratio);
  };
  const setView = (v: PachiView) => {
    control.reset();
    view = v;
    resize();
  };
  resize();
  return { control, aim, resize, setView, setDensity };
}
