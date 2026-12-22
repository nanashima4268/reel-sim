import * as T from 'three';

/**
 * A hall seen from the machine, in metres: the machine's own face at z = 0 facing +z, its centre about
 * 1.2 m above the carpet. Ceiling light runs along the aisle, the opposite row of machines glows behind the
 * player, the neighbours stand close at both sides. All unlit colours: nothing here follows machine events.
 */
export function hallScene(gain = 1): T.Scene {
  const room = new T.Scene();
  const unit = new T.BoxGeometry();
  const quad = (x: number, y: number, z: number, w: number, h: number, d: number, color: T.ColorRepresentation, k = 1) => {
    const m = new T.Mesh(unit, new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(k * gain) }));
    m.position.set(x, y, z);
    m.scale.set(w, h, d);
    room.add(m);
    return m;
  };
  // shell: carpet, walls and a ceiling grid, all dim
  const shell = new T.Mesh(unit, new T.MeshBasicMaterial({ color: new T.Color(0.08, 0.08, 0.09).multiplyScalar(gain), side: T.BackSide }));
  shell.scale.set(14, 4.2, 9);
  shell.position.set(0, 0.3, 1.5);
  room.add(shell);
  quad(0, -1.19, 1.5, 14, 0.01, 9, '#2a1a30', 1); // carpet
  quad(0, 2.39, 1.5, 14, 0.01, 9, '#3a3a40', 0.5); // ceiling board
  // linear lights along the aisle (x), with a brighter core and a soft diffuser edge
  for (const z of [-0.35, 0.75, 1.85, 2.95]) {
    quad(0, 2.37, z, 13, 0.02, 0.16, '#fff8ee', 3.2);
    quad(0, 2.375, z, 13, 0.02, 0.05, '#ffffff', 9);
  }
  for (let x = -6; x <= 6; x += 1.2) for (const z of [0.2, 1.3, 2.4]) quad(x, 2.37, z, 0.14, 0.02, 0.14, '#fff2dd', 6);
  // the opposite row: lit panels, dark frames between, counters on top
  const hues = [0.0, 0.58, 0.08, 0.72, 0.95, 0.5, 0.13, 0.62, 0.03, 0.8, 0.55, 0.1, 0.68];
  const across = 1.9;
  hues.forEach((h, i) => {
    const x = (i - 6) * 0.52;
    quad(x, -0.15, across, 0.5, 1.6, 0.4, '#2a2a34');
    const c = new T.Color().setHSL(h, 0.7, 0.5);
    quad(x, 0.3, across - 0.21, 0.44, 0.28, 0.01, c, 2.2); // top panel and screen
    quad(x, 0.02, across - 0.21, 0.36, 0.2, 0.01, '#e8eef6', 1.8); // reels
    quad(x, -0.33, across - 0.21, 0.44, 0.3, 0.01, c.clone().offsetHSL(0.05, 0, 0.1), 2); // lower panel
    quad(x, 0.62, across - 0.21, 0.4, 0.17, 0.01, '#101418'); // counter
    quad(x, 0.62, across - 0.215, 0.2, 0.06, 0.01, '#ff5030', 1.5);
    quad(x, 0.1, across - 0.215, 0.02, 0.9, 0.01, c.clone().offsetHSL(0.1, 0, 0.2), 2.4); // side light
  });
  // neighbours at both sides of this machine: seen edge on, their side lights and frames
  for (const s of [-1, 1]) {
    quad(s * 0.5, 0.05, 0.05, 0.02, 1.3, 0.4, '#1a1b20');
    quad(s * 0.27, 0.15, 0.03, 0.01, 0.9, 0.02, new T.Color().setHSL(s < 0 ? 0.6 : 0.05, 0.6, 0.55), 1.5);
  }
  // the player and the stool: a dark mass just in front of the machine
  quad(0, -0.05, 0.75, 0.42, 0.95, 0.25, '#5a524c');
  return room;
}

/**
 * Bake the hall once (decision 0023). Static, independent of machine events. Mirrors show its image
 * with the measured range of more than 100:1, so the room stays dark between its lights; painted faces
 * get their light from the ceiling fill in cabinet.ts instead.
 */
export function hall(renderer: T.WebGLRenderer) {
  const baker = new T.PMREMGenerator(renderer);
  const room = hallScene(3);
  const target = baker.fromScene(room, 0.004, 0.05, 30, { size: 512 });
  room.traverse((o) => {
    if (o instanceof T.Mesh) (o.material as T.Material).dispose();
  });
  baker.dispose();
  return target.texture;
}

// Single front interface. Preserve display contrast without a transmission pass.
export function glazing(ior: number, haze: number) {
  const mat = new T.MeshPhysicalMaterial({
    ior,
    color: 0x121821,
    transparent: true,
    depthWrite: false,
    roughness: haze,
    opacity: 0.055,
    envMapIntensity: 0.68,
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

// Project a repeatable satin grain in millimetres, including on extruded edges.
export function mouldedABS() {
  const mat = new T.MeshStandardMaterial({ color: 0x15161b, roughness: 0.48, envMapIntensity: 0.44 });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 vPart;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vPart = position;');
    shader.fragmentShader =
      'varying vec3 vPart;\nfloat grainHash(vec2 p) { vec3 p3 = fract(p.xyx * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }\n' +
      shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        `
      #include <roughnessmap_fragment>
      // value noise on a 0.4 mm lattice, blended between lattice points so close views show soft pits
      // rather than square cells. 2D in the face's own plane (from its derivatives): four lookups.
      vec3 across = abs(cross(dFdx(vPart), dFdy(vPart)));
      vec2 q = (across.z >= max(across.x, across.y) ? vPart.xy : across.y >= across.x ? vPart.xz : vPart.yz) * 2.5;
      vec2 cell = floor(q), f = fract(q);
      f = f * f * (3.0 - 2.0 * f);
      #define GRAIN(o) grainHash(cell + o)
      float noiseValue = mix(mix(GRAIN(vec2(0,0)), GRAIN(vec2(1,0)), f.x), mix(GRAIN(vec2(0,1)), GRAIN(vec2(1,1)), f.x), f.y);
      roughnessFactor += (noiseValue - 0.5) * 0.22 * (1.0 - smoothstep(0.15,0.8,length(fwidth(vPart))));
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
    clearcoat: 0.28,
    clearcoatRoughness: 0.24,
    envMapIntensity: 0.28,
    emissiveMap: tex,
    emissive: 0xffffff,
    emissiveIntensity: 0.5,
    roughness: 0.29,
  });
  if (foil)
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
  const mat = new T.MeshStandardMaterial({ color: 0x10121c, roughness: 0.23, metalness: 0.32, envMapIntensity: 0.12 });
  mat.onBeforeCompile = (shader) => {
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
  // A lightly textured clear coat broadens the reflected ceiling strips.
  mat.clearcoatRoughness = 0.22;
  mat.clearcoat = 0.32;
  mat.roughness = 0.31;
  mat.onBeforeCompile = (shader) => {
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
        return 0.6 * textureLod(print, uv + 0.5, 2.6).rgb * (1.0-smoothstep(0.49,0.5,edge));
      }` : ''}
      vec3 digitImage(sampler2D digits, vec4 rect, vec2 hit) {
        vec2 uv = (hit - rect.xy) / rect.zw;
        float edge = max(abs(uv.x), abs(uv.y));
        return textureLod(digits, uv + 0.5, 2.4).rgb * (1.0-smoothstep(0.43,0.52,edge));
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
  const mat = new T.MeshStandardMaterial({ color: '#ccc', envMapIntensity: 0.35 });
  mat.onBeforeCompile = shader => {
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
