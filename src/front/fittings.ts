import * as THREE from 'three';

// Door sections: height, outside edge, front projection. Original design, mm.
const stations = [
  [-386, 228, 65], [-374, 237.5, 84], [-333, 237.5, 72], [-313, 233, 41],
  [-226, 233, 40], [-210, 237.5, 84], [-192, 237.5, 97], [-153, 237.5, 94],
  [-126, 234, 61], [-102, 232, 45], [99, 232, 44], [119, 237.5, 57],
  [378, 237.5, 57], [399, 234, 56], [416, 222, 44],
];

// Sweep a closed cross-section up the door. Duplicate the corners across
// facets to keep the long specular ridges sharp, smooth along the height.
export function moulding(side: number, section: number[][]) {
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i < section.length; i++) {
    const start = positions.length / 3;
    for (const [j, [y, edge, depth]] of stations.entries()) {
      for (const [fraction, inset] of [section[i], section[(i + 1) % section.length]]) {
        positions.push(side * (168 + fraction * (edge - 168)), y, depth + inset);
      }
      const a = start + j * 2;
      if (j) {
        const face = [a - 2, a - 1, a, a, a - 1, a + 1];
        indices.push(...(side > 0 ? face : face.reverse()));
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Turn a radial profile about local +Z, from the outer back to the centre.
export function turned(profile: number[][], material: THREE.Material) {
  const geo = new THREE.LatheGeometry(profile.map(([r, z]) => new THREE.Vector2(r, z)), 64);
  geo.rotateX(Math.PI / 2);
  return new THREE.Mesh(geo, material);
}

export function legend(text: string, width: number, height: number, ink = '#f4f0df') {
  const c = document.createElement('canvas');
  c.width = width * 8;
  c.height = height * 8;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = ink;
  ctx.font = 'bold ' + height * 7 + 'px Gauge, PanelUI, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, c.width / 2, c.height / 2, c.width);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false }));
}
