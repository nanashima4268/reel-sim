/**
 * Records what the game really sends to the speakers (after the limiter), and measures it.
 * Server and browser: tools/browser.ts.
 *   node tools/sound-record.ts <m1|m2|m3|p1> <label> [--play "Space +900 1 +300 2 +300 3 +1500"] [--query "seed=31&set=6"]
 * --play as in tools/shot.ts (keys, +<ms>, auto, tap:<name of an object in the scene>), but in real time. Default: auto play for 40 s, then the game is finished by hand and 6 s pass,
 * so the end must be silent. --level and --music are the sound settings (0-10; the loudest level and the first music setting when absent).
 * --before: JavaScript to run in the page first (p1: fill the trays, turn the handle).
 * Writes out/sound/<label>.wav and <label>.json (the cue log) and prints the peak, clipped samples, the level after the end.
 * Checks that the decoded files start at once: the first 8 ms of every operation sound must not be silent.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import type { Camera, Scene, WebGLRenderer } from 'three';
import { devServer, launch } from './browser.ts';

const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: { play: { type: 'string', default: 'auto +40000 auto +1200 1 +250 2 +250 3 +6000' }, query: { type: 'string', default: 'seed=31&set=6' }, port: { type: 'string' }, level: { type: 'string', default: '10' }, music: { type: 'string', default: '7' }, before: { type: 'string' } },
});
const [machine = 'm1', label = machine] = positionals;

/** runs in the page before its own code: everything connected to the speakers is also kept as samples */
function tap() {
  const w = window as unknown as { __pcm: Float32Array[]; __rate: number; __tap?: Promise<void> };
  w.__pcm = [];
  const connect = AudioNode.prototype.connect as (this: AudioNode, ...a: unknown[]) => AudioNode;
  (AudioNode.prototype as { connect: unknown }).connect = function (this: AudioNode, ...a: unknown[]) {
    const ctx = this.context as AudioContext;
    if (a[0] === ctx.destination && !w.__tap) {
      w.__rate = ctx.sampleRate;
      const code = `registerProcessor('tap', class extends AudioWorkletProcessor {
        process([i]) { if (i[0]) this.port.postMessage(i.map((c) => c.slice())); else this.port.postMessage(null); return true; } });`;
      w.__tap = ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))).then(() => {
        const node = new AudioWorkletNode(ctx, 'tap');
        node.port.onmessage = ({ data }: MessageEvent<Float32Array[] | null>) => {
          const out = new Float32Array(256);
          if (data) for (let k = 0; k < 128; k++) (out[2 * k] = data[0][k]), (out[2 * k + 1] = (data[1] ?? data[0])[k]);
          w.__pcm.push(out);
        };
        connect.call(this, node);
      });
    }
    return connect.apply(this, a);
  };
}

await mkdir('out/sound', { recursive: true });
const [server, browser] = await Promise.all([devServer(), launch(['--autoplay-policy=no-user-gesture-required'])]);
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 1000 } });
  page.on('pageerror', (e) => console.error('page error', e.message));
  await page.addInitScript(tap);
  await page.addInitScript((v) => localStorage.setItem('rs.sound', JSON.stringify({ v: 1, ...v })), { level: Number(opt.level), music: Number(opt.music) });
  await page.goto(`${server.origin}/?m=${machine}&${opt.query}&soundlog=1`);
  await page.waitForFunction(() => '__soundLog' in window);
  await page.click('#notice-ok', { timeout: 3000 }).catch(() => {});
  // unlock the sound and let the files load before the first game (the centre stop button does nothing while idle)
  await page.keyboard.press('2');
  await page.waitForTimeout(2500);
  if (opt.before) await page.evaluate(opt.before);
  for (const step of opt.play.split(/\s+/).filter(Boolean)) {
    if (step.startsWith('+')) await page.waitForTimeout(Number(step.slice(1)));
    else if (step.startsWith('tap:')) {
      await page.evaluate((name) => {
        const { scene, camera, renderer } = (window as unknown as { __cab: { scene: Scene; camera: Camera; renderer: WebGLRenderer } }).__cab;
        const p = scene.getObjectByName(name)!.getWorldPosition(camera.position.clone()).project(camera);
        const r = renderer.domElement.getBoundingClientRect();
        for (const type of ['pointerdown', 'pointerup']) renderer.domElement.dispatchEvent(new PointerEvent(type, { pointerId: 1, isPrimary: true, bubbles: true, buttons: type === 'pointerdown' ? 1 : 0, clientX: r.left + ((p.x + 1) / 2) * r.width, clientY: r.top + ((1 - p.y) / 2) * r.height }));
      }, step.slice(4));
    } else if (step === 'auto') await page.getByRole('button', { name: /オート/ }).first().click();
    else await page.keyboard.press(step === 'Space' ? ' ' : step);
  }
  const { pcm, rate, log } = await page.evaluate(() => {
    const w = window as unknown as { __pcm: Float32Array[]; __rate: number; __soundLog: unknown[] };
    const all = new Uint8Array(w.__pcm.length * 1024);
    w.__pcm.forEach((b, i) => all.set(new Uint8Array(b.buffer), i * 1024));
    let s = '';
    for (let i = 0; i < all.length; i += 0x8000) s += String.fromCharCode(...all.subarray(i, i + 0x8000));
    return { pcm: btoa(s), rate: w.__rate, log: w.__soundLog };
  });
  const bytes = Buffer.from(pcm, 'base64');
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + bytes.length, 4);
  head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(3, 20); // 32-bit float
  head.writeUInt16LE(2, 22);
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate * 8, 28);
  head.writeUInt16LE(8, 32);
  head.writeUInt16LE(32, 34);
  head.write('data', 36);
  head.writeUInt32LE(bytes.length, 40);
  await writeFile(`out/sound/${label}.wav`, Buffer.concat([head, bytes]));
  await writeFile(`out/sound/${label}.json`, JSON.stringify(log));
  const x = new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
  let peak = 0;
  let clipped = 0;
  for (const v of x) {
    peak = Math.max(peak, Math.abs(v));
    if (Math.abs(v) > 1) clipped++;
  }
  const tail = x.slice(-rate); // the last half second, both channels
  const rms = Math.sqrt(tail.reduce((a, v) => a + v * v, 0) / tail.length);
  const dB = (v: number) => (v ? (20 * Math.log10(v)).toFixed(1) : '-inf');
  console.log(`${label}: ${(x.length / 2 / rate).toFixed(1)} s, peak ${dB(peak)} dBFS, samples over 0 dBFS ${clipped}, last 0.5 s ${dB(rms)} dBFS`);
  // how late each decoded file begins (an encoder's padding would delay every press)
  const late = await page.evaluate(async (files) => {
    const ctx = new OfflineAudioContext(1, 1, 48000);
    const out: Record<string, number> = {};
    for (const f of files) {
      const d = (await ctx.decodeAudioData(await (await fetch(`./sounds/${f}.mp3`)).arrayBuffer())).getChannelData(0);
      const top = d.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
      out[f] = Number(((d.findIndex((v) => Math.abs(v) > top / 10) / 48000) * 1000).toFixed(1));
    }
    return out;
  }, machine[0] === 'p' ? ['start', 'side', 'stop1', 'stop'].map((f) => `${machine}-${f}`) : ['bet', 'start', 'stop', 'pay', 'payend', 'replay'].map((f) => `o${machine[1]}-${f}`));
  console.log('onset in the decoded file (ms):', JSON.stringify(late));
  if (Object.values(late).some((v) => v > 8)) process.exitCode = 1;
} finally {
  await browser.close();
  await server.close();
}
