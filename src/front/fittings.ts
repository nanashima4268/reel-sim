import * as THREE from 'three';

// Turn a radial profile about local +Z, from the outer back to the centre.
export function turned(profile: number[][], material: THREE.Material) {
  const geo = new THREE.LatheGeometry(profile.map(([r, z]) => new THREE.Vector2(r, z)), 64);
  geo.rotateX(Math.PI / 2);
  return new THREE.Mesh(geo, material);
}

export function legend(text: string, width: number, height: number, ink = '#f4f0df', font = 'bold 1em Gauge, PanelUI, sans-serif') {
  const c = document.createElement('canvas');
  c.width = width * 8;
  c.height = height * 8;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = ink;
  ctx.font = font.replace('1em', height * 7 + 'px');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, c.width / 2, c.height / 2, c.width);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false }));
}
