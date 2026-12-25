import * as T from 'three';
import { DETAIL } from './graphics.ts';
import type { HallLook } from './hall.ts';
import { extend, flakePaint, glossBlack, PANE } from './materials.ts';

/**
 * What this machine's hall (hall.ts) looks like from the machine, in metres: its own face at z = 0 facing +z,
 * its centre about 1.2 m above the floor. Across the aisle stands another island of the same machine, under
 * the hall's own lights. All unlit colours: nothing here follows machine events.
 */
export function hallScene(look: HallLook, gain = 1): T.Scene {
  const room = new T.Scene();
  const unit = new T.BoxGeometry();
  const quad = (x: number, y: number, z: number, w: number, h: number, d: number, color: T.ColorRepresentation, k = 1) => {
    const m = new T.Mesh(unit, new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(k * gain) }));
    m.position.set(x, y, z);
    m.scale.set(w, h, d);
    room.add(m);
    return m;
  };
  const { front, base } = look.mirror;
  const wall = new T.Color(look.wall).multiplyScalar(base * gain);
  const shell = new T.Mesh(unit, new T.MeshBasicMaterial({ color: wall, side: T.BackSide }));
  shell.scale.set(16, 2.9, 10);
  shell.position.set(0, 0.25, 1.4);
  room.add(shell);
  const floor = new T.Color(look.floor.a).lerp(new T.Color(look.floor.b), 0.5);
  quad(0, -1.19, 1.4, 16, 0.01, 10, floor, base);
  // lit from the lamps, the middle of the aisle is brighter than the edges
  quad(0, -1.18, 1.05, 16, 0.01, 0.9, floor, base * 1.7);
  quad(0, 1.69, 1.4, 16, 0.01, 10, look.ceiling, base);
  // the ceiling's lights
  for (const z of [0.9, 2.9]) {
    if (look.fitting === 'line') {
      quad(0, 1.675, z, 14, 0.02, 0.15, look.light, 3.2);
      quad(0, 1.67, z, 14, 0.02, 0.05, look.light, 9);
    } else
      for (let x = -6; x <= 6; x += 0.75) {
        quad(x, 1.675, z, 0.3, 0.02, 0.3, look.light, 2.4);
        quad(x, 1.67, z, 0.15, 0.02, 0.15, look.light, 16);
      }
  }
  // the island across: boards, the strip of light along its top, and a row of this same machine
  const across = 2.2;
  quad(0, 0.72, across + 0.15, 14, 0.36, 0.1, look.fascia, base * 1.5);
  quad(0, 0.89, across + 0.08, 14, 0.02, 0.02, look.cove.color, look.cove.power * 2.4);
  quad(0, 0.0, across + 0.1, 14, 1.1, 0.1, look.filler, base);
  quad(0, -0.85, across + 0.1, 14, 0.6, 0.1, look.plinth, base);
  quad(0, -0.525, across - 0.04, 14, 0.03, 0.2, look.trim, base * 1.8);
  for (let i = -6; i <= 6; i++) {
    const x = i * 0.62;
    quad(x, -0.09, across, 0.47, 0.81, 0.2, front.frame, base * 1.6);
    quad(x, 0.21, across - 0.11, 0.3, 0.09, 0.01, front.sign, 2);
    quad(x, 0.1, across - 0.11, 0.38, 0.13, 0.01, front.screen, 2);
    quad(x, -0.03, across - 0.115, 0.27, 0.1, 0.01, '#f2f0ea', 1.8);
    quad(x, -0.16, across - 0.13, 0.45, 0.07, 0.06, '#141418', base);
    quad(x, -0.29, across - 0.11, 0.4, 0.15, 0.01, front.lower, 2);
    for (const s of [-1, 1]) quad(x + s * 0.215, 0.06, across - 0.112, 0.025, 0.24, 0.01, front.side, 1.6);
    quad(x, 0.44, across - 0.05, 0.46, 0.2, 0.05, '#08080a', base); // counter
    quad(x - 0.08, 0.46, across - 0.08, 0.05, 0.06, 0.01, '#ff5030', 1.5);
    quad(x + 0.13, 0.46, across - 0.08, 0.14, 0.08, 0.01, '#3a5a9a', 1.2);
    quad(x + 0.31, 0.2, across - 0.02, 0.05, 0.012, 0.03, look.lamp, 2.4); // lending unit
    quad(x + 0.31, 0.02, across - 0.02, 0.045, 0.1, 0.02, '#5a86c8', 1.2);
  }
  // the machines and units close at both sides, seen edge on
  for (const s of [-1, 1]) {
    quad(s * 0.29, -0.05, 0.0, 0.08, 0.7, 0.02, '#101014', base);
    quad(s * 0.62, -0.09, 0.03, 0.47, 0.81, 0.05, front.frame, base);
  }
  // the player and the stool: a dark mass just in front of the machine
  quad(0, -0.05, 0.75, 0.42, 0.95, 0.25, '#5a524c', 0.8);
  return room;
}

/**
 * Bake the hall once (decision 0023). Static, independent of machine events. Mirrors show its image
 * with the measured range of more than 100:1, so the room stays dark between its lights; painted faces
 * get their light from the ceiling fill in cabinet.ts instead. `mirror.gain` holds the room's mean brightness
 * at one value for every machine, which the materials rely on (test/hall.test.ts).
 */
export function hall(renderer: T.WebGLRenderer, look: HallLook) {
  const baker = new T.PMREMGenerator(renderer);
  const room = hallScene(look, 3 * look.mirror.gain);
  const target = baker.fromScene(room, 0.004, 0.05, 30, { size: 512 });
  room.traverse((o) => {
    if (o instanceof T.Mesh) (o.material as T.Material).dispose();
  });
  baker.dispose();
  return target.texture;
}

// Single front interface. Preserve display contrast without a transmission pass.
export function glazing(ior: number) {
  const mat = new T.MeshPhysicalMaterial({
    ior,
    color: 0x121821,
    transparent: true,
    depthWrite: false,
    roughness: PANE,
    opacity: 0.055,
  });
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      float grazing = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 5.0);
      diffuseColor.a += 0.48 * grazing;
      // Keep the interface reflection independent of the transmitted background.
      outgoingLight = reflectedLight.indirectSpecular + reflectedLight.directSpecular;
      outgoingLight /= max(0.18, diffuseColor.a);
      #include <opaque_fragment>
    `,
    );
  };
  return mat;
}

// The print shop draws a 1 mm foil rule 2 mm inside the cut edge.
export function laminate(tex: T.CanvasTexture, foil: boolean) {
  const mat = new T.MeshPhysicalMaterial({
    map: tex,
    color: 0xbababa,
    emissiveMap: tex,
    emissive: 0xffffff,
    emissiveIntensity: 0.5,
  });
  if (foil && DETAIL)
    mat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `
      #include <emissivemap_fragment>
      vec2 edge = min(vMapUv,1.0-vMapUv) * vec2(textureSize(map,0)) * 0.25;
      float d = min(edge.x,edge.y);
      float aa = clamp(fwidth(d)*0.5,0.05,1.0);
      float rule = 1.0 - smoothstep(0.5-aa,0.5+aa,abs(d-2.0));
      metalnessFactor = 0.82 * rule;
      roughnessFactor = mix(roughnessFactor,0.16,rule);
      totalEmissiveRadiance *= 1.0 - 0.85 * rule;
    `,
      );
    };
  return mat;
}

// Local to the stop bank. No light from this shader reaches the reel glass.
export function stopBank(power: T.Vector3, pitch: number, tint?: T.Color[]) {
  const mat = glossBlack('#07080c');
  if (!DETAIL) return mat;
  const before = extend(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    shader.uniforms.stopPower = { value: power };
    if (tint) shader.uniforms.stopTint = { value: tint };
    shader.vertexShader =
      'varying vec2 vFace;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vFace = position.xy;');
    shader.fragmentShader =
      `varying vec2 vFace; uniform vec3 stopPower;${tint ? ' uniform vec3 stopTint[3];' : ''}\n` +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      vec3 d = vec3(length(vFace+vec2(${pitch.toFixed(1)},0.)),length(vFace),length(vFace-vec2(${pitch.toFixed(1)},0.)));
      vec3 falloff = exp(-max(d-18.0,vec3(0.0))*0.39);
      outgoingLight *= 1.0-0.68*max(falloff.x,max(falloff.y,falloff.z));
      ${tint ? 'vec3 lit = stopPower*falloff; outgoingLight += stopTint[0]*lit.x+stopTint[1]*lit.y+stopTint[2]*lit.z;' : 'outgoingLight += vec3(0.038,0.001,0.002)*dot(stopPower,falloff);'}
      #include <opaque_fragment>
    `,
      );
  };
  return mat;
}

// Intersect the reflected eye ray with the actual display plane. Reuse the
// display mip chains for a soft image in the lacquer without a second camera.
// `feet` are the parts standing on the shelf [x, y, half width, half height, corner radius]: they darken the lacquer
// at their root. `print` is the lit panel behind the displays [texture, x, y, width, height].
export function palmRest(
  base: T.MeshPhysicalMaterial,
  feet: [number, number, number, number, number][],
  displays: T.Mesh<T.PlaneGeometry, T.MeshBasicMaterial>[],
  print?: { map: T.Texture; rect: T.Vector4 },
) {
  const mat = base.clone();
  if (!DETAIL) return mat;
  const before = base.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    shader.vertexShader = 'varying vec2 vShelf; varying vec3 vPalm;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n vShelf = position.xy; vPalm = (modelMatrix * vec4(position,1.)).xyz;',
    );
    const samples = displays.map(({material, position, geometry}, i) => {
      const { width, height } = geometry.parameters;
      shader.uniforms['digits' + i] = { value: material.map };
      shader.uniforms['rect' + i] = { value: new T.Vector4(position.x, position.y, width, height) };
      return `digitImage(digits${i}, rect${i}, hit)`;
    });
    if (print) {
      // the panel's texture repeats in mm (cabinet.ts): undo that, its rect is given here
      shader.uniforms.print = { value: print.map };
      shader.uniforms.printRect = { value: print.rect };
      samples.push('printImage(hit)');
    }
    shader.uniforms.displayZ = { value: displays[0]?.position.z ?? 0 };
    shader.fragmentShader = `
      varying vec2 vShelf;
      varying vec3 vPalm;
      float clearance(vec2 p, vec2 halfSize, float radius) {
        return length(max(abs(p)-halfSize,0.0)) - radius;
      }
      uniform float displayZ;
      ${displays.map((_, i) => `uniform sampler2D digits${i}; uniform vec4 rect${i};`).join('\n')}
      ${print ? `uniform sampler2D print; uniform vec4 printRect;
      vec3 printImage(vec2 hit) {
        vec2 uv = (hit - printRect.xy) / printRect.zw;
        float edge = max(abs(uv.x), abs(uv.y));
        return 0.6 * textureLod(print, uv + 0.5, 1.2).rgb * (1.0-smoothstep(0.49,0.5,edge));
      }` : ''}
      vec3 digitImage(sampler2D digits, vec4 rect, vec2 hit) {
        vec2 uv = (hit - rect.xy) / rect.zw;
        float edge = max(abs(uv.x), abs(uv.y));
        return textureLod(digits, uv + 0.5, 1.0).rgb * (1.0-smoothstep(0.43,0.52,edge));
      }
    ` + shader.fragmentShader.replace('#include <opaque_fragment>', `
      float gap = 1e3;
      ${feet.map(([x, y, w, h, r]) => `gap = min(gap, clearance(vShelf-vec2(${x.toFixed(2)},${y.toFixed(2)}), vec2(${w.toFixed(2)},${h.toFixed(2)}), ${r.toFixed(2)}));`).join('\n      ')}
      float contact = 1.0 - 0.86*exp(-max(gap,0.0)*0.27);
      vec3 eye = normalize(cameraPosition - vPalm);
      vec3 up = normal * mat3(viewMatrix);
      vec3 ray = reflect(-eye, up);
      if (ray.z < -0.1 && up.y > 0.95 && vPalm.z > displayZ) {
        vec2 hit = vPalm.xy + ray.xy * ((displayZ-vPalm.z)/ray.z);
        float fresnel = 0.04 + 0.96 * pow(1.0-saturate(dot(up,eye)),5.0);
        outgoingLight += fresnel * (${samples.join(' + ') || 'vec3(0.)'});
      }
      outgoingLight *= contact;
      #include <opaque_fragment>
    `);
  };
  return mat;
}

// Both the mouth and the bottom return block light from the room.
// Work in the punched sheet's local coordinates, including its cut edges.
export function grilleFinish(base: T.MeshStandardMaterial) {
  const material = base.clone();
  if (!DETAIL) return material;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = 'varying vec3 vSheet;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n vSheet = position;',
    );
    shader.fragmentShader = 'varying vec3 vSheet;\n' +
      shader.fragmentShader.replace('#include <opaque_fragment>', `
        float depth = smoothstep(-0.3,3.35,vSheet.z);
        float floorLight = smoothstep(-22.,9.,vSheet.y);
        outgoingLight *= mix(0.18,1.0,depth) * mix(0.36,1.0,floorLight);
        vec2 q = abs(vSheet.xy-vec2(0.,13.))-vec2(45.,11.);
        float distanceToFlange = length(max(q,0.))-5.;
        outgoingLight *= 1.0 - 0.74*exp(-max(0.,distanceToFlange)*0.27);
        #include <opaque_fragment>
      `);
  };
  return material;
}

// The lever and lock sit on the same plate. Use its millimetre coordinates
// to attenuate the room light near each collar and under the moving ball.
export function switchPlate(lever: T.Group, arm: number, lock: number) {
  const mat = flakePaint();
  if (!DETAIL) return mat;
  const before = extend(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    shader.uniforms.handle = { value: lever.matrix };
    shader.uniforms.arm = { value: arm };
    shader.vertexShader = 'varying vec2 vPlate;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n vPlate = position.xy;',
    );
    shader.fragmentShader = 'varying vec2 vPlate; uniform mat4 handle; uniform float arm;\n' +
      shader.fragmentShader.replace('#include <opaque_fragment>', `
        bool left = vPlate.x < 0.0;
        vec2 delta = vPlate - (left ? handle[3].xy : vec2(${lock}.,0.));
        float gap = max(0., length(delta) - (left ? 21.5 : 14.));
        float contact = 1.0 - 0.84 * exp(-gap * 0.32);
        vec2 toBall = delta - handle[2].xy * arm;
        float occlusion = left ? 0.21 * exp(-dot(toBall,toBall)/980.) : 0.0;
        outgoingLight *= contact * (1.0 - occlusion);
        #include <opaque_fragment>
      `);
  };
  return mat;
}
