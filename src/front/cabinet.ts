import { CabinetLights } from './cabinet-lights.ts';
import { ViewControl } from './view-control.ts';
import * as THREE from 'three';
import { casting, makeDoor, envelope } from './door.ts';
import { turned, legend } from './fittings.ts';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { hall, glazing, mouldedABS, laminate, stopBank, palmRest, grilleFinish, switchPlate } from './finishes.ts';
import { type PayTable, plate, swallowPath } from './art.ts';
import { LCD_RECT } from './art-m2.ts';
import type { Skin } from './skin.ts';
import { DIM, REEL_FRAG, REEL_VERT, reelGeometry, roundedRect, SegmentDisplay } from './scene.ts';

/**
 * Whole cabinet, in millimetres. Generic layout following common features of real normal machines
 * (four printed panels, silver/gunmetal frame with LED lens strips, sloped deck, tray). Not a copy of any cabinet.
 */
const PANEL_W = 340;
const FULL_WIDTH = 500; // framing width including margins
const Y = {
  top: [240, 400],
  pay: [112, 234],
  reel: [-125, 105],
  lower: [-315, -223],
  tray: [envelope.bottom, -320],
};

export type View = 'focus' | 'aim' | 'full' | 'counter';

export interface Cabinet {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  reels: THREE.Mesh[];
  reelUniforms: { rowLight: THREE.Vector3; exposure: { value: number }; backlight: { value: number } }[];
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
  control: ViewControl;
  aim: () => void;
  /** most canvas pixels per CSS pixel (the screen's own density is never exceeded) */
  setDensity: (limit: number) => void;
  resize: () => void;
  setView: (v: View) => void;
  /** override a view's framing: [width, height, centre y] in mm (used by the data counter) */
  setFrame: (v: View, frame: number[]) => void;
  /** px at each edge the view should keep clear (controls float there); negative lets it run past that edge */
  setInsets: (top: number, right: number, bottom: number, left: number) => void;
  setTheme: (i: number) => Promise<void>;
  /** LCD screen (lcd layout only): draw on `canvas`, then call `update()`; or show another texture */
  lcd: { canvas: HTMLCanvasElement; update: () => void; setTexture: (t: THREE.Texture) => void; inView: () => boolean } | null;
  lights: CabinetLights;
  /** draw the whole scene once, also what the camera doesn't see, so that nothing is built during play */
  prepare: () => void;
  tick: (t: number) => void;
}

function panelMat(foil: boolean, table = false) {
  const tex = new THREE.CanvasTexture(document.createElement('canvas'));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const mat = laminate(tex, foil);
  if (table) {
    mat.roughness = 0.52;
    mat.specularIntensity = 0.2;
    mat.clearcoat = 0.065;
    mat.clearcoatRoughness = 0.48;
    mat.envMapIntensity = 0.12;
  }
  return { tex, mat };
}

function setCanvas(tex: THREE.CanvasTexture, c: HTMLCanvasElement) {
  tex.image = c;
  tex.needsUpdate = true;
}

// Batch fixed siblings only. Never bake the transforms of switches, hit
// volumes or optical elements into the cabinet. Keep the parent's culling area.
function batchFixed(parent: THREE.Object3D, names: string[]) {
  const groups = new Map<THREE.Material, THREE.Mesh[]>();
  for (const part of parent.children) {
    if (!(part instanceof THREE.Mesh) || !names.includes(part.name)) continue;
    const group = groups.get(part.material) ?? [];
    group.push(part);
    groups.set(part.material, group);
  }
  for (const [material, parts] of groups) {
    if (parts.length < 2) continue;
    const geometries = parts.map(part => {
      part.updateMatrix();
      const g = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
      return g.applyMatrix4(part.matrix);
    });
    const geometry = mergeGeometries(geometries);
    if (!geometry) continue;
    const merged = new THREE.Mesh(geometry, material);
    merged.name = parts.map(part => part.name).join('+');
    parent.remove(...parts);
    parent.add(merged);
  }
}

export async function buildCabinet(canvas: HTMLCanvasElement, tapes: HTMLCanvasElement[], pays: PayTable, skin: Skin): Promise<Cabinet> {
  const isLcd = skin.layout === 'lcd';
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  const scene = new THREE.Scene();
  scene.environment = hall(renderer);
  const camera = new THREE.PerspectiveCamera(28, 1, 10, 8000);
  scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  const key = new THREE.DirectionalLight(0xffffff, 1.4);
  key.position.set(-520, 380, 420);
  scene.add(key);

  const frameMat = new THREE.MeshStandardMaterial({ color: '#ddd' });
  const chrome = new THREE.MeshStandardMaterial({ color: '#dcdde2', metalness: 1, roughness: 0.105 });
  const black = mouldedABS();

  // Original design dimensions in mm. Keep the drum cavity clear to z = -256.
  const graphite = new THREE.MeshStandardMaterial({ color: '#40424a', metalness: 0.26, roughness: 0.34 });
  const block = (id: string, mat: THREE.Material, w: number, h: number, d: number,
    x: number, y: number, z: number, radius = 2, parent: THREE.Object3D = scene) => {
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, radius), mat);
    mesh.name = id;
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };
  const brass = new THREE.MeshStandardMaterial({
    color: '#fac575', metalness: 0.88, roughness: 0.22, emissive: '#48260c',
  });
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
    const exposure = { value: 0 };
    const backlight = { value: 0.8 };
    const mat = new THREE.ShaderMaterial({
      vertexShader: REEL_VERT,
      fragmentShader: REEL_FRAG,
      uniforms: { map: { value: tex }, rowLight: { value: rowLight }, exposure, backlight, keyDir: { value: keyView }, ambient: { value: 0.35 }, rowAngle: { value: (Math.PI * 2) / DIM.symbols }, axisY: { value: 0 }, axisZ: { value: axisZ } },
    });
    const mesh = new THREE.Mesh(reelGeometry(R, DIM.tapeWidth), mat);
    mesh.position.set((i - 1) * DIM.reelPitchX, 0, axisZ);
    scene.add(mesh);
    reels.push(mesh);
    reelUniforms.push({ rowLight, exposure, backlight });
  });
  const box = new THREE.Mesh(new THREE.BoxGeometry(300, 240, 10), new THREE.MeshBasicMaterial({ color: 0x050505 }));
  box.position.set(0, 0, axisZ - R - 20);
  scene.add(box);

  // --- printed panels
  const foil = skin.id === 'm1' || skin.id === 'm2';
  const panels = { top: panelMat(foil), pay: panelMat(foil, true), reel: panelMat(foil), lower: panelMat(foil, isLcd) };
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
  const frustum = new THREE.Frustum();
  const projection = new THREE.Matrix4();
  const sees = (mesh: THREE.Mesh) =>
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)).intersectsObject(mesh);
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
    // Stepped reveal around the existing artwork. Keep the active pixels clear.
    const bezel = new THREE.Shape();
    roundedRect(bezel, -w / 2 - 7, -h / 2 - 7, w + 14, h + 14, 6);
    const opening = new THREE.Path();
    roundedRect(opening, -w / 2 - 2, -h / 2 - 2, w + 4, h + 4, 2);
    bezel.holes.push(opening);
    const surround = new THREE.Mesh(new THREE.ExtrudeGeometry(bezel, {
      depth: 10, bevelSize: 1, bevelThickness: 1, bevelSegments: 2,
    }), [graphite, frameMat]);
    surround.name = 'LCD.bezel';
    for (const side of [-1, 1]) {
      block('LCD.foilV.' + side, brass, 1.8, h + 9, 2, side * (w / 2 + 5), screen.position.y, 9);
      block('LCD.foilH.' + side, brass, w + 11, 1.8, 2, 0, screen.position.y + side * (h / 2 + 5), 9);
    }
    surround.position.copy(screen.position).setZ(-1);
    scene.add(surround);
    screen.name = 'LCD.screen';
    const lcdGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      glazing(1.49, 0.085),
    );
    lcdGlass.position.copy(screen.position).setZ(7);
    lcdGlass.name = 'LCD.glass';
    lcdGlass.material.depthWrite = false;
    scene.add(lcdGlass);
    const screenMat = screen.material;
    lcd = { canvas: c, update: () => (tex.needsUpdate = true), setTexture: (t) => ((screenMat.map = t), (screenMat.needsUpdate = true)), inView: () => sees(screen) };
  }
  block('PRINT.lowerBack', black, 352, 107, 19, 0, -265, 11, 4);
  plane(Y.lower, panels.lower.mat, 21);
  for (const side of [-1,1]) {
    block('PRINT.side', chrome, 6, 97, 10, side * 171, -268, 21);
  }
  const surround = new THREE.Shape();
  roundedRect(surround,-121,-66,242,132,9);
  const aperture = new THREE.Path();
  roundedRect(aperture,-118,-63,236,126,7);
  surround.holes.push(aperture);
  const rim = casting(surround,2,0.5,brass);
  rim.name = 'WINDOW.surround';
  rim.position.z = 2;
  scene.add(rim);
  // reel panel with window holes; ExtrudeGeometry UVs are in mm, so remap the texture
  {
    const [y0, y1] = Y.reel;
    const shape = new THREE.Shape();
    roundedRect(shape, -PANEL_W / 2, y0, PANEL_W, y1 - y0, 4);
    for (let i = 0; i < 3; i++) {
      const hole = new THREE.Path();
      roundedRect(hole, (i - 1) * DIM.reelPitchX - DIM.windowW / 2, -DIM.windowH / 2, DIM.windowW, DIM.windowH, 6);
      shape.holes.push(hole);
      // Dark inner return between the print and the rotating drum.
      const reveal = new THREE.Shape();
      const x = (i - 1) * DIM.reelPitchX;
      roundedRect(reveal, x - DIM.windowW / 2 - 2, -DIM.windowH / 2 - 2, DIM.windowW + 4, DIM.windowH + 4, 8);
      reveal.holes.push(hole);
      const liner = new THREE.Mesh(new THREE.ExtrudeGeometry(reveal, { depth: 4, bevelEnabled: false }), black);
      liner.name = 'WINDOW.liner.' + i;
      liner.position.z = -5;
      scene.add(liner);
    }
    const t = panels.reel.tex;
    t.repeat.set(1 / PANEL_W, 1 / (y1 - y0));
    t.offset.set(0.5, -y0 / (y1 - y0));
    const m = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 3, bevelEnabled: false }), [panels.reel.mat, black]);
    m.position.z = -1;
    scene.add(m);
  }
  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(244, 134),
    glazing(1.52, 0.065),
  );
  glass.material.depthWrite = false;
  glass.position.set(0, 0, 9);
  scene.add(glass);

  const lens = new THREE.MeshPhysicalMaterial({ ior: 1.58, roughness: 0.09, clearcoat: 0.65, transparent: true,
    opacity: 0.21, color: '#8593b0', depthWrite: false });
  const illuminate = makeDoor(scene, { chrome, graphite, black, brass, frame: frameMat, lens }, isLcd);
  let gemColor = new THREE.Color();
  const mtx = new THREE.Matrix4();
  for (const y of isLcd ? [Y.pay[0] - 3, Y.reel[0] - 4] : [Y.top[0] - 3, Y.pay[0] - 3, Y.reel[0] - 4]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(PANEL_W + 20, 8, 14), frameMat);
    bar.position.set(0, y, 2);
    bar.name = 'PRINT.separator';
    scene.add(bar);
  }

  // --- lamp: swallow
  const lampMat = new THREE.MeshStandardMaterial({ color: '#2a1a08', emissive: new THREE.Color('#ffb000'), emissiveIntensity: 0, metalness: 0.1, roughness: 0.25, transparent: true, opacity: 0.95 });
  const sw = new THREE.Shape();
  if (skin.lamp === 'lantern') sw.absellipse(0, 0, 0.72, 0.95, 0, Math.PI * 2, false, 0);
  else swallowPath(sw);
  const lamp = new THREE.Mesh(new THREE.ExtrudeGeometry(sw, { depth: 0.18, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.08, bevelSegments: 3 }), [lampMat, brass]);
  lamp.scale.set(26, 26, 26);
  lamp.position.set(-88, -103, 6);
  lamp.rotation.z = 0.15;
  lamp.visible = !!skin.lamp;
  scene.add(lamp);
  if (skin.lamp) {
    const backing = new THREE.Mesh(lamp.geometry, brass);
    backing.name = 'LAMP.rim';
    backing.scale.set(28, 28, 8);
    backing.rotation.copy(lamp.rotation);
    backing.position.copy(lamp.position).setZ(4);
    scene.add(backing);
  }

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
  block('DISPLAY.trim', brass, 166, 45, 4, 35, -101, 4);
  block('DISPLAY.mask', black, 162, 41, 4, 35, -101, 6);
  const disp = (d: SegmentDisplay, x: number, w: number, label: string) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 21), new THREE.MeshBasicMaterial({ map: d.texture, toneMapped: false }));
    m.position.set(x, -106, 8.2);
    const name = legend(label, w, 6);
    name.position.set(x, -90, 8.3);
    scene.add(m, name);
    return m;
  };
  const displays = [
    disp(credit, -23, 30, 'CREDIT'),
    disp(payout, 19, 30, 'PAYOUT'),
    disp(games, 75, 50, 'GAME'),
  ];
  const smoke = lens.clone();
  smoke.opacity = 0.09;
  smoke.color.set('#211b23');
  block('DISPLAY.lens', smoke, 160, 39, 1, 35, -101, 9);
  for (const y of [-211, -317]) {
    block('PRINT.trim.' + y, frameMat, 355, 7, 22, 0, y, 13, 3);
  }
  block('STATUS.mask', black, 40, 102, 3, -145, 8, 4);
  for (const sx of [-1, 1]) {
    block('WINDOW.baffle.' + sx, black, 7, 131, 60, sx * 40, 0, -31);
  }
  // Cast console section in the YZ plane. The top rises to the back glass,
  // the front lip supports the switch plate along its entire width.
  const section = new THREE.Shape();
  section.moveTo(0,-128.5);
  section.lineTo(-78,-142.5);
  section.quadraticCurveTo(-85,-144,-86,-148);
  section.lineTo(-93,-195);
  section.quadraticCurveTo(-94,-205,-80,-207);
  section.lineTo(0,-211);
  section.closePath();
  const consoleBody = casting(section,383,2,graphite);
  consoleBody.name = 'DECK.cast';
  consoleBody.rotation.y = Math.PI/2;
  consoleBody.position.x = -191.5;
  scene.add(consoleBody);
  const deck = new THREE.Group();
  deck.position.set(0,-173,90);
  deck.rotation.x = -0.145;
  scene.add(deck);
  const fascia = (id:string, mat:THREE.Material, width:number, height:number, z:number, r:number) => {
    const shape = new THREE.Shape();
    roundedRect(shape,-width/2,-height/2,width,height,r);
    const piece = casting(shape,2,1.4,mat);
    piece.name = 'DECK.' + id;
    piece.position.z = z;
    deck.add(piece);
    return piece;
  };
  // A convex lower edge and swept ends surround a single smoked stop bank.
  const lacquer = new THREE.MeshPhysicalMaterial({color:'#090b13',roughness:0.22,
    clearcoat:0.52,clearcoatRoughness:0.17,envMapIntensity:0.13});
  fascia('rim',chrome,397,64,0,16);
  fascia('face',lacquer,392,59,2,14);
  const outline = new THREE.Shape();
  outline.moveTo(-109,19);
  outline.bezierCurveTo(-108,31,108,31,109,19);
  outline.bezierCurveTo(110,-3,98,-20,76,-23);
  outline.quadraticCurveTo(0,-31,-76,-23);
  outline.bezierCurveTo(-98,-20,-110,-3,-109,19);
  const stopPower = new THREE.Vector3();
  const bank = casting(outline,3,1.4,stopBank(stopPower));
  bank.position.z = 5;
  bank.name = 'DECK.stopBank';
  deck.add(bank);
  const lever = new THREE.Group();
  const arm = 59;
  const deckMat = switchPlate(lever, arm);
  for (const sign of [-1,1]) {
    const wing = new THREE.Shape();
    wing.moveTo(99*sign,-26);
    wing.quadraticCurveTo(159*sign,-26,190*sign,-12);
    wing.lineTo(190*sign,14);
    wing.quadraticCurveTo(187*sign,23,172*sign,24);
    wing.lineTo(114*sign,24);
    wing.quadraticCurveTo(128*sign,-5,99*sign,-26);
    const cheek = casting(wing,2,1.5,deckMat);
    cheek.name = 'DECK.wing';
    cheek.position.z = 5;
    deck.add(cheek);
  }
  const shelf = new THREE.Group();
  shelf.rotation.x = -Math.PI/2 + Math.atan(14/78);
  shelf.position.set(0,-133,39);
  scene.add(shelf);
  const top = new THREE.Shape();
  top.moveTo(-193,38);
  top.lineTo(-193,-14);
  top.quadraticCurveTo(-190,-36,-146,-40);
  top.quadraticCurveTo(0,-57,146,-40);
  top.quadraticCurveTo(190,-36,193,-14);
  top.lineTo(193,38);
  top.closePath();
  for (const [mat,z,r] of [[chrome,-4,3],[palmRest(lacquer, isLcd, displays),-1,1.2]] as const) {
    const plate = casting(top,2,r,mat);
    plate.position.z = z;
    plate.name = 'DECK.palm';
    shelf.add(plate);
  }
  const recess = new THREE.Shape();
  roundedRect(recess,-63,-22,126,44,20);
  const pad = casting(recess,2,1.5,graphite);
  pad.position.set(13,-5,2);
  shelf.add(pad);
  const rubber = new THREE.MeshStandardMaterial({color:0x17181e, roughness:0.82});
  block('DECK.grip',rubber,107,30,4,13,-5,4,2,shelf);
  const treads = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.7, 0.7, 22, 6), rubber, 29);
  treads.name = 'DECK.treads';
  for (let i = 0; i < treads.count; i++) {
    treads.setMatrixAt(i, mtx.makeTranslation(13 + (i - 14) * 3.4, -5, 6));
  }
  shelf.add(treads);
  const makeButton = (radius: number, color: string, led: string) => {
    const g = new THREE.Group();
    const r = radius;
    g.add(turned([[r+4,0],[r+4,2],[r+3,4],[r+0.4,4],[r+0.4,0],[0,0]], lacquer));
    g.add(turned([[r+3,3],[r+2.5,4],[r+1,5],[r+0.5,4]],chrome));
    const ledMat = new THREE.MeshPhysicalMaterial({ color, emissive: led, emissiveIntensity: 0,
      roughness: 0.29, clearcoat: 0.82, clearcoatRoughness: 0.15, envMapIntensity: 0.31 });
    ledMat.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
        float facing = saturate(dot(normal,normalize(vViewPosition)));
        totalEmissiveRadiance *= 0.34 + 0.43 * facing * facing;
      `);
    };
    const cap = new THREE.Group();
    cap.name = 'cap';
    cap.position.z = 5;
    cap.add(turned([[r,-4],[r,0.6],[r-0.35,1.35],[r-1,2],[r-3,2.6],[r-7,2.9],[0,3]], ledMat));
    // Retain a generous touch target even on the slim bezels.
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(25,25,7,24),new THREE.MeshBasicMaterial({visible:false}));
    hit.rotation.x = Math.PI/2;
    hit.position.z = 4;
    g.add(hit);
    g.add(cap);
    return { g, cap, ledMat };
  };
  const stopButtons: THREE.Group[] = [];
  const stopLeds: THREE.MeshStandardMaterial[] = [];
  [-54, 0, 54].forEach((x, i) => {
    const { g, ledMat } = makeButton(16, '#840016', '#ff1e2e');
    g.name = 'INPUT.stop.' + i;
    g.position.set(x, 0, 9);
    deck.add(g);
    stopButtons.push(g);
    stopLeds.push(ledMat);
  });
  const bet = makeButton(19, '#ce4408', '#ff8a00');
  bet.g.position.set(-92, -7, 1);
  shelf.add(bet.g);
  const max = legend('MAX BET', 26, 8, '#311003');
  max.position.z = 3.2;
  bet.cap.add(max);
  if (!isLcd) {
    const bezel = new THREE.Shape();
    roundedRect(bezel, -27.5, -21.5, 55, 43, 4);
    const slit = new THREE.Path();
    roundedRect(slit, -3.5, -18, 7, 36, 2);
    bezel.holes.push(slit);
    const entry = casting(bezel, 7, 1, chrome, 5);
    entry.name = 'INPUT.slot';
    entry.position.set(137, -1, 3);
    shelf.add(entry);
    block('INPUT.slit', black, 10, 39, 1, 137, -1, 3, 0.4, shelf);
    for (const sx of [-1, 1]) {
      const guide = block('INPUT.guide.' + sx, chrome, 10, 38, 16 + sx * 6, 137 + sx * 10, -1, 14 + sx * 3, 4, shelf);
      guide.rotation.y = sx * 0.28;
    }
  } else {
    block('INPUT.counter', black, 68, 40, 9, 129, 0, 4, 4, shelf);
    const count = turned([[14,0],[14,5],[12,8],[0,8]], chrome);
    count.position.set(129, 0, 8);
    const label = legend('計数', 19, 9, '#111216');
    label.position.set(129, 0, 16.2);
    shelf.add(count, label);
  }
  const lock = new THREE.Group();
  lock.position.set(143, 0, 8);
  lock.add(turned([[16,0],[16,3],[14,5],[0,5]], chrome),
    turned([[12,5],[11,6],[0,6]], black), turned([[10,6],[9,7],[0,7]], graphite));
  block('LOCK.keyway', black, 3, 14, 1, 0, 0, 7.5, 0.4, lock);
  deck.add(lock);
  const socket = new THREE.Group();
  socket.position.set(-143, 0, 8);
  socket.scale.set(0.81,0.81,0.86);
  socket.add(turned([[27,0],[26,5],[22,8],[17,9],[0,8]], chrome));
  socket.add(turned([[21,7],[20,11],[16,12],[18,14],[16,17],[12,18],[13,20],[10,23],[0,23]], rubber));
  deck.add(socket);
  lever.position.set(-143, 0, 16);
  deck.add(lever);
  const stick = turned([[4,0],[4,53],[0,53]], chrome);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(18, 40, 28),
    new THREE.MeshPhysicalMaterial({ color: '#07080b', clearcoat: 1, roughness: 0.17 }));
  knob.position.z = arm;
  lever.add(stick, knob);
  const leverHit = new THREE.Mesh(new THREE.SphereGeometry(30, 8, 8), new THREE.MeshBasicMaterial({ visible: false }));
  leverHit.position.set(0, 0, 55);
  lever.add(leverHit);

  // Lower pan, drainage grooves and return apron. Local Y=0 is the underside.
  const pan = new THREE.Group();
  pan.name = 'BASE.pan';
  pan.position.y = envelope.bottom;
  scene.add(pan);
  const reach = isLcd ? 91 : 121;
  block('BASE.back',black,380,66,30,0,33,13,5,pan);
  block('BASE.sill',chrome,355,4,32,0,65,18,2,pan);
  const contour = (p: THREE.Shape, inset: number, reverse: boolean) => {
    const half = 201-inset, lip = reach-inset, sign = reverse ? -1 : 1;
    p.lineTo(-sign*half,-22);
    p.lineTo(-sign*half,-lip+33);
    p.quadraticCurveTo(-sign*half,-lip,-sign*146,-lip);
    p.quadraticCurveTo(0,-lip-10,sign*146,-lip);
    p.quadraticCurveTo(sign*half,-lip,sign*half,-lip+33);
    p.lineTo(sign*half,-22);
  };
  const height = isLcd ? 25 : 31;
  for (const [id,mat,y,d,inset] of [
    ['basin',black,2,9,0],['apron',frameMat,10,height-11,15],
    ['bead',chrome,height,2,15],['rim',black,height+3,4,15],
  ] as const) {
    const path = new THREE.Shape();
    path.moveTo(-201,-22);
    contour(path,0,false);
    if(inset) contour(path,inset,true);
    path.closePath();
    const part = casting(path,d,1.5,mat);
    part.name = 'BASE.' + id;
    part.rotation.x = -Math.PI/2;
    part.position.y = y;
    pan.add(part);
  }
  const ribs = new THREE.InstancedMesh(new RoundedBoxGeometry(3,3,reach-56,1,1),graphite,39);
  for(let i=0;i<ribs.count;i++) ribs.setMatrixAt(i,mtx.makeTranslation((i-19)*8,13,(reach+18)/2));
  pan.add(ribs);
  if (!isLcd) {
    block('BASE.divider',black,6,24,78,-130,23,68,3,pan);
    block('BASE.pocket',black,49,6,66,-157,14,68,3,pan);
  }
  if (!isLcd) {
    const flange = new THREE.Shape();
    roundedRect(flange,-49,-15,98,30,5);
    const mouth = new THREE.Path();
    roundedRect(mouth,-44,-11,88,22,3);
    flange.holes.push(mouth);
    const outlet = casting(flange,11,0.85,chrome,4);
    outlet.name = 'BASE.spout';
    outlet.position.set(0,46,32);
    pan.add(outlet);
    block('BASE.outlet',new THREE.MeshBasicMaterial({color:0x050508}),90,24,1,0,46,32.6,0.4,pan);
    block('BASE.chute',graphite,85,2,17,0,36,41,0.8,pan).rotation.x = 0.16;
    block('BASE.hood',graphite,100,6,25,0,60,44,3,pan);
  }
  // Punch each vent through the face sheet. A common dark backing sits
  // behind both banks, so the reveal is visible even at oblique angles.
  const grille = new THREE.Shape();
  roundedRect(grille, -187, -30, 374, 60, 4);
  for (const side of [-1, 1]) {
    const angle = side * 0.3;
    for (let i = 0; i < 18; i++) {
      const slot = new THREE.Path();
      const x = side * (66 + i * 5.5);
      const points = [[-1.65,-11],[1.65,-11],[1.65,11],[-1.65,11]];
      slot.setFromPoints(points.map(([u,v]) => new THREE.Vector2(
        x + u*Math.cos(angle) - v*Math.sin(angle), 15 + u*Math.sin(angle) + v*Math.cos(angle),
      )));
      grille.holes.push(slot);
    }
  }
  const vents = casting(grille, 3, 0.35, grilleFinish(graphite, !isLcd), 3);
  vents.name = 'BASE.grille';
  vents.position.set(0,33,29);
  pan.add(vents);

  batchFixed(scene, ['WINDOW.liner.0', 'WINDOW.liner.1', 'WINDOW.liner.2', 'WINDOW.baffle.-1', 'WINDOW.baffle.1',
    'DISPLAY.mask', 'STATUS.mask', 'DISPLAY.trim', 'WINDOW.surround', 'PRINT.side', 'PRINT.separator',
    'PRINT.trim.-211', 'PRINT.trim.-317', 'LCD.foilV.-1', 'LCD.foilV.1', 'LCD.foilH.-1', 'LCD.foilH.1']);
  batchFixed(deck, ['DECK.wing']);
  batchFixed(shelf, ['INPUT.slot', 'INPUT.guide.-1', 'INPUT.guide.1']);
  batchFixed(pan, ['BASE.back', 'BASE.divider', 'BASE.pocket', 'BASE.rim', 'BASE.basin',
    'BASE.sill', 'BASE.bead', 'BASE.spout', 'BASE.hood', 'BASE.chute']);

  // --- theme
  const setTheme = async (i: number) => {
    const t = skin.themes[i];
    frameMat.color.set(t.frame.color);
    frameMat.metalness = t.frame.metalness;
    frameMat.roughness = t.frame.roughness;
    deckMat.color.set(t.deck.color).multiplyScalar(0.52);
    deckMat.metalness = t.deck.metalness;
    deckMat.roughness = Math.max(0.32, t.deck.roughness);
    gemColor = new THREE.Color(t.gem);
    for (const pnl of Object.values(panels)) pnl.mat.emissiveIntensity = t.glow * 0.84;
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
  // aim view: the three windows across the width, with room above for the navigation and the stops below
  const frames: Partial<Record<View, number[]>> = {};
  const aimFrame = (w: number, h: number) => (w > h ? [256, 352, -75] : [256, 318, -58]); // a wide picture also shows the lever
  let insets = [0, 0, 0, 0];
  const control = new ViewControl();
  const aim = () => {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    camera.aspect = w / h;
    // the LCD layout's close view keeps the screen in frame
    const focus = isLcd ? [414, 662, 68] : [438, 407, -50];
    const [targetW, targetH, cy] = control.tray ? [450, 250, -338] : view === 'aim' ? aimFrame(w, h) : frames[view] ?? (view === 'focus' ? focus : [FULL_WIDTH, Y.top[1] - Y.tray[0] + 90, (Y.top[1] + Y.tray[0]) / 2]);
    const vfov = (camera.fov * Math.PI) / 180;
    const [top, right, bottom, left] = insets;
    // fit the frame into the clear area, then slide the picture so that area is its centre
    const fitW = (targetW * w) / Math.max(1, w - left - right);
    const fitH = (targetH * h) / Math.max(1, h - top - bottom);
    const d = Math.max(fitW / 2 / (Math.tan(vfov / 2) * camera.aspect), fitH / 2 / Math.tan(vfov / 2));
    if (insets.some(Boolean)) camera.setViewOffset(w, h, (right - left) / 2, (bottom - top) / 2, w, h);
    else camera.clearViewOffset();
    control.aim(camera,cy,d,h);
  };
  const resize = () => {
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    aim();
  };
  const setDensity = (limit: number) => {
    const ratio = Math.min(window.devicePixelRatio, limit);
    if (ratio !== renderer.getPixelRatio()) renderer.setPixelRatio(ratio);
  };
  const setInsets = (...px: [number, number, number, number]) => ((insets = px), aim());
  resize();
  const setView = (v: View) => {
    control.reset();
    view = v;
    resize();
  };

  const lights = new CabinetLights();
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const tick = (t: number) => {
    for (let i = 0; i < 3; i++) stopPower.setComponent(i, stopLeds[i].emissiveIntensity);
    lights.frame(t, gemColor, reelUniforms, calm.matches);
    illuminate(t, lights, calm.matches);
  };
  const prepare = () => {
    const culled: THREE.Object3D[] = [];
    scene.traverse((o) => {
      if (!o.frustumCulled) return;
      culled.push(o);
      o.frustumCulled = false;
    });
    renderer.render(scene, camera);
    for (const o of culled) o.frustumCulled = true;
  };
  const setFrame = (v: View, frame: number[]) => ((frames[v] = frame), resize());
  return { scene, camera, renderer, reels, reelUniforms, lamp: lampMat, stopButtons, stopLeds, betButton: bet.g, betLed: bet.ledMat, lever, leverHit, credit, payout, games, lamps, control, aim, setDensity, resize, setView, setFrame, setInsets, setTheme, lcd, lights, prepare, tick };
}
