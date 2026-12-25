import * as T from 'three';
import type { HallLook, Kit, Site } from '../hall.ts';
import { lender } from '../hall-lender.ts';
import { beforeMachine, UNIT } from './ball-unit.ts';
import { FRAME as F } from './chassis.ts';

/**
 * The island a pachinko machine stands in (docs/research/hall.md): a deep steel ledge that carries the counting trays
 * and cups, the machine flush in the wall with its door before it, the lending unit at its left, a board with a
 * charging socket up to the next machine, and the counter over it. Built once and repeated by hall.ts, so nothing here
 * can differ from machine to machine or follow the play.
 */
const PITCH = 620;
/** the ledge's front edge */
const LEDGE = 256;

export function pachiSite(title: string): Site {
  return {
    top: F.top, bottom: F.bottom, width: 2 * F.half, pitch: PITCH, lender: UNIT,
    reach: LEDGE + 10, stool: 90, bay: (kit) => bay(kit, title), before: beforeMachine, cup: { x: 30, z: 204 }, banner: 'PACHINKO',
  };
}

function bay(k: Kit, title: string) {
  const { look, floorY, box, soft, show, stud, matte, add, fascia, filler, plinth, trim, steel, black, joint, pool, sides, fade } = k;
  const { top, bottom, half: X } = F;
  const [x0, x1] = [-PITCH / 2, PITCH / 2];
  /** the board between this machine and the next one's unit */
  const [b0, b1] = [X + 1, PITCH + UNIT.x - 1];
  const mid = (b0 + b1) / 2;

  // --- the ledge: a steel sheet folded over a board, one to a machine, with a lip that keeps balls on it
  const sheet = matte('#9a9ea3', 0.38, 0.72);
  soft(sheet, x0 + 0.6, x1 - 0.6, bottom - 20, bottom, -90, LEDGE, 7);
  soft(sheet, x0 + 0.6, x1 - 0.6, bottom - 2, bottom + 3.4, LEDGE - 9, LEDGE - 1, 2.6);
  soft(black, x0, x1, bottom - 46, bottom - 18, -90, LEDGE - 16, 3);
  box(joint, x1 - 0.7, x1 + 0.7, bottom - 19, bottom - 0.4, -90, LEDGE - 2);
  show(pool, 540, 300, 0, bottom + 0.6, 70).rotation.x = -Math.PI / 2; // under the trays
  // --- under it: boards, a rail for the feet, a hook for a bag
  soft(plinth, x0 + 1.5, x1 - 1.5, floorY + 92, bottom - 46, -60, -40, 2);
  box(joint, x1 - 2, x1 + 2, floorY + 90, bottom - 46, -70, -46);
  show(fade, PITCH, 190, 0, bottom - 141, -39.4);
  const rail = new T.Mesh(new T.CylinderGeometry(13, 13, PITCH, 24).rotateZ(Math.PI / 2), steel);
  rail.position.set(0, floorY + 168, 34);
  add(rail);
  soft(steel, x1 - 12, x1 + 12, floorY + 154, floorY + 182, -42, 30, 4);
  const hook = new T.Mesh(new T.TorusGeometry(15, 3.4, 10, 24, Math.PI * 1.15).rotateY(Math.PI / 2), steel);
  hook.position.set(mid, bottom - 74, LEDGE - 60);
  hook.rotation.x = Math.PI * 0.95;
  add(hook);
  soft(steel, mid - 11, mid + 11, bottom - 50, bottom - 45, LEDGE - 84, LEDGE - 50, 2);

  // --- between machines
  soft(filler, b0, b1, bottom + 1, top - 13, -300, -10, 3);
  show(sides, b1 - b0 - 1, top - bottom - 16, mid, (top + bottom) / 2, -9.4);
  for (const y of [bottom + 26, top - 36]) stud(mid, y, -9);
  socket(k, mid, -236);
  soft(trim, X + 1, b1 + 45, top - 12, top, -300, 10, 5);

  // --- over the machine: a shelf, the board, and the counter that leans out of it
  soft(trim, -X - 1, X + 1, top + 1, top + 11, -300, 26, 4);
  soft(fascia, x0 + 1.5, x1 - 1.5, top + 11, top + 284, -170, -150, 2);
  box(joint, x1 - 2, x1 + 2, top, top + 286, -170, -156);
  for (const [sx, y] of [[-1, 34], [1, 34], [-1, 262], [1, 262]]) stud(sx * (PITCH / 2 - 24), top + y, -149);
  show(pool, 600, 330, 0, top + 92, -149);
  show(fade, PITCH, 60, 0, top + 254, -149.2);
  counter(k, title);

  const unit = lender(look);
  unit.position.set(UNIT.x, UNIT.y, UNIT.z);
  add(unit);
}

/** two charging sockets on a small lit plate */
function socket({ soft, box, show, canvas, black, steel, joint, lit }: Kit, x: number, y: number) {
  soft(black, x - 21, x + 21, y - 52, y + 52, -12, -4, 3.4);
  for (const s of [-1, 1]) {
    soft(steel, x - 11, x + 11, y + s * 13 - 7 + 18, y + s * 13 + 7 + 18, -5, -2.6, 1);
    box(joint, x - 8.4, x + 8.4, y + s * 13 - 4.2 + 18, y + s * 13 + 4.2 + 18, -4, -2.4);
    box(lit('#3a86ff', 1.4), x - 7, x + 7, y + s * 13 + 0.6 + 18, y + s * 13 + 2.6 + 18, -3, -2.2);
  }
  show(lit('#ffffff', 0.9, canvas(160, 200, (g) => {
    g.fillStyle = '#0c0d11';
    g.fillRect(0, 0, 160, 200);
    g.strokeStyle = g.fillStyle = '#7fc4ff';
    g.lineWidth = 9;
    // a plug on its lead
    g.strokeRect(54, 44, 52, 56);
    g.fillRect(64, 18, 9, 26);
    g.fillRect(87, 18, 9, 26);
    g.beginPath();
    g.moveTo(80, 100);
    g.bezierCurveTo(80, 140, 40, 120, 40, 160);
    g.stroke();
    g.font = '700 30px sans-serif';
    g.textAlign = 'center';
    g.fillText('充電', 104, 176);
  })), 32, 40, x, y - 26, -3.6);
}

/** the counter over a machine, showing what it shows while nobody plays: the machine's name. Its figures are stage 5's */
function counter({ look, soft, show, canvas, lit, matte, black, trim, add }: Kit, title: string) {
  const g0 = new T.Group();
  g0.position.set(0, F.top + 92, -96);
  g0.rotation.x = 0.2;
  const [w, h] = [430, 118];
  const put = (o: T.Object3D) => (g0.add(o), o);
  put(soft(black, -w / 2, w / 2, -h / 2, h / 2, -50, 10, 16));
  // a tube of light round the face, brighter at its ends
  const tube = (x0: number, x1: number, y0: number, y1: number, k: number, c = look.cove.color) => put(soft(lit(c, k), x0, x1, y0, y1, 3, 15, 5));
  tube(-w / 2 + 12, w / 2 - 12, h / 2 - 13, h / 2 - 4, 1.5);
  tube(-w / 2 + 12, w / 2 - 12, -h / 2 + 4, -h / 2 + 10, 0.9);
  for (const s of [-1, 1]) {
    put(soft(trim, s * (w / 2 - 34) - 27, s * (w / 2 - 34) + 27, -40, 40, 6, 14, 5));
    for (let i = 0; i < 5; i++) put(soft(lit(i % 2 ? look.lamp : look.cove.color, 1.7), s * (w / 2 - 34) - 20, s * (w / 2 - 34) + 20, -34 + i * 14, -23 + i * 14, 12, 17, 3));
  }
  const face = put(show(lit('#ffffff', 0.62, canvas(1040, 312, (g) => {
    const p = g.createLinearGradient(0, 0, 0, 312);
    p.addColorStop(0, '#03102a');
    p.addColorStop(1, '#0a3a5e');
    g.fillStyle = p;
    g.fillRect(0, 0, 1040, 312);
    // the aurora of the machine, very plainly
    for (let i = 0; i < 90; i++) {
      const x = i * 11.7;
      const y = 120 + 44 * Math.sin(i / 9) + 16 * Math.sin(i / 3.1);
      const q = g.createLinearGradient(0, y - 130, 0, y + 30);
      q.addColorStop(0, 'rgba(40,220,170,0)');
      q.addColorStop(0.8, `rgba(60,235,180,${0.16 + 0.12 * Math.sin(i / 4)})`);
      q.addColorStop(1, 'rgba(60,180,235,0)');
      g.fillStyle = q;
      g.fillRect(x, y - 130, 13, 160);
    }
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.shadowColor = '#00101e';
    g.shadowBlur = 14;
    g.fillStyle = '#f2fbff';
    g.font = '900 128px "Hiragino Sans", "Noto Sans JP", sans-serif';
    g.fillText(title, 520, 138);
    g.shadowBlur = 6;
    g.fillStyle = '#ffd27a';
    g.font = '700 46px "Hiragino Sans", "Noto Sans JP", sans-serif';
    g.fillText('大当り確率　約1/199.8', 520, 256);
  })), 286, 86, 0, 0, 0)) as T.Mesh;
  face.position.z = 11.2;
  put(soft(matte('#08080a', 0.1), -148, 148, -47, 47, 2, 10.6, 3));
  add(g0);
}
