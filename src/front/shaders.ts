import * as THREE from 'three';
import { busyWith, rested } from './boot.ts';

/**
 * Shader programs take most of the time until a machine can be played, above all on a device that has never built them:
 * about a hundred of them, up to half a second each. Drawing builds them one after another and stops the page meanwhile.
 * Here they are asked for as soon as their materials exist, a few at a time: the driver builds them in the background,
 * several at once if it can, and with a short queue the page still gets its frames (docs/research/loading.md).
 */
export interface View {
  what: THREE.Object3D;
  camera: THREE.Camera;
  /** none: the canvas */
  target?: THREE.WebGLRenderTarget | null;
  /** what `what` is a part of, for its lights and surroundings */
  scene?: THREE.Scene;
  /** puts the renderer into the state in which this is drawn, for as long as `run` takes */
  as?: (run: () => void) => void;
}
type Drawn = THREE.Mesh<THREE.BufferGeometry, THREE.Material | THREE.Material[]>;

const POLL_MS = 5;
/** what is done within this time was kept from an earlier visit: ask for more at a time */
const QUICK_MS = 30;
/** a driver that never says it is done: go on, drawing waits for the program itself */
const LONGEST_MS = 90_000;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const drawn = (o: THREE.Object3D): o is Drawn => (o as THREE.Mesh).isMesh || (o as THREE.Points).isPoints || (o as THREE.Line).isLine || (o as THREE.Sprite).isSprite;

/** objects that surely share all their programs have the same key */
function key(o: Drawn) {
  const { instanceColor } = o as unknown as THREE.InstancedMesh;
  return [[o.material].flat().map((m) => `${m.id}:${m.version}`), (o as unknown as THREE.InstancedMesh).isInstancedMesh, !!instanceColor, o.receiveShadow, ...Object.keys(o.geometry.attributes)].join();
}

export class Shaders {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly queue: { v: View; o: Drawn }[] = [];
  /** by scene: what was asked for already */
  private readonly known = new WeakMap<THREE.Object3D, Set<string>>();
  private asked = 0;
  private running: Promise<void> | null = null;

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
  }

  /** starts on every program that drawing this will use. Materials may be swapped afterwards */
  ask(v: View) {
    const whole = v.scene ?? v.what;
    const seen = this.known.get(whole) ?? new Set<string>();
    this.known.set(whole, seen);
    v.what.traverse((o) => {
      if (!drawn(o) || !o.material || seen.has(key(o))) return;
      seen.add(key(o));
      const now = Object.create(o, { material: { value: o.material }, geometry: { value: o.geometry }, children: { value: [] } }) as Drawn;
      this.queue.push({ v, o: now });
      this.asked++;
    });
    this.running ??= this.run().finally(() => (this.running = null));
  }

  private within(v: View, run: () => void) {
    const before = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(v.target ?? null);
    v.as ? v.as(run) : run();
    this.renderer.setRenderTarget(before);
  }

  /** starts on up to `n` programs that belong to one view */
  private start(n: number) {
    const { v } = this.queue[0];
    const other = this.queue.findIndex((q) => q.v !== v);
    const some = this.queue.splice(0, Math.min(n, other < 0 ? Infinity : other));
    const group = new THREE.Group();
    group.children = some.map((q) => q.o); // not add(): they stay where they are
    this.within(v, () => this.renderer.compile(group, v.camera, v.scene ?? (v.what as THREE.Scene)));
    return some.length;
  }

  private async run() {
    let end = performance.now() + LONGEST_MS;
    const building = () => this.busy() > 0;
    busyWith.add(building);
    // programs being built at once: as many as the driver may have threads for
    let room = Math.max(2, Math.min(8, (navigator.hardwareConcurrency || 4) >> 1));
    let since = performance.now();
    for (;;) {
      const stopped = performance.now();
      await rested();
      if (performance.now() - stopped > 50) {
        end += performance.now() - stopped;
        since = performance.now();
      }
      const busy = this.busy();
      if (!busy) {
        if (performance.now() - since < QUICK_MS) room *= 4;
        since = performance.now();
      }
      for (let i = busy; i < room && this.queue.length; ) i += this.start(room - i);
      if ((!busy && !this.queue.length && !this.busy()) || performance.now() > end) return void busyWith.delete(building);
      await pause(busy ? POLL_MS : 0);
    }
  }

  private busy() {
    const programs = this.renderer.info.programs as unknown as { isReady(): boolean }[];
    return programs.filter((p) => !p.isReady()).length;
  }

  /** waits for all that was asked for; `tell` gets the share that is done, 0 to 1. Browsers that cannot say so do not wait */
  async built(tell: (share: number) => void) {
    while (this.running) {
      await Promise.race([this.running, pause(60)]);
      tell(1 - this.queue.length / this.asked);
    }
  }

  /** waits for the driver to finish what was drawn so far; the page goes on meanwhile */
  async finished() {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const end = performance.now() + LONGEST_MS;
    const done = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    do await pause(0);
    while (done && gl.clientWaitSync(done, 0, 0) === gl.TIMEOUT_EXPIRED && performance.now() < end);
    gl.deleteSync(done);
  }

  /**
   * Draws the visible parts of a view for the first time, a few at a time: the driver finishes a program only when it is
   * drawn with, and all of them in one picture would stop the page for seconds.
   */
  async draw(v: View & { what: THREE.Scene }, tell: (share: number) => void) {
    const { renderer } = this;
    const all: { o: Drawn; mask: number; culled: boolean }[] = [];
    v.what.traverse((o) => drawn(o) && all.push({ o, mask: o.layers.mask, culled: o.frustumCulled }));
    const seen = new Set<string>();
    const first = all.filter(({ o }) => !seen.has(key(o)) && seen.add(key(o)));
    try {
      let few = 3;
      for (let i = 0; i < first.length; ) {
        await rested();
        const since = performance.now();
        const now = new Set(first.slice(i, i + few).map(({ o }) => o));
        for (const { o, mask } of all) {
          o.layers.mask = now.has(o) ? mask : 0;
          o.frustumCulled = false;
        }
        this.within(v, () => renderer.render(v.what, v.camera));
        i += few;
        await this.finished();
        if (performance.now() - since < QUICK_MS) few *= 4;
        tell(Math.min(1, i / first.length));
      }
    } finally {
      for (const { o, mask, culled } of all) {
        o.layers.mask = mask;
        o.frustumCulled = culled;
      }
    }
  }
}
