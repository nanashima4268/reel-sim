import * as T from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

// Bake the room once. The signs are static, independent of machine events.
export function hall(renderer: T.WebGLRenderer) {
  const room = new RoomEnvironment();
  room.traverse((obj) => {
    if (obj instanceof T.Mesh && obj.material.isMeshBasicMaterial) {
      obj.material.color.multiplyScalar(0.45);
      if (obj.position.z > 12) obj.scale.set(6, 0.45, 0.1);
    }
    if (obj instanceof T.PointLight) obj.intensity *= 0.08;
    if (obj instanceof T.Mesh && obj.material.isMeshStandardMaterial) obj.material.color.set('#272934');
  });
  const unit = new T.BoxGeometry();
  function source(x: number, y: number, z: number, w: number, h: number, color: T.Color) {
    const panel = new T.Mesh(unit, new T.MeshBasicMaterial({ color }));
    panel.position.set(x, y, z);
    panel.scale.set(w, h, 0.12);
    room.add(panel);
  }
  for (const y of [4, 4.55, 11, 12]) {
    for (const x of [-8, 0, 8]) source(x, y, 10, 7.7, 0.24, new T.Color(5, 5.6, 6));
  }
  for (const x of [-10, -6, 5, 9]) {
    const tint = x < 0 ? new T.Color(1.6, 2.1, 3) : new T.Color(3, 1.9, 1.1);
    for (const edge of [-1, 1]) source(x + edge * 1.7, 0.7, 8, 0.24, 4.8, tint);
    source(x, 1.7, 8, 3, 1.3, tint.clone().multiplyScalar(0.24));
  }
  const baker = new T.PMREMGenerator(renderer);
  const target = baker.fromScene(room, 0.008);
  room.dispose();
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
      'varying vec3 vPart;\n' +
      shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        `
      #include <roughnessmap_fragment>
      vec3 grain = fract(floor(vPart * 2.5) * vec3(0.1031,0.11369,0.13787));
      grain += dot(grain, grain.yzx + 19.19);
      float noiseValue = fract((grain.x + grain.y) * grain.z);
      roughnessFactor += (noiseValue - 0.5) * 0.16 * (1.0 - smoothstep(0.15,0.8,length(fwidth(vPart))));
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
      vec3 falloff = exp(-max(d-20.0,vec3(0.0))*0.39);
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
export function palmRest(base: T.MeshPhysicalMaterial, lcd: boolean, displays: T.Mesh<T.PlaneGeometry, T.MeshBasicMaterial>[]) {
  const mat = base.clone();
  // A lightly textured clear coat broadens the reflected ceiling strips.
  mat.clearcoatRoughness = 0.32;
  mat.clearcoat = 0.32;
  mat.roughness = 0.31;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.entry = { value: lcd ? new T.Vector4(117, -6, 43, 14) : new T.Vector4(137, -1, 23.5, 17.5) };
    shader.vertexShader = 'varying vec2 vShelf; varying vec3 vPalm;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n vShelf = position.xy; vPalm = (modelMatrix * vec4(position,1.)).xyz;',
    );
    const samples = displays.map(({material, position, geometry}, i) => {
      const { width, height } = geometry.parameters;
      shader.uniforms['digits' + i] = { value: material.map };
      shader.uniforms['rect' + i] = { value: new T.Vector4(position.x, position.y, width, height) };
      return `digitImage(digits${i}, rect${i}, hit)`;
    });
    shader.uniforms.displayZ = { value: displays[0]?.position.z ?? 0 };
    shader.fragmentShader = `
      varying vec2 vShelf;
      varying vec3 vPalm;
      uniform vec4 entry;
      float clearance(vec2 p, vec2 halfSize, float radius) {
        return length(max(abs(p)-halfSize,0.0)) - radius;
      }
      uniform float displayZ;
      ${displays.map((_, i) => `uniform sampler2D digits${i}; uniform vec4 rect${i};`).join('\n')}
      vec3 digitImage(sampler2D digits, vec4 rect, vec2 hit) {
        vec2 uv = (hit - rect.xy) / rect.zw;
        float edge = max(abs(uv.x), abs(uv.y));
        return textureLod(digits, uv + 0.5, 3.4).rgb * (1.0-smoothstep(0.43,0.52,edge));
      }
    ` + shader.fragmentShader.replace('#include <opaque_fragment>', `
      float gap = min(length(vShelf-vec2(-92.,-7.))-23.,
                  min(clearance(vShelf-entry.xy,entry.zw,5.),
                      clearance(vShelf-vec2(${lcd ? '4.,-5.),vec2(34.,4.),9.' : '13.,-5.),vec2(43.,2.),21.5'})));
      float contact = 1.0 - 0.86*exp(-max(gap,0.0)*0.27);
      vec3 eye = normalize(cameraPosition - vPalm);
      vec3 up = normal * mat3(viewMatrix);
      vec3 ray = reflect(-eye, up);
      if (ray.z < -0.1 && up.y > 0.95 && vPalm.z > displayZ) {
        vec2 hit = vPalm.xy + ray.xy * ((displayZ-vPalm.z)/ray.z);
        float fresnel = 0.04 + 0.96 * pow(1.0-saturate(dot(up,eye)),5.0);
        outgoingLight += (0.55*fresnel) * (${samples.join(' + ') || 'vec3(0.)'});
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
        float gap = max(0., length(delta) - (left ? 21.5 : 16.));
        float contact = 1.0 - 0.84 * exp(-gap * 0.32);
        vec2 toBall = delta - handle[2].xy * arm;
        float occlusion = left ? 0.21 * exp(-dot(toBall,toBall)/980.) : 0.0;
        outgoingLight *= contact * (1.0 - occlusion);
        #include <opaque_fragment>
      `);
  };
  return mat;
}
