/**
 * Packs a texture into ASTC blocks of 4 x 4 on the GPU: a quarter of the memory, which phones have too little of for the
 * photographs of the machine. The files cannot come packed: ASTC deflates badly, and desktop GPUs cannot read it.
 * One line of colours a block, as the format's data sheet lays it out: RGB with 8 steps on the line, RGBA with 4.
 */
const VERTEX = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0, 0.0, 1.0); }`;
const FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DArray;
uniform sampler2DArray source;
uniform int layer, level, row; // the first row of blocks
uniform bool four; // four numbers a place, or three
out uvec4 block;
uvec4 bits = uvec4(0u);
/** writes the lowest \`n\` bits of \`v\` from bit \`at\` on */
void put(uint v, int at, int n) {
  int i = at >> 5, s = at & 31;
  bits[i] |= v << s;
  if (s + n > 32) bits[i + 1] |= v >> (32 - s);
}
void main() {
  ivec2 size = textureSize(source, level).xy, from = (ivec2(gl_FragCoord.xy) + ivec2(0, row)) * 4;
  vec4 c[16], mean = vec4(0.0);
  for (int i = 0; i < 16; i++) {
    c[i] = texelFetch(source, ivec3(min(from + ivec2(i & 3, i >> 2), size - 1), layer), level) * 255.0;
    if (!four) c[i].a = 0.0;
    mean += c[i] / 16.0;
  }
  // the line that the colours lie along
  mat4 spread = mat4(0.0);
  for (int i = 0; i < 16; i++) { vec4 d = c[i] - mean; spread += outerProduct(d, d); }
  vec4 along = vec4(spread[0][0], spread[1][1], spread[2][2], spread[3][3]);
  int widest = along.r >= max(along.g, max(along.b, along.a)) ? 0 : along.g >= max(along.b, along.a) ? 1 : along.b >= along.a ? 2 : 3;
  vec4 line = spread[widest];
  for (int i = 0; i < 6; i++) { line = spread * line; line /= max(1e-6, max(max(abs(line.r), abs(line.g)), max(abs(line.b), abs(line.a)))); }
  float long_ = length(line);
  line = long_ > 1e-5 ? line / long_ : vec4(0.5);
  float lo = 1e9, hi = -1e9;
  for (int i = 0; i < 16; i++) { float t = dot(c[i] - mean, line); lo = min(lo, t); hi = max(hi, t); }
  float steps = four ? 3.0 : 7.0;
  vec4 a = mean + line * lo, b = mean + line * hi;
  // the two ends that leave the least over, for the steps the places take
  for (int k = 0; k < 2; k++) {
    float aa = 0.0, ab = 0.0, bb = 0.0; vec4 ax = vec4(0.0), bx = vec4(0.0);
    vec4 way = b - a; float l = max(1e-6, dot(way, way));
    for (int i = 0; i < 16; i++) {
      float w = floor(clamp(dot(c[i] - a, way) / l, 0.0, 1.0) * steps + 0.5) / steps;
      aa += (1.0 - w) * (1.0 - w); ab += (1.0 - w) * w; bb += w * w; ax += (1.0 - w) * c[i]; bx += w * c[i];
    }
    float det = aa * bb - ab * ab;
    if (det > 1e-3) { a = clamp((ax * bb - bx * ab) / det, 0.0, 255.0); b = clamp((bx * aa - ax * ab) / det, 0.0, 255.0); }
  }
  uvec4 e0 = uvec4(clamp(a, 0.0, 255.0) + 0.5), e1 = uvec4(clamp(b, 0.0, 255.0) + 0.5);
  // the brighter end second, or the block would mean something else
  if (e1.r + e1.g + e1.b < e0.r + e0.g + e0.b) { uvec4 t = e0; e0 = e1; e1 = t; }
  vec4 p = vec4(e0), way = vec4(e1) - p;
  float l = max(1e-6, dot(way, way));
  put(four ? 0x42u : 0x53u, 0, 11);
  put(four ? 12u : 8u, 13, 4);
  for (int k = 0; k < (four ? 4 : 3); k++) { put(e0[k], 17 + k * 16, 8); put(e1[k], 25 + k * 16, 8); }
  int n = four ? 2 : 3;
  for (int i = 0; i < 16; i++) {
    uint w = uint(clamp(dot(c[i] - p, way) / l, 0.0, 1.0) * steps + 0.5);
    for (int j = 0; j < n; j++) put((w >> j) & 1u, 127 - i * n - j, 1);
  }
  block = bits;
}`;

const READ = `#version 300 es
precision highp float; precision highp sampler2DArray; uniform sampler2DArray source; out vec4 o;
void main() { o = texelFetch(source, ivec3(gl_FragCoord.xy, 0), 0); }`;

function link(gl: WebGL2RenderingContext, fragment: string) {
  const p = gl.createProgram();
  for (const [type, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, text);
    gl.compileShader(s);
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p) ?? 'link');
  return p;
}

/** the format to pack into, or 0 where the device cannot: a small picture is packed and read back first */
export function tightFormat(gl: WebGL2RenderingContext): number {
  const format = gl.getExtension('WEBGL_compressed_texture_astc')?.COMPRESSED_RGBA_ASTC_4x4_KHR;
  if (!format) return 0;
  const N = 16, given = new Uint8Array(N * N * 4).map((_, i) => [(i >> 2) % N, i >> 6, ((i >> 2) % N) + (i >> 6), 15 - (i >> 6)][i & 3] * 4);
  const made = (kind: number) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, kind, N, N, 1);
    return t;
  };
  try {
    while (gl.getError());
    const [source, packed] = [made(gl.RGBA8), made(format)];
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, source);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, 0, N, N, 1, gl.RGBA, gl.UNSIGNED_BYTE, given);
    const tightener = new Tightener(gl);
    for (const few of Tightener.steps([N, N], 1)) tightener.pack(source, [N, N], few, 0, true, packed, 0, format);
    gl.activeTexture(gl.TEXTURE0);
    const [target, frame] = [gl.createTexture(), gl.createFramebuffer()];
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, target);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, N, N);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, packed);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
    gl.viewport(0, 0, N, N);
    const p = link(gl, READ);
    gl.useProgram(p);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const got = new Uint8Array(given.length);
    gl.readPixels(0, 0, N, N, gl.RGBA, gl.UNSIGNED_BYTE, got);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(frame);
    for (const t of [source, packed, target]) gl.deleteTexture(t);
    gl.deleteProgram(p);
    const off = given.reduce((s, v, i) => s + Math.abs(v - got[i]), 0) / given.length;
    return !gl.getError() && off < 8 ? format : 0;
  } catch {
    return 0;
  }
}

/** some rows of blocks of a level */
type Rows = { level: number; from: number; rows: number };

export class Tightener {
  private readonly gl: WebGL2RenderingContext;
  private readonly program: WebGLProgram;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.program = link(gl, FRAGMENT);
  }

  /** what to pack of a picture and its smaller copies, in steps an iPhone 17 takes 1.5 ms for: rows of blocks of a level */
  static steps([w, h]: [number, number], levels: number, most = 14_000): Rows[][] {
    const out: Rows[][] = [[]];
    let room = most;
    for (let level = 0; level < levels; level++) {
      const [across, down] = [w, h].map((n) => Math.ceil(Math.max(1, n >> level) / 4));
      for (let from = 0; from < down; ) {
        if (room < across && out.at(-1)!.length) (out.push([]), (room = most));
        const rows = Math.min(down - from, Math.max(1, Math.floor(room / across)));
        out.at(-1)!.push({ level, from, rows });
        from += rows;
        room -= rows * across;
      }
    }
    return out;
  }

  /** packs these rows of a layer of `source` into a layer of `to`. The caller puts the renderer's state right again */
  pack(source: WebGLTexture, [w, h]: [number, number], few: Rows[], layer: number, four: boolean, to: WebGLTexture, z: number, format: number) {
    const { gl } = this;
    const target = gl.createFramebuffer(), blocks = gl.createTexture(), buffer = gl.createBuffer();
    gl.useProgram(this.program);
    gl.bindVertexArray(null);
    for (const k of [gl.BLEND, gl.CULL_FACE, gl.DEPTH_TEST, gl.SCISSOR_TEST, gl.STENCIL_TEST]) gl.disable(k);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, blocks);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32UI, Math.max(...few.map((r) => Math.ceil(Math.max(1, w >> r.level) / 4))), Math.max(...few.map((r) => r.rows)));
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, source);
    const at = (n: string) => gl.getUniformLocation(this.program, n);
    gl.uniform1i(at('source'), 0);
    gl.uniform1i(at('layer'), layer);
    gl.uniform1i(at('four'), four ? 1 : 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, blocks, 0);
    for (const { level, from, rows } of few) {
      const [x, y] = [Math.max(1, w >> level), Math.max(1, h >> level)], across = Math.ceil(x / 4);
      gl.viewport(0, 0, across, rows);
      gl.uniform1i(at('level'), level);
      gl.uniform1i(at('row'), from);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      const bytes = across * rows * 16;
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
      gl.bufferData(gl.PIXEL_PACK_BUFFER, bytes, gl.STREAM_COPY);
      gl.readPixels(0, 0, across, rows, gl.RGBA_INTEGER, gl.UNSIGNED_INT, 0);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, buffer);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, to);
      gl.compressedTexSubImage3D(gl.TEXTURE_2D_ARRAY, level, 0, from * 4, z, x, Math.min(rows * 4, y - from * 4), 1, format, bytes, 0);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(target);
    gl.deleteTexture(blocks);
    gl.deleteBuffer(buffer);
  }
}
