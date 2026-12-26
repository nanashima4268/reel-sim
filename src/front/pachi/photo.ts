/**
 * The path-traced machine in the running game: its shapes, painted with the pictures taken of them from the cameras nearest
 * to the player's eye (photo-shader.ts), its lamps in the colours of the moment, and the parts that move. What the pictures
 * are and how they are taken: tools/blender/bake.py; the plan: docs/plans/aurora-photo.md.
 */
import * as T from 'three';
import { breathe } from '../boot.ts';
import { graphics, SURROUNDINGS } from '../graphics.ts';
import { FRAME as F } from './chassis.ts';
import { type Book, type Cam, type Caster, Files, Loader, type PartInfo, Sheets, toSheet, whole } from './photo-files.ts';
import type { Strip } from './photo-worker.ts';
import { tightFormat } from './photo-tight.ts';
import { type Paints, paints, type Uniforms, WIDE } from './photo-shader.ts';
import { Still } from './photo-still.ts';

/** only what is drawn into the picture of moving things, for the covers; and that together with the screen */
export const BEHIND = 1;
/** how many of the wide cameras stay on the GPU at once, by the quality chosen: six stand round the player's own view, two more to either side */
const KEEP = graphics === 'full' ? 8 : graphics === 'light' ? 4 : 3;
/** pixels of the depth of a sheet for each of its own */
const DEEP = 0.7;
/** ms a camera that has just arrived takes to come in */
const COME = 350;

/** how far before the board what is looked at lies in the middle, mm */
const FACE = 40;

/** of the windmill (p1-board.ts) */
const VANES = 6;

/** what a picture takes in, and over how many pixels, across */
type Fineness = { box: number[]; size: number };

const LAMPS = { crystal: 'crystalLight', mouths: 'mouthLight', board: 'boardLight', lens: 'lensLight' } as const;

export class Photo {
  readonly group = new T.Group();
  /** the parts that move, by the game's names: each turns and slides about its own origin, in the frame it was photographed in */
  readonly parts = new Map<string, T.Group>();
  readonly shared: Uniforms;
  readonly paint: Paints;
  /** what stands still, kept for the view */
  readonly still: Still;
  /** changes with the pictures that are looked through */
  private version = 0;
  private through = '';
  readonly book: Book;
  /** for tools: how many bytes the pictures take on the GPU, and which cameras are looked through */
  readonly state = { bytes: 0, looking: [] as [string, number][], frozen: false };
  private readonly sharp: Sheets;
  private readonly wide: Sheets | null = null;
  /** the hall behind the machine, from the front and from the other cameras */
  private readonly hall: Sheets | null = null;
  private readonly hallWide: Sheets | null = null;
  private readonly loader: Loader;
  private readonly casters = new Map<string, [Caster, T.Matrix4 | null]>();
  /** materials with the matrices of their picture */
  private readonly painted: { shot: string; u: Uniforms }[] = [];
  /** the pictures of what turns fast: its materials, and how many pictures there are from one vane to the next */
  private readonly wheels = new Map<string, { shot: string; paints: { shot: string; u: Uniforms }[]; rest: T.Matrix4; phases: number; phase: number }>();
  private readonly sheetsOf = new Map<string, T.Matrix4>();
  /** all cameras, the sharp one from the front first */
  private readonly cams: Cam[];
  private readonly wides: Cam[];
  /** which camera is on which layer, since when, and when it was last looked through */
  private readonly layers: ({ cam: Cam; at: number; used: number } | null)[];
  private coming: Promise<void> | null = null;
  private askedAt = -Infinity;
  private readonly later = new Map<Cam, number>();
  private readonly moving = new T.WebGLRenderTarget(4, 4, { depthBuffer: true, generateMipmaps: false });
  private readonly mean = new T.WebGLRenderTarget(16, 12, { depthBuffer: false, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, type: T.HalfFloatType });
  private readonly rooms = new Map<string, { target: T.WebGLRenderTarget; material: T.RawShaderMaterial }>();
  private readonly quad = new T.Mesh(new T.PlaneGeometry(2, 2));
  private readonly flat = new T.OrthographicCamera();
  private readonly meanPaint: T.RawShaderMaterial;
  private readonly look = new T.PerspectiveCamera();
  private readonly renderer: T.WebGLRenderer;
  private readonly files: Files;
  private within = false;
  private roomsAt = -Infinity;
  private keep = KEEP;
  /** where the player's eye was when the cameras were chosen, and when */
  private readonly from = new T.Vector3(NaN, 0, 0);
  private chosenAt = 0;
  private early = false;
  private ink?: Promise<void>;
  /** whether cameras are fetched before they are needed: once play can start */
  get ahead() {
    return this.early;
  }
  set ahead(on: boolean) {
    if (on && !this.early && this.book.print) this.ink = this.printOfBoard();
    this.early = on;
  }

  static async load(renderer: T.WebGLRenderer, base: string, display: T.Texture, tell: (share: number) => void) {
    const files = await Files.open(base);
    tell(0.2);
    const front = files.book.cams.find((c) => c.name === 'front')!;
    const pictures = await Promise.all([files.picture('front.c'), files.picture('front.l'), files.picture('front.t'), front.hall && SURROUNDINGS ? files.picture('front.h') : null]);
    tell(0.6);
    const photo = new Photo(renderer, files, front, display);
    for (const _ of photo.deepen(photo.sharp, 0, front)) await breathe();
    for (const _ of few(photo.loader.lay(photo.sharp, 0, [whole(pictures[0])]))) await breathe();
    for (const _ of few(photo.loader.lamps(photo.sharp, 0, [whole(pictures[1]!)], [whole(pictures[2]!)]))) await breathe();
    if (pictures[3] && photo.hall) for (const _ of few(photo.layHall(photo.hall, 0, front, [whole(pictures[3])]))) await breathe();
    // the other cameras' pictures pass through others, which are made now and kept
    photo.loader.empty();
    const { wide, hallWide } = photo;
    // nine lamps half as fine side by side, their tint a quarter (tools/blender/bake_pack.py)
    if (wide) (await breathe(), photo.loader.ready(wide, [(wide.size[0] >> 1) * 3, (wide.size[1] >> 1) * 3], [wide.size[0] >> 2, wide.size[1] >> 2]));
    if (hallWide) (await breathe(), photo.loader.ready(hallWide));
    for (const name of Object.keys(files.book.rooms)) photo.rooms.get(name)!.material.uniforms.tiles.value = plain(await files.picture(`room-${name}`));
    renderer.resetState();
    tell(1);
    return photo;
  }

  private constructor(renderer: T.WebGLRenderer, files: Files, front: Cam, display: T.Texture) {
    const { book } = files;
    [this.renderer, this.files] = [renderer, files];
    this.book = book;
    const gl = renderer.getContext() as WebGL2RenderingContext;
    this.loader = new Loader(renderer);
    const tight = tightFormat(gl);
    const deep = ([w, h]: [number, number]): [number, number] => [Math.round(w * DEEP), Math.round(h * DEEP)];
    this.sharp = new Sheets(gl, front.size, 1, true, deep(front.size), tight);
    this.wides = book.cams.filter((c) => c !== front && Object.keys(c.shots).length);
    // four times the memory where they cannot be packed
    this.keep = Math.min(tight ? KEEP : Math.min(KEEP, 5), this.wides.length);
    if (this.keep) this.wide = new Sheets(gl, this.wides[0].size, this.keep, true, deep(this.wides[0].size), tight);
    if (front.hall && SURROUNDINGS) this.hall = new Sheets(gl, front.hall.size, 1, false, deep(front.hall.size), tight);
    const around = this.wides.find((c) => c.hall)?.hall;
    if (this.hall && this.keep && around) this.hallWide = new Sheets(gl, around.size, this.keep, false, deep(around.size), tight);
    this.state.bytes = [this.sharp, this.wide, this.hall, this.hallWide].reduce((s, x) => s + (x?.bytes ?? 0), 0);
    renderer.resetState();
    this.layers = Array.from({ length: this.keep }, () => null);
    this.cams = [front, ...this.wides];

    const colours = () => Array.from({ length: 8 }, () => new T.Color(1, 1, 1));
    const lcd = F.lcd;
    this.shared = {
      look: { value: files.look() }, sharpGlass: { value: new T.Matrix4() }, wideGlass: { value: Array.from({ length: WIDE }, () => new T.Matrix4()) }, sharpGlassIn: { value: new T.Vector4(0, 0, 1, 1) }, wideGlassIn: { value: Array.from({ length: WIDE }, () => new T.Vector4(0, 0, 1, 1)) },
      stage: { value: 0 },
      sharpColour: { value: this.sharp.colour }, sharpLamps: { value: this.sharp.lamps }, sharpDepth: { value: this.sharp.depth },
      wideColour: { value: (this.wide ?? this.sharp).colour }, wideLamps: { value: (this.wide ?? this.sharp).lamps }, wideDepth: { value: (this.wide ?? this.sharp).depth },
      sharpWeight: { value: 1 }, wideWeight: { value: new T.Vector3() }, wideLayer: { value: new T.Vector3() },
      iceAt: { value: (book.ice ?? ringOfIce()).map((p) => new T.Vector3(...p)) },
      iceLight: { value: colours() }, iceMean: { value: new T.Color(1, 1, 1) },
      crystalLight: { value: new T.Color(1, 1, 1) }, lensLight: { value: new T.Color(1, 1, 1) }, mouthLight: { value: new T.Color(1, 1, 1) }, boardLight: { value: new T.Color(1, 1, 1) },
      screen: { value: new T.Vector4(lcd.x0, lcd.y0, lcd.x1 - lcd.x0, lcd.y1 - lcd.y0) }, display: { value: this.mean.texture },
      print: { value: black() }, printed: { value: new T.Vector4(book.print ?? 0, 0, 1, 1) },
      moving: { value: this.moving.texture }, frame: { value: new T.Vector4(1, 1, 1, 1) }, finer: { value: new T.Vector2() }, hallPacked: { value: new T.Vector2() },
    };
    this.paint = paints(this.shared, book, F.glass + 0.2);
    this.still = new Still(renderer, this.paint);
    this.group.add(this.still.shown);
    this.meanPaint = this.paint.mean({ picture: { value: display }, size: { value: new T.Vector2(16, 12) }, power: { value: 1.25 } });
    this.quad.frustumCulled = false;

    for (const [name, { size: [w, h] }] of Object.entries(book.rooms)) {
      const target = new T.WebGLRenderTarget(w, h, { depthBuffer: false, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, wrapS: T.RepeatWrapping });
      this.rooms.set(name, { target, material: this.paint.room({ tiles: { value: black() }, size: { value: new T.Vector2(w, h) } }) });
    }

    // --- what stands still
    for (const s of book.shapes) {
      const g = nearFirst(files.shape(s));
      this.casters.set(s.name, [this.loader.caster(g), null]);
      let m: T.RawShaderMaterial;
      const around = s.name === 'hall' || s.name === 'beside';
      if (around) {
        if (!this.hall) continue;
        const own: Uniforms = { hallColour: { value: this.hall.colour }, hallDepth: { value: this.hall.depth }, hallWideColour: { value: (this.hallWide ?? this.hall).colour }, hallWideDepth: { value: (this.hallWide ?? this.hall).depth }, hallWeight: { value: new T.Vector4(1, 0, 0, 0) }, hallLayer: { value: new T.Vector4() }, hallSheet: { value: Array.from({ length: WIDE + 1 }, () => new T.Matrix4()) } };
        this.painted.push({ shot: 'hall', u: own });
        m = this.paint.hall(own);
      } else m = this.painter(s.name, this.paint.laid(s.name !== 'base'));
      const mesh = new T.Mesh(g, m);
      mesh.name = `PHOTO.${s.name}`;
      mesh.renderOrder = around ? 3 : s.name === 'base' ? 1 : 2;
      this.still.scene.add(mesh);
      if (s.name === 'base') {
        // in the picture of what moves behind the covers it only hides
        const mask = new T.Mesh(near(g, book.shapes.filter((q) => q.name === 'front' || q.name === 'pane')), this.paint.depth());
        mask.layers.set(BEHIND);
        mask.renderOrder = -1;
        this.group.add(mask);
      }
    }
    // --- what moves
    for (const [name, p] of Object.entries(book.parts)) if (name !== 'LCD' && name !== 'DECK.card') this.parts.set(name, this.part(name, p));
  }

  private painter(shot: string, m: T.RawShaderMaterial, rest?: T.Matrix4) {
    if (rest) m.uniforms.rest.value = rest;
    this.painted.push({ shot, u: m.uniforms });
    this.front(shot, m.uniforms);
    this.changed = true;
    return m;
  }

  private front(shot: string, u: Uniforms) {
    const cam = this.book.cams.find((c) => c.name === 'front')!;
    u.sharpSheet.value = this.sheet(cam, shot);
    if (cam.shots[shot]) u.sharpIn.value.fromArray(cam.shots[shot].rect);
  }

  /** where the machine lies in a camera's picture; worked out once. `hall`: the hall behind; `glass`: what the glass mirrors */
  private sheet(cam: Cam, shot: string) {
    const key = `${cam.name}/${shot}`;
    let m = this.sheetsOf.get(key);
    if (!m) {
      const s = shot === 'hall' ? cam.hall : cam.shots[shot];
      m = s ? toSheet(shot === 'glass' ? (cam.mirror ?? cam) : cam, s, this.book.reach, shot === 'hall') : new T.Matrix4();
      this.sheetsOf.set(key, m);
    }
    return m;
  }

  /** turns a windmill, and paints it with the picture that was taken of it nearest to this angle: its shine stays where it is */
  turn(name: string, angle: number, vanes: number) {
    this.parts.get(name)!.rotation.z = angle;
    const w = this.wheels.get(name);
    if (!w) return;
    const step = (2 * Math.PI) / vanes / w.phases;
    const k = Math.round(angle / step);
    if (k === w.phase) return;
    w.phase = k;
    const phase = ((k % w.phases) + w.phases) % w.phases;
    w.rest.copy(this.parts.get(name)!.userData.rest).multiply(new T.Matrix4().makeRotationZ(k * step));
    for (const p of w.paints) {
      p.shot = phase ? `${w.shot}_${phase}` : w.shot;
      p.u.rest.value = w.rest;
      this.front(p.shot, p.u);
    }
    this.changed = true;
  }

  private part(name: string, p: PartInfo) {
    const rest = new T.Matrix4().makeBasis(...([0, 3, 6].map((i) => new T.Vector3(p.turn[i], p.turn[i + 1], p.turn[i + 2])) as [T.Vector3, T.Vector3, T.Vector3])).setPosition(...p.at);
    const g = new T.Group();
    g.name = name;
    p.meshes.forEach((m, i) => {
      const shape = this.files.shape(m);
      this.casters.set(`${name}/${i}`, [this.loader.caster(shape), rest]);
      const { look } = m;
      // the image in plating stays where it is while the part turns: that cannot be photographed on it
      const turning = look.metal > 0.5 && (name === 'HANDLE' ? 'handle' : name.startsWith('WHEEL.') ? 'board' : '');
      const paint = turning && this.rooms.has(turning)
        ? this.chrome(turning, [...look.color, Math.max(0.03, look.rough)], { TURNED: 1, ...(turning === 'board' && { BOARD: 1 }) })
        : this.painter(p.shot, this.paint.part(), rest);
      if (name.startsWith('WHEEL.') && !turning) {
        const phases = Object.keys(this.book.cams[0].shots).filter((k) => k === p.shot || k.startsWith(`${p.shot}_`)).length;
        if (!this.wheels.has(name)) this.wheels.set(name, { shot: p.shot, paints: [], rest: rest.clone(), phases, phase: 0 });
        this.wheels.get(name)!.paints.push(this.painted.at(-1)!);
      }
      const mesh = new T.Mesh(shape, paint);
      mesh.name = `${name}/${m.look.name}`;
      g.add(mesh);
    });
    g.userData.rest = rest;
    return g;
  }

  /** chrome drawn by the game: `where` it stands */
  chrome(where: string, metal: [number, number, number, number], defines: Record<string, number>, more: Uniforms = {}) {
    const own: Uniforms = { room: { value: this.rooms.get(where)?.target.texture ?? black() }, metal: { value: new T.Vector4(...metal) }, ...more };
    if (defines.BOARD) own.sharpSheet = { value: this.sheet(this.book.cams.find((c) => c.name === 'front')!, 'base') };
    if (defines.TONED) own.low = { value: (this.rooms.get('bowl') ?? this.rooms.get(where))?.target.texture ?? black() };
    const m = this.paint.chrome(own, defines);
    return m;
  }

  // --- pictures
  private *deepen(sheets: Sheets, layer: number, cam: Cam): Generator<void> {
    const all = [...this.casters];
    const still = (names: string[]) => all.filter(([n]) => names.includes(n)).map(([, c]) => c);
    const parts = all.filter(([n]) => n.includes('/')).map(([, c]) => c);
    const shots = Object.entries(cam.shots).filter(([name]) => name !== 'glass').map(([name, s]) => ({
      sheet: this.sheet(cam, name), rect: s.rect,
      casters: this.phase(name, still) ?? (name === 'base' ? still(['base']) : this.book.shapes.some((q) => q.name === name) ? still(['base', name]) : [...still(['base']), ...parts]),
    }));
    // a few at a time: together they take longer than a frame
    for (let i = 0; i < shots.length; i += 3) {
      this.loader.deepen(sheets, layer, shots, i, i + 3);
      yield;
    }
  }
  /** the shapes in a picture of a windmill that is turned a little */
  private phase(picture: string, still: (names: string[]) => [Caster, T.Matrix4 | null][]) {
    const [, shot, k] = /^(wheel\d+)_(\d+)$/.exec(picture) ?? [];
    if (!shot) return null;
    const [name, w] = [...this.wheels].find(([, q]) => q.shot === shot)!;
    const at = new T.Matrix4().copy(this.parts.get(name)!.userData.rest).multiply(new T.Matrix4().makeRotationZ((2 * Math.PI * Number(k)) / w.phases / VANES));
    return [...still(['base']), ...[...this.casters].filter(([n]) => n.startsWith(`${name}/`)).map(([, [c]]): [Caster, T.Matrix4] => [c, at])];
  }
  private *layHall(sheets: Sheets, layer: number, cam: Cam, picture: Strip[]) {
    const casters = ['hall', 'beside'].flatMap((n) => (this.casters.has(n) ? [this.casters.get(n)!] : []));
    this.loader.deepen(sheets, layer, [{ sheet: this.sheet(cam, 'hall'), rect: [0, 0, 1, 1], casters }]);
    yield* this.loader.lay(sheets, layer, picture);
  }

  /** what waits for the next frame's end */
  private readonly pauses: (() => void)[] = [];
  private calledAt = 0;
  private rested = 0;
  /** the last frame did some of this work beside its own: how long it took says nothing about the device */
  worked = false;
  /** the view waits for pictures */
  private hurry = false;
  /** brings a camera's pictures onto the GPU, one camera at a time; with `at`, in one go */
  private fetch(cam: Cam, at?: number) {
    const t = performance.now();
    // one that did not come is asked for again a little later: the view goes on with the others
    if (this.coming || !this.wide || t < (this.later.get(cam) ?? 0)) return;
    // while the player turns the machine, the cameras passed by would all be asked for
    if (this.still.moving && t - this.askedAt < 600) return;
    this.askedAt = t;
    this.coming = this.bring(cam, this.wide, at).catch(() => void this.later.set(cam, t + 10_000)).finally(() => (this.coming = null));
  }
  private async bring(cam: Cam, wide: Sheets, at?: number) {
    const { files, loader, hallWide } = this;
    let steps = 0;
    const pause = () => (this.still.whole || (this.hurry && ++steps % 2) ? null : new Promise<void>((done) => this.pauses.push(done)));
    const [c, l, tint, h] = await Promise.all(['c', 'l', 't', ...(cam.hall && hallWide ? ['h'] : [])].map((k) => files.file(`${cam.name}.${k}`)));
    // opened one after another: together they take a hundred megabytes
    const colour = await files.strips(c);
    // in the place of the one that was not looked through for the longest time
    let layer = this.layers.indexOf(null);
    if (layer < 0) layer = this.layers.reduce((least, l, i) => (l!.used < this.layers[least]!.used ? i : least), 0);
    this.layers[layer] = null;
    this.changed = true;
    await pause();
    for (const _ of this.deepen(wide, layer, cam)) await pause();
    for (const _ of loader.lay(wide, layer, colour)) await pause();
    const [lamps, tints] = [await files.strips(l, true), await files.strips(tint)];
    for (const _ of loader.lamps(wide, layer, lamps, tints)) await pause();
    if (h && hallWide) {
      const hall = await files.strips(h);
      for (const _ of this.layHall(hallWide, layer, cam, hall)) await pause();
    }
    const now = performance.now();
    this.layers[layer] = { cam, at: at ?? now, used: now };
    this.changed = true;
  }
  /** the print of the board by itself, once play can start: 1924 pixels for 434 mm */
  private async printOfBoard() {
    const p = await this.files.picture('print').catch(() => null);
    if (!p) return;
    const map = plain(p);
    map.anisotropy = 4;
    this.renderer.initTexture(map);
    const pxOf = (c: Cam) => ((c.shots.base.rect[2] - c.shots.base.rect[0]) * c.size[0]) / (c.shots.base.box[1] - c.shots.base.box[0]) / this.book.reach;
    this.shared.print.value = map;
    this.shared.printed.value.set(this.book.print!, p.width / 434, pxOf(this.cams[0]), pxOf(this.wides[0] ?? this.cams[0]));
    this.changed = true;
  }
  /** pictures have arrived or are still coming in: the scene has to be drawn */
  changed = false;

  /** for tools: all cameras that are not there yet, one after another, and from then on every picture in full at once */
  async rest(names?: string[]) {
    this.still.whole = true;
    for (const go of this.pauses.splice(0)) go();
    await this.ink;
    for (const cam of names ? this.wides.filter((c) => names.includes(c.name)) : this.wides.slice(0, this.keep))
      for (let i = 0; i < 9 && !this.layers.some((l) => l?.cam === cam); i++) {
        await this.coming;
        this.fetch(cam, -Infinity);
        await this.coming;
      }
  }

  /**
   * Which cameras to look through from here, and how much through each. What counts is from where they see the place that is
   * looked at: a machine seen from the front with its tray in the middle is seen from lower down than one with its name there.
   */
  private hold = 1;
  private choose(camera: T.PerspectiveCamera) {
    const now = performance.now();
    const eye = camera.getWorldPosition(new T.Vector3()), ray = camera.getWorldDirection(new T.Vector3());
    const at = ray.z < -0.05 ? eye.clone().addScaledVector(ray, (FACE - eye.z) / ray.z) : new T.Vector3(...this.book.aim);
    at.set(T.MathUtils.clamp(at.x, -F.half, F.half), T.MathUtils.clamp(at.y, F.bottom, F.top), FACE);
    const cams = this.cams, off = between(at, cams.map((c) => new T.Vector3(...c.eye)), eye);
    // cameras on their way are asked for; until they are here the others do
    const there = cams.map((_, i) => i && this.layers.findIndex((l) => l?.cam === cams[i]));
    const hold = this.hold;
    const missing = shares(off, hold).filter(([i, w]) => w > 0.01 && there[i] < 0);
    this.hurry = missing.length > 0;
    for (const [i] of missing) this.fetch(cams[i]);
    // the others come one by one while there is room, those nearest to the player's view first
    if (this.ahead && !this.coming && this.layers.includes(null)) {
      const next = off.map((d, i) => [d, i]).filter(([, i]) => there[i] < 0).sort((a, b) => a[0] - b[0])[0];
      if (next) this.fetch(cams[next[1]]);
    }
    // one that has just arrived comes in over the picture the others make without it
    const age = this.layers.map((l) => (l ? Math.min(1, (now - l.at) / COME) : 0)), come = Math.min(1, ...age.filter((_, k) => this.layers[k]));
    const w = off.map(() => 0);
    for (const [part, last] of [[come, 0], [1 - come, 1]]) if (part) for (const [i, k] of shares(off.map((d, i) => (there[i] < 0 || (i && age[there[i]] < last) ? Infinity : d)), hold)) w[i] += part * k;
    if (come < 1) this.changed = true;
    const sharp = w[0];
    const list = w.flatMap((k, i) => (i && k ? [{ cam: cams[i], layer: there[i], w: k }] : [])).sort((a, b) => b.w - a.w).slice(0, WIDE);
    for (const l of list) this.layers[l.layer]!.used = now;
    const all = sharp + list.reduce((s, l) => s + l.w, 0);
    for (const l of list) l.w /= all;
    // the places that are left go to those who see round the edges: asked only where the others do not see
    const rest = this.layers.flatMap((l, layer) => (l && !list.some((q) => q.cam === l.cam) ? [{ cam: l.cam, layer, w: 0 }] : []));
    list.push(...rest.sort((a, b) => off[cams.indexOf(a.cam)] - off[cams.indexOf(b.cam)]).slice(0, WIDE - list.length));
    const { sharpWeight, wideWeight, wideLayer } = this.shared;
    sharpWeight.value = sharp / all;
    for (let i = 0; i < WIDE; i++) (wideWeight.value.setComponent(i, list[i]?.w ?? 0), wideLayer.value.setComponent(i, list[i]?.layer ?? -1));
    const edges = (c: Cam, v: T.Vector4) => c.shots.glass && v.fromArray(c.shots.glass.rect).add(new T.Vector4(1, 1, -1, -1).multiplyScalar(1 / c.size[0]));
    this.shared.sharpGlass.value = this.sheet(cams[0], 'glass');
    edges(cams[0], this.shared.sharpGlassIn.value);
    list.forEach((l, i) => {
      this.shared.wideGlass.value[i] = this.sheet(l.cam, 'glass');
      edges(l.cam, this.shared.wideGlassIn.value[i]);
    });
    for (const { shot, u } of this.painted) {
      if (shot === 'hall') {
        const of = [{ cam: cams[0], w: sharp / all, layer: 0 }, ...list];
        for (let i = 0; i <= WIDE; i++) {
          const l = of[i];
          u.hallWeight.value.setComponent(i, l?.cam.hall ? l.w : 0);
          u.hallLayer.value.setComponent(i, l?.cam.hall ? l.layer : -1);
          if (l) u.hallSheet.value[i] = this.sheet(l.cam, 'hall');
        }
      } else for (let i = 0; i < list.length; i++) {
        u.wideSheet.value[i] = this.sheet(list[i].cam, shot);
        if (list[i].cam.shots[shot]) u.wideIn.value[i].fromArray(list[i].cam.shots[shot].rect);
      }
    }
    this.state.looking = [['front', sharp / all], ...list.map((l): [string, number] => [l.cam.name, l.w])];
    const through = `${sharp / all} ${list.map((l) => `${l.cam.name} ${l.layer} ${l.w}`)}`;
    if (through !== this.through) (this.through = through, this.version++);
  }

  private run(material: T.Material, target: T.WebGLRenderTarget) {
    const { renderer, quad } = this;
    quad.material = material;
    renderer.setRenderTarget(target);
    renderer.render(quad, this.flat);
  }

  /** before a picture of the scene is made from \`camera\`: the cameras to look through, and what moves behind the covers */
  prepare(scene: T.Scene, camera: T.PerspectiveCamera) {
    if (this.within) return;
    this.within = true;
    // a frame has room for one small thing beside itself: smooth edges first, then the pictures of the other cameras; and none
    // after a late one, unless three were late in a row
    const now = performance.now(), late = now - this.calledAt > this.still.interval * 1.4;
    this.calledAt = now;
    this.rested = late && this.rested < 3 ? this.rested + 1 : 0;
    const step = !this.rested && (this.hurry || this.still.moving || this.still.ready) ? this.pauses.shift() : undefined;
    step?.();
    this.worked = !!step;
    const { renderer, shared } = this;
    const before = renderer.getRenderTarget(), { autoClear } = renderer;
    const colour = renderer.getClearColor(new T.Color()), alpha = renderer.getClearAlpha();
    const from = camera.getWorldPosition(new T.Vector3());
    const size = before ? new T.Vector2(before.width, before.height) : renderer.getDrawingBufferSize(new T.Vector2());
    const [w, h] = [Math.max(4, Math.round(size.x * 0.75)), Math.max(4, Math.round(size.y * 0.75))];
    if (this.moving.width !== w || this.moving.height !== h) this.moving.setSize(w, h);
    const distance = camera.position.distanceTo(this.look.position.set(0, 0, 0));
    shared.frame.value.set(size.x, size.y, (size.y * camera.zoom) / (2 * distance * Math.tan((camera.fov * Math.PI) / 360)), 0);
    const against = (to: T.Vector2, scale: number, sharp: Fineness, wide?: Fineness) => to.set(...([sharp, wide ?? sharp].map((c) => Math.log2(((c.size / (c.box[1] - c.box[0])) / this.book.reach) / shared.frame.value.z / scale)) as [number, number]));
    const [front, side] = [this.cams[0], this.cams[1]], shot = (c: Cam) => ({ box: c.shots.base.box, size: (c.shots.base.rect[2] - c.shots.base.rect[0]) * c.size[0] });
    const finer = (scale: number) => {
      against(shared.finer.value, scale, shot(front), side && shot(side));
      if (front.hall) against(shared.hallPacked.value, scale, { box: front.hall.box, size: front.hall.size[0] }, side?.hall && { box: side.hall.box, size: side.hall.size[0] });
    };
    finer(1);
    this.hold = 2 ** T.MathUtils.clamp(1.3 * shared.finer.value.y + 0.2, -2.2, 0);
    // the same view of the same pictures: the same cameras
    if (!this.state.frozen && (this.changed || !from.equals(this.from) || performance.now() - this.chosenAt > 1000)) {
      this.changed = false;
      this.chosenAt = performance.now();
      this.from.copy(from);
      this.choose(camera);
    }
    this.still.update(camera, size.x, size.y, this.version, finer);
    finer(1);
    this.look.copy(camera, false);
    this.look.layers.set(BEHIND);
    shared.stage.value = 1;
    renderer.setRenderTarget(this.moving);
    renderer.setClearColor(0x000000, 0);
    renderer.autoClear = true;
    this.fresh(scene);
    renderer.render(scene, this.look);
    shared.stage.value = 0;
    this.fresh(scene);
    renderer.setClearColor(colour, alpha);
    renderer.autoClear = autoClear;
    renderer.setRenderTarget(before);
    this.within = false;
  }
  /** what is used in both pictures has to read `stage` again */
  private fresh(scene: T.Scene) {
    scene.traverse((o) => {
      const m = (o as T.Mesh).material as T.RawShaderMaterial | undefined;
      if (m?.isRawShaderMaterial) m.uniformsNeedUpdate = true;
    });
  }

  // --- lamps
  /** sets the light of a lamp group; 1 is what it was photographed with */
  light(name: keyof typeof LAMPS, c: T.Color) {
    this.shared[LAMPS[name]].value.copy(c);
  }
  /** `light(i)`: the colour of the frame's LED group `i`, from the lower left over the title to the lower right */
  ice(light: (i: number, c: T.Color) => void) {
    const { iceLight, iceMean } = this.shared;
    iceMean.value.setScalar(0);
    (iceLight.value as T.Color[]).forEach((c, i) => {
      light(i, c);
      iceMean.value.add(new T.Color().copy(c).multiplyScalar(1 / 8));
    });
  }
  /** what depends on the lamps and the display: the display's light and the surroundings of the chrome */
  reflect(now: number, every = 90) {
    if (now - this.roomsAt < every) return;
    this.roomsAt = now;
    const before = this.renderer.getRenderTarget();
    this.within = true;
    this.run(this.meanPaint, this.mean);
    for (const { target, material } of this.rooms.values()) this.run(material, target);
    this.within = false;
    this.renderer.setRenderTarget(before);
  }
}

/** six steps at a time: while nothing is played yet they need not be so small */
function* few(steps: Generator<void>) {
  for (let i = 1; !steps.next().done; i++) if (i % 6 === 0) yield;
}

function plain(p: ImageBitmap) {
  const t = new T.Texture(p);
  t.flipY = false;
  t.minFilter = T.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  t.wrapS = T.RepeatWrapping;
  return t;
}
function black() {
  const t = new T.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
}
/** where the LED groups of the frame are if the pictures do not say: up the left side, over the title, down the right */
function ringOfIce(): [number, number, number][] {
  return [[-170, -205, 45], [-240, -60, 45], [-235, 90, 45], [-90, 235, 45], [90, 235, 45], [235, 90, 45], [240, -60, 45], [170, -205, 45]];
}

/** draws what stands nearest to the player first: what it hides is then not painted for nothing. In steps of 5 mm, or the corners would be worked out twice */
function nearFirst(g: T.BufferGeometry) {
  const p = g.attributes.position.array, all = g.index!.array, n = all.length / 3, slab = new Uint16Array(n), starts = new Uint32Array(1026);
  for (let i = 0; i < n; i++) {
    const z = Math.max(p[all[i * 3] * 3 + 2], p[all[i * 3 + 1] * 3 + 2], p[all[i * 3 + 2] * 3 + 2]);
    starts[(slab[i] = T.MathUtils.clamp(Math.floor((200 - z) / 5), 0, 1023)) + 1]++;
  }
  for (let i = 0; i < 1024; i++) starts[i + 1] += starts[i];
  const out = all.slice();
  for (let i = 0; i < n; i++) out.set(all.subarray(i * 3, i * 3 + 3), 3 * starts[slab[i]]++);
  g.setIndex(new T.BufferAttribute(out, 1));
  return g;
}

/** the part of a shape that stands behind the covers, and round them as far as an oblique look needs */
function near(g: T.BufferGeometry, covers: { low: number[]; step: number[] }[]) {
  const part = new T.BufferGeometry(), p = g.attributes.position.array, all = g.index!.array, kept: number[] = [];
  const boxes = covers.map(({ low, step }) => [low[0] - 60, low[0] + step[0] * 65535 + 60, low[1] - 60, low[1] + step[1] * 65535 + 60]);
  for (let i = 0; i < all.length; i += 3) {
    const [a, b, c] = [all[i] * 3, all[i + 1] * 3, all[i + 2] * 3];
    const [x0, x1, y0, y1] = [Math.min(p[a], p[b], p[c]), Math.max(p[a], p[b], p[c]), Math.min(p[a + 1], p[b + 1], p[c + 1]), Math.max(p[a + 1], p[b + 1], p[c + 1])];
    if (boxes.some((q) => x1 > q[0] && x0 < q[1] && y1 > q[2] && y0 < q[3])) kept.push(all[i], all[i + 1], all[i + 2]);
  }
  part.setAttribute('position', g.attributes.position);
  part.setIndex(new T.BufferAttribute(new Uint32Array(kept), 1));
  part.boundingSphere = g.boundingSphere;
  return part;
}

/** by how many degrees each camera sees `at` from another side than the player's eye does */
export function between(at: T.Vector3, cams: T.Vector3[], eye: T.Vector3) {
  const to = eye.clone().sub(at);
  return cams.map((c) => T.MathUtils.radToDeg(to.angleTo(c.clone().sub(at))));
}
/**
 * How much of each picture is looked through, by how many degrees each camera's view differs from the player's: [camera, share],
 * the greatest first. Two pictures of one gleam are seen as two, so the nearest gets nearly all; none comes or goes in a step.
 * The first camera is the sharp one: it is kept for longer than the others would be, and for longer still (`hold` below 1) the
 * nearer the player looks: there the others are too coarse.
 */
export function shares(off: number[], hold = 1): [number, number][] {
  const near = off.map((d, i): [number, number] => [i, Math.max(0.01, i ? d : d * 0.6 * hold)]).filter(([, d]) => d < Infinity).sort((a, b) => a[1] - b[1]);
  const last = near[WIDE]?.[1] ?? near.at(-1)![1] * 1.5;
  const w = near.slice(0, WIDE).map(([i, d]): [number, number] => [i, Math.max(0, 1 / d - 1 / last) ** 2]);
  const all = w.reduce((s, [, k]) => s + k, 0);
  return all > 0 ? w.map(([i, k]) => [i, k / all]) : [[near[0][0], 1]];
}
