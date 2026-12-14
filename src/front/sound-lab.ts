/** Development page (sound-lab.html, not in the build): audition each cue's candidates and pick one. */
import { PAY_MS, Sound } from './audio.ts';
import { BANK, CUES, SELECTED, type CueId } from './sound-bank.ts';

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
const seqs: [string, () => Promise<void>][] = [
  ['1号機 1ゲーム（8枚）', async () => {
    sound.medalless = false;
    sound.bet();
    await wait(400);
    sound.lever();
    sound.spinStart();
    await wait(900);
    for (const [i, slide] of [[0, 120], [1, 40], [2, 90]]) {
      sound.stop(i);
      await wait(slide);
      sound.rest(i);
      await wait(380 - slide);
    }
    sound.spinEnd();
    await wait(180);
    sound.pay(8);
  }],
  ['2号機 1ゲーム（ナビ・9枚）', async () => {
    sound.medalless = true;
    sound.bet();
    await wait(400);
    sound.lever();
    sound.nav();
    sound.spinStart();
    await wait(900);
    for (const [i, slide] of [[1, 30], [2, 150], [0, 70]]) {
      sound.stop(i);
      await wait(slide);
      sound.rest(i);
      await wait(380 - slide);
    }
    sound.spinEnd();
    await wait(180);
    sound.pay(9);
  }],
  ['1号機 15枚（クレジット満杯で下皿へ）', async () => ((sound.medalless = false), sound.pay(15, 15), void 0)],
  ['1号機 15枚（うち3枚が下皿）', async () => ((sound.medalless = false), sound.pay(15, 3), void 0)],
  ['2号機 15枚（満杯で計数）', async () => ((sound.medalless = true), sound.pay(15, 15), void 0)],
  ['つるはし 白→虹', async () => {
    for (let k = 0; k <= 5; k++) {
      sound.fx(`pick${k}`);
      await wait(900);
    }
  }],
];
seqs.push(['曲を止める', async () => sound.scene(null)]);
for (const [name, fn] of seqs) {
  const b = el('button', name);
  b.onclick = () => (sound.unlock(), void fn());
  $('seq').append(b);
}
$('seq').append(el('p', `払い出しの間隔：メダル ${PAY_MS.medal}ms／クレジット ${PAY_MS.credit}ms（仮値）`));

// cues
const list = $('list');
let group = '';
for (const id of CUES) {
  const def = BANK[id];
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
      if ('loop' in def) sound.playMusic(id as CueId, k);
      else sound.play(id as CueId, { take: k, variant: 0 });
    };
    const pick = el('button', 'これにする', (sound.picks[id] ?? SELECTED[id] ?? ('loop' in def ? -1 : 0)) === k ? 'on' : '');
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
