import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';

const inspect = process.argv.includes('--inspect');
const seed = Number(process.env.SEED ?? 31);
const portrait = process.argv.includes('--portrait');
const ui = process.argv.includes('--ui');
if ([inspect, portrait, ui].filter(Boolean).length > 1) throw Error('Choose one capture mode');
const theme = Number(process.env.THEME ?? 0);
const dir = 'out/cabinet/' + (process.argv[2] ?? 'current');
await mkdir(dir, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--enable-unsafe-swiftshader'] });
try {
  for (const m of process.env.MACHINE ? [process.env.MACHINE] : ['m1', 'm2', 'm3']) {
    const page = await browser.newPage({
      viewport: portrait ? { width: 390, height: 844 } : ui ? { width: 1366, height: 850 } : { width: 800, height: 1000 },
    });
    page.setDefaultTimeout(120000);
    await page.addInitScript((theme) => {
      localStorage.setItem('rs.theme', String(theme));
      localStorage.setItem('rs.theme.m2', String(theme));
    }, theme);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error' && /WebGL|shader|mismatch/i.test(msg.text())) errors.push(msg.text());
    });
    page.on('close', () => {
      if (errors.length) {
        console.error(errors);
        process.exitCode = 1;
      }
    });
    await page.route('**/src/front/main.ts*', async (route) => {
      const response = await route.fetch();
      const body = (await response.text())
        .replace('requestAnimationFrame(loop)', 'window.stepFrame = loop')
        .replace('glide(0.2)', 'glide(1)')
        .replace('cab.tick(t)', 'cab.tick(window.captureTime ?? 0)')
        .replace('cab.renderer.render(', 'window.cab = cab; cab.renderer.render(');
      await route.fulfill({ response, body });
    });
    await page.goto(`http://localhost:${process.env.PORT ?? 5193}/?m=${m}&seed=${seed}&set=6&wait=0&soundlog=1`, {
      waitUntil: 'commit',
    });
    // The first frame, which publishes `cab`, comes after the loading screen has prepared the scene.
    await page.waitForFunction(() => 'cab' in window && 'stepFrame' in window);
    if (!ui && !portrait) {
      // Compare only the cabinet, keeping the original 800 × 1000 render area.
      await page.addStyleTag({ content: '#ui-root { display: none }' });
      await page.evaluate(() =>
        (window as unknown as { cab: import('../src/front/cabinet.ts').Cabinet }).cab.setInsets(0, 0, 0, 0),
      );
    }
    if (ui) {
      await page.screenshot({ path: `${dir}/${m}-notice.png` });
      await page.click('#notice-ok');
      await page.screenshot({ path: `${dir}/${m}-play.png` });
      const click = (name: string) => page.getByRole('button', { name, exact: true }).click({ timeout: 10000 });
      await click('オート');
      await click('オート中');
      await click('視点');
      for (const name of ['全体', '台上', '拡大']) await page.getByRole('radio', { name, exact: true }).click();
      await click('視点');
      await page.evaluate(() => (window as unknown as { stepFrame(): void }).stepFrame());
      await click('データ');
      await page.getByRole('tab', { name: '当たり' }).click();
      const keys = page.getByRole('group', { name: 'カウンター操作' });
      for (const name of ['メニュー', '次へ', '前へ', '決定', '戻る', '呼出', '呼出']) {
        await keys.getByRole('button', { name, exact: true }).click();
        await page.evaluate(() => (window as unknown as { stepFrame(): void }).stepFrame());
      }
      await page.screenshot({ path: `${dir}/${m}-data.png` });
      await click('データを閉じる');
      await click('設定');
      await page.locator('#set-level').press('ArrowLeft', { timeout: 10000 });
      await page.screenshot({ path: `${dir}/${m}-settings.png` });
      await page.close();
      continue;
    }
    // Measure the assembled solid parts in world space, excluding the separate
    // counter, invisible picking volumes and optical spill.
    const extents = await page.evaluate(() => {
      const { cab } = window as unknown as { cab: import('../src/front/cabinet.ts').Cabinet };
      cab.scene.updateMatrixWorld(true);
      const min = [Infinity, Infinity, Infinity],
        max = [-Infinity, -Infinity, -Infinity];
      for (const part of cab.scene.children) {
        if (part.name === 'CTR' || part.name === 'DOOR.spill') continue;
        part.traverseVisible((obj) => {
          if (obj === cab.leverHit || !('geometry' in obj)) return;
          const mesh = obj as import('three').Mesh;
          // Rotating a local bounding box overstates the drum depth. Transform
          // each vertex instead, including the per-instance matrix for lenses.
          const point = obj.position.clone();
          const matrix = obj.matrixWorld.clone();
          const instances = 'isInstancedMesh' in mesh ? (mesh as import('three').InstancedMesh) : null;
          const positions = mesh.geometry.getAttribute('position');
          for (let j = 0; j < (instances?.count ?? 1); j++) {
            if (instances) {
              instances.getMatrixAt(j, matrix);
              matrix.premultiply(obj.matrixWorld);
            }
            for (let v = 0; v < positions.count; v++) {
              point.fromBufferAttribute(positions, v).applyMatrix4(matrix);
              for (let i = 0; i < 3; i++) {
                min[i] = Math.min(min[i], point.getComponent(i));
                max[i] = Math.max(max[i], point.getComponent(i));
              }
            }
          }
        });
      }
      return { min, max, box: [cab.chassis.bottom, cab.chassis.rear, cab.chassis.top] };
    });
    console.log(m, extents);
    if (
      extents.min.some((v, i) => Math.abs(v - [-237.5, extents.box[0], extents.box[1]][i]) > 0.01) ||
      Math.abs(extents.max[0] - 237.5) > 0.01 ||
      Math.abs(extents.max[1] - extents.box[2]) > 0.01
    ) {
      throw new Error('Cabinet exceeds or falls short of the design envelope');
    }
    const firstBuild = process.argv.includes('--v1-camera');
    const originalCamera = process.argv.includes('--original-camera');
    for (const view of ['focus', 'full', 'side'] as const) {
      const png = await page.evaluate(
        ({ view, originalCamera, firstBuild }) => {
          const cab = (window as unknown as { cab: import('../src/front/cabinet.ts').Cabinet }).cab;
          if (view !== 'side') cab.setView(view);
          if (firstBuild && view !== 'side') {
            const [w, h, cy] = view === 'full' ? [464, 960, -35] : cab.lcd ? [330, 600, 68] : [330, 340, -45];
            const d = Math.max(w / cab.camera.aspect, h) / (2 * Math.tan((cab.camera.fov * Math.PI) / 360));
            cab.camera.position.set(0, cy + d * 0.12, d);
            cab.camera.lookAt(0, cy, 0);
          }
          if (view === 'full' && originalCamera) {
            // b2549a3 used a 930 mm vertical span at the 800 × 1000 reference viewport.
            const d = 465 / Math.tan((cab.camera.fov * Math.PI) / 360);
            cab.camera.position.set(0, -35 + d * 0.12, d);
            cab.camera.lookAt(0, -35, 0);
          }
          if (view === 'side') {
            cab.camera.position.x = 950;
            cab.camera.lookAt(0, -35, -80);
          }
          cab.renderer.render(cab.scene, cab.camera);
          return cab.renderer.domElement.toDataURL().split(',')[1];
        },
        { view, originalCamera, firstBuild },
      );
      await writeFile(`${dir}/${m}-${view}.png`, Buffer.from(png, 'base64'));
    }
    if (inspect) {
      await page.click('#notice-ok');
      const shots = await page.evaluate((machine) => {
        const runtime = window as unknown as {
          cab: import('../src/front/cabinet.ts').Cabinet;
          stepFrame(): void;
          captureTime: number;
          __soundLog: { cue: string; t: number }[];
          __last: { shown: number[]; stops: number[]; pay: number };
        };
        const { cab } = runtime;
        const stepFrame = () => {
          runtime.captureTime = performance.now();
          runtime.stepFrame();
        };
        const { renderer: r, camera: c, scene: s } = cab;
        const images: Record<string, string> = {};
        const take = (name: string, x: number, y: number, z: number, ty: number, tz = 0, tx = 0) => {
          c.position.set(x, y, z);
          c.lookAt(tx, ty, tz);
          r.render(s, c);
          images[name] = r.domElement.toDataURL().split(',')[1];
        };
        take('profile', 1950, 100, 120, 0, -80);
        take('above', 330, 940, 820, -65);
        take('panel', -112, -140, 652, -265);
        take('deck', 139, 40, 501, -159, 61);
        take('entry', 193, 62, 204, -125, 39, 127);
        take('reflection', 32, 128, 291, -128, 39, 32);
        take('window', -43, 41, 356, 0);
        take('lit', 321, 116, 237, 21, 40, 206);
        // machine #1 has no side lamps
        const attr = (s.getObjectByName('DOOR.prisms') as import('three').InstancedMesh | undefined)?.instanceColor;
        attr?.array.fill(0);
        if (attr) attr.needsUpdate = true;
        take('off', 321, 116, 237, 21, 40, 206);
        cab.tick(0);
        cab.setView('focus');
        const gl = r.getContext(),
          times = [];
        for (let i = 0; i < 64; i++) {
          const start = performance.now();
          r.render(s, c);
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
          if (i >= 3) times.push(performance.now() - start);
        }
        times.sort((a, b) => a - b);
        const stats = { ...r.info.render, median: times[30], p95: times[57] };
        let now = 10000;
        performance.now = () => now;
        const key = (key: string) => {
          const e = new KeyboardEvent('keydown', { key });
          Object.defineProperty(e, 'timeStamp', { value: now });
          window.dispatchEvent(e);
        };
        key('b');
        now += 35;
        stepFrame();
        take('bet', 139, 40, 501, -159, 61);
        key(' ');
        for (const dt of [60, 810, 80]) {
          now += dt;
          stepFrame();
          take('spin' + now, 0, 47, 702, -65);
        }
        const firstPress = now;
        for (const k of ['j', 'k', 'l']) {
          key(k);
          for (const dt of [34, 58, 138]) {
            now += dt;
            stepFrame();
            if (k === 'j') take('cap' + (now - firstPress), 139, 40, 501, -159, 61);
          }
          take('stop' + k, 0, 47, 702, -65);
        }
        if (!runtime.__last) {
          now += 170;
          stepFrame();
        }
        const result = runtime.__last;
        if (!result || !result.stops || String(result.shown) !== String(result.stops)) throw Error('Stop mismatch');
        const settled = now;
        const medals = [];
        for (const dt of [110, 430, 700, 800, 1220]) {
          while (now < settled + dt) {
            now = Math.min(now + 40, settled + dt);
            stepFrame();
          }
          medals.push((s.getObjectByName('BASE.medals') as import('three').InstancedMesh | undefined)?.count ?? 0);
          take('effect' + dt, 0, 40, 1070, -62);
          if (dt === 430) take('reflectedPay', 32, 128, 291, -128, 39, 32);
          take('tray' + dt, 60, -79, 543, -329, 70);
        }
        const log = JSON.parse(localStorage.getItem(machine === 'm1' ? 'rs.session' : 'rs.session.' + machine) ?? '{}').log;
        if (!log) throw Error('No saved presses');
        return { images, stats, result, medals, log, sound: runtime.__soundLog };
      }, m);
      console.log(m, shots.stats, shots.result, shots.log, shots.medals);
      await writeFile(
        `${dir}/${m}.json`,
        JSON.stringify(
          { stats: shots.stats, result: shots.result, log: shots.log, medals: shots.medals, sound: shots.sound },
          null,
          2,
        ),
      );
      for (const [name, png] of Object.entries(shots.images))
        await writeFile(`${dir}/${m}-${name}.png`, Buffer.from(png, 'base64'));
    }
    if (portrait) {
      await page.click('#notice-ok');
      const points = await page.evaluate(() => {
        const { cab } = window as unknown as { cab: import('../src/front/cabinet.ts').Cabinet };
        cab.setView('focus');
        cab.camera.updateMatrixWorld();
        const rect = cab.renderer.domElement.getBoundingClientRect();
        return [cab.betButton, cab.leverHit, ...cab.stopButtons].map((obj) => {
          const p = obj.getWorldPosition(obj.position.clone()).project(cab.camera);
          return { x: rect.left + ((p.x + 1) * rect.width) / 2, y: rect.top + ((1 - p.y) * rect.height) / 2 };
        });
      });
      for (const [i, p] of points.entries()) {
        await page.mouse.click(p.x, p.y);
        if (i === 1) await page.waitForTimeout(1200);
      }
      await page.waitForTimeout(500);
      await page.evaluate(() => (window as unknown as { stepFrame(): void }).stepFrame());
      await page.waitForFunction(() => '__last' in window, undefined, { timeout: 5000 });
      const last = await page.evaluate(() => (window as unknown as { __last: { shown: number[]; stops: number[] } }).__last);
      if (!last.stops || String(last.shown) !== String(last.stops)) throw Error('Stop mismatch');
      console.log(m, last);
    }
    await page.close();
  }
} finally {
  await browser.close();
}
