import { MathUtils, type PerspectiveCamera } from 'three';

export type CameraCommand = 'in' | 'out' | 'left' | 'right' | 'up' | 'down' | 'reset' | 'tray';
const clamp = MathUtils.clamp;

export class ViewControl {
  zoom = 1;
  yaw = 0;
  pitch = Math.atan(0.12);
  x = 0;
  y = 0;
  tray = false;
  mmPerPixel = 1;
  /** how much there is to see round the machine, if that ends somewhere: to either side, below and above the origin, mm */
  room: [side: number, low: number, high: number] | null = null;

  reset() {
    this.zoom = 1;
    this.yaw = this.x = this.y = 0;
    this.pitch = Math.atan(0.12);
    this.tray = false;
  }

  command(key: CameraCommand) {
    if (key === 'reset' || key === 'tray') {
      this.reset();
      if (key === 'tray') {
        this.tray = true;
        this.pitch = 1.01;
      }
    } else if (key === 'in' || key === 'out') {
      this.scale(key === 'in' ? 1.25 : 0.8);
    } else {
      const step = 80 / this.zoom;
      this.move(key === 'left' ? -step : key === 'right' ? step : 0, key === 'down' ? -step : key === 'up' ? step : 0);
    }
  }

  scale(factor: number) {
    this.zoom = clamp(this.zoom * factor, 0.55, 5);
  }

  move(dx: number, dy: number) {
    this.x = clamp(this.x + dx, -235, 235);
    this.y = clamp(this.y + dy, -1100, 1100);
  }

  orbit(dx: number, dy: number) {
    this.yaw = clamp(this.yaw - dx * 0.006, -1.05, 1.05);
    this.pitch = clamp(this.pitch + dy * 0.005, -0.23, 1.05);
  }

  aim(camera: PerspectiveCamera, cy: number, d: number, height: number, floor: number) {
    let y = clamp(cy + this.y, floor, 650);
    if (this.room && !this.tray) {
      // the player steps back only until the edge comes into view
      const [side, low, high] = this.room, tall = d * Math.tan((camera.fov * Math.PI) / 360);
      const least = Math.max((tall * camera.aspect) / (side - Math.abs(this.x)), tall / (high - y), tall / (y - low));
      this.zoom = Math.max(this.zoom, Math.min(1, least));
      y = Math.min(Math.max(y, low + tall / this.zoom), high - tall / this.zoom);
    }
    this.y = y - cy;
    const z = this.tray ? 76 : 0;
    const radius = d * Math.hypot(1, 0.12);
    const horizontal = radius * Math.cos(this.pitch);
    camera.zoom = this.zoom;
    camera.position.set(
      this.x + horizontal * Math.sin(this.yaw),
      y + radius * Math.sin(this.pitch),
      z + horizontal * Math.cos(this.yaw),
    );
    camera.lookAt(this.x, y, z);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    this.mmPerPixel = (2 * radius * Math.tan((camera.fov * Math.PI) / 360)) / height / this.zoom;
  }
}

type Point = { x: number; y: number };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

export function bindView(
  canvas: HTMLCanvasElement,
  control: ViewControl,
  refresh: () => void,
  pick: (e: PointerEvent) => (() => void) | undefined,
  spinning: () => boolean,
  /** one finger doesn't turn the cabinet: a press that slips must not move what the player aims at */
  steady: () => boolean,
) {
  const points = new Map<number, Point>();
  let pending: (() => void) | undefined;
  let start: Point;
  let dragging = false;
  let multi = false;
  let pinchScale = 1;
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.clientHeight : 1;
      control.scale(Math.exp(clamp(-e.deltaY * unit * 0.0016, -0.4, 0.4)));
      refresh();
    },
    { passive: false },
  );
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    const p = { x: e.clientX, y: e.clientY };
    points.set(e.pointerId, p);
    if (points.size > 1) {
      pending = undefined;
      if (points.size === 2) pinchScale = control.mmPerPixel;
      if (spinning() && multi) pick(e)?.();
      multi = true;
      return;
    }
    start = p;
    dragging = false;
    multi = false;
    pending = e.shiftKey ? undefined : pick(e);
    // Preserve press timing for reel stops. Idle touch taps wait for a possible pinch.
    if (pending && (e.pointerType !== 'touch' || spinning())) {
      pending();
      pending = undefined;
      multi = true;
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    const prev = points.get(e.pointerId);
    if (!prev) return;
    const p = { x: e.clientX, y: e.clientY };
    points.set(e.pointerId, p);
    const dx = p.x - prev.x,
      dy = p.y - prev.y;
    if (points.size === 2) {
      const other = [...points].find(([id]) => id !== e.pointerId)![1];
      control.scale(Math.max(8, distance(p, other)) / Math.max(8, distance(prev, other)));
      control.move((-dx * pinchScale) / 2, (dy * pinchScale) / 2);
    } else {
      if (multi || (!e.shiftKey && steady()) || (!dragging && distance(p, start) < 6)) return;
      dragging = true;
      pending = undefined;
      if (e.shiftKey) control.move(-dx * control.mmPerPixel, dy * control.mmPerPixel);
      else control.orbit(dx, dy);
    }
    refresh();
  });
  const end = (e: PointerEvent) => {
    if (!points.delete(e.pointerId)) return;
    if (e.type === 'pointerup' && !multi && !dragging) pending?.();
    pending = undefined;
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('lostpointercapture', end);
}
