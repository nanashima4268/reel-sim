import * as T from 'three';

/**
 * A medal as struck: 25 mm of ferritic stainless steel, 1.6 mm at its rim (docs/research/medals.md).
 * Millimetres, lying flat, y through its middle. What the shape weighs and how it rings follow from here too.
 */
export const MEDAL = {
  radius: 12.5,
  /** half the thickness, at the rim and in the field */
  rim: 0.8,
  field: 0.61,
  /** the flat of the rim, and where the field begins */
  flat: [12.12, 10.9],
  basin: 10.62,
  /** of the relief: lower than the rim, which is what medals lie on */
  relief: 0.15,
} as const;

/** g, about what catalogues give for medals of this size; and what the shape comes to at 7.7 g/cm³ is 5.3 */
export const MASS = 5.2;
/** the field is thinner than the rim, so a medal is a little harder to turn than a plain disc */
export const SPREAD = 1.037;
/**
 * Hz: a medal bends in two nodal lines, and in one circle. Middle values of recorded hoppers and payouts
 * (docs/research/medals.md); a plain steel disc of this size and mean thickness comes to 11,300 and 19,500.
 */
export const RING = [10500, 17600] as const;

/** px of one face's square in the maps, and of its radius */
const SIZE = 512;
const R = 246;
/** mm to a pixel */
const PIXEL = MEDAL.radius / R;
/** px of the corner outside the disc that holds the plain edge */
const EDGE = 60;

export function blank(segments = 72) {
  const { radius, rim, field, flat, basin } = MEDAL;
  const corner = radius - flat[0];
  const face = [[0, field], [basin, field], [basin + 0.1, field + 0.05], [flat[1] - 0.08, rim - 0.04], [flat[1], rim], [flat[0], rim]];
  // the corner is rolled over, not cut
  for (let i = 1; i <= 5; i++) {
    const a = (i / 5) * (Math.PI / 2);
    face.push([flat[0] + corner * Math.sin(a), rim - corner * (1 - Math.cos(a))]);
  }
  face.push([radius, rim - corner]);
  const profile = [...face.map(([r, y]) => new T.Vector2(r, -y)), ...face.reverse().map(([r, y]) => new T.Vector2(r, y))];
  const g = new T.LatheGeometry(profile, segments);
  const p = g.getAttribute('position');
  const uv = g.getAttribute('uv');
  const ring = profile.length;
  for (let i = 0; i < p.count; i++) {
    const at = i % ring;
    const y = p.getY(i);
    // the two innermost rings carry the plain edge; the doubled points keep the faces off it
    if (at === face.length - 1 || at === face.length) uv.setXY(i, (4 + uv.getX(i) * (EDGE - 12)) / (2 * SIZE), 1 - (EDGE / 2 - (y / rim) * (EDGE / 2 - 8)) / SIZE);
    else uv.setXY(i, (y > 0 ? 0.25 : 0.75) + ((p.getX(i) / radius) * R) / (2 * SIZE), 0.5 - (Math.sign(y) * (p.getZ(i) / radius) * R) / SIZE);
  }
  return g;
}

const canvas = () => {
  const c = document.createElement('canvas');
  c.width = c.height = SIZE;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.translate(SIZE / 2, SIZE / 2);
  g.fillStyle = g.strokeStyle = '#fff';
  return g;
};
const ringText = (g: CanvasRenderingContext2D, word: string, sign: number, r: number, size: number, step: number) => {
  g.font = `700 ${size}px Gauge,sans-serif`;
  g.textAlign = 'center';
  [...word].forEach((ch, i) => {
    g.save();
    g.rotate(sign * (i - (word.length - 1) / 2) * step);
    g.fillText(ch, 0, -sign * r + size * 0.35);
    g.restore();
  });
};
const circle = (g: CanvasRenderingContext2D, r: number, w: number) => {
  g.lineWidth = w;
  g.beginPath();
  g.arc(0, 0, r, 0, 7);
  g.stroke();
};
/** what stands up on each side, white on nothing */
const DIES: ((g: CanvasRenderingContext2D) => void)[] = [
  (g) => {
    for (const s of [1, -1]) {
      g.save();
      g.scale(s, 1);
      for (let i = 0; i < 3; i++) {
        g.beginPath();
        g.moveTo(8, 4 + i * 22);
        g.quadraticCurveTo(38, -52 + i * 34, 128 - i * 21, -70 + i * 39);
        g.quadraticCurveTo(108 - i * 22, -29 + i * 33, 47 - i * 7, 2 + i * 23);
        g.lineTo(11, 38 + i * 17);
        g.fill();
      }
      g.restore();
    }
    g.fill(new Path2D('M0 -118 Q6 -60 46 -48 Q9 -42 0 -6 Q-9 -42 -46 -48 Q-6 -60 0 -118'));
    circle(g, 143, 4);
    ringText(g, 'REEL SIM', 1, 176, 40, 0.205);
    ringText(g, 'ARCADE', -1, 176, 40, 0.205);
    for (let i = 0; i < 72; i++) {
      g.rotate(Math.PI / 36);
      if (Math.abs(Math.sin((i * Math.PI) / 36)) > 0.8) g.fillRect(-3, -198, 6, 40);
    }
  },
  (g) => {
    // a drum of three windows, and beads round it
    for (const x of [-1, 0, 1]) {
      g.lineWidth = 7;
      g.beginPath();
      g.roundRect(x * 66 - 29, -58, 58, 116, 9);
      g.stroke();
      g.fill(new Path2D(`M${x * 66} -34 q4 30 20 34 q-16 4 -20 34 q-4 -30 -20 -34 q16 -4 20 -34`));
    }
    for (const s of [-1, 1]) {
      g.fillRect(-98, s * 78 - 3.5, 196, 7);
      g.fillRect(-66, s * 94 - 3, 132, 6);
    }
    circle(g, 143, 4);
    for (let i = 0; i < 40; i++) {
      g.rotate(Math.PI / 20);
      g.beginPath();
      g.arc(0, -178, i % 5 ? 6 : 11, 0, 7);
      g.fill();
    }
  },
];

/** box blur, three times over: about a Gaussian of `r` px. Not the canvas filter, which Safari does not have */
function soften(from: Float32Array, r: number) {
  let a = from;
  const k = 1 / (2 * r + 1);
  const sums = new Float32Array(SIZE);
  for (let pass = 0; pass < 3; pass++) {
    let b = new Float32Array(a.length);
    for (let row = 0; row < a.length; row += SIZE) {
      let sum = 0;
      for (let x = -r; x < SIZE; x++) {
        if (x + r < SIZE) sum += a[row + x + r];
        if (x > r) sum -= a[row + x - r - 1];
        if (x >= 0) b[row + x] = sum * k;
      }
    }
    a = b;
    // down all columns together, in the order they lie in memory
    b = new Float32Array(a.length);
    sums.fill(0);
    for (let y = -r; y < SIZE; y++) {
      const add = (y + r) * SIZE, off = (y - r - 1) * SIZE, to = y * SIZE;
      if (y + r < SIZE) for (let x = 0; x < SIZE; x++) sums[x] += a[add + x];
      if (y > r) for (let x = 0; x < SIZE; x++) sums[x] -= a[off + x];
      if (y >= 0) for (let x = 0; x < SIZE; x++) b[to + x] = sums[x] * k;
    }
    a = b;
  }
  return a;
}

/**
 * The maps of both faces side by side, from one height in millimetres: slopes at their true size, how rough each
 * place is, and how much of the room it sees. The rim and the high places are burnished by other medals, the
 * field keeps the satin of the die, and dirt stays at the foot of the relief.
 */
function strike() {
  const data = { normal: new Uint8ClampedArray(2 * SIZE * SIZE * 4), surface: new Uint8ClampedArray(2 * SIZE * SIZE * 4) };
  let seed = 147;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const read = (g: CanvasRenderingContext2D) => {
    const { data: d } = g.getImageData(0, 0, SIZE, SIZE);
    const out = new Float32Array(SIZE * SIZE);
    for (let i = 0; i < out.length; i++) out[i] = d[4 * i + 3] / 255;
    return out;
  };
  // plain loops from here on: this runs while the game loads, on phones too
  DIES.forEach((die, side) => {
    const drawn = canvas();
    die(drawn);
    const mask = read(drawn);
    const near = soften(mask, 1);
    const wide = soften(mask, 5);
    const foot = soften(mask, 3);
    // use: hairlines in every direction, and knocks on the rim
    const worn = canvas();
    for (let i = 0; i < 1500; i++) {
      const [x, y, a, len] = [(random() - 0.5) * SIZE, (random() - 0.5) * SIZE, random() * Math.PI * 2, 5 + random() ** 3 * 120];
      worn.globalAlpha = 0.25 + 0.75 * random() ** 3;
      worn.lineWidth = 0.7 + 0.6 * random();
      worn.beginPath();
      worn.moveTo(x, y);
      worn.quadraticCurveTo(x + (Math.cos(a) * len) / 2 + random() * 4, y + (Math.sin(a) * len) / 2, x + Math.cos(a) * len, y + Math.sin(a) * len);
      worn.stroke();
    }
    const lines = read(worn);
    const knocks = canvas();
    for (let i = 0; i < 46; i++) {
      const [a, r] = [random() * 7, i < 30 ? 216 + random() * 26 : random() * 200];
      knocks.globalAlpha = 0.3 + 0.7 * random();
      knocks.beginPath();
      knocks.ellipse(r * Math.cos(a), r * Math.sin(a), 1 + random() * 2.4, 1 + random(), random() * 3, 0, 7);
      knocks.fill();
    }
    const dents = soften(read(knocks), 1);
    const speckle = new Float32Array(SIZE * SIZE);
    for (let i = 0; i < speckle.length; i++) speckle[i] = random() - 0.5;
    const wave = soften(speckle, 26);
    const height = new Float32Array(SIZE * SIZE);
    for (let i = 0; i < height.length; i++) {
      // domed, and worn flat at the top
      const stands = Math.min(0.92, 0.7 * near[i] + 0.38 * wide[i]);
      height[i] = MEDAL.relief * stands - 0.0016 * lines[i] - 0.018 * dents[i] + 0.35 * wave[i];
    }
    for (let y = 0; y < SIZE; y++)
      for (let x = 0; x < SIZE; x++) {
        const i = y * SIZE + x;
        const o = 4 * (y * 2 * SIZE + side * SIZE + x);
        const r = Math.sqrt((x - SIZE / 2) ** 2 + (y - SIZE / 2) ** 2) * PIXEL;
        const edge = x < EDGE && y < EDGE;
        const rim = r > MEDAL.basin;
        const grain = random() - 0.5;
        const field = !rim && near[i] < 0.5;
        let dx = (height[x ? i - 1 : i] - height[x < SIZE - 1 ? i + 1 : i]) / (2 * PIXEL) + grain * (field ? 0.05 : 0.018);
        let dy = (height[y < SIZE - 1 ? i + SIZE : i] - height[y ? i - SIZE : i]) / (2 * PIXEL) + (random() - 0.5) * (field ? 0.05 : 0.018);
        if (edge) {
          dx = (random() - 0.5) * 0.05;
          dy = 0.05 * Math.sin(y * 1.9) + (random() - 0.5) * 0.05;
        }
        const k = 127 / Math.sqrt(dx * dx + dy * dy + 1);
        data.normal[o] = 128 + dx * k;
        data.normal[o + 1] = 128 + dy * k;
        data.normal[o + 2] = 128 + k;
        data.normal[o + 3] = 255;
        const slope = Math.abs(near[i] - 0.5) < 0.39 ? 1 : 0;
        const rough = edge ? 0.3 + 0.05 * Math.sin(y * 0.8) : rim ? 0.2 : field ? 0.33 : 0.21 + 0.1 * slope;
        // dirt and shade at the foot of what stands up, and along the wall of the rim
        const crevice = field ? Math.min(1, 1.7 * foot[i] + Math.max(0, 1 - (MEDAL.basin - r) / 0.45)) : 0;
        data.surface[o] = 255 * (1 - 0.62 * crevice);
        data.surface[o + 1] = 255 * (rough + 0.05 * lines[i] + 0.16 * crevice + 0.5 * wave[i] + 0.03 * grain);
        data.surface[o + 3] = 255;
      }
  });
  const texture = (pixels: Uint8ClampedArray) => {
    const t = new T.DataTexture(pixels, 2 * SIZE, SIZE);
    t.flipY = true;
    t.magFilter = T.LinearFilter;
    t.minFilter = T.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
  };
  return { normal: texture(data.normal), surface: texture(data.surface) };
}

/** how fast the share of light scattered wide grows with roughness: the satin field has much of it, the burnished rim little (fitted to trays in halls, docs/research/graphics-fidelity.md) */
const HAZE = { value: 1.1 };

/** what stands round the tray, for the medals to mirror */
export interface Surroundings {
  /** the cabinet from the front, as it came out on the canvas (neighbours.ts), and from millimetres to its clip space */
  photo: { value: T.Texture | null };
  view: { value: T.Matrix4 };
  /** underside of the cabinet, underside of the deck, how far that stands out, and half the cabinet's width */
  front: { value: T.Vector4 };
}
export const surroundings = (): Surroundings => ({ photo: { value: null }, view: { value: new T.Matrix4() }, front: { value: new T.Vector4(0, 250, 95, 236) } });

/**
 * The steel. A medal is a mirror, if a dull one: lying in the tray it shows the player the grille, the speaker
 * board and the lit panel behind it, and only one that leans the right way shows the hall's lamps. The room's
 * picture knows nothing of the cabinet, so where the mirrored ray meets it, a picture of it is shown instead.
 * The attribute `look` holds each medal's own tone and how much of its sky other medals leave open.
 */
export function struckSteel(around: Surroundings) {
  const maps = strike();
  const steel = new T.MeshStandardMaterial({
    color: '#d2d3d4',
    metalness: 1,
    roughness: 1,
    roughnessMap: maps.surface,
    aoMap: maps.surface,
    normalMap: maps.normal,
  });
  steel.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { trayPhoto: around.photo, trayView: around.view, trayFront: around.front, trayHaze: HAZE });
    shader.vertexShader = 'attribute vec2 look;\nvarying vec2 vLook;\nvarying vec3 vPlace;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vLook = look;
      vec4 place = vec4(position, 1.0);
      #ifdef USE_INSTANCING
        place = instanceMatrix * place;
      #endif
      vPlace = (modelMatrix * place).xyz;`);
    shader.fragmentShader = `
      varying vec2 vLook;
      varying vec3 vPlace;
      uniform sampler2D trayPhoto;
      uniform mat4 trayView;
      uniform vec4 trayFront;
      // three's ACESFilmicToneMapping (exposure 1) and sRGB, backwards, as in hall.ts
      vec3 traySeen(vec3 c) {
        c = mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
        c = mat3(0.64303825, 0.05926869, 0.00596190, 0.31118675, 0.93143649, 0.06392902, 0.04577546, 0.00929492, 0.93011838) * min(c, vec3(0.97));
        vec3 qa = 1.0 - 0.983729 * c;
        vec3 qb = 0.0245786 - 0.4329510 * c;
        vec3 qc = -0.000090537 - 0.238081 * c;
        vec3 v = (-qb + sqrt(max(qb * qb - 4.0 * qa * qc, 0.0))) / (2.0 * qa);
        return max(mat3(1.76474097, -0.14702785, -0.03633683, -0.67577768, 1.16025151, -0.16243644, -0.08896329, -0.01322366, 1.19877327) * v, 0.0) * 0.6;
      }
      uniform float trayHaze;
      /** how much of the room a wide lobe still sees past the cabinet */
      float trayOpen(vec3 up) {
        return mix(1.0, 0.62 + 0.38 * smoothstep(-0.5, 0.6, up.z), 1.0 - smoothstep(trayFront.w - 10.0, trayFront.w + 60.0, abs(vPlace.x)));
      }
      vec3 trayMirror(vec3 room, vec3 ray, float rough) {
        vec3 dark = vec3(0.016, 0.016, 0.018);
        float under = trayFront.x, deck = trayFront.y;
        vec3 c = room;
        if (ray.z < 0.0) {
          // the front: grille, speaker board and panel lie near one plane
          float far = (27.0 - vPlace.z) / ray.z;
          vec3 hit = vPlace + ray * max(far, 0.0);
          float soft = 1.5 + rough * max(far, 0.0);
          vec4 at = trayView * vec4(hit, 1.0);
          vec3 seen = traySeen(textureLod(trayPhoto, at.xy * 0.5 + 0.5, log2(1.0 + 1.7 * soft)).rgb);
          seen = mix(seen, dark, smoothstep(deck - soft, deck + soft, hit.y));
          c = mix(c, seen, 1.0 - smoothstep(trayFront.w - soft, trayFront.w + soft, abs(hit.x)));
        } else {
          // the deck overhead, and the rim of the tray before it
          float up = max(ray.y, 0.02);
          float z = vPlace.z + ray.z / up * (deck - vPlace.y);
          float soft = 4.0 + rough * (deck - vPlace.y) / up;
          float inside = 1.0 - smoothstep(trayFront.w - soft, trayFront.w + soft, abs(vPlace.x + ray.x / up * (deck - vPlace.y)));
          c = mix(c, dark, inside * (1.0 - smoothstep(trayFront.z - soft, trayFront.z + soft, z)));
          float gap = max(109.0 - vPlace.z, 1.0);
          float y = vPlace.y + ray.y / max(ray.z, 0.02) * gap;
          float side = abs(vPlace.x + ray.x / max(ray.z, 0.02) * gap);
          c = mix(c, dark, (1.0 - smoothstep(180.0, 200.0 + rough * gap, side)) * (1.0 - smoothstep(-2.0, 2.0 + rough * gap, y - under - 37.0)));
        }
        // below the horizon there are only other medals and the black tray
        return mix(c, 0.22 * room + dark, 1.0 - smoothstep(-0.12 - 0.3 * rough, 0.1, ray.y));
      }
    ` + shader.fragmentShader
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        diffuseColor.rgb *= vLook.x;
        // small on the screen, the hairlines and the relief are only so much more roughness
        roughnessFactor += 0.11 * smoothstep(0.004, 0.03, length(fwidth(vRoughnessMapUv)));`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        {
          vec3 ray = reflect(-geometryViewDir, geometryNormal);
          ray = normalize(mix(ray, geometryNormal, pow4(material.roughness)));
          ray = transformDirectionByInverseViewMatrix(ray, viewMatrix);
          // a mirror under countless hairlines: part of the light is scattered wide, as a haze over the image
          vec3 haze = getIBLRadiance(geometryViewDir, geometryNormal, 0.62) * trayOpen(transformDirectionByInverseViewMatrix(geometryNormal, viewMatrix));
          haze = mix(haze, vec3(dot(haze, vec3(0.2126, 0.7152, 0.0722))), 0.8); // lamps of every colour mix in it
          radiance = mix(trayMirror(radiance, ray, material.roughness), haze, clamp((material.roughness - 0.1) * trayHaze, 0.08, 0.7)) * vLook.y;
        }`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.directSpecular *= vLook.y;`);
  };
  steel.customProgramCacheKey = () => 'medal';
  return steel;
}
