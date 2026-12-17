import * as T from 'three';

// Cross-section of the die, from the recessed field to the burnished rim.
// Keep both faces inside the nominal 25 x 1.6 mm collision envelope.
export function blank(segments = 64) {
  const face = [
    [0, 0.64],
    [7.35, 0.64],
    [7.48, 0.7],
    [7.58, 0.7],
    [7.7, 0.63],
    [10.82, 0.63],
    [11.02, 0.72],
    [11.23, 0.8],
    [12.28, 0.8],
    [12.42, 0.76],
    [12.49, 0.68],
    [12.5, 0.61],
    [12.5, 0.6],
  ];
  const profile = [...face.map(([r, y]) => new T.Vector2(r, -y)), ...face.reverse().map(([r, y]) => new T.Vector2(r, y))];
  const g = new T.LatheGeometry(profile, segments);
  const p = g.getAttribute('position'),
    uv = g.getAttribute('uv');
  // Reserve the upper left corner outside the circular die for the
  // sheared edge. The two transition rings keep the face off the barrel.
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (Math.abs(y) < 0.605) {
      uv.setXY(i, 0.01 + uv.getX(i) * 0.1, 0.94 + y * 0.065);
    } else {
      uv.setXY(i, 0.5 + p.getX(i) / 25, 0.5 - (Math.sign(y) * p.getZ(i)) / 25);
    }
  }
  return g;
}

// Height and roughness are independent: the emblem is struck in the metal,
// scratches break up the reflection without printing dark lines on the face.
export function struckSteel() {
  const size = 512;
  const surface = () => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const g = canvas.getContext('2d')!;
    g.translate(256, 256);
    return g;
  };
  const die = surface(),
    finish = surface();
  die.fillStyle = '#303030';
  die.fillRect(-256, -256, 512, 512);
  die.fillStyle = '#ededed';
  for (const s of [1, -1]) {
    die.save();
    die.scale(s, 1);
    for (let i = 0; i < 3; i++) {
      die.beginPath();
      die.moveTo(8, 4 + i * 22);
      die.quadraticCurveTo(38, -52 + i * 34, 139 - i * 21, -74 + i * 41);
      die.quadraticCurveTo(114 - i * 22, -31 + i * 34, 49 - i * 7, 2 + i * 23);
      die.lineTo(11, 39 + i * 18);
      die.fill();
    }
    die.restore();
  }
  die.fill(new Path2D('M0 -126 Q6 -63 48 -50 Q9 -44 0 -6 Q-9 -44 -48 -50 Q-6 -63 0 -126'));
  die.font = '700 43px Gauge,sans-serif';
  die.textAlign = 'center';
  for (const [word, sign] of [
    ['REEL SIM', 1],
    ['ARCADE', -1],
  ] as const) {
    [...word].forEach((ch, i) => {
      die.save();
      die.rotate(sign * (i - (word.length - 1) / 2) * 0.2);
      die.fillText(ch, 0, -sign * 186 + 15);
      die.restore();
    });
  }
  for (let i = 0; i < 72; i++) {
    die.rotate(Math.PI / 36);
    if (Math.abs(Math.sin((i * Math.PI) / 36)) > 0.76) die.fillRect(-3, -208, 6, 42);
  }
  die.resetTransform();
  const height = die.getImageData(0, 0, size, size);
  const rough = finish.createImageData(size, size);
  let seed = 147;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4,
        r = Math.hypot(x - 256, y - 256);
      const wear = random() - 0.5;
      const grit = r > 223 ? 0.35 : 1;
      const v = height.data[i] + grit * (wear * 13 + Math.sin(r * 2.5) * 2);
      height.data[i] = height.data[i + 1] = height.data[i + 2] = v;
      rough.data[i] = rough.data[i + 1] = rough.data[i + 2] = (r > 223 ? 49 : v > 120 ? 67 : 99) + wear * 48;
      rough.data[i + 3] = 255;
    }
  die.putImageData(height, 0, 0);
  finish.putImageData(rough, 0, 0);
  for (let i = 0; i < 1150; i++) {
    const x = random() * size,
      y = random() * size,
      a = random() * Math.PI * 2,
      len = 3 + random() ** 3 * 64;
    for (const g of [die, finish]) {
      g.strokeStyle = g === die ? '#0000004a' : '#ffffff40';
      g.lineWidth = 0.8;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
      g.stroke();
    }
  }
  // Round the edges of the die before taking the height gradient.
  const soft = surface();
  soft.filter = 'blur(1.6px)';
  soft.drawImage(die.canvas, -256, -256);
  // Add grain after softening the die so fine wear survives the blur.
  const relief = soft.getImageData(0, 0, size, size);
  const polish = finish.getImageData(0, 0, size, size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = 4 * (y * size + x);
      const side = x < 68 && y < 68;
      const base = relief.data[i];
      const grain = random() - 0.5;
      const r = Math.hypot(x - 256, y - 256);
      const field = r < 223 && base < 100;
      const h = side ? 110 + grain * 6 : base + grain * (field ? 34 : 8);
      const gloss = side
        ? 65 + grain * 24 + 15 * Math.cos(y * 0.55)
        : polish.data[i] + (field ? 12 * Math.sin(r * 0.63) + grain * 45 : grain * 15);
      for (let k = 0; k < 3; k++) {
        relief.data[i + k] = h;
        polish.data[i + k] = gloss;
      }
    }
  soft.putImageData(relief, 0, 0);
  finish.putImageData(polish, 0, 0);
  // Bake a tangent-space normal map once. Canvas Y runs opposite to UV V.
  const normals = surface();
  const pixels = normals.createImageData(size, size);
  const sample = (x: number, y: number) => relief.data[4 * (((y + size) % size) * size + ((x + size) % size))];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (sample(x - 1, y) - sample(x + 1, y)) / 128;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) / 128;
      const k = 127 / Math.hypot(dx, dy, 1);
      pixels.data.set([128 + dx * k, 128 + dy * k, 128 + k, 255], (y * size + x) * 4);
    }
  }
  normals.putImageData(pixels, 0, 0);
  const normalMap = new T.CanvasTexture(normals.canvas);
  const roughnessMap = new T.CanvasTexture(finish.canvas);
  normalMap.anisotropy = roughnessMap.anisotropy = 4;
  return new T.MeshStandardMaterial({
    color: '#d4d7d9',
    metalness: 0.98,
    // scales the map: real trays show 10-20 % of the faces flashing at 6-11x the rest
    // (docs/research/graphics-fidelity.md, medals)
    roughness: 0.75,
    roughnessMap,
    normalMap,
    normalScale: new T.Vector2(0.82, 0.82),
    envMapIntensity: 0.94,
  });
}
