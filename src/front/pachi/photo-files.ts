/**
 * The files tools/blender/bake_pack.py made of the path-traced machine: what is in them, how they are read, and how a
 * camera's sheet gets on the GPU. The numbers are explained there.
 */
import * as T from 'three';
import { Tightener } from './photo-tight.ts';
import type { Strip } from './photo-worker.ts';

export type V3 = [number, number, number];
interface Packed {
  low: V3;
  step: V3;
  corners: number;
  triangles: number;
  at: [number, number];
  order: [number, number];
  normals?: [number, number];
}
export interface Look {
  name: string;
  color: V3;
  metal: number;
  rough: number;
  clear: number;
}
export interface PartInfo {
  at: V3;
  /** its own axes, one after another */
  turn: number[];
  /** the picture it is in */
  shot: string;
  meshes: ({ look: Look } & Packed)[];
}
/** what a picture takes in, as distances from the axis one unit ahead, and where it lies on the sheet: 0 to 1, from the upper left */
export interface Shot {
  box: [number, number, number, number];
  rect: [number, number, number, number];
}
export interface Cam {
  name: string;
  /** yaw and pitch, degrees */
  turn: [number, number];
  eye: V3;
  right: V3;
  up: V3;
  ahead: V3;
  size: [number, number];
  shots: Record<string, Shot>;
  hall?: { box: Shot['box']; size: [number, number] };
  /** the eye behind the glass that took what is mirrored in it (the picture `glass`) */
  mirror?: Pick<Cam, 'eye' | 'right' | 'up' | 'ahead'>;
}
export interface Book {
  dark: number;
  most: number;
  side: number;
  aim: V3;
  reach: number;
  cams: Cam[];
  parts: Record<string, PartInfo>;
  shapes: ({ name: string } & Packed)[];
  rooms: Record<string, { at: V3; size: [number, number] }>;
  /** where the print of the board is seen through its clear sheet, z */
  print?: number;
  /** the middle of each LED group of the frame */
  ice?: V3[];
  look: [number, number];
}

const buffer = async (url: string) => {
  const r = await fetch(url);
  if (!r.ok) throw Error(`${url}: ${r.status}`);
  return r.blob();
};

export class Files {
  readonly book: Book;
  private readonly numbers: Uint8Array;
  private readonly base: string;

  private constructor(base: string, book: Book, numbers: Uint8Array) {
    [this.base, this.book, this.numbers] = [base, book, numbers];
  }

  static async open(base: string) {
    const packed = await buffer(`${base}book.bin`);
    const raw = new Uint8Array(await new Response(packed.stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
    const n = new DataView(raw.buffer).getUint32(0, true);
    return new Files(base, JSON.parse(new TextDecoder().decode(raw.subarray(4, 4 + n))), raw.subarray(4 + n));
  }

  /** a picture, without any colour conversion */
  async picture(name: string) {
    return createImageBitmap(await buffer(`${this.base}${name}.avif`), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  }
  /** its file alone */
  file(name: string) {
    return buffer(`${this.base}${name}.avif`);
  }
  /** what is in a file, in strips from the top, made without holding up what is being played; `grey`: of its red alone */
  async strips(file: Blob, grey = false) {
    return (await this.cut(file, grey)) ?? [whole(await createImageBitmap(file, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }))];
  }
  private worker?: Worker | null;
  private readonly orders = new Map<number, (strips: Strip[] | null) => void>();
  private count = 0;
  /** by the worker; null if there is none or it cannot */
  private cut(file: Blob, grey: boolean) {
    if (this.worker === undefined) {
      const over = () => {
        this.worker = null;
        for (const done of this.orders.values()) done(null);
        this.orders.clear();
      };
      try {
        this.worker = new Worker(new URL('./photo-worker.ts', import.meta.url), { type: 'module' });
        this.worker.onmessage = ({ data: { id, strips } }: MessageEvent<{ id: number; strips: Strip[] | null }>) => (this.orders.get(id)?.(strips), this.orders.delete(id));
        this.worker.onerror = over;
      } catch {
        this.worker = null;
      }
    }
    if (!this.worker) return null;
    return new Promise<Strip[] | null>((done) => {
      this.orders.set(++this.count, done);
      this.worker!.postMessage({ id: this.count, file, grey });
    });
  }

  private bytes = ([at, n]: [number, number]) => this.numbers.subarray(at, at + n);

  shape(p: Packed) {
    const g = new T.BufferGeometry();
    /** sums of differences whose bytes lie apart, the lowest first */
    const undo = (at: [number, number], n: number, run: number) => {
      const b = this.bytes(at), out = new Int32Array(n);
      for (let i = 0, last = 0; i < n; i++) {
        if (i % run === 0) last = 0;
        const u = b[i] | (b[i + n] << 8) | (b[i + 2 * n] << 16);
        out[i] = last += (u >>> 1) ^ -(u & 1);
      }
      return out;
    };
    const c = p.corners, q = undo(p.at, c * 3, c), position = new Float32Array(c * 3);
    for (let i = 0; i < c; i++) for (let k = 0; k < 3; k++) position[i * 3 + k] = p.low[k] + q[k * c + i] * p.step[k];
    g.setAttribute('position', new T.BufferAttribute(position, 3));
    const order = undo(p.order, p.triangles * 3, Infinity);
    g.setIndex(new T.BufferAttribute(c > 65535 ? new Uint32Array(order) : new Uint16Array(order), 1));
    if (p.normals) {
      const b = this.bytes(p.normals), normal = new Int8Array(c * 4);
      for (let i = 0; i < c; i++) for (let k = 0; k < 3; k++) normal[i * 4 + k] = (b[k * c + i] << 24) >> 24;
      g.setAttribute('normal', new T.BufferAttribute(normal, 4, true));
    }
    g.computeBoundingSphere();
    return g;
  }

  /** the colours of a picture for any light, as a cube */
  look() {
    const n = this.book.side, b = this.bytes(this.book.look), rgba = new Uint8Array(n ** 3 * 4);
    for (let i = 0; i < n ** 3; i++) rgba.set([b[i], b[i + n ** 3], b[i + 2 * n ** 3], 255], i * 4);
    const t = new T.Data3DTexture(rgba, n, n, n);
    t.minFilter = t.magFilter = T.LinearFilter;
    t.unpackAlignment = 4;
    t.needsUpdate = true;
    return t;
  }
}

/** a picture in one strip */
export const whole = (p: ImageBitmap): Strip => ({ width: p.width, height: p.height, data: p });

/** near and far of a camera's depth, mm from it: of the machine, and of the hall with the stools before it and the wall far behind */
const span = (reach: number, hall: boolean) => (hall ? [reach - 1100, reach + 7500] : [reach - 700, reach + 700]);

/** where a point of the machine (mm) lies on a camera's sheet: x and y from its upper left, z its depth, all 0 to 1 */
export function toSheet(cam: Pick<Cam, 'eye' | 'right' | 'up' | 'ahead'>, shot: { box: Shot['box']; rect?: Shot['rect'] }, reach: number, hall = false, out = new T.Matrix4()) {
  const [x0, x1, y0, y1] = shot.box, [u0, v0, u1, v1] = shot.rect ?? [0, 0, 1, 1];
  const [r, u, a] = [cam.right, cam.up, cam.ahead].map((d) => new T.Vector4(...d, -d.reduce((s, c, i) => s + c * cam.eye[i], 0)));
  const [near, far] = span(reach, hall);
  const au = (u1 - u0) / (x1 - x0), av = -(v1 - v0) / (y1 - y0);
  const bu = u0 - x0 * au, bv = v0 - y1 * av, ad = far / (far - near), bd = (-far * near) / (far - near);
  const row = (k: T.Vector4, m: number, n: number, d = 0) => [0, 1, 2, 3].map((i) => k.getComponent(i) * m + a.getComponent(i) * n + (i === 3 ? d : 0)) as [number, number, number, number];
  return out.set(...row(r, au, bu), ...row(u, av, bv), ...row(a, 0, ad, bd), ...row(a, 0, 1));
}

const VERTEX = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0, 0.0, 1.0); }`;
/** sorts the lamps of one camera onto their sheets: `what` 0, 1 four lamp groups each; 2 the tint and the clearness of covers */
const UNPACK = `#version 300 es
precision highp float;
uniform sampler2D lamps, tint;
uniform vec2 size;
uniform int what;
out vec4 o;
float tile(int i, vec2 at) {
  vec2 px = vec2(textureSize(lamps, 0)) / 3.0;
  // half a pixel off the edge: the neighbour is another picture
  return texture(lamps, (vec2(i % 3, i / 3) * px + clamp(at * px, vec2(0.5), px - 0.5)) / (px * 3.0)).r;
}
void main() {
  vec2 at = gl_FragCoord.xy / size;
  if (what == 2) o = vec4(texture(tint, at).rgb, tile(8, at));
  else { int k = what * 4; o = vec4(tile(k, at), tile(k + 1, at), tile(k + 2, at), tile(k + 3, at)); }
}`;
const DEPTH_V = `#version 300 es
in vec3 position; uniform mat4 sheet;
void main() { vec4 q = sheet * vec4(position, 1.0); gl_Position = vec4(2.0 * q.xyz - q.w, q.w); }`;
const DEPTH_F = `#version 300 es
precision mediump float; void main() {}`;

function program(gl: WebGL2RenderingContext, v: string, f: string) {
  const p = gl.createProgram();
  for (const [type, text] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, text);
    gl.compileShader(s);
    gl.attachShader(p, s);
  }
  gl.bindAttribLocation(p, 0, 'position');
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p) ?? 'link');
  return p;
}

const levelsOf = ([w, h]: [number, number]) => Math.min(6, Math.floor(Math.log2(Math.min(w, h))));

/** a set of sheets of one size on the GPU, one layer for each camera that is there; `tight`: the format of packed blocks, or 0 */
export class Sheets {
  readonly colour = new T.ExternalTexture();
  readonly lamps = new T.ExternalTexture();
  readonly depth = new T.ExternalTexture();
  readonly bytes: number;
  readonly size: [number, number];
  /** size of the depth */
  readonly deep: [number, number];
  readonly tight: number;

  constructor(gl: WebGL2RenderingContext, size: [number, number], layers: number, lit: boolean, deep: [number, number], tight = 0) {
    [this.size, this.deep, this.tight] = [size, deep, tight];
    const [w, h] = size;
    this.colour.sourceTexture = store(gl, w, h, layers, tight || gl.RGBA8);
    if (lit) this.lamps.sourceTexture = store(gl, w >> 1, h >> 1, layers * 3, tight || gl.RGBA8);
    this.depth.sourceTexture = store(gl, ...deep, layers, gl.DEPTH_COMPONENT16);
    this.bytes = layers * (w * h * (lit ? 9.3 : 5.3) * (tight ? 0.25 : 1) + deep[0] * deep[1] * 2);
  }
}

function store(gl: WebGL2RenderingContext, w: number, h: number, layers: number, format: number) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
  const depth = format === gl.DEPTH_COMPONENT16;
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, depth ? 1 : levelsOf([w, h]), format, w, h, layers);
  const set = (k: number, v: number) => gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v);
  set(gl.TEXTURE_MIN_FILTER, depth ? gl.LINEAR : gl.LINEAR_MIPMAP_LINEAR);
  set(gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  set(gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  set(gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  if (depth) (set(gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE), set(gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL));
  return t;
}

/** a shape for the depth pass, kept apart from three's own buffers */
export interface Caster {
  vao: WebGLVertexArrayObject;
  n: number;
  type: number;
}

/** fills layers of sheets; leaves the renderer's state as it was */
export class Loader {
  private readonly gl: WebGL2RenderingContext;
  private readonly unpack: WebGLProgram;
  private readonly cast: WebGLProgram;
  private readonly target: WebGLFramebuffer;
  private readonly renderer: T.WebGLRenderer;
  private tightener: Tightener | null = null;

  constructor(renderer: T.WebGLRenderer) {
    this.renderer = renderer;
    const gl = (this.gl = renderer.getContext() as WebGL2RenderingContext);
    this.unpack = program(gl, VERTEX, UNPACK);
    this.cast = program(gl, DEPTH_V, DEPTH_F);
    this.target = gl.createFramebuffer();
  }

  caster(g: T.BufferGeometry): Caster {
    const { gl } = this;
    const vao = gl.createVertexArray();
    const index = g.index!.array as Uint16Array | Uint32Array;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, g.attributes.position.array as Float32Array<ArrayBuffer>, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index as Uint16Array<ArrayBuffer>, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    this.renderer.resetState();
    return { vao, n: index.length, type: index instanceof Uint16Array ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT };
  }

  private within(run: (gl: WebGL2RenderingContext) => void) {
    const { gl, renderer } = this;
    const before = renderer.getRenderTarget();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target);
    gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.STENCIL_TEST);
    run(gl);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    renderer.resetState();
    renderer.setRenderTarget(before);
  }

  /** textures the pictures pass through, by format and size: to make a large one takes a phone up to 50 ms, so they are kept */
  private readonly between = new Map<string, WebGLTexture>();
  private passage(format: number, w: number, h: number, array: boolean) {
    const { gl } = this, key = `${format} ${w} ${h} ${array}`;
    let t = this.between.get(key);
    if (!t) {
      if (array) t = store(gl, w, h, 1, format);
      else {
        t = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h);
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      }
      this.between.set(key, t);
      // the browser clears it at its first use
      this.wipe(t, array ? levelsOf([w, h]) : 1, array);
    }
    return t;
  }
  private wipe(t: WebGLTexture, levels: number, array: boolean) {
    const { gl } = this;
    gl.clearColor(0, 0, 0, 0);
    gl.colorMask(true, true, true, true);
    for (let level = 0; level < levels; level++) {
      if (array) gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, t, level, 0);
      else gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, null, 0, 0);
  }
  /** makes what the pictures of these sheets pass through, while nothing is played yet */
  ready(sheets: Sheets, lamps?: [number, number], tint?: [number, number]) {
    const { gl } = this, [w, h] = sheets.size;
    this.within(() => {
      this.passage(gl.RGBA8, w, h, true);
      if (!lamps || !tint) return;
      this.passage(gl.RGBA8, w >> 1, h >> 1, true);
      this.passage(gl.R8, ...lamps, false);
      this.passage(gl.RGBA8, ...tint, false);
    });
  }
  /** lets go of all that */
  empty() {
    for (const t of this.between.values()) this.gl.deleteTexture(t);
    this.between.clear();
  }

  /** a strip into the texture that is bound to `kind` */
  private put(kind: number, y: number, { width, height, data }: Strip, grey: boolean) {
    const { gl } = this, format = grey ? gl.RED : gl.RGBA;
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    if (kind === gl.TEXTURE_2D) {
      if (data instanceof Uint8Array) gl.texSubImage2D(kind, 0, 0, y, width, height, format, gl.UNSIGNED_BYTE, data);
      else gl.texSubImage2D(kind, 0, 0, y, width, height, format, gl.UNSIGNED_BYTE, data);
    } else if (data instanceof Uint8Array) gl.texSubImage3D(kind, 0, 0, y, 0, width, height, 1, format, gl.UNSIGNED_BYTE, data);
    else gl.texSubImage3D(kind, 0, 0, y, 0, width, height, 1, format, gl.UNSIGNED_BYTE, data);
    if (!(data instanceof Uint8Array)) data.close();
  }

  /** a picture of a camera, in strips from the top. Done in steps, each small enough for the pause between two frames */
  *lay(sheets: Sheets, layer: number, colour: Strip[]): Generator<void> {
    const [w, h] = sheets.size;
    yield* this.load(this.passed(this.gl.RGBA8, w, h, true), this.gl.TEXTURE_2D_ARRAY, colour, false);
    yield* this.move(sheets, sheets.colour.sourceTexture as WebGLTexture, layer, w, h, false);
  }
  /** the light its lamps give, and their tint */
  *lamps(sheets: Sheets, layer: number, lamps: Strip[], tint: Strip[]): Generator<void> {
    const { gl } = this, [W, H] = sheets.size;
    const size = (s: Strip[]) => [s[0].width, s.reduce((n, p) => n + p.height, 0)] as const;
    const from = [this.passed(gl.R8, ...size(lamps), false), this.passed(gl.RGBA8, ...size(tint), false)];
    yield* this.load(from[0], gl.TEXTURE_2D, lamps, true);
    yield* this.load(from[1], gl.TEXTURE_2D, tint, false);
    const [w, h] = [W >> 1, H >> 1];
    for (let what = 0; what < 3; what++) {
      const open = this.passed(gl.RGBA8, w, h, true);
      this.within(() => {
        gl.disable(gl.DEPTH_TEST);
        gl.colorMask(true, true, true, true);
        gl.useProgram(this.unpack);
        from.forEach((t, i) => {
          gl.activeTexture(gl.TEXTURE0 + i);
          gl.bindTexture(gl.TEXTURE_2D, t);
          gl.uniform1i(gl.getUniformLocation(this.unpack, ['lamps', 'tint'][i]), i);
        });
        gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, open, 0, 0);
        gl.viewport(0, 0, w, h);
        gl.uniform2f(gl.getUniformLocation(this.unpack, 'size'), w, h);
        gl.uniform1i(gl.getUniformLocation(this.unpack, 'what'), what);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, null, 0, 0);
        gl.activeTexture(gl.TEXTURE0);
      });
      yield* this.move(sheets, sheets.lamps.sourceTexture as WebGLTexture, layer * 3 + what, w, h, true);
    }
  }
  private passed(...of: Parameters<Loader['passage']>) {
    let t!: WebGLTexture;
    this.within(() => (t = this.passage(...of)));
    return t;
  }
  private *load(to: WebGLTexture, kind: number, strips: Strip[], grey: boolean): Generator<void> {
    let y = 0;
    for (const s of strips) {
      this.within((gl) => {
        gl.bindTexture(kind, to);
        this.put(kind, y, s, grey);
      });
      y += s.height;
      yield;
    }
  }
  /** what was made beside the sheets goes in with its smaller copies: the layers that are being looked through are not touched */
  private *move(sheets: Sheets, to: WebGLTexture, z: number, w: number, h: number, four: boolean): Generator<void> {
    const { tight } = sheets, levels = levelsOf([w, h]), { gl } = this;
    const open = this.passed(gl.RGBA8, w, h, true);
    this.within(() => {
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, open);
      gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
      if (tight) return void (this.tightener ??= new Tightener(gl));
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, to);
      for (let level = 0; level < levels; level++) {
        gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, open, level, 0);
        gl.copyTexSubImage3D(gl.TEXTURE_2D_ARRAY, level, 0, 0, z, 0, 0, Math.max(1, w >> level), Math.max(1, h >> level));
      }
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, null, 0, 0);
    });
    yield;
    if (!tight) return;
    for (const few of Tightener.steps([w, h], levels)) {
      this.within(() => this.tightener!.pack(open, [w, h], few, 0, four, to, z, tight));
      yield;
    }
  }

  /** how deep the shapes lie in each picture of a sheet, so that nothing is painted with what stood before it; `from` 0 begins anew */
  deepen(sheets: Sheets, layer: number, pictures: { sheet: T.Matrix4; rect: Shot['rect']; casters: [Caster, T.Matrix4 | null][] }[], from = 0, to = pictures.length) {
    this.within((gl) => {
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, sheets.depth.sourceTexture as WebGLTexture, 0, layer);
      gl.drawBuffers([gl.NONE]);
      gl.readBuffer(gl.NONE);
      const [w, h] = sheets.deep;
      gl.viewport(0, 0, w, h);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.depthFunc(gl.LEQUAL);
      gl.clearDepth(1);
      if (!from) gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.SCISSOR_TEST);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(3, 4);
      gl.useProgram(this.cast);
      const place = gl.getUniformLocation(this.cast, 'sheet');
      const m = new T.Matrix4();
      for (const { sheet, rect, casters } of pictures.slice(from, to)) {
        const [x0, y0, x1, y1] = [Math.floor(rect[0] * w), Math.floor(rect[1] * h), Math.ceil(rect[2] * w), Math.ceil(rect[3] * h)];
        gl.scissor(x0 - 1, y0 - 1, x1 - x0 + 2, y1 - y0 + 2);
        for (const [c, at] of casters) {
          gl.uniformMatrix4fv(place, false, at ? m.multiplyMatrices(sheet, at).elements : sheet.elements);
          gl.bindVertexArray(c.vao);
          gl.drawElements(gl.TRIANGLES, c.n, c.type, 0);
        }
      }
      gl.bindVertexArray(null);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, null, 0, 0);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
      gl.readBuffer(gl.COLOR_ATTACHMENT0);
    });
  }
}
