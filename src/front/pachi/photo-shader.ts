/**
 * How the photographs of the path-traced machine are drawn (docs/plans/aurora-photo.md). Everything still is painted with the
 * pictures of the cameras nearest to the player's eye; the machine's lamps are added in the colours they have now; the glass
 * and the look of the finished picture are the same for all. Nothing here is lit by three's own lights.
 */
import * as T from 'three';

/** wide pictures mixed at once, beside the sharp one from the front */
export const WIDE = 3;

const COMMON = (dark: number, most: number, side: number) => /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler3D;
precision highp sampler2DArray;
precision highp sampler2DArrayShadow;
const float DARK = ${dark.toFixed(5)}, RANGE = ${Math.log2(1 + most / dark).toFixed(6)}, LOOK = ${Math.log2(1 + 64 / dark).toFixed(6)}, SIDE = ${side.toFixed(1)}, ACROSS = 1990.0, SITS = 790.0, PI = 3.14159265;
uniform vec3 cameraPosition;
uniform mediump sampler3D look;
uniform float stage;
uniform sampler2DArray sharpColour, wideColour;
uniform float sharpWeight;
uniform vec3 wideWeight, wideLayer;
/** where a place of the hall lies in the pictures of what the glass mirrors */
uniform mat4 sharpGlass, wideGlass[${WIDE}];
uniform vec4 sharpGlassIn, wideGlassIn[${WIDE}]; // and the edges of these pictures
/** the light written in a picture */
vec3 lit(vec3 e) { return (exp2(e * RANGE) - 1.0) * DARK; }
vec4 lit(vec4 e) { return (exp2(e * RANGE) - 1.0) * DARK; }
vec3 written(vec3 c) { return log2(1.0 + max(c, 0.0) / DARK) / RANGE; }
/**
 * How many pixels of the sharp and the wide pictures come on one of the screen, as a power of two: the same all over it, for the
 * eye is nearly where the cameras stood. Asked of the place itself it would go wrong beside every edge.
 */
uniform vec2 finer;
/** a picture as finely as the screen shows it; looked at more closely than it was taken, smooth without going soft (Catmull and Rom) */
vec4 crisp(sampler2DArray t, vec3 p, float soft) {
  if (soft > -0.25) return textureLod(t, p, soft);
  vec2 size = vec2(textureSize(t, 0).xy), px = p.xy * size;
  vec2 mid = floor(px - 0.5) + 0.5, f = px - mid;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w = w1 + w2, a = (mid - 1.0) / size, b = (mid + w2 / w) / size, c = (mid + 2.0) / size;
  vec4 sum = textureLod(t, vec3(b, p.z), 0.0) * w.x * w.y + textureLod(t, vec3(b.x, a.y, p.z), 0.0) * w.x * w0.y + textureLod(t, vec3(b.x, c.y, p.z), 0.0) * w.x * w3.y
    + textureLod(t, vec3(a.x, b.y, p.z), 0.0) * w0.x * w.y + textureLod(t, vec3(c.x, b.y, p.z), 0.0) * w3.x * w.y;
  return clamp(sum / (w.x * w.y + w.x * (w0.y + w3.y) + w.y * (w0.x + w3.x)), 0.0, 1.0);
}
/** as Blender would show it */
vec3 shown(vec3 c) { return texture(look, (log2(1.0 + max(c, 0.0) / DARK) / LOOK * (SIDE - 1.0) + 0.5) / SIDE).rgb; }
/** a direction on a picture of the surroundings: its middle is towards the player */
vec2 around(vec3 d) { return vec2(0.5 + atan(-d.x, d.z) / (2.0 * PI), 0.5 - asin(clamp(d.y, -1.0, 1.0)) / PI); }
/** what lies on the board is seen through two panes, which show the hall */
vec3 glazed(vec3 c, vec3 at) {
  vec3 ray = normalize(at - cameraPosition);
  vec3 q = cameraPosition + ray * (GLASS - cameraPosition.z) / ray.z;
  float over = step(at.z, GLASS) * step(GLASS, cameraPosition.z) * (1.0 - smoothstep(214.6, 215.4, length(vec2(q.x, max(abs(q.y) - 14.0, 0.0)))));
  if (over <= 0.0) return c;
  // both panes are coated: 1.2% each instead of 7 (pane() in tools/blender/frame.py)
  float one = min(1.0, 0.3 * (0.04 + 0.96 * pow(1.0 - abs(ray.z), 5.0)));
  float both = 2.0 * one / (1.0 + one);
  // the row of machines across the aisle is what is mirrored most: pictures from several cameras are laid over each other there
  vec4 there = vec4(q + vec3(ray.xy, -ray.z) * (ACROSS - q.z) / max(0.2, -ray.z), 1.0);
  vec3 sum = vec3(0.0); float all = 1e-5;
  if (sharpWeight > 0.002) { vec4 p = sharpGlass * there; sum += sharpWeight * textureLod(sharpColour, vec3(clamp(p.xy / p.w, sharpGlassIn.xy, sharpGlassIn.zw), 0.0), 0.0).rgb; all += sharpWeight; }
  for (int i = 0; i < ${WIDE}; i++) if (wideWeight[i] > 0.002) { vec4 p = wideGlass[i] * there; sum += wideWeight[i] * textureLod(wideColour, vec3(clamp(p.xy / p.w, wideGlassIn[i].xy, wideGlassIn[i].zw), wideLayer[i]), 0.0).rgb; all += wideWeight[i]; }
  // whoever sits before the machine is dark against the hall: through his image the board is seen clearly (his size and that of his arms: player() in tools/blender/hall.py)
  vec2 he = (q + vec3(ray.xy, -ray.z) * (SITS - q.z) / max(0.2, -ray.z)).xy;
  float wide = he.y < -40.0 ? 215.0 + 93.0 * smoothstep(-40.0, -240.0, he.y) - 45.0 * smoothstep(-250.0, -340.0, he.y) : mix(215.0, 62.0, smoothstep(-40.0, 52.0, he.y));
  float body = (1.0 - smoothstep(wide - 12.0, wide + 12.0, abs(he.x))) * (1.0 - smoothstep(50.0, 66.0, he.y)), face = 1.0 - smoothstep(0.86, 1.1, length((he - vec2(0.0, 158.0)) / vec2(80.0, 112.0)));
  vec3 image = mix(mix(lit(sum / all), vec3(0.112, 0.120, 0.132), body), vec3(0.21, 0.16, 0.14), face);
  return mix(c, c * vec3(0.945, 0.970, 0.957) * (1.0 - both) + image * both, over);
}
/** to the screen, or onto the picture of what moves behind the covers, whose colours are still to be mixed */
vec4 given(vec3 c, vec3 at) {
  if (stage > 0.5) return vec4(written(c), 1.0);
  // grain finer than a step of the screen's: without it soft shades stand in bands
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  return vec4(shown(glazed(c, at)) + grain / 255.0, 1.0);
}
`;

// `centroid`: at the edge of a triangle a pixel's middle may lie outside it, and with small ones what is worked out there far away
const VERTEX = /* glsl */ `
precision highp float;
in vec3 position;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
uniform mat4 rest, sharpSheet, wideSheet[${WIDE}];
uniform vec3 iceAt[8];
uniform vec4 screen;
uniform mediump sampler2D display;
centroid out vec3 at;
centroid out vec4 onSharp, onWide[${WIDE}], other;
centroid out vec3 fromDisplay;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0), was = rest * vec4(position, 1.0);
  at = world.xyz;
  onSharp = sharpSheet * was;
  for (int i = 0; i < ${WIDE}; i++) onWide[i] = wideSheet[i] * was;
  // two LED groups of the frame share a picture: which of them this place is lit by
  for (int i = 0; i < 4; i++) other[i] = smoothstep(-70.0, 70.0, distance(was.xyz, iceAt[i]) - distance(was.xyz, iceAt[i + 4]));
  fromDisplay = textureLod(display, clamp((was.xy - screen.xy) / screen.zw, 0.1, 0.9), 1.5).rgb;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

/** the light of a place by the pictures: \`mixture()\` leaves it in \`hall\`, \`lamps\` and \`tint\` */
const PICTURES = /* glsl */ `
uniform sampler2DArray sharpLamps, wideLamps;
uniform sampler2DArrayShadow sharpDepth, wideDepth;
uniform vec3 iceLight[8], crystalLight, lensLight, mouthLight, boardLight;
vec4 seen = vec4(0.0), some = vec4(0.0), more = vec4(0.0);
vec4 tint = vec4(0.0); // and how much light a cover lets through
float total = 0.0, hidden = 0.0;
float sure = 0.0; // how well the camera that saw a place best saw it, however little is looked through that one
/** how far a place may lie behind what a camera saw there and still be it: 2 mm; steep ones have been given more (deepen) */
const float BIAS = 0.0012;
void add(vec4 colour, sampler2DArray lamps, vec3 p, float soft, float k) {
  soft = max(0.0, soft - 1.0); // these are half as fine
  seen += k * colour;
  some += k * textureLod(lamps, vec3(p.xy, p.z * 3.0), soft);
  more += k * textureLod(lamps, vec3(p.xy, p.z * 3.0 + 1.0), soft);
  tint += k * textureLod(lamps, vec3(p.xy, p.z * 3.0 + 2.0), soft);
  total += k;
}
/**
 * What a camera saw of a place, if it did. Right beside the edge of something nearer the picture has some of that in it, which
 * would be a line of its own as soon as the player looks past the edge: there it is read a little further off.
 */
void take(sampler2DArray colour, sampler2DArray lamps, sampler2DArrayShadow depth, vec4 where, float layer, float weight, float soft) {
  vec3 p = where.xyz / where.w;
  vec4 q = vec4(p.xy, layer, p.z - BIAS);
  float see = texture(depth, q);
  if (see <= 0.0) return;
  vec2 px = 1.0 / vec2(textureSize(depth, 0).xy), a = 1.2 * px;
  vec4 free = vec4(texture(depth, q + vec4(a, 0.0, 0.0)), texture(depth, q - vec4(a, 0.0, 0.0)), texture(depth, q + vec4(a.x, -a.y, 0.0, 0.0)), texture(depth, q + vec4(-a.x, a.y, 0.0, 0.0)));
  // the edge of what it saw has steps as large as the depth's pixels: it fades over three of them. And nothing through a crack
  see = smoothstep(0.35, 0.9, (2.0 * see + dot(free, vec4(1.0))) / 6.0) * smoothstep(1.3, 2.2, dot(free, vec4(1.0)));
  sure = max(sure, see);
  vec2 off = vec2(free.x - free.y + free.z - free.w, free.x - free.y - free.z + free.w);
  vec3 to = vec3(p.xy + clamp(off, -1.0, 1.0) * 1.7 * px, layer);
  add(crisp(colour, to, soft), lamps, to, soft, weight * see);
}
/** a place no camera saw is given what lies round it at its depth or behind: not what hid it, or that would be there twice */
void guess(sampler2DArray colour, sampler2DArray lamps, sampler2DArrayShadow depth, vec4 where, float layer) {
  vec3 p = where.xyz / where.w, to = vec3(p.xy, layer); vec2 px = 1.0 / vec2(textureSize(depth, 0).xy);
  float soft = 4.0; bool found = false;
  hidden = 1.0;
  for (int i = 0; i < 8 && !found; i++) {
    // a widening spiral
    float turn = float(i) * 2.4, r = 2.0 * exp2(float(i) * 0.6);
    vec2 way = vec2(cos(turn), sin(turn)) * px;
    // well clear of the edge
    if (texture(depth, vec4(p.xy + r * way, layer, p.z - BIAS)) < 0.99 || texture(depth, vec4(p.xy + (r + 2.0) * way, layer, p.z - BIAS)) < 0.99) continue;
    to.xy += (r + 1.0) * way; soft = min(4.0, 0.6 * float(i)); found = true;
    hidden = i < 3 ? 0.0 : float(i) / 8.0; // a crack is as bright as what is round it
  }
  add(textureLod(colour, to, soft), lamps, to, soft, (1.0 - 2.0 * sure) * max(3.0 * total, 0.1));
}
/** the pictures of all cameras that are looked through; those of weight 0 are asked where the others do not see */
void pictures(vec4 onSharp, vec4 onWide[${WIDE}]) {
  if (sharpWeight > 0.002) take(sharpColour, sharpLamps, sharpDepth, onSharp, 0.0, sharpWeight, finer.x);
  for (int i = 0; i < ${WIDE}; i++) if (wideWeight[i] > 0.002) take(wideColour, wideLamps, wideDepth, onWide[i], wideLayer[i], wideWeight[i], finer.y);
  if (sure < 0.5) {
    float rest = 0.3;
    if (sharpWeight <= 0.002) take(sharpColour, sharpLamps, sharpDepth, onSharp, 0.0, rest, finer.x);
    for (int i = 0; i < ${WIDE}; i++) if (wideWeight[i] <= 0.002 && wideLayer[i] >= 0.0) take(wideColour, wideLamps, wideDepth, onWide[i], wideLayer[i], rest, finer.y);
  }
  if (sure < 0.5) {
    if (sharpWeight > 0.4 || wideWeight.x <= 0.0) guess(sharpColour, sharpLamps, sharpDepth, onSharp, 0.0);
    else guess(wideColour, wideLamps, wideDepth, onWide[0], wideLayer.x);
  }
}
vec3 light(vec4 other, vec3 fromDisplay, float y) {
  vec4 a = lit(some / total), b = lit(more / total);
  vec3 own = b.x * (y < -236.0 ? lensLight : crystalLight) + b.y * mouthLight + b.z * boardLight + b.w * fromDisplay;
  for (int i = 0; i < 4; i++) own += a[i] * mix(iceLight[i], iceLight[i + 4], other[i]);
  // a place no camera looks into lies behind or under something: less light gets there
  return (lit(seen.rgb / total) + own * tint.rgb / total) * mix(1.0, 0.4, hidden * (1.0 - smoothstep(0.0, 0.5, sure)));
}`;

/** a part that moves */
const FRAGMENT = /* glsl */ `
centroid in vec3 at;
centroid in vec4 onSharp, onWide[${WIDE}], other;
centroid in vec3 fromDisplay;
uniform vec3 shine; // a lamp of its own inside a key
out vec4 o;
void main() {
  pictures(onSharp, onWide);
  vec3 c = light(other, fromDisplay, at.y);
  c += shine * (0.25 + c);
  o = given(c, at);
}`;

/**
 * What is kept of a place that stands still (photo-still.ts), written as in the pictures: what the hall lights, and how clear a
 * cover is there; the LED groups of the frame; crystal or lens, mouths, display, and how much of the board's print is seen; the
 * tint, and the board's own lamps.
 */
const KEEP = /* glsl */ `
layout(location = 0) out vec4 o0;
layout(location = 1) out vec4 o1;
layout(location = 2) out vec4 o2;
layout(location = 3) out vec4 o3;
`;
const LAID = /* glsl */ `
centroid in vec3 at;
centroid in vec4 onSharp, onWide[${WIDE}];
uniform float printed; // where the print of the board is seen, z; 1000: it has no picture of its own
#ifdef COVER
uniform mat4 sharpSheet, wideSheet[${WIDE}];
uniform vec4 sharpIn, wideIn[${WIDE}]; // where on their sheets the pictures with the covers lie
#endif
${KEEP}
void main() {
  pictures(onSharp, onWide);
  // a place no camera looks into lies behind or under something: less light gets there
  float shade = mix(1.0, 0.4, hidden * (1.0 - smoothstep(0.0, 0.5, sure))), clear_ = 0.0, print = smoothstep(0.5, 0.2, abs(at.z - printed));
  vec4 a = seen / total, b = some / total, c = more / total, d = tint / total;
#ifdef COVER
  /**
   * Where a cover is clear, what one sees is the print behind it. Laid over each other at the cover's own place, the pictures of
   * several cameras show that twice: they are asked once more for the place where the player's eye meets the print.
   */
  clear_ = d.a; print = 0.0;
  vec3 ray = at - cameraPosition, on = at + ray * (printed - at.z) / ray.z;
  bool sheet = on.x > 147.0 || on.x < -134.0 || on.y < -51.0; // round the display there is none
  if (printed < 0.0 && sheet && at.z > printed + 2.0 && clear_ > 0.5) {
    seen = some = more = tint = vec4(0.0); total = 0.0;
    vec3 p; vec4 q = sharpSheet * vec4(on, 1.0); p = q.xyz / q.w;
    if (sharpWeight > 0.002 && all(greaterThan(p.xy, sharpIn.xy)) && all(lessThan(p.xy, sharpIn.zw))) add(crisp(sharpColour, vec3(p.xy, 0.0), finer.x), sharpLamps, vec3(p.xy, 0.0), finer.x, sharpWeight);
    for (int i = 0; i < ${WIDE}; i++) if (wideWeight[i] > 0.002) {
      q = wideSheet[i] * vec4(on, 1.0); p = q.xyz / q.w;
      if (all(greaterThan(p.xy, wideIn[i].xy)) && all(lessThan(p.xy, wideIn[i].zw))) add(crisp(wideColour, vec3(p.xy, wideLayer[i]), finer.y), wideLamps, vec3(p.xy, wideLayer[i]), finer.y, wideWeight[i]);
    }
    if (total > 0.3) {
      print = smoothstep(0.55, 0.8, min(clear_, tint.a / total));
      a = mix(a, seen / total, print); b = mix(b, some / total, print); c = mix(c, more / total, print); d = mix(d, tint / total, print);
    }
  }
#endif
  o0 = vec4(written(lit(a.rgb) * shade), clear_);
  o1 = b;
  o2 = vec4(c.x, c.y, c.w, print);
  o3 = vec4(d.rgb * shade, c.z);
}`;

/** a strip that was taken from a little beside goes to the mean of those before it */
const BLEND = /* glsl */ `
precision highp float;
uniform sampler2D strip[4];
uniform float from;
${KEEP}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy - vec2(0.0, from));
  o0 = texelFetch(strip[0], p, 0); o1 = texelFetch(strip[1], p, 0); o2 = texelFetch(strip[2], p, 0); o3 = texelFetch(strip[3], p, 0);
}`;

/** all that stands still, with the lamps as they are now */
const SUM = /* glsl */ `
uniform highp sampler2D kept[4];
uniform highp sampler2D keptDepth;
uniform vec4 part; // screen to picture, and its size
uniform mat4 back, viewMatrix;
uniform vec3 iceAt[8], iceLight[8], crystalLight, lensLight, mouthLight, boardLight;
uniform vec4 screen, frame;
uniform mediump sampler2D display;
uniform sampler2D moving;
uniform sampler2D print; // of the board, by itself
uniform vec4 printed; // where it is seen (z), its pixels per mm, those of the sharp and the wide pictures
/** The print shines by the lamps behind it, and their pictures are coarse: half as fine as the others, their colour a quarter. What they leave out is put back */
vec3 fine(vec2 q, vec2 dx, vec2 dy) {
  float px = mix(printed.w, printed.z, sharpWeight), level = log2(printed.y / px * 2.0);
  vec3 whole = pow(textureGrad(print, q, dx, dy).rgb, vec3(2.2)), grey = pow(textureLod(print, q, level).rgb, vec3(2.2)), hue = pow(textureLod(print, q, level + 1.0).rgb, vec3(2.2));
  const vec3 L = vec3(0.25, 0.6, 0.15);
  float a = dot(whole, L), b = dot(grey, L), c = dot(hue, L);
  vec3 tone = clamp((whole + 0.02 * a + 0.002) / (a + 0.002) * (c + 0.002) / (hue + 0.02 * c + 0.002), 0.3, 3.0);
  return clamp((a + 0.004) / (b + 0.004), 0.12, 4.0) * tone;
}
out vec4 o;
void main() {
  vec2 px = gl_FragCoord.xy * part.xy, q = clamp(px, vec2(0.5), part.zw - 0.5) / vec2(textureSize(kept[0], 0));
  float z = texelFetch(keptDepth, ivec2(min(px, part.zw - 1.0)), 0).r;
  gl_FragDepth = z;
  vec4 place = back * vec4(gl_FragCoord.xy / frame.xy * 2.0 - 1.0, z * 2.0 - 1.0, 1.0);
  vec3 at = place.xyz / place.w, ray = at - cameraPosition;
  vec4 a = texture(kept[0], q), b = lit(texture(kept[1], q)), c = texture(kept[2], q), d = texture(kept[3], q);
  // where the eye meets the print. How finely it is read is worked out for every place: within the branch an iPhone gets it wrong at the edges
  vec2 on = cameraPosition.xy + ray.xy * (printed.x - cameraPosition.z) / ray.z;
  on = vec2(0.5 + on.x / 434.0, 0.5 - on.y / 462.0);
  vec2 dx = dFdx(on), dy = dFdy(on);
  vec3 ink = printed.y > 0.0 && c.a > 0.004 ? mix(vec3(1.0), fine(on, dx, dy), c.a) : vec3(1.0);
  vec3 l = lit(c.rgb), own = l.x * (at.y < -236.0 ? lensLight : crystalLight) + l.y * mouthLight + lit(d.aaa) * boardLight * ink;
  own += l.z * textureLod(display, clamp((at.xy - screen.xy) / screen.zw, 0.1, 0.9), 1.5).rgb;
  // two LED groups of the frame share a picture: which of them this place is lit by
  for (int i = 0; i < 4; i++) own += b[i] * mix(iceLight[i], iceLight[i + 4], smoothstep(-70.0, 70.0, distance(at, iceAt[i]) - distance(at, iceAt[i + 4])));
  vec3 light = lit(a.rgb) + own * d.rgb;
  // what moves behind a cover, bent by its slopes and dimmed by the resin
  vec3 n = cross(dFdx(at), dFdy(at));
  if (a.a > 0.004) {
    vec2 bend = (viewMatrix * vec4(n / max(length(n), 1e-9), 0.0)).xy;
    vec4 behind = texture(moving, (gl_FragCoord.xy - frame.z * 3.2 * bend) / frame.xy);
    // at its very edge there is too little of its colour to tell what it was
    if (behind.a > 0.1) light = mix(light, lit(behind.rgb / behind.a), smoothstep(0.1, 0.9, behind.a) * a.a * 0.97);
  }
  if (z >= 1.0) discard;
  o = given(light, at);
}`;

const HALL_VERTEX = /* glsl */ `
precision highp float;
in vec3 position;
uniform mat4 viewMatrix, projectionMatrix, hallSheet[${WIDE + 1}];
centroid out vec3 at;
centroid out vec4 on[${WIDE + 1}];
void main() {
  at = position;
  for (int i = 0; i <= ${WIDE}; i++) on[i] = hallSheet[i] * vec4(position, 1.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;
const HALL = /* glsl */ `
centroid in vec3 at;
centroid in vec4 on[${WIDE + 1}];
uniform sampler2DArray hallColour, hallWideColour;
uniform sampler2DArrayShadow hallDepth, hallWideDepth;
uniform vec4 hallWeight, hallLayer;
uniform vec2 hallPacked;
${KEEP}
vec3 sum = vec3(0.0); float total = 0.0, watched = 0.0;
/** as the machine's own pictures (above) */
void take(sampler2DArray colour, sampler2DArrayShadow depth, vec4 where, float layer, float weight, float soft) {
  vec3 p = where.xyz / where.w; vec4 q = vec4(p.xy, layer, p.z - 0.0055); // its shapes are rough: 22 mm
  float see = texture(depth, q);
  vec2 px = 1.0 / vec2(textureSize(depth, 0).xy), a = 1.5 * px;
  vec4 free = vec4(texture(depth, q + vec4(a, 0.0, 0.0)), texture(depth, q - vec4(a, 0.0, 0.0)), texture(depth, q + vec4(a.x, -a.y, 0.0, 0.0)), texture(depth, q + vec4(-a.x, a.y, 0.0, 0.0)));
  see *= smoothstep(1.1, 1.9, dot(free, vec4(1.0)));
  float k = weight * (see + 0.003);
  vec2 off = vec2(free.x - free.y + free.z - free.w, free.x - free.y - free.z + free.w);
  vec3 to = vec3(p.xy + clamp(off, -1.0, 1.0) * 2.1 * px, layer);
  sum += k * crisp(colour, to, see < 0.02 ? 4.0 : soft).rgb;
  total += k; watched += weight * see;
}
void main() {
  if (hallWeight.x > 0.002) take(hallColour, hallDepth, on[0], 0.0, hallWeight.x, hallPacked.x);
  for (int i = 1; i <= ${WIDE}; i++) if (hallWeight[i] > 0.002) take(hallWideColour, hallWideDepth, on[i], hallLayer[i], hallWeight[i], hallPacked.y);
  if (watched < 0.5) {
    if (hallWeight.x <= 0.002 && hallLayer.x >= 0.0) take(hallColour, hallDepth, on[0], 0.0, 0.3, hallPacked.x);
    for (int i = 1; i <= ${WIDE}; i++) if (hallWeight[i] <= 0.002 && hallLayer[i] >= 0.0) take(hallWideColour, hallWideDepth, on[i], hallLayer[i], 0.3, hallPacked.y);
  }
  o0 = vec4(written(lit(sum / total) * mix(0.4, 1.0, smoothstep(0.0, 0.15, watched))), 0.0);
  o1 = o2 = o3 = vec4(0.0);
}`;

/** polished steel and plating: what stands round it, taken once for each place; near the board, the board itself */
const CHROME_VERTEX = /* glsl */ `
precision highp float;
in vec3 position;
#ifdef TURNED
in vec4 normal;
#endif
#ifdef MANY
in mat4 instanceMatrix;
#endif
#ifdef TONED
in vec3 instanceColor;
#endif
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
centroid out vec3 at, n;
flat out float tone, turned;
void main() {
#ifdef MANY
  mat4 m = modelMatrix * instanceMatrix;
#else
  mat4 m = modelMatrix;
#endif
  vec4 world = m * vec4(position, 1.0);
  at = world.xyz;
#ifdef TURNED
  n = mat3(m) * normal.xyz;
#else
  n = mat3(m) * position;
#endif
  tone = 1.0; turned = 0.0;
#ifdef TONED
  tone = instanceColor.r;
  turned = float(gl_InstanceID % 97) * 0.618;
#endif
  gl_Position = projectionMatrix * viewMatrix * world;
}`;
const CHROME = /* glsl */ `
centroid in vec3 at, n;
flat in float tone, turned;
uniform sampler2D room;
#ifdef TONED
uniform sampler2D low; // the lower of the two trays
#endif
uniform vec4 metal; // colour, roughness
#ifdef BOARD
uniform mat4 sharpSheet;
uniform mediump sampler2D display;
uniform vec4 screen;
#endif
out vec4 o;
vec3 image(vec3 r, float rough) {
  vec2 size = vec2(textureSize(room, 0));
  float spread = max(length(dFdx(r)), length(dFdy(r))) * size.y / PI;
  float fine = max(log2(max(spread, 1e-4)), log2(1.0 + rough * rough * size.y * 0.5));
#ifdef TONED
  if (at.y < -341.0) return lit(textureLod(low, around(r), fine).rgb);
#endif
  return lit(textureLod(room, around(r), fine).rgb);
}
void main() {
  vec3 ray = normalize(at - cameraPosition), up = normalize(n), r = reflect(ray, up);
  vec3 c = image(r, metal.a);
#ifdef TONED
  // a ball in the trays shows the balls that touch it, and in them once more what stands round: six in its layer, three under it
  float way = atan(r.z, r.x) - turned, six = floor(way / 1.0472 + 0.5) * 1.0472 + turned, three = floor(way / 2.0944) * 2.0944 + 1.0472 + turned;
  vec3 d = vec3(cos(six), 0.0, sin(six)), low = vec3(0.577 * cos(three), -0.816, 0.577 * sin(three));
  if (dot(r, low) > dot(r, d)) d = low;
  float ahead = dot(r, d), off = length(r - d * ahead) / 0.5;
  if (ahead > 0.0 && off < 1.0 && d.z < 0.45) { // none before those one sees
    vec3 there = normalize((r - d * ahead) / max(off * 0.5, 1e-3) * off - d * sqrt(1.0 - off * off));
    c = mix(c, image(reflect(r, there), 0.3) * 1.6, smoothstep(1.0, 0.8, off));
  }
  // and from ball to ball the light comes to where no lamp shines
  c = (c * 1.5 + 0.3 * image(vec3(0.0, 1.0, 0.0), 1.0) * (0.6 + 0.4 * r.y)) * mix(0.35, 1.0, smoothstep(-0.95, -0.35, r.z)) * mix(1.0, 1.5, smoothstep(0.0, 0.6, r.z));
#endif
#ifdef BOARD
  // rays that go back meet the board close by: its own picture, not that of another place; and behind its hole the display
  if (r.z < 0.0) {
    float far = (at.z + 1.0) / max(-r.z, 0.02);
    vec4 q = sharpSheet * vec4(at + r * min(far, 160.0), 1.0);
    vec2 p = q.xy / q.w; float soft = clamp(log2(far * 0.12), 0.0, 4.0);
    add(textureLod(sharpColour, vec3(p, 0.0), soft), sharpLamps, vec3(p, 0.0), soft, 1.0); sure = 1.0;
    vec3 near = light(vec4(0.0), textureLod(display, vec2(0.5), 3.0).rgb, 0.0);
    vec2 on = (at.xy + r.xy * (at.z + 42.0) / max(-r.z, 0.02) - screen.xy) / screen.zw, in_ = smoothstep(vec2(0.0), vec2(0.06), on) * smoothstep(vec2(1.0), vec2(0.94), on);
    near = mix(near, 0.3 * textureLod(display, clamp(on, 0.05, 0.95), 0.0).rgb, in_.x * in_.y); // through the ice round it
    // the clear board itself is a mirror to what comes along it
    float along = 0.04 + 0.96 * pow(1.0 + r.z, 5.0);
    c = mix(c, mix(near, image(vec3(r.xy, -r.z), metal.a), 2.0 * along / (1.0 + along)), smoothstep(0.0, 0.05, -r.z));
  }
#endif
  // the light that gets between a ball and what it lies on
  c *= metal.rgb * mix(metal.rgb, vec3(1.0), pow(1.0 - abs(dot(ray, up)), 5.0)) * tone;
  o = given(c, at);
}`;

const SCREEN = /* glsl */ `
centroid in vec3 at;
centroid in vec2 on;
uniform sampler2D picture;
uniform float power;
uniform vec4 part;
out vec4 o;
void main() {
  vec3 c = texture(picture, part.xy + on * part.zw).rgb;
#ifndef LINEAR
  c = pow(max(c, 0.0), vec3(2.2));
#endif
  c = c * power + 0.004;
  o = given(c, at);
}`;
const FLAT_VERTEX = /* glsl */ `
precision highp float;
in vec3 position; in vec2 uv;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
centroid out vec3 at; out vec2 on;
void main() { vec4 w = modelMatrix * vec4(position, 1.0); at = w.xyz; on = uv; gl_Position = projectionMatrix * viewMatrix * w; }`;

/** the surroundings at one place with the lamps as they are now: the hall, five tiles of lamps, the tint, one under another */
const ROOM = /* glsl */ `
uniform sampler2D tiles;
uniform vec2 size;
uniform vec3 iceMean, crystalLight, boardLight;
uniform mediump sampler2D display;
out vec4 o;
vec3 tile(float i, vec2 at) { float h = float(textureSize(tiles, 0).y) / 6.0; return texture(tiles, vec2(at.x, (i * h + clamp(at.y * h, 0.5, h - 0.5)) / (6.0 * h))).rgb; }
void main() {
  vec2 at = gl_FragCoord.xy / size;
  vec3 own = lit(tile(1.0, at)).x * iceMean + lit(tile(2.0, at)).x * crystalLight + lit(tile(3.0, at)).x * boardLight + lit(tile(4.0, at)).x * textureLod(display, vec2(0.5), 4.0).rgb;
  o = vec4(written(lit(tile(0.0, at)) + own * tile(5.0, at)), 1.0);
}`;
const WHOLE = `void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0, 0.0, 1.0); }`;
const MEAN = /* glsl */ `
precision highp float;
uniform sampler2D picture;
uniform vec2 size;
uniform float power;
out vec4 o;
void main() {
  vec3 c = vec3(0.0);
  for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) c += texture(picture, (floor(gl_FragCoord.xy) + (vec2(x, y) + 0.5) / 4.0) / size).rgb; // sRGB arrives in linear light
  o = vec4(c / 16.0 * power, 1.0);
}`;

export type Uniforms = Record<string, T.IUniform>;
export type Paints = ReturnType<typeof paints>;

/** the materials; `shared` holds what is the same for all of them, by reference */
export function paints(shared: Uniforms, book: { dark: number; most: number; side: number; print?: number }, glass: number) {
  const common = COMMON(book.dark, book.most, book.side).replaceAll('GLASS', glass.toFixed(2));
  const make = (vertexShader: string, fragmentShader: string, own: Uniforms, more: Partial<T.ShaderMaterialParameters> = {}) => {
    // both sides: some meshes of the parts are wound the other way round, and what a camera saw has to be there
    const m = new T.RawShaderMaterial({ glslVersion: T.GLSL3, vertexShader, fragmentShader, side: T.DoubleSide, ...more });
    // by reference: ShaderMaterial would copy them
    m.uniforms = { ...shared, ...own };
    return m;
  };
  const sheets = (): Uniforms => ({ sharpIn: { value: new T.Vector4(0, 0, 1, 1) }, wideIn: { value: Array.from({ length: WIDE }, () => new T.Vector4(0, 0, 1, 1)) }, rest: { value: new T.Matrix4() }, sharpSheet: { value: new T.Matrix4() }, wideSheet: { value: Array.from({ length: WIDE }, () => new T.Matrix4()) } });
  return {
    part: () => make(VERTEX, common + PICTURES + FRAGMENT, { ...sheets(), shine: { value: new T.Color(0, 0, 0) } }),
    /** what stands still, for the pictures that are kept of it; `cover`: something may move behind it */
    laid: (cover: boolean) => make(VERTEX, common + PICTURES + LAID, { ...sheets(), printed: { value: book.print ?? 1000 } }, cover ? { defines: { COVER: 1 } } : {}),
    blend: (own: Uniforms) => make(WHOLE, BLEND, own, { depthTest: false, depthWrite: false, blending: T.CustomBlending, blendSrc: T.ConstantAlphaFactor, blendDst: T.OneMinusConstantAlphaFactor }),
    sum: (own: Uniforms) => make(WHOLE, common + SUM, own, { depthFunc: T.AlwaysDepth }),
    hall: (own: Uniforms) => make(HALL_VERTEX, common + HALL, own),
    chrome: (own: Uniforms, defines: Record<string, number>) => make(CHROME_VERTEX, common + (defines.BOARD ? PICTURES : '') + CHROME, own, { defines }),
    /** `picture`: written as sRGB; a texture three takes for sRGB arrives in linear light */
    screen: (own: Uniforms) => make(FLAT_VERTEX, common + SCREEN, { part: { value: new T.Vector4(0, 0, 1, 1) }, ...own }, (own.picture.value as T.Texture).colorSpace === T.SRGBColorSpace ? { defines: { LINEAR: 1 } } : {}),
    room: (own: Uniforms) => make(WHOLE, common + ROOM, own, { depthTest: false, depthWrite: false }),
    mean: (own: Uniforms) => make(WHOLE, MEAN, own, { depthTest: false, depthWrite: false }),
    depth: () => make('precision highp float; in vec3 position; uniform mat4 modelMatrix, viewMatrix, projectionMatrix; void main() { gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }', 'precision mediump float; out vec4 o; void main() { o = vec4(0.0); }', {}, { colorWrite: false }),
  };
}
