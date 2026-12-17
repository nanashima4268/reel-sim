/** Development page (sound-lab.html, not in the build): audition each cue's candidates and pick one. */
import { PAY_MS, Sound } from './audio.ts';
import { BANK, CUES, SELECTED, type CueDef, type CueId, type MachineNo } from './sound-bank.ts';

const store = { get: (k: string) => localStorage.getItem(k), set: (k: string, v: string) => localStorage.setItem(k, v) };
const sound = new Sound(store);
const $ = (id: string) => document.getElementById(id)!;
const el = (tag: string, text = '', cls = '') => {
  const e = document.createElement(tag);
  e.textContent = text;
  if (cls) e.className = cls;
  return e;
};
const out = () => (($('out') as HTMLTextAreaElement).value = JSON.stringify(sound.picks));

// one machine's sounds are loaded at a time: ?m=2
const machine = ([1, 2, 3].find((m) => String(m) === new URLSearchParams(location.search).get('m')) ?? 1) as MachineNo;
sound.machine = machine;
for (const m of [1, 2, 3]) {
  const link = document.createElement('a');
  link.href = `?m=${m}`;
  link.textContent = `${m}号機${m === machine ? '（表示中）' : ''}　`;
  $('vol').before(link);
}

// volume (the same API the settings screen uses)
const vol = $('vol');
const slider = (label: string, key: 'level' | 'music') => {
  const l = el('label', label);
  const i = document.createElement('input');
  i.type = 'range';
  i.min = '0';
  i.max = '10';
  i.value = String(sound.settings[key]);
  const o = el('output', i.value);
  i.oninput = () => {
    sound.unlock();
    sound.apply({ [key]: Number(i.value) });
    o.textContent = i.value;
    sound.preview(key);
  };
  l.append(i, o);
  vol.append(l);
};
slider('音量', 'level');
slider('曲の音量', 'music');

// sequences
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const game = async (paid: number, overflow = 0) => {
  sound.bet();
  await wait(620);
  sound.lever();
  sound.spinStart();
  if (machine !== 1) sound.nav();
  await wait(980);
  for (const [i, slide] of [[0, 120], [1, 50], [2, 90]]) {
    sound.stop(i);
    sound.rest(i, slide / 1000);
    await wait(i < 2 ? 320 : slide);
  }
  sound.spinEnd();
  await wait(180);
  if (paid) sound.pay(paid, overflow);
  else sound.replay();
};
const seqs: [string, () => Promise<void>][] = [
  ['1ゲーム（9枚）', () => game(9)],
  ['1ゲーム（リプレイ）', () => game(0)],
  ['15枚（うち10枚がクレジットの上限を超える）', async () => sound.pay(15, 10)],
];
if (machine === 2) seqs.push(['つるはし 白→虹', async () => {
  for (let k = 0; k <= 5; k++) {
    sound.fx(`pick${k}`);
    await wait(900);
  }
}]);
seqs.push(['曲を止める', async () => sound.scene(null)]);
for (const [name, fn] of seqs) {
  const b = el('button', name);
  b.onclick = () => (sound.unlock(), void fn());
  $('seq').append(b);
}
$('seq').append(el('p', `払い出しの間隔：${Object.entries(PAY_MS).map(([m, ms]) => `${m}号機 ${ms}ms`).join('／')}`));

// cues
const list = $('list');
let group = '';
for (const id of CUES) {
  const def: CueDef = BANK[id];
  if (def.on && !def.on.includes(String(machine))) continue;
  const g = def.bus === 'op' || def.bus === 'mech' ? '操作' : def.bus === 'pay' ? '入賞' : def.bus === 'music' ? '曲' : '告知・演出';
  if (g !== group) list.append(el('h2', (group = g)));
  const row = el('div', '', 'row');
  const left = el('div');
  left.append(el('div', def.label), el('div', id, 'id'));
  const right = el('div');
  def.takes.forEach((take, k) => {
    const play = el('button', `候補${k + 1} ▶`);
    play.onclick = () => {
      sound.unlock();
      if (def.loop) sound.playMusic(id as CueId, k);
      else sound.play(id as CueId, { take: k, variant: 0 });
    };
    const pick = el('button', 'これにする', (sound.picks[id] ?? SELECTED[id] ?? (def.loop ? -1 : 0)) === k ? 'on' : '');
    pick.onclick = () => {
      sound.picks[id as CueId] = k;
      sound.savePicks();
      right.querySelectorAll('button.pick').forEach((b, j) => b.classList.toggle('on', j === k));
      out();
    };
    pick.classList.add('pick');
    right.append(play, pick, el('span', take.map((t) => t.file).join(' + ') + '　', 'files'));
  });
  row.append(left, right);
  list.append(row);
}
out();
