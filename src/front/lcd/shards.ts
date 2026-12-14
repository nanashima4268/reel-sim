import * as THREE from 'three';

/** Faceted shards thrown by the impact. A single instanced draw, no game RNG. */
export class Shards {
  readonly mesh = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(1),
    new THREE.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: { alpha: { value: 1 } },
      vertexShader: `
        varying vec3 n;
        void main(){
          mat3 axes = mat3(instanceMatrix);
          n = normalize(axes * (normal / vec3(dot(axes[0],axes[0]),dot(axes[1],axes[1]),dot(axes[2],axes[2]))));
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.);
        }`,
      fragmentShader: `
        varying vec3 n;
        uniform float alpha;
        void main(){
          float glint = abs(dot(n, normalize(vec3(.4,.6,.7))));
          vec3 face = mix(vec3(.29,.002,.018),vec3(1.,.08,.04),glint);
          gl_FragColor=vec4(mix(face,vec3(1.,.86,.36),smoothstep(.68,.89,glint)),alpha);
          #include <colorspace_fragment>
        }`,
    }),
    44,
  );
  private pose = new THREE.Object3D();
  constructor() {
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
  }
  update(ms: number, w: number, h: number) {
    const t = ms / 1000;
    if (t < 0 || t > 1.35) return;
    this.mesh.visible = true;
    this.mesh.material.uniforms.alpha.value = Math.min(1, (1.35 - t) * 3);
    for (let i = 0; i < this.mesh.count; i++) {
      const angle = i * 2.39996,
        speed = 600 + ((i * 173) % 780);
      const r = 8 + ((i * 47) % 14);
      const m = this.pose;
      m.position.set(w / 2 + Math.cos(angle) * speed * t, -h * 0.45 + (Math.sin(angle) * speed + 420) * t - 880 * t * t, 0);
      m.rotation.set(angle + 5 * t, angle * 3 + t * 7, t * 4);
      m.scale.set(r, r * 1.65, r * 0.8);
      m.updateMatrix();
      this.mesh.setMatrixAt(i, m.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
