import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { type PayTable, plate, swallowPath } from './art.ts';
import { LCD_RECT } from './art-m2.ts';
import type { Skin } from './skin.ts';
import { DIM, REEL_FRAG, REEL_VERT, reelGeometry, roundedRect, SegmentDisplay } from './scene.ts';

/**
 * Whole cabinet, in millimetres. Generic layout following common features of real normal machines
 * (four printed panels, silver/gunmetal frame with LED lens strips, sloped deck, tray). Not a copy of any cabinet.
 */
const PANEL_W = 340;
const COL_X = 186; // frame column center
const Y = {
  top: [240, 400],
  pay: [112, 234],
  reel: [-125, 105],
  lower: [-390, -212],
  tray: [-470, -396],
};

export type View = 'focus' | 'full';

export interface Cabinet {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  reels: THREE.Mesh[];
  reelUniforms: { rowLight: THREE.Vector3; backlight: { value: number } }[];
  lamp: THREE.MeshStandardMaterial;
  stopButtons: THREE.Group[];
  stopLeds: THREE.MeshStandardMaterial[];
  betButton: THREE.Group;
  betLed: THREE.MeshStandardMaterial;
  lever: THREE.Group;
  leverHit: THREE.Mesh;
  credit: SegmentDisplay;
  payout: SegmentDisplay;
  games: SegmentDisplay;
  lamps: Record<string, THREE.MeshBasicMaterial>;
  resize: () => void;
  setView: (v: View) => void;
  setTheme: (i: number) => Promise<void>;
  /** LCD screen (lcd layout only): draw on `canvas`, then call `update()` */
  lcd: { canvas: HTMLCanvasElement; update: () => void } | null;
  tick: (t: number) => void;
}

function panelMat() {
  const tex = new THREE.CanvasTexture(document.createElement('canvas'));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const mat = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.5, roughness: 0.22, metalness: 0 });
  return { tex, mat };
}

function setCanvas(tex: THREE.CanvasTexture, c: HTMLCanvasElement) {
  tex.image = c;
  tex.needsUpdate = true;
}

export async function buildCabinet(canvas: HTMLCanvasElement, tapes: HTMLCanvasElement[], pays: PayTable, skin: Skin): Promise<Cabinet> {
  const isLcd = skin.layout === 'lcd';
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0b0b0e');
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const camera = new THREE.PerspectiveCamera(28, 1, 10, 8000);
  scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  const key = new THREE.DirectionalLight(0xffffff, 1.4);
  key.position.set(-120, 420, 520);
  scene.add(key);

  const frameMat = new THREE.MeshStandardMaterial({ color: '#ddd' });
  const deckMat = new THREE.MeshStandardMaterial({ color: '#ccc' });
  const chrome = new THREE.MeshStandardMaterial({ color: '#dcdde2', metalness: 1, roughness: 0.2 });
  const black = new THREE.MeshStandardMaterial({ color: '#111216', metalness: 0.2, roughness: 0.7 });

  // --- reels
  const R = DIM.reelRadius;
  const axisZ = -R - 6;
  const reels: THREE.Mesh[] = [];
  const reelUniforms: Cabinet['reelUniforms'] = [];
  const keyView = new THREE.Vector3(0.1, 0.55, 0.85).normalize();
  tapes.forEach((tape, i) => {
    const tex = new THREE.CanvasTexture(tape);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.flipY = false;
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const rowLight = new THREE.Vector3(1, 1, 1);
    const backlight = { value: 0.8 };
    const mat = new THREE.ShaderMaterial({
      vertexShader: REEL_VERT,
      fragmentShader: REEL_FRAG,
      uniforms: { map: { value: tex }, rowLight: { value: rowLight }, backlight, keyDir: { value: keyView }, ambient: { value: 0.35 }, rowAngle: { value: (Math.PI * 2) / DIM.symbols }, axisY: { value: 0 }, axisZ: { value: axisZ } },
    });
    const mesh = new THREE.Mesh(reelGeometry(R, DIM.tapeWidth), mat);
    mesh.position.set((i - 1) * DIM.reelPitchX, 0, axisZ);
    scene.add(mesh);
    reels.push(mesh);
    reelUniforms.push({ rowLight, backlight });
  });
  const box = new THREE.Mesh(new THREE.BoxGeometry(300, 240, 10), new THREE.MeshBasicMaterial({ color: 0x050505 }));
  box.position.set(0, 0, axisZ - R - 20);
  scene.add(box);

  // --- printed panels
  const panels = { top: panelMat(), pay: panelMat(), reel: panelMat(), lower: panelMat() };
  const plane = (y: number[], m: THREE.Material, z = 0) => {
    const h = y[1] - y[0];
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(PANEL_W, h), m);
    mesh.position.set(0, (y[0] + y[1]) / 2, z);
    scene.add(mesh);
    return mesh;
  };
  if (isLcd) plane([Y.pay[0], Y.top[1]], panels.top.mat, -2);
  else {
    plane(Y.top, panels.top.mat, -2);
    plane(Y.pay, panels.pay.mat, -2);
  }
  // LCD: an unlit screen drawn by the caller
  let lcd: Cabinet['lcd'] = null;
  if (isLcd) {
    const w = LCD_RECT.x1 - LCD_RECT.x0;
    const h = LCD_RECT.y1 - LCD_RECT.y0;
    const c = document.createElement('canvas');
    c.width = 640;
    c.height = Math.round((640 * h) / w);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    screen.position.set((LCD_RECT.x0 + LCD_RECT.x1) / 2, (LCD_RECT.y0 + LCD_RECT.y1) / 2, 6);
    scene.add(screen);
    const lcdGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshStandardMaterial({ color: '#ffffff', transparent: true, opacity: 0.05, roughness: 0.05, envMapIntensity: 1.2 }),
    );
    lcdGlass.position.copy(screen.position).setZ(7);
    scene.add(lcdGlass);
    lcd = { canvas: c, update: () => (tex.needsUpdate = true) };
  }
  plane(Y.lower, panels.lower.mat, 8);
  // reel panel with window holes; ExtrudeGeometry UVs are in mm, so remap the texture
  {
    const [y0, y1] = Y.reel;
    const shape = new THREE.Shape();
    roundedRect(shape, -PANEL_W / 2, y0, PANEL_W, y1 - y0, 4);
    for (let i = 0; i < 3; i++) {
      const hole = new THREE.Path();
      roundedRect(hole, (i - 1) * DIM.reelPitchX - DIM.windowW / 2, -DIM.windowH / 2, DIM.windowW, DIM.windowH, 6);
      shape.holes.push(hole);
      const f = new THREE.Shape();
      roundedRect(f, (i - 1) * DIM.reelPitchX - DIM.windowW / 2 - 5, -DIM.windowH / 2 - 5, DIM.windowW + 10, DIM.windowH + 10, 9);
      f.holes.push(hole);
      const fm = new THREE.Mesh(new THREE.ExtrudeGeometry(f, { depth: 4, bevelEnabled: true, bevelSize: 1, bevelThickness: 1, bevelSegments: 2 }), chrome);
      fm.position.z = 2;
      scene.add(fm);
    }
    const t = panels.reel.tex;
    t.repeat.set(1 / PANEL_W, 1 / (y1 - y0));
    t.offset.set(0.5, -y0 / (y1 - y0));
    const m = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 3, bevelEnabled: false }), [panels.reel.mat, black]);
    m.position.z = -1;
    scene.add(m);
  }
  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(PANEL_W - 20, DIM.windowH + 40),
    new THREE.MeshStandardMaterial({ color: '#ffffff', transparent: true, opacity: 0.06, roughness: 0.04, envMapIntensity: 1.5 }),
  );
  glass.position.set(0, 0, 9);
  scene.add(glass);

  // --- frame: columns, top cap, mouldings between panels
  const frame = new THREE.Group();
  scene.add(frame);
  const colH = Y.top[1] - Y.tray[0] + 30;
  for (const sx of [-1, 1]) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(36, colH, 40), frameMat);
    col.position.set(sx * COL_X, (Y.top[1] + Y.tray[0]) / 2 + 15, 0);
    frame.add(col);
  }
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(COL_X + 18, COL_X + 18, 40, 48, 1, false, -Math.PI / 2, Math.PI), frameMat);
  cap.rotation.x = Math.PI / 2;
  cap.scale.set(1, 1, 0.22);
  cap.position.set(0, Y.top[1], 0);
  frame.add(cap);
  for (const y of isLcd ? [Y.pay[0] - 3, Y.reel[0] - 4] : [Y.top[0] - 3, Y.pay[0] - 3, Y.reel[0] - 4]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(PANEL_W + 20, 8, 14), frameMat);
    bar.position.set(0, y, 2);
    frame.add(bar);
  }

  // LED lens strips on the columns
  const gemGeo = new THREE.OctahedronGeometry(7, 0);
  const gemMat = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false });
  const gemYs: number[] = [];
  for (let y = Y.tray[1] + 20; y < Y.top[1] - 10; y += 24) gemYs.push(y);
  const gems = new THREE.InstancedMesh(gemGeo, gemMat, gemYs.length * 2);
  const mtx = new THREE.Matrix4();
  gemYs.forEach((y, i) => {
    for (const [k, sx] of [-1, 1].entries()) {
      mtx.makeRotationFromEuler(new THREE.Euler(0, Math.PI / 4, 0));
      mtx.setPosition(sx * COL_X, y, 22);
      gems.setMatrixAt(i * 2 + k, mtx);
    }
  });
  scene.add(gems);
  let gemColor = new THREE.Color('#ffffff');

  // --- lamp: swallow
  const lampMat = new THREE.MeshStandardMaterial({ color: '#2a1a08', emissive: new THREE.Color('#ffb000'), emissiveIntensity: 0, metalness: 0.1, roughness: 0.25, transparent: true, opacity: 0.95 });
  const sw = new THREE.Shape();
  swallowPath(sw);
  const lamp = new THREE.Mesh(new THREE.ExtrudeGeometry(sw, { depth: 0.18, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.08, bevelSegments: 3 }), lampMat);
  lamp.scale.set(26, 26, 26);
  lamp.position.set(-88, -103, 6);
  lamp.rotation.z = 0.15;
  lamp.visible = skin.lamp;
  scene.add(lamp);

  // --- status lamps left of the windows
  const lamps: Record<string, THREE.MeshBasicMaterial> = {};
  ['1BET', '2BET', '3BET', 'REPLAY', 'START', 'WAIT'].forEach((name, i) => {
    const tex = new THREE.CanvasTexture(plate(name));
    tex.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.MeshBasicMaterial({ map: tex, color: '#333333', toneMapped: false });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(36, 11.5), m);
    mesh.position.set(-145, 48 - i * 16, 6);
    scene.add(mesh);
    lamps[name] = m;
  });

  // --- 7-segment displays
  const credit = new SegmentDisplay(2);
  const payout = new SegmentDisplay(2);
  const games = new SegmentDisplay(4, '#ffb000');
  const disp = (d: SegmentDisplay, x: number, w: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 22), new THREE.MeshBasicMaterial({ map: d.texture, toneMapped: false }));
    m.position.set(x, -103, 6);
    scene.add(m);
  };
  disp(credit, 10, 30);
  disp(payout, 50, 30);
  disp(games, 112, 50);

  // --- deck
  const deck = new THREE.Group();
  deck.position.set(0, -165, 28);
  deck.rotation.x = -1.0;
  scene.add(deck);
  const deckMesh = new THREE.Mesh(new THREE.BoxGeometry(PANEL_W + 30, 100, 14), deckMat);
  deckMesh.position.z = -8;
  deck.add(deckMesh);
  const makeButton = (radius: number, color: string, led: string) => {
    const g = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(radius + 4, radius + 5, 4, 48), chrome);
    ring.rotation.x = Math.PI / 2;
    g.add(ring);
    const ledMat = new THREE.MeshStandardMaterial({ color, emissive: new THREE.Color(led), emissiveIntensity: 0, metalness: 0, roughness: 0.15, transparent: true, opacity: 0.88 });
    const capM = new THREE.Mesh(new THREE.SphereGeometry(radius, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), ledMat);
    capM.rotation.x = Math.PI / 2;
    capM.scale.set(1, 0.45, 1);
    capM.position.z = 2;
    capM.name = 'cap';
    g.add(capM);
    return { g, ledMat };
  };
  const stopButtons: THREE.Group[] = [];
  const stopLeds: THREE.MeshStandardMaterial[] = [];
  [-35, 25, 85].forEach((x) => {
    const { g, ledMat } = makeButton(16, '#7a0010', '#ff1e2e');
    g.position.set(x, -15, 0);
    deck.add(g);
    stopButtons.push(g);
    stopLeds.push(ledMat);
  });
  const bet = makeButton(12, '#5a2a00', '#ff8a00');
  bet.g.position.set(-35, 30, 0);
  deck.add(bet.g);
  // medal slot
  const slot = new THREE.Mesh(new THREE.BoxGeometry(46, 22, 8), chrome);
  slot.position.set(120, 28, 2);
  deck.add(slot);
  const slit = new THREE.Mesh(new THREE.BoxGeometry(30, 4, 2), black);
  slit.position.set(120, 28, 6.5);
  deck.add(slit);
  // lever
  const lever = new THREE.Group();
  lever.position.set(-120, -10, 2);
  deck.add(lever);
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.6, 62, 24), chrome);
  stick.rotation.x = Math.PI / 2 - 0.25;
  stick.position.set(0, 7, 30);
  lever.add(stick);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(13, 32, 24), new THREE.MeshStandardMaterial({ color: '#c8102e', metalness: 0.1, roughness: 0.25 }));
  knob.position.set(0, 15, 60);
  lever.add(knob);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(11, 13, 6, 32), chrome);
  base.rotation.x = Math.PI / 2;
  lever.add(base);
  const leverHit = new THREE.Mesh(new THREE.SphereGeometry(30, 8, 8), new THREE.MeshBasicMaterial({ visible: false }));
  leverHit.position.set(0, 12, 45);
  lever.add(leverHit);

  // --- tray with speaker grilles
  const tray = new THREE.Mesh(new THREE.BoxGeometry(PANEL_W + 30, Y.tray[1] - Y.tray[0], 110), black);
  tray.position.set(0, (Y.tray[0] + Y.tray[1]) / 2, 45);
  scene.add(tray);
  const grilleTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    g.fillStyle = '#16171b';
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#050506';
    for (let y = 4; y < 128; y += 10) for (let x = 4 + ((y / 10) % 2) * 5; x < 128; x += 10) g.beginPath(), g.arc(x, y, 3, 0, Math.PI * 2), g.fill();
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(3, 2);
    return t;
  })();
  for (const sx of [-1, 1]) {
    const gr = new THREE.Mesh(new THREE.PlaneGeometry(90, 50), new THREE.MeshStandardMaterial({ map: grilleTex, roughness: 0.8 }));
    gr.position.set(sx * 110, (Y.tray[0] + Y.tray[1]) / 2, 100.5);
    scene.add(gr);
  }

  // --- theme
  const setTheme = async (i: number) => {
    const t = skin.themes[i];
    frameMat.color.set(t.frame.color);
    frameMat.metalness = t.frame.metalness;
    frameMat.roughness = t.frame.roughness;
    deckMat.color.set(t.deck.color);
    deckMat.metalness = t.deck.metalness;
    deckMat.roughness = t.deck.roughness;
    gemColor = new THREE.Color(t.gem);
    for (const pnl of Object.values(panels)) pnl.mat.emissiveIntensity = t.glow;
    const art = await skin.panels(i, pays, {
      top: [PANEL_W, Y.top[1] - Y.top[0]],
      pay: [PANEL_W, Y.pay[1] - Y.pay[0]],
      reel: [PANEL_W, Y.reel[1] - Y.reel[0]],
      lower: [PANEL_W, Y.lower[1] - Y.lower[0]],
    });
    setCanvas(panels.top.tex, art.top);
    if (art.pay) setCanvas(panels.pay.tex, art.pay);
    setCanvas(panels.reel.tex, art.reel);
    setCanvas(panels.lower.tex, art.lower);
  };
  await setTheme(0);

  // --- camera
  let view: View = 'focus';
  const resize = () => {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // the LCD layout's close view keeps the screen in frame
    const focus = isLcd ? [PANEL_W - 10, 600, 68] : [PANEL_W - 10, 340, -45];
    const [targetW, targetH, cy] = view === 'focus' ? focus : [2 * COL_X + 60, Y.top[1] - Y.tray[0] + 60, (Y.top[1] + Y.tray[0]) / 2];
    const vfov = (camera.fov * Math.PI) / 180;
    const d = Math.max(targetW / 2 / (Math.tan(vfov / 2) * camera.aspect), targetH / 2 / Math.tan(vfov / 2));
    camera.position.set(0, cy + d * 0.12, d);
    camera.lookAt(0, cy, 0);
    camera.updateProjectionMatrix();
  };
  resize();
  const setView = (v: View) => {
    view = v;
    resize();
  };

  const c = new THREE.Color();
  const tick = (t: number) => {
    // slow chase up the lens strips
    const n = gemYs.length;
    for (let i = 0; i < n; i++) {
      const phase = (t / 900 - i / n) % 1;
      const b = 0.35 + 0.65 * Math.pow(Math.max(0, Math.sin(phase * Math.PI * 2)), 6);
      c.copy(gemColor).multiplyScalar(b);
      gems.setColorAt(i * 2, c);
      gems.setColorAt(i * 2 + 1, c);
    }
    if (gems.instanceColor) gems.instanceColor.needsUpdate = true;
  };

  return { scene, camera, renderer, reels, reelUniforms, lamp: lampMat, stopButtons, stopLeds, betButton: bet.g, betLed: bet.ledMat, lever, leverHit, credit, payout, games, lamps, resize, setView, setTheme, lcd, tick };
}
