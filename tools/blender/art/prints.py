"""
Every print on the machine and in the hall. Each is one function; its size in millimetres stands at its head.
  uv run --no-project --with fonttools --with brotli --with pillow --with numpy python tools/blender/art/prints.py [names]
writes tools/blender/art/<name>.png (kit.art, kit.decal), sizes.json and ground.json. The words, numbers and marks are our own:
no maker, no mark of a real authority. The machine's figures are those of src/machines/p1.ts.
"""
import json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from vec import Print, Run, HERE
import marks as M
from title_shape import PARTS, letters, roof, area

ALL = {}
def sheet(name, w, h, px=30):
    def deco(fn): ALL[name] = (w, h, px, fn); return fn
    return deco

# inks. White ink is never the white of a screen
W, G, K, RED, YEL, NAVY = '#e6e9ea', '#9aa0a6', '#15161a', '#c5202b', '#f3c200', '#14284c'
NUM = lambda z, c=1.0: ('L', z, c)  # figures beside Japanese letters of the size z / 1.17

# ------------------------------------------------------------------ the tray's controls
def word(name, t, w, h, size, **o):
    @sheet(name, w, h, 40)
    def _(p): p.text(t, w / 2, h / 2, size, **{'fill': W, 'track': 0.16, **o})
word('lend-label', '玉貸', 13, 4.6, 3.6)
word('return-label', '返却', 13, 4.6, 3.6)
word('balance-label', '残高', 13, 4.6, 3.6)

@sheet('lend-panel', 74, 21, 40)
def _(p):
    """round two keys of 13 x 13 at x 11 and 28 (from the left edge, middle of the height 9) and a display 20 x 9 at x 57"""
    p.rect(0.6, 0.6, 72.8, 19.8, 'none', 3, G, 0.25)
    p.text('玉貸', 11, 17.7, 2.7, W, track=0.2); p.text('返却', 28, 17.7, 2.7, W, track=0.2); p.text('カード残高', 57, 3.4, 2.3, W, track=0.08)
    p.sum([('1', 2.6, dict(font='L', fill=W)), ('目盛', 1.9, dict(fill=W)), ('＝', 1.7, dict(fill=W)), ('100', 2.6, dict(font='L', fill=W)), ('円', 1.9, dict(fill=W))], 57, 18.5, gap=0.3)
    p.path('M 38.5 3 V 18', 'none', G, 0.18)
    p.sum([('500', 2.3, dict(font='L', fill=W)), ('円ぶん', 1.7, dict(kana=0.95, fill=W))], 11, 3.6, gap=0.25)
@sheet('key-lend', 13, 13, 40)
def _(p): p.text('玉貸', 6.5, 5.1, 4.3, K, track=0.08); M.ball(p, 6.5, 9.8, 1.35, K)
@sheet('key-return', 13, 13, 40)
def _(p): p.text('返却', 6.5, 5.1, 4.3, K, track=0.08); M.card(p, 6.5, 9.8, 4.3, K)

@sheet('drain-label', 22, 5, 40)
def _(p): p.text('玉抜き', 13.4, 2.5, 3.1, W, track=0.1, kana=0.94); M.arrow(p, 3.4, 2.5, 3.6, W, tail=False)
@sheet('drain-slide', 34, 6, 40)
def _(p):
    p.rect(0.3, 0.3, 33.4, 5.4, 'none', 1.2, W, 0.22); p.text('玉抜き', 19.4, 3, 2.9, W, track=0.22, kana=0.94); M.arrow(p, 4, 3, 3.2, W, 90, False); M.arrow(p, 6.6, 3, 3.2, W, 90, False)
@sheet('volume-label', 36, 8, 40)
def _(p):
    M.speaker(p, 4.4, 4, 6, W); M.steps(p, 12.6, 4, 13, 4.4, W, 6); p.text('音量', 31.2, 4, 2.7, W, track=0.12)
@sheet('light-label', 36, 8, 40)
def _(p):
    M.sun(p, 4.4, 4, 6, W); M.steps(p, 12.6, 4, 13, 4.4, W, 6); p.text('光量', 31.2, 4, 2.7, W, track=0.12)
@sheet('select-label', 26, 5, 40)
def _(p):
    M.arrow(p, 2.6, 2.5, 3, W, 90, False); p.text('選択・決定', 13, 2.5, 2.7, W, track=0.08); M.arrow(p, 23.4, 2.5, 3, W, -90, False)
@sheet('push-label', 26, 7, 40)
def _(p): p.text('PUSH', 13, 3.5, 5.2, W, 'L', track=0.26)

# warnings are printed straight on the black moulding in white, with one colour
def caution(p, x, y, size, t='注意', ink=YEL):
    M.triangle(p, x, y, size * 1.5, ink, '#15161a', False); p.text(t, x + size * 1.1, y + size * 0.03, size, W, align='l', track=0.12); return x + size * 1.1 + size * 2.2
@sheet('warn-button', 86, 19, 40)
def _(p):
    M.button_jump(p, 9.4, 9.6, 17.4, W, '#d2222c')
    caution(p, 23.4, 4.1, 3.7)
    p.text('お子様から目を離さないでください', 37.4, 4.2, 2.1, W, align='l', kana=0.95)
    p.lines(['ボタンが勢いよく飛び出します。', '顔や手を近づけたり、上に物を置いたりしないでください。', '強くたたくと、けがや故障のもとになります。'], 20.6, 9.0, 2.42, 3.75, align='l', kana=0.94, fill=W, track=0.015)
@sheet('warn-handle', 44, 15, 40)
def _(p):
    p.text('ハンドルは手で握ってください', 22, 2.6, 2.75, W, kana=0.95, room=43)
    p.path('M 0.8 5 H 43.2', 'none', G, 0.18)
    p.lines(['固定しての遊技は禁止です', '回すほど玉は強く飛びます'], 22, 7.7, 2.2, 3.2, fill=W, kana=0.95, track=0.03)
    p.text('触れている間だけ発射します', 22, 13.8, 1.9, G, kana=0.95, track=0.03)
@sheet('warn-tray', 64, 7, 40)
def _(p):
    M.triangle(p, 3.6, 3.5, 5.8, YEL, K, False); p.text('玉以外の物を入れないでください', 8.4, 3.5, 3.05, W, align='l', kana=0.95, track=0.06)
@sheet('warn-touch', 58, 9, 40)
def _(p):
    p.rect(0.3, 0.3, 57.4, 8.4, 'none', 1.4, W, 0.26); M.palm(p, 5.2, 4.5, 5.6, W); M.bar(p, 5.2, 4.5, 6.9, '#d2222c', None, 9)
    p.text('お手を触れないでください', 32.8, 4.5, 3.55, W, kana=0.95, room=46)
@sheet('warn-glass', 78, 5, 40)
def _(p): p.text('ガラスを押したりたたいたりしないでください', 39, 2.5, 2.9, W, kana=0.95, track=0.06)
@sheet('warn-pinch', 26, 13, 40)
def _(p):
    p.rect(0, 0, 26, 13, YEL, 1.2); p.rect(0.8, 0.8, 24.4, 11.4, 'none', 0.7, K, 0.3)
    M.triangle_line(p, 6.4, 6.6, 8.2, K, 8); p.text('指はさみ', 18.2, 4.3, 3.0, K, kana=0.94, track=0.04, fat=0.008); p.text('注意', 18.2, 8.7, 4.2, K, track=0.3, fat=0.012)
@sheet('warn-hot', 26, 11, 40)
def _(p):
    p.rect(0, 0, 26, 11, '#e9e6dc', 1); p.rect(0, 0, 26, 4.2, '#c5202b', 1); p.rect(0, 2, 26, 2.2, '#c5202b'); p.text('高温注意', 13, 2.15, 2.9, '#fff', track=0.14)
    p.lines(['点灯中と消灯直後は', '触れないでください'], 13, 6.1, 1.95, 2.7, fill=K, kana=0.95)
@sheet('warn-shock', 40, 22, 40)
def _(p):
    p.rect(0, 0, 40, 22, YEL, 1); p.rect(1, 1, 38, 20, 'none', 0.6, K, 0.35); p.rect(1, 1, 38, 7, K, 0.6); M.triangle(p, 8, 4.4, 5.8, YEL, K, False); p.text('警告', 23, 4.5, 4.9, YEL, track=0.4)
    M.put(p, 'M 8 -46 L -24 8 L -3 8 L -10 46 L 25 -12 L 4 -12 Z', 6.4, 14.5, 10.6, K); p.lines(['電源を切るまで開けないこと', '基板に触れると感電の', 'おそれがあります'], 12.4, 11.1, 2.0, 3.3, fill=K, align='l', kana=0.95)
@sheet('warn-sensor', 46, 12, 40)
def _(p):
    p.rect(0, 0, 46, 12, '#d8dcdf', 0.8); p.rect(0, 0, 46, 4.4, NAVY, 0.8); p.rect(0, 2, 46, 2.4, NAVY); p.text('磁石・電波・振動 監視中', 23, 2.3, 2.6, '#fff', track=0.08)
    p.lines(['異常を見つけると音と光で知らせ、', '遊技を止めて係員がうかがいます。'], 23, 6.4, 1.95, 2.9, fill=K, kana=0.95)

# ------------------------------------------------------------------ plates and stickers
AL, AL2 = '#bfc3c6', '#a9adb1'
@sheet('plate-rating', 72, 30, 40)
def _(p):
    """black anodised aluminium, the letters left bare"""
    p.rect(0, 0, 72, 30, '#17181b', 1.2); p.rect(0.9, 0.9, 70.2, 28.2, 'none', 0.8, AL, 0.35)
    p.text('ぱちんこ遊技機', 4, 4.3, 3.0, AL, align='l', kana=0.95, track=0.1); p.text('MODEL AR-1', 68, 4.3, 3.4, AL, 'L', align='r', track=0.06); p.path('M 3 7.2 H 69', 'none', AL, 0.22)
    rows = [('型式の名称', 'Ｐ極光航路'), ('定格電圧', 'AC 24 V'), ('定格周波数', '50 / 60 Hz'), ('定格消費電力', '168 VA')]
    for i, (a, b) in enumerate(rows):
        y = 10.4 + i * 4.0; p.text(a, 4, y, 2.15, AL, 'R', 'l', track=0.05); p.text(b, 22, y, 2.3 if i == 0 else 2.75, AL, 'B' if i == 0 else 'L', 'l', track=0.04)
    p.path('M 44 9 V 24.4', 'none', AL, 0.16); p.text('製造番号', 47, 10.4, 2.15, AL, 'R', 'l'); p.rect(46.6, 12.4, 22, 5.2, AL, 0.3); p.text('AR1-003017', 57.6, 15.05, 3.3, '#1c1d20', 'L', track=0.05)
    p.text('屋内専用', 47, 21.0, 2.3, AL, 'B', 'l', track=0.12); p.text('100 V に直接つながないこと', 47, 24.0, 1.55, AL, 'R', 'l', room=21.4)
    p.path('M 3 25.4 H 69', 'none', AL, 0.16); p.text('点検・部品の交換は、取扱説明書に従って係の者が行うこと。', 36, 27.3, 1.75, AL, 'R')
@sheet('sticker-serial', 46, 14, 40)
def _(p):
    p.rect(0, 0, 46, 14, '#d9dbd8', 0.8); p.text('製造番号', 2, 2.5, 2.0, K, align='l'); p.text('AR1-003017', 44, 2.6, 3.6, K, 'L', 'r', track=0.04); M.barcode(p, 2, 5.1, 42, 5.6, 3017)
    p.text('* A R 1 0 0 3 0 1 7 *', 23, 12.4, 2.0, K, 'L')
@sheet('sticker-maker', 30, 9, 40)
def _(p):
    p.rect(0, 0, 30, 9, '#1b1c20', 0.6); M.rose(p, 4.8, 4.5, 3.7, AL); p.text('AURORA ROUTE', 19, 3.3, 3.0, AL, 'L', track=0.07); p.text('No. 0317', 19, 6.6, 2.3, AL, 'L', track=0.12)
@sheet('sticker-check', 13, 13, 40)
def _(p):
    p.circle(6.5, 6.5, 6.4, '#dfe0da'); p.circle(6.5, 6.5, 5.8, 'none', '#2456a5', 0.32); p.text('点検済', 6.5, 3.2, 2.1, '#2456a5'); p.path('M 1 5 H 12 M 1 8.2 H 12', 'none', '#2456a5', 0.26); p.text('7 . 11', 6.5, 6.6, 3.0, '#b02530', 'L', fat=0.01, rot=-3); p.text('第2組', 6.5, 9.9, 1.8, '#2456a5')
@sheet('sticker-seal', 34, 9, 40)
def _(p):
    p.rect(0, 0, 34, 9, '#c9cdd2', 0.4)
    for i in range(-2, 12): p.path(f'M {i * 3.4} 9 L {i * 3.4 + 4.6} 0', 'none', '#b6bbc2', 0.8)
    p.rect(0.5, 0.5, 33, 8, 'none', 0.2, RED, 0.28); p.text('封', 5, 4.5, 6, RED); p.text('はがすと跡が残ります', 20.6, 3.2, 2.2, RED, kana=0.95, room=23.6); p.text('0317-A', 20.6, 6.3, 2.5, K, 'L', track=0.08)
@sheet('sticker-lot', 24, 11, 40)
def _(p):
    p.rect(0, 0, 24, 11, '#e2e0d6', 0.5); M.matrix(p, 1.4, 1.4, 8.2, 77); p.text('FRONT DOOR', 11, 2.6, 2.3, K, 'L', 'l'); p.text('L-04  7C22', 11, 5.4, 2.5, K, 'L', 'l'); p.text('検 2', 11, 8.5, 2.1, K, align='l')

@sheet('sticker-spec', 44, 74, 40)
def _(p):
    """the card behind the glass, low at the left: how this machine pays"""
    paper = '#e9eae6'; p.rect(0, 0, 44, 74, paper, 1.4); p.rect(0, 0, 44, 10.4, NAVY, 1.4); p.rect(0, 6, 44, 4.4, NAVY); p.text('Ｐ極光航路', 22, 4.0, 4.0, '#fff', track=0.06); p.text('遊 技 の し か た と 性 能', 22, 8.2, 1.9, '#bcd3ee')
    def head(y, t): p.rect(2, y, 40, 3.7, '#d2dae4', 0.3); p.rect(2, y, 1.1, 3.7, '#1d5fa8'); p.text(t, 4.2, y + 1.9, 2.25, NAVY, align='l', track=0.05)
    def row(y, a, *v): p.text(a, 3, y, 2.0, K, 'R', 'l', kana=0.96); p.sum(list(v), 41, y + 0.95, 'r', 0.3); p.path(f'M 2.4 {y + 1.75} H 41.6', 'none', '#aab0b6', 0.1)
    n = lambda t, z=2.9: (t, z, dict(font='L', fill=K)); j = lambda t, z=1.75: (t, z, dict(fill=K))
    head(12.2, '大当り確率'); row(17.8, '通常時', n('1 / 199.8', 3.6)); row(21.9, '右打ち中（小当りとの合計）', n('1 / 55.2', 3.2))
    head(24.8, '賞球'); y = 30.2
    for a, b in (('始動口', '3'), ('一般入賞口', '5'), ('右の始動口', '1')): row(y, a, n(b), j('個')); y += 3.55
    row(y, 'アタッカー', n('15'), j('個×'), n('10'), j('カウント')); y += 3.55; row(y, 'V入賞口', n('1'), j('個'))
    head(47.4, '大当りと時短'); row(52.8, '通常時から', n('3'), j('ラウンド')); row(56.35, '右打ち中', n('10'), j('ラウンド')); row(59.9, '時短', n('96'), j('回＋保留'), n('4'), j('個')); 
    p.rect(2, 63.4, 40, 8.6, 'none', 0.4, RED, 0.25); p.lines(['数値は設計値で、結果を約束するものではありません。', '遊びの範囲で、時間とお金を決めてお楽しみください。'], 22, 66.1, 1.72, 3.1, fill=RED, room=38.6)
@sheet('sticker-notice', 66, 34, 40)
def _(p):
    p.rect(0, 0, 66, 34, '#ecebe5', 1.2); p.rect(0, 0, 66, 7, RED, 1.2); p.rect(0, 4, 66, 3, RED); M.triangle(p, 5.2, 3.6, 5.2, '#fff', RED, False); p.text('遊技の前にお読みください', 34.6, 3.6, 3.5, '#fff', kana=0.95, track=0.06)
    t = ['玉がつまったとき、扉が開いたときは係員をお呼びください。', '台をたたく、ゆする、磁石を近づける行為はお断りします。', '強い光と音が出ます。気分が悪くなったら遊技をやめて休んでください。', '遊技中に席を離れるときは、貴重品とカードをお持ちください。', '停電のときは、係員の案内があるまでそのままお待ちください。']
    for i, s in enumerate(t): p.circle(3.7, 10.9 + i * 4.85, 1.2, RED); p.text(str(i + 1), 3.7, 10.9 + i * 4.85, 2.1, '#fff', 'L'); p.text(s, 6.2, 10.9 + i * 4.85, 2.02, K, align='l', kana=0.96, room=57.6)
@sheet('sticker-model', 60, 7, 40)
def _(p): p.text('Ｐ極光航路', 0.6, 3.5, 3.2, W, align='l', track=0.04); p.text('AR1-003017', 59.4, 3.5, 3.3, W, 'L', 'r', track=0.06); p.path('M 24 3.5 H 36', 'none', G, 0.14)

# ------------------------------------------------------------------ on the board
@sheet('out', 26, 10, 40)
def _(p): p.text('OUT', 13, 5, 8.6, W, 'L', cond=1.12, track=0.14, fat=0.008, rim=('#0a1322', 0.5), skew=8)
@sheet('out-mark', 26, 18, 40)
def _(p):
    p.text('OUT', 13, 5, 8.0, W, 'L', cond=1.12, track=0.14, fat=0.008, rim=('#0a1322', 0.5))
    for i, o in enumerate((1, 0.6)): p.path(f'M 7 {10.2 + 3 * i} L 13 {13 + 3 * i} L 19 {10.2 + 3 * i}', 'none', '#0a1322', 2.4, op=o); p.path(f'M 7 {10.2 + 3 * i} L 13 {13 + 3 * i} L 19 {10.2 + 3 * i}', 'none', W, 1.3, op=o)
def tag(name, t, w, h, size, ink='#ffe9c0', font='L', **o):
    """small words foil-printed on the plate of a mouth"""
    @sheet(name, w, h, 40)
    def _(p): p.text(t, w / 2, h / 2, size, ink, font, **{'cond': 1.1, 'track': 0.12, **o})
tag('plate-start', 'START', 19, 5, 4.4)
tag('plate-gate', 'GATE', 17, 5, 4.4)
tag('plate-side', 'CHARGE', 19, 4, 3.4)
tag('plate-big', 'CARGO BAY', 56, 7, 6.2, track=0.24)
tag('plate-den', 'RELAY', 24, 5, 4.4, track=0.18)
tag('plate-v', 'V', 12, 12, 13, '#fff3d6', cond=1.2, fat=0.012, rim=('#a32a10', 0.7))
tag('plate-prize-3', '3', 6, 6, 6)
tag('plate-prize-5', '5', 6, 6, 6)
tag('plate-prize-15', '15', 9, 6, 6)
@sheet('plate-rose', 14, 14, 40)
def _(p): M.rose(p, 7, 7, 6.6, '#ffdca0')
@sheet('right-shot', 60, 17, 40)
def _(p):
    p.path('M 1 1 H 48 L 59 8.5 L 48 16 H 1 L 7 8.5 Z', '#0d2444', '#8fd8ff', 0.6)
    p.text('右打ち', 27.5, 8.7, 8.6, '#fff', kana=0.92, fat=0.02, rim=('#0b5fa8', 0.7), skew=8, room=33)
    p.path('M 47.6 5 L 52.6 8.5 L 47.6 12', 'none', '#8fd8ff', 1.5)
@sheet('board-name', 78, 9, 40)
def _(p):
    p.text('AURORA ROUTE', 39, 3.7, 6.2, W, 'L', track=0.34, room=76); p.text('極北をゆく砕氷船の航海', 39, 7.7, 1.9, '#9fc4dc', track=0.42)
@sheet('board-chart', 70, 40, 30)
def _(p):
    """a scrap of the sea chart for the empty corners of the board"""
    c = '#8fc6e6'
    for i in range(8): p.path(f'M {i * 10} 0 V 40', 'none', c, 0.08, op=0.5)
    for i in range(5): p.path(f'M 0 {i * 10} H 70', 'none', c, 0.08, op=0.5)
    for k in range(5): p.path(f'M -2 {26 + 4 * k} C 12 {14 + 5 * k} 22 {30 + 3 * k} 36 {20 + 4 * k} S 58 {8 + 5 * k} 72 {16 + 5 * k}', 'none', c, 0.14, op=0.75)
    p.path('M 6 36 L 21 27 L 38 24.6 L 63 8', 'none', '#ff9a3c', 0.36); p.rect(4.8, 34.8, 2.4, 2.4, 'none', 0, '#ff9a3c', 0.3)
    for x, y in ((21, 27), (38, 24.6)): p.circle(x, y, 0.75, '#0a1b33', '#ff9a3c', 0.3)
    M.rose(p, 58, 30, 6.4, c)
    for x, y, t in ((12, 21, '184'), (28, 33, '212'), (45, 17, '96'), (30, 12, '143'), (49, 36, '88'), (64, 18, '61')): p.text(t, x, y, 2.0, c, 'L')
    for i in range(4): p.text(f"{68 + i // 3}°{(i * 20) % 60:02d}'N", 1, 37.8 - i * 10, 1.7, c, 'L', 'l')

# ------------------------------------------------------------------ handle and button
@sheet('handle-cap', 46, 46, 40)
def _(p):
    """the disc under the handle's clear dome"""
    p.circle(23, 23, 23, '#0c1c36'); p.circle(23, 23, 21.6, 'none', '#c9d3dc', 0.35); p.circle(23, 23, 17.2, 'none', '#c9d3dc', 0.2)
    for i in range(72):
        a = 2 * math.pi * i / 72; r = 19.2 if i % 6 == 0 else 20.4; p.path(f'M {23 + r * math.sin(a):.3f} {23 - r * math.cos(a):.3f} L {23 + 21.4 * math.sin(a):.3f} {23 - 21.4 * math.cos(a):.3f}', 'none', '#c9d3dc', 0.28 if i % 6 == 0 else 0.14, 'butt')
    M.rose(p, 23, 23, 13.4, '#e2e8ec')
    for i, t in enumerate('NESW'): a = math.pi / 2 * i; p.text(t, 23 + 15.5 * math.sin(a), 23 - 15.5 * math.cos(a), 2.9, '#c9d3dc', 'L')
@sheet('handle-scale', 110, 110, 20)
def _(p):
    """round the handle's foot: the farther to the right, the stronger"""
    for i in range(24):
        a = math.radians(-60 + 117 * i / 23); r0, r1 = 47.5, 49 + 3.2 * i / 23
        p.path(f'M {55 + r0 * math.sin(a):.3f} {55 - r0 * math.cos(a):.3f} L {55 + r1 * math.sin(a):.3f} {55 - r1 * math.cos(a):.3f}', 'none', W, 0.55, 'butt')
    for t, d, rr in (('弱', -67, 49.6), ('強', 65, 50.4)): a = math.radians(d); p.text(t, 55 + rr * math.sin(a), 55 - rr * math.cos(a), 3.4, W, rot=d)

# ------------------------------------------------------------------ the lending unit
CY = '#7fd4f0'
def label(name, t, w, h, size, **o):
    @sheet(name, w, h, 30)
    def _(p): p.text(t, w / 2, h / 2, size, **{'fill': '#d9dde2', 'track': 0.06, 'room': w - 0.6, **o})
label('lender-note', '紙幣投入口', 32, 6, 4.4)
label('lender-card', 'カード挿入口', 36, 6, 4.4, kana=0.96)
label('lender-replay', '再プレイ', 26, 6, 4.4, kana=0.96)
label('lender-call', '呼出', 16, 6, 4.4, track=0.2)
@sheet('lender-notes', 34, 11, 30)
def _(p): p.text('10000　5000', 17, 3, 3.6, G, 'L', track=0.05); p.text('2000　1000', 17, 8, 3.6, G, 'L', track=0.05)
@sheet('lender-way', 12, 22, 30)
def _(p):
    for i in range(3): p.path(f'M 2 {2.6 + 6.6 * i} L 6 {6.2 + 6.6 * i} L 10 {2.6 + 6.6 * i}', 'none', CY, 1.1, op=(0.45, 0.7, 1)[i])
@sheet('lender-card-mark', 20, 14, 30)
def _(p): M.card(p, 10, 6.4, 14, '#d9dde2'); p.path('M 7 12.8 L 10 10.9 L 13 12.8', 'none', CY, 0.7)
@sheet('lender-touch', 20, 20, 30)
def _(p):
    p.rect(0.6, 0.6, 18.8, 18.8, 'none', 3.2, CY, 0.6)
    for r in (3.4, 5.4): p.path(f'M {9 - r:.2f} 6.9 A {r} {r} 0 0 1 {9 + r:.2f} 6.9', 'none', CY, 0.7)
    M.finger(p, 9.9, 9.9, 9, CY); p.text('タッチ', 10, 16.7, 2.9, CY, kana=1)
@sheet('lender-new-note', 34, 11, 30)
def _(p):
    p.rect(0, 0, 34, 11, '#ecedeb', 0.8); p.rect(0, 0, 34, 5.6, '#1d5fa8', 0.8); p.rect(0, 3, 34, 2.6, '#1d5fa8'); p.text('新しい紙幣も使えます', 17, 2.9, 2.75, '#fff', kana=0.96, room=32); p.text('硬貨は使えません', 17, 8.3, 2.75, K, kana=0.96, track=0.06)
@sheet('lender-minor', 38, 24, 30)
def _(p):
    p.rect(0, 0, 38, 24, '#eceae4', 1); p.circle(9.6, 12, 7.8, '#fff', RED, 1.7); p.path('M 4.2 6.6 L 15 17.4', 'none', RED, 1.6, 'butt'); p.text('18', 9.5, 12.2, 9.2, K, 'L', track=0.04, rim=('#fff', 0.8))
    p.lines(['18歳未満の方は', '遊技できません', 'カードの貸し借りは', 'ご遠慮ください'], 19.6, 5.2, 2.35, 4.5, fill=K, align='l', kana=0.96, room=17.4)
@sheet('lender-plate', 26, 10, 30)
def _(p): p.rect(0, 0, 26, 10, AL2, 0.6); p.rect(0.5, 0.5, 25, 9, 'none', 0.3, '#3a3c40', 0.16); p.text('BALL UNIT  BU-44', 13, 3, 2.4, '#26282c', 'L'); p.text('AC 24 V  0.9 A  No. 20417', 13, 6.8, 2.0, '#26282c', 'L')
@sheet('lender-panel', 44, 797, 12)
def _(p):
    """all the words on the narrow front, x from its left edge, y down from its top (src/front/hall-lender.ts)"""
    ink = '#d9dde2'
    p.text('紙幣投入口', 22, 52, 5, ink, room=36, track=0.05)
    for i in range(3): p.path(f'M 18 {59.4 + 4.6 * i} L 22 {63 + 4.6 * i} L 26 {59.4 + 4.6 * i}', 'none', CY, 0.9, op=(0.45, 0.7, 1)[i])
    p.text('10000　5000', 22, 181.4, 3.7, G, 'L'); p.text('2000　1000', 22, 186.4, 3.7, G, 'L')
    p.rect(5, 422, 34, 11, '#ecedeb', 0.8); p.rect(5, 422, 34, 5.6, '#1d5fa8', 0.8); p.text('新しい紙幣も使えます', 22, 424.9, 2.75, '#fff', kana=0.96, room=32); p.text('硬貨は使えません', 22, 430.4, 2.75, K, kana=0.96)
    p.text('再プレイ', 22, 477, 4.8, ink, kana=0.96, track=0.05); p.text('カード挿入口', 22, 613, 4.8, ink, kana=0.96, room=38); M.card(p, 22, 624, 11, ink)
    p.rect(3, 716, 38, 24, '#eceae4', 1); p.circle(12.6, 728, 7.8, '#fff', RED, 1.7); p.path('M 7.2 722.6 L 18 733.4', 'none', RED, 1.6, 'butt'); p.text('18', 12.5, 728.2, 9.2, K, 'L', track=0.04, rim=('#fff', 0.8))
    p.lines(['18歳未満の方は', '遊技できません', 'カードの貸し借りは', 'ご遠慮ください'], 22.6, 721.2, 2.35, 4.5, fill=K, align='l', kana=0.96, room=17.4)
    p.rect(9, 780, 26, 10, AL2, 0.6); p.text('BALL UNIT  BU-44', 22, 783, 2.4, '#26282c', 'L'); p.text('AC 24 V  0.9 A  No. 20417', 22, 786.8, 2.0, '#26282c', 'L')
@sheet('lender-screen', 27, 78, 30)
def _(p):
    """the upright display of the unit at rest"""
    p.rect(0, 0, 27, 78, '#05070b')
    def box(y, t, v, u, top='#5f7fd0', low='#2a3f86'):
        p.rect(0.6, y, 25.8, 11.4, '#f4f6f8', 0.7); p.rect(0.6, y, 25.8, 4.6, p.grad([(0, top), (1, low)]), 0.7); p.text(t, 2, y + 2.4, 3.2, '#fff', align='l', track=0.2)
        p.sum([(v, 6.0, dict(font='L', fill='#10131a')), (u, 2.9, dict(fill='#10131a'))], 25.4, y + 10.0, 'r', 0.5)
    box(0.8, '残高', '3,000', '円'); box(13.2, '持玉', '1,250', '玉')
    p.rect(0.6, 25.8, 25.8, 7.4, p.grad([(0, '#2c9a52'), (1, '#136231')]), 0.8); M.card(p, 4.6, 29.5, 4.8, '#fff'); p.text('一般カード', 16.4, 29.6, 3.1, '#fff', kana=0.96, room=17.6)
    p.rect(0.6, 34.2, 25.8, 7.2, '#12161e', 0.6, '#39414e', 0.16); p.sum([('1', 4.6, dict(font='L')), ('玉', 2.5, {}), ('　4', 4.6, dict(font='L')), ('円', 2.5, {})], 13.5, 39.3, gap=0.4)
    def key(y, t, a, b, ink='#fff'): p.rect(0.8, y, 25.4, 7.6, p.grad([(0, a), (0.48, b), (0.52, b), (1, a)]), 1.2, '#e9edf2', 0.22); p.text(t, 13.5, y + 3.9, 3.5, ink, kana=0.96, track=0.08)
    key(43, '持玉遊技', '#6d7683', '#1e242d'); key(51.6, '玉貸', '#d79b2c', '#8a5208'); key(60.2, '係員呼出', '#e28b34', '#a34d06'); key(68.8, 'メニュー', '#6d7683', '#1e242d')

def picture(p, f, x, y, w, h):
    """a painted picture under the letters (art/source)"""
    import base64, io; from PIL import Image
    im = Image.open(f'{HERE}/source/{f}').convert('RGB'); b = io.BytesIO(); im.save(b, 'JPEG', quality=93)
    p.raw(f'<image x="{x}" y="{y}" width="{w}" height="{h}" preserveAspectRatio="xMidYMid slice" xlink:href="data:image/jpeg;base64,{base64.b64encode(b.getvalue()).decode()}"/>')

# ------------------------------------------------------------------ the machine's name, printed as its sign is cut
def sign(p, x, y, w, rim=(('#051a3c', 2.6), ('#ffb35a', 0.9)), light=(-0.45, 0.72, 0.53)):
    """the chiselled letters of title_shape.py as flat print, their middle at x, y"""
    ps = letters(w); k = w / 292; q = lambda r: 'M ' + ' L '.join(f'{x + a:.3f} {y - b:.3f}' for a, b, *_ in r) + ' Z'
    for c, d in rim: p.path(' '.join(q(r) for part in ps for r in part), c, c, 2 * d * k)
    for part in ps:
        for f in roof(part, [40 * k])[0]:
            a = -area(f); nx = -sum((f[i - 1][1] - f[i][1]) * (f[i - 1][2] + f[i][2]) for i in range(len(f))); ny = -sum((f[i - 1][2] - f[i][2]) * (f[i - 1][0] + f[i][0]) for i in range(len(f)))
            l = math.sqrt(nx * nx + ny * ny + 4 * a * a) or 1; g = (nx * light[0] + ny * light[1] + 2 * a * light[2]) / l; g = max(0.0, min(1.0, 0.5 + 0.55 * g))
            c = [round(u + (v - u) * g) for u, v in ((38, 250), (62, 252), (104, 255))]; h = '#%02x%02x%02x' % tuple(c); h2 = '#%02x%02x%02x' % tuple(min(255, round(v * 1.18 + 10)) for v in c)
            u = p.grad([(0, h2), (1, h)]) if g > 0.5 else p.grad([(0, h), (1, h2)]); p.path(q(f), u, u, 0.05 * k)
@sheet('counter-lcd', 286, 86, 10)
def _(p):
    """what the display over a machine shows while nobody plays: the name and the odds"""
    picture(p, 'board-cg.webp', 0, -8, 286, 304); p.rect(0, 0, 286, 86, '#020b1e', op=0.28); sign(p, 143, 33, 190, (('#041530', 3.6), ('#ffb35a', 1.1)))
    p.rect(0, 64.6, 286, 21.4, p.grad([(0, '#04122a', 0.6), (0.2, '#04122a', 0.92), (1, '#020a1a', 0.96)])); p.path('M 0 64.8 H 286', 'none', '#ffb35a', 0.5)
    p.text('大当り確率', 38, 75.6, 8.0, '#dfe9f4', track=0.06); p.sum([('約', 7.4, dict(fill='#ffd27a')), ('1/199.8', 17, dict(font='L', fill='#ffd27a', track=0.02))], 74, 81.2, 'l', 1.4)
    p.path('M 146 68.5 V 82.5', 'none', '#4d6c8c', 0.4); p.text('右打ち中', 176, 75.6, 8.0, '#dfe9f4', kana=0.96, track=0.04); p.sum([('約', 7.4, dict(fill='#7fe9c8')), ('1/55.2', 17, dict(font='L', fill='#7fe9c8', track=0.02))], 208, 81.2, 'l', 1.4)
@sheet('poster', 420, 594, 4)
def _(p):
    picture(p, 'board-cg.webp', -10, -8, 440, 468)
    p.rect(0, 330, 420, 264, p.grad([(0, '#020b1e', 0), (0.3, '#041a38', 0.8), (0.47, '#04152f', 1), (1, '#020b1e', 1)])); p.rect(0, 0, 420, 150, p.grad([(0, '#020b1e', 0.75), (1, '#020b1e', 0)]))
    M.rose(p, 210, 236, 58, '#ffd9a0'); sign(p, 210, 112, 376, (('#041530', 6), ('#ffb35a', 1.5)))
    p.text('極北をゆく砕氷船の航海', 210, 322, 15, '#eaf6ff', track=0.42, rim=('#041530', 1.4))
    p.path('M 96 374 H 324 L 312 388 L 324 402 H 96 L 108 388 Z', p.grad([(0, '#ffb35a'), (1, '#c85a10')])); p.text('大当り確率', 210, 388.4, 17, '#fff', track=0.3, fat=0.012)
    loud(p, '1/199.8', 210, 448, 316, 80, GOLD, [('#041530', 9), ('#ffffff', 6), ('#0b4a9c', 3)], lambda u, v: (u + 0.03 * v, v * (0.9 + 0.1 * u)), 'L', '#02091a', (3, 6), 0.35)
    p.path('M 34 499 H 386', 'none', '#ffb35a', 1)
    for i, (a, b, c) in enumerate((('右打ち中', '1/55.2', ''), ('ラウンド', '10', 'R'), ('時短', '96', '回'))):
        xx = 90 + i * 120; p.text(a, xx, 517, 11.4, '#bcd8ee', kana=0.96, track=0.06); p.sum([(b, 34, dict(font='L'))] + ([(c, 13, {})] if c else []), xx, 557, gap=1.5)
    p.text('設置台数・営業時間は店内の掲示をご覧ください', 210, 580, 8, '#7f9db8', 'R')

# ------------------------------------------------------------------ the signs of the machines beside ours
def logo(p, t, x, y, w, h, warp, font='B', fat=0.02):
    """letters cut to a shape: `warp` takes a point of the line, both from -1 to 1 with v up, and gives where it goes. Returns the outline"""
    from fontTools.pens.recordingPen import DecomposingRecordingPen
    from fontTools.pens.boundsPen import BoundsPen
    from vec import face
    d = []; n = len(t); _, _, cm0, em0, hm0 = face(font); adv = [hm0[cm0[ord(c)]][0] if ord(c) in cm0 else em0 for c in t]; run = [sum(adv[:i]) for i in range(n)]; full = sum(adv)
    for i, c in enumerate(t):
        k = font if ord(c) in face(font)[2] else 'B'; _, gs, cm, em, _ = face(k); b = BoundsPen(gs); gs[cm[ord(c)]].draw(b); x0, y0, x1, y1 = b.bounds; q = DecomposingRecordingPen(gs); gs[cm[ord(c)]].draw(q)
        # every letter fills its own cell; the space between is the same everywhere
        def at(pt, m=0.045):
            # figures keep their own widths and heights, so a point stays a point
            if font == 'L': u = -1 + 2 * (run[i] + pt[0]) / full; v = pt[1] / 0.7 / em0
            else: u = (pt[0] - x0) / (x1 - x0); v = (pt[1] - y0) / (y1 - y0); u = -1 + 2 * (i + m + u * (1 - 2 * m)) / n
            a, b_ = warp(u, -1 + 2 * v); return x + a * w / 2, y - b_ * h / 2
        now = (0, 0)
        for op, a in q.value:
            if op == 'moveTo': now = a[0]; d.append('M %.3f %.3f' % at(now))
            elif op == 'lineTo':
                for j in range(1, 7): m = tuple(now[z] + (a[0][z] - now[z]) * j / 6 for z in (0, 1)); d.append('L %.3f %.3f' % at(m))
                now = a[0]
            elif op == 'qCurveTo':
                if a[-1] is None: now = tuple((a[0][z] + a[-2][z]) / 2 for z in (0, 1)); a = (*a[:-1], now); d.append('M %.3f %.3f' % at(now))  # a ring without a corner
                pts = [now, *a]
                for j in range(1, len(pts) - 1):
                    c_ = pts[j]; e = pts[j + 1] if j == len(pts) - 2 else tuple((pts[j][z] + pts[j + 1][z]) / 2 for z in (0, 1)); d.append('Q %.3f %.3f %.3f %.3f' % (*at(c_), *at(e)))
                now = a[-1]
            else: d.append('Z')
    return ' '.join(d)
def rival(name, t, sub, w, h, warp, fill, line, side, deep, font='B', sy=1.5):
    @sheet(name, w, h, 12)
    def _(p):
        d = logo(p, t, w / 2, h * 0.47, w * 0.86, h * 0.62, warp, font); g = p.grad(fill)
        for i in range(12): p.raw(f'<g transform="translate(0 {sy * (12 - i) / 12 * 2.2:.2f})">'); p.path(d, deep, deep, 7.6); p.raw('</g>')
        p.path(d, side, side, 6.4); p.path(d, line, line, 3.6); p.path(d, side, side, 1.7); p.path(d, g, g, 0.5)
        # the upper edge of each stroke is lit
        p.raw(f'<g opacity="0.55"><path d="{d}" fill="none" stroke="#fff" stroke-width="0.5" stroke-linejoin="round" transform="translate(-0.25 -0.35)"/></g>'); p.path(d, g, None)
        if sub: p.text(sub, w / 2, h * 0.93, h * 0.105, line, 'L', track=0.5, rim=(side, 1.1), room=w * 0.8)
def loud(p, t, x, y, w, h, fill, rings, warp=lambda u, v: (u, v), font='D', deep=None, drop=(0, 0), gloss=0.0, shine='#ffffff'):
    """what a shop's printer does to a word: `rings` = (colour, width) from the outside in, a body falling away by `drop`, a gloss over the upper half"""
    d = logo(p, t, x, y, w, h, warp, font); paint = lambda c: p.grad(c) if isinstance(c, list) else c
    if deep:
        for i in range(14, 0, -1): p.raw(f'<g transform="translate({drop[0] * i / 14:.2f} {drop[1] * i / 14:.2f})">'); p.path(d, deep, deep, 2 * rings[0][1]); p.raw('</g>')
    for c, r in rings: g = paint(c); p.path(d, g, g, 2 * r)
    p.path(d, paint(fill))
    if gloss: p.clip(d, lambda: p.path(f'M {x - w} {y - h} H {x + w} V {y - h * 0.04} Q {x} {y + h * 0.10} {x - w} {y - h * 0.02} Z', p.grad([(0, shine, gloss), (1, shine, gloss * 0.35)])))
    return d
def rays(p, x, y, r, n, c, op=0.5, turn=0.0):
    p.path(' '.join(f'M {x} {y} L {x + r * math.cos(a):.1f} {y + r * math.sin(a):.1f} L {x + r * math.cos(a + math.pi / n):.1f} {y + r * math.sin(a + math.pi / n):.1f} Z' for a in [turn + 2 * math.pi * i / n for i in range(n)]), c, op=op)
def ball(p, x, y, r):
    """a steel ball as printers draw it: sky, a dark horizon, the floor's light, one glint"""
    p.circle(x, y + r * 0.1, r * 1.04, '#000', op=0.25)
    p.circle(x, y, r, p.grad([(0, '#f4f7fa'), (0.3, '#b9c4cf'), (0.47, '#55606d'), (0.53, '#1d242d'), (0.62, '#6d7986'), (0.85, '#dfe6ec'), (1, '#8e99a5')])); p.circle(x, y, r, p.radial([(0.7, '#000', 0), (1, '#05080c', 0.55)])); p.circle(x - r * 0.36, y - r * 0.42, r * 0.17, '#fff', op=0.95)
def spark(p, x, y, r, c='#fff'):
    p.path(f'M {x} {y - r} Q {x + r * .1} {y - r * .1} {x + r} {y} Q {x + r * .1} {y + r * .1} {x} {y + r} Q {x - r * .1} {y + r * .1} {x - r} {y} Q {x - r * .1} {y - r * .1} {x} {y - r} Z', c); p.circle(x, y, r * 0.55, p.radial([(0, c, 0.8), (1, c, 0)]))
GOLD = [(0, '#fffbe2'), (0.30, '#ffe27a'), (0.48, '#f0a818'), (0.52, '#b56a06'), (0.62, '#f2b93a'), (0.85, '#fff0a8'), (1, '#d08a14')]
STEEL = [(0, '#ffffff'), (0.36, '#dfe8f0'), (0.49, '#9fb0c0'), (0.52, '#50606f'), (0.64, '#a9bac9'), (1, '#f4f9fd')]
rival('rival-ember', '炎輪', 'ENRIN', 220, 80, lambda u, v: (u * (1 + 0.05 * v) + 0.06 * v, v * (0.80 + 0.26 * abs(u) ** 1.5) + 0.05 * u), [(0, '#fff3b0'), (0.42, '#ffb21c'), (0.55, '#ff5a10'), (1, '#b80c10')], '#ffe9a8', '#3a0206', '#7a0a0a')
rival('rival-jade', '翠嵐', 'SUIRAN', 220, 80, lambda u, v: (u + 0.12 * v, v * (1.0 - 0.18 * u * u) + 0.10 * math.sin(2.6 * u)), [(0, '#f0fff0'), (0.45, '#7df0a0'), (0.56, '#16a45a'), (1, '#04462e')], '#dffbe6', '#02180f', '#0a5c3c')
rival('rival-violet', '宵星', 'YOIBOSHI', 220, 80, lambda u, v: (u * (1 - 0.06 * v), v * 0.9 + 0.10 * (1 - u * u)), [(0, '#ffffff'), (0.4, '#e8c8ff'), (0.55, '#a45cf0'), (1, '#3c1c9c')], '#fff0c0', '#160536', '#43208c')
rival('rival-sun', '黄金丘', 'GOLDEN HILL', 250, 80, lambda u, v: (u * (1 + 0.04 * v), v * (0.92 + 0.1 * u * u) + 0.12 * (1 - u * u) - 0.05), [(0, '#fffbe0'), (0.4, '#ffd84a'), (0.54, '#d88a10'), (0.6, '#ffe27a'), (1, '#8a4a04')], '#fff7d0', '#2a1202', '#8a4a10')

# ------------------------------------------------------------------ the counter over the machine
@sheet('counter-face', 430, 118, 12)
def _(p):
    """printed on the black glass; clear where the display (286 x 86, in the middle) and the lamps are"""
    c = '#aeb4bb'
    p.path('M 66 14 H 60 V 104 H 66 M 364 14 H 370 V 104 H 364', 'none', '#4a4f57', 0.5)
    p.text('呼出', 37, 105.6, 5.4, c, track=0.2); p.text('メニュー', 393, 105.6, 4.6, c, kana=0.96, track=0.04)
    p.text('317', 37, 14.5, 9.5, '#e8ebee', 'L', track=0.05); p.text('番台', 37, 22, 3.6, c, track=0.2)
    p.text('AURORA ROUTE', 393, 14.5, 4.6, c, 'L', track=0.1, room=44)
    p.text('大当り', 100, 108.6, 3.6, c); p.text('小当り', 158, 108.6, 3.6, c); p.text('スタート', 215, 108.6, 3.6, c, kana=0.96); p.text('持玉', 272, 108.6, 3.6, c); p.text('差玉', 330, 108.6, 3.6, c)

# ------------------------------------------------------------------ the hall
PAPER, INK = '#f0efeb', '#23252b'
@sheet('hall-rate', 297, 420, 8)
def _(p):
    """what balls cost, framed on the wall at the end of the island"""
    p.rect(0, 0, 297, 420, PAPER); p.rect(0, 0, 297, 62, NAVY); p.text('貸玉料金', 148.5, 27, 33, '#fff', track=0.24); p.text('PRICE OF BALLS', 148.5, 51, 10.5, '#a9c6e6', 'L', track=0.36); p.rect(0, 62, 297, 3, '#c89b3c')
    def block(y, t, a, b, c1):
        p.rect(18, y, 261, 82, '#fff', 3, '#c4c8cd', 0.7); p.rect(18, y, 76, 82, c1, 3); p.rect(88, y, 8, 82, '#fff'); p.rect(88, y, 3, 82, c1)
        p.sum([(t, 36, dict(font='L')), ('円', 17, {})], 54.5, y + 39, gap=1.5); p.text('パチンコ', 54.5, y + 60, 12.4, '#fff', kana=1, track=0.02)
        p.last = None; p.sum([('1', 31, dict(font='L', fill=INK)), ('玉', 14, dict(fill=INK)), (a, 44, dict(font='L', fill=RED)), ('円', 17, dict(fill=INK))], 187, y + 42, gap=3)
        p.path(f'M 108 {y + 51} H 268', 'none', '#c4c8cd', 0.5); p.sum([('1,000', 19, dict(font='L', fill=INK)), ('円で', 10, dict(fill=INK)), (b, 19, dict(font='L', fill=INK)), ('玉', 10, dict(fill=INK))], 187, y + 70.5, gap=1.6)
    block(80, '4', '4', '250', '#b3202b'); block(172, '1', '1', '1,000', '#1c6b48')
    p.rect(18, 268, 261, 66, '#fff', 3, '#c4c8cd', 0.7); p.rect(18, 268, 261, 15, '#3f4753', 3); p.rect(18, 276, 261, 7, '#3f4753'); p.text('玉の借り方', 148.5, 275.8, 8.6, '#fff', track=0.14)
    for i, (h, t) in enumerate((('1', '台の左の機械に紙幣を入れます'), ('2', '台の「玉貸」を押すと、500円ぶんの玉が出ます'), ('3', '終わるときは「返却」を押し、カードを受け取ります'))):
        y = 292.5 + i * 14.6; p.circle(29, y, 5, NAVY); p.text(h, 29, y, 8.4, '#fff', 'L'); p.text(t, 39, y, 7.7, INK, align='l', kana=0.96, room=232)
    p.lines(['貸玉料金には消費税が含まれます。', '交換できる景品とその玉数は、カウンターに掲示しています。', '玉やカードを店の外へ持ち出すこと、他の方と貸し借りすることはできません。'], 20, 347, 6.4, 11, fill=INK, font='R', align='l', kana=0.97, room=257)
    p.path('M 18 380 H 279', 'none', '#c4c8cd', 0.6); p.text('当ホール　店長', 279, 397, 9.6, NAVY, align='r', kana=1, track=0.08); M.rose(p, 28, 398, 11, '#8a6a22')
@sheet('hall-rules', 297, 420, 8)
def _(p):
    p.rect(0, 0, 297, 420, PAPER); p.rect(9, 9, 279, 402, 'none', 2, NAVY, 1.1); p.rect(11.4, 11.4, 274.2, 397.2, 'none', 1, NAVY, 0.35)
    p.text('ご遊技のお客さまへ', 148.5, 36, 23, NAVY, kana=0.94, track=0.06); p.path('M 40 53 H 257', 'none', '#c89b3c', 1.1)
    t = [('18歳未満の方は、入場も遊技もできません。', '年齢が分かるものを見せていただくことがあります。'), ('台をたたく、ゆする、ハンドルを固定するなどの遊技はできません。', '見かけたときは、係員がお声をかけます。'), ('台を取っておけるのは、食事の間の40分までです。', '係員に声をかけ、札を受け取ってください。'), ('車の中にお子様やペットを残さないでください。', '見つけたときは、すぐに警察と消防へ知らせます。'), ('お酒に酔った方、ほかの方の迷惑になる方の遊技はお断りします。', 'たばこは、決められた場所でお願いします。'), ('のめり込みに注意し、時間と金額を決めて遊びましょう。', '心配なときは、係員に相談窓口をおたずねください。')]
    for i, (a, b) in enumerate(t):
        y = 74 + i * 48; p.rect(24, y - 8, 17, 17, NAVY, 2.4); p.text(str(i + 1), 32.5, y + 0.6, 15, '#fff', 'L'); p.text(a, 48, y - 2, 8.6, INK, align='l', kana=0.96, room=226); p.text(b, 48, y + 12.6, 7.0, '#4a4e57', 'R', 'l', kana=0.97, room=226); p.path(f'M 24 {y + 25.5} H 273', 'none', '#c4c8cd', 0.45)
    p.text('お困りのことは、台の上の「呼出」でお知らせください', 148.5, 366, 9.2, RED, kana=0.96, room=246); p.text('当ホール　店長', 148.5, 389, 9.6, NAVY, track=0.08)
@sheet('hall-minors', 210, 297, 8)
def _(p):
    p.rect(0, 0, 210, 297, '#f2f1ee'); p.circle(105, 104, 72, '#fff', RED, 16); p.path('M 55.4 54.4 L 154.6 153.6', 'none', RED, 15, 'butt'); p.text('18', 103, 106, 92, INK, 'L', track=0.03, rim=('#fff', 8))
    p.text('18歳未満', 105, 208, 33, INK, fat=0.01, digits=('L', 40, 1.1)); p.text('入場をお断りします', 105, 240, 17.6, INK, kana=0.95, track=0.02); p.rect(0, 262, 210, 35, RED); p.text('年齢確認にご協力ください', 105, 279.6, 13.4, '#fff', kana=0.95, track=0.04)
@sheet('hall-smoke', 150, 200, 8)
def _(p):
    p.rect(0, 0, 150, 200, '#f2f1ee', 3); p.circle(75, 70, 52, '#fff'); M.cigarette(p, 73, 76, 84, INK); M.bar(p, 75, 70, 110, RED, None, 10)
    p.text('遊技中は禁煙', 75, 145, 19.4, INK, track=0.03); p.text('NO SMOKING', 75, 164, 12, INK, 'L', track=0.16); p.rect(0, 178, 150, 22, '#3f4753', 3); p.rect(0, 178, 150, 10, '#3f4753'); p.text('喫煙室はカウンター横にあります', 75, 189.2, 8.4, '#fff', kana=0.96)
@sheet('hall-exit', 330, 110, 6)
def _(p):
    p.rect(0, 0, 330, 110, '#0d8a4a'); p.rect(14, 12, 88, 86, '#f4fbf4'); M.runner(p, 58, 56, 84, '#0d8a4a'); p.text('非常口', 210, 46, 48, '#f4fbf4', track=0.1, fat=0.006); p.text('EXIT', 210, 88, 24, '#f4fbf4', 'L', track=0.5)
def banner(name, yen, sub, lo, hi, tint, spec, first, last):
    @sheet(name, 1200, 260, 3)
    def _(p):
        """hangs over the aisle"""
        p.rect(0, 0, 1200, 260, p.grad([(0, lo[0]), (0.5, lo[1]), (1, lo[0])])); rays(p, 250, 140, 1100, 26, hi, 0.16, 0.05)
        for i in range(5): p.path(f'M {-60 + i * 30} 260 C 300 {150 + i * 16} 620 {330 - i * 26} 960 {60 + i * 24}', 'none', tint, 2.2, op=0.28)
        for y in (0, 247): p.rect(0, y, 1200, 13, p.grad(GOLD))
        for y in (15.5, 243.5): p.path(f'M 0 {y} H 1200', 'none', '#120a02', 1.6)
        loud(p, yen, 158, 128, 150 if yen == '4' else 96, 188, GOLD, [('#1a0c04', 15), ('#ffffff', 10), (spec, 5.5)], lambda u, v: (u + 0.05 * v, v), 'L', '#140a06', (5, 9), 0.35)
        loud(p, '円', 296, 172, 92, 98, GOLD, [('#1a0c04', 11), ('#ffffff', 7), (spec, 3.6)], lambda u, v: (u + 0.05 * v, v), 'D', '#140a06', (4, 7), 0.3)
        loud(p, 'パチンコ', 640, 110, 540, 132, STEEL, [('#0a0d14', 14), ('#ffffff', 9), (spec, 5)], lambda u, v: (u + 0.03 * v, v * (1 - 0.06 * u * u) + 0.03 * (1 - u * u)), 'D', '#05070c', (4, 9), 0.4)
        p.text(sub, 640, 212, 28, '#fff', kana=0.96, track=0.12, fat=0.012, rim=('#0a0d14', 3.4), digits=('L', 38, 1.05))
        for x, y, r in ((392, 214, 15), (366, 226, 9), (896, 210, 17), (926, 224, 10), (62, 214, 14), (88, 230, 8)): ball(p, x, y, r)
        p.rect(978, 34, 188, 192, '#0a0d14', 14); p.rect(982, 38, 180, 184, p.grad([(0, '#fdfdfb'), (1, '#dfe2e4')]), 11); p.rect(982, 38, 180, 34, spec, 11); p.rect(982, 56, 180, 16, spec); p.text('台番号', 1072, 55.5, 22, '#fff', track=0.3)
        p.text(first, 1072, 107, 58, INK, 'L', track=0.03); p.path('M 1072 137 V 153', 'none', spec, 6, 'butt'); p.text(last, 1072, 184, 58, INK, 'L', track=0.03)
banner('hall-banner', '4', '1,000円で250玉', ('#120512', '#8c1220'), '#ff8a4a', '#ffd27a', '#b3141f', '301', '320')
banner('hall-banner-1', '1', 'ゆっくり遊べる1円コーナー', ('#02140e', '#0d7a4c'), '#a8ffcf', '#c8ffe0', '#0a7a48', '321', '340')
@sheet('hall-new', 420, 130, 8)
def _(p):
    p.rect(0, 0, 420, 130, p.radial([(0, '#ff5a2a'), (0.45, '#d8141c'), (1, '#5c0410')], 0.36, 0.5, 0.75)); rays(p, 150, 64, 420, 30, '#ffd23a', 0.34, 0.03)
    for i in range(46): r = (i * 37 % 11) / 11; p.circle((i * 97.3) % 420, (i * 53.9) % 130, 0.8 + 1.8 * r, '#ffe9a0', op=round(0.25 + 0.5 * r, 2))
    for q, c in ((0, '#2a0206'), (2.4, p.grad(GOLD)), (7.0, '#2a0206')): p.raw(f'<rect x="{q}" y="{q}" width="{420 - 2 * q}" height="{130 - 2 * q}" fill="none" stroke="{c}" stroke-width="{4.6 if q == 2.4 else 1.4}" rx="{3 if q else 0}"/>')
    loud(p, '新台', 140, 62, 214, 88, GOLD, [('#2a0206', 8.4), ('#ffffff', 6.0), ('#c00d18', 2.8)], lambda u, v: (u * (1 + 0.03 * v) + 0.06 * v, v * (0.92 + 0.12 * abs(u)) + 0.05 * u), 'D', '#2a0206', (3, 5), 0.35)
    loud(p, '導入', 316, 48, 128, 56, STEEL, [('#2a0206', 7), ('#e01822', 4.8), ('#ffffff', 2.6), ('#14204a', 1.4)], lambda u, v: (u + 0.06 * v, v + 0.05 * u), 'D', '#2a0206', (2.4, 4), 0.3)
    p.path('M 232 88 L 402 80 L 394 95 L 404 110 L 234 116 L 243 101.5 Z', '#2a0206', '#2a0206', 2.4); p.path('M 235 90 L 398 82.4 L 390.6 95 L 400 108 L 237 113.8 L 245.6 101.4 Z', p.grad([(0, '#fff36a'), (1, '#ffc400')])); p.text('本日より登場', 318, 98.4, 17.5, '#1a0508', kana=0.95, track=0.06, fat=0.014, rot=-2.3)
    for x, y, r in ((36, 22, 9), (258, 24, 7), (398, 30, 8), (222, 112, 6), (24, 104, 5)): spark(p, x, y, r)
@sheet('pop-popular', 420, 130, 8)
def _(p):
    p.rect(0, 0, 420, 130, p.radial([(0, '#fff8a8'), (0.5, '#ffd400'), (1, '#f08a00')], 0.5, 0.42, 0.7)); rays(p, 210, 54, 420, 36, '#ff9a00', 0.42)
    p.path('M 0 0 H 420 V 7 H 0 Z', '#c40d18'); p.path('M 0 123 H 420 V 130 H 0 Z', '#c40d18')
    loud(p, '人気機種', 210, 50, 366, 72, [(0, '#ff6a3a'), (0.5, '#e0101c'), (0.54, '#a00510'), (1, '#e8222a')], [('#3a0206', 7.2), ('#ffffff', 5.2), ('#3a0206', 1.0)], lambda u, v: (u * (1 + 0.02 * v), v * (0.86 + 0.16 * u * u) + 0.10 * (1 - u * u)), 'D', '#3a0206', (2, 4.6), 0.28)
    p.path('M 70 96 H 350 L 342 107.5 L 350 119 H 70 L 78 107.5 Z', '#3a0206', '#3a0206', 2.6); p.path('M 73 97.6 H 347 L 340 107.5 L 347 117.4 H 73 L 80 107.5 Z', p.grad([(0, '#e81c26'), (1, '#a60812')])); p.text('じっくり遊べる定番台', 210, 107.6, 15.4, '#fff', kana=0.96, track=0.12, fat=0.01)
    for x, y, r in ((34, 104, 13), (56, 114, 7), (386, 104, 13), (364, 114, 7)): ball(p, x, y, r)
    for x, y, r in ((20, 26, 8), (404, 22, 9), (118, 92, 5), (300, 90, 5)): spark(p, x, y, r)
@sheet('pop-easy', 420, 130, 8)
def _(p):
    p.rect(0, 0, 420, 130, p.grad([(0, '#ffe3ee'), (0.55, '#fff6d8'), (1, '#ffd9b8')]))
    for i in range(33):
        for j in range(4): r = 3.4 * (1 - j / 4.2); p.circle(i * 13 + (j % 2) * 6.5, 4 + j * 7, r, '#ff8fb4', op=0.55); p.circle(i * 13 + (j % 2) * 6.5, 126 - j * 7, r, '#ffab4a', op=0.55)
    loud(p, 'あそびやすい', 138, 50, 240, 50, [(0, '#ff9ac0'), (0.5, '#f0407e'), (1, '#c8145a')], [('#7a0a3a', 5.6), ('#ffffff', 4.4), ('#7a0a3a', 0.8)], lambda u, v: (u, v + 0.16 * math.sin(3.4 * u + 0.6)), 'M', '#7a0a3a', (1.4, 3), 0.3)
    p.rect(40, 88, 196, 24, '#7a0a3a', 12); p.rect(41.4, 89.4, 193.2, 21.2, '#fff', 10.6); p.text('大当りしやすいタイプ', 138, 100.2, 13.6, '#c8145a', kana=0.96, track=0.03)
    p.circle(338, 65, 59, '#fff'); p.circle(338, 65, 56, p.radial([(0, '#fff7c0'), (0.7, '#ffd63a'), (1, '#f0a000')])); p.circle(338, 65, 56, 'none', '#c8145a', 2.4)
    p.text('大当り確率', 338, 29, 11.4, '#7a0a3a', track=0.04, fat=0.012); loud(p, '1/99', 338, 74, 98, 54, [(0, '#ff5a3a'), (0.5, '#e0101c'), (1, '#a00510')], [('#ffffff', 4.2), ('#5a0410', 1.4)], lambda u, v: (u + 0.05 * v, v * (0.8 + 0.2 * min(1, max(0, u + 1)))), 'L', None, (0, 0), 0.25)
    for x, y, r in ((276, 22, 7), (400, 112, 7), (18, 66, 6)): spark(p, x, y, r)
@sheet('pop-more', 420, 130, 8)
def _(p):
    p.rect(0, 0, 420, 130, p.grad([(0, '#0a3fa0'), (0.5, '#1f8ae0'), (1, '#062a78')])); rays(p, 120, 60, 420, 24, '#8fe0ff', 0.26, 0.07)
    for i in range(-2, 34): p.path(f'M {i * 13} 130 l 9 -20 h 6.4 l -9 20 Z', '#ffe100' if i % 2 else '#101216')
    p.path('M 0 109 H 420', 'none', '#101216', 2.4)
    loud(p, '増台', 116, 54, 196, 80, STEEL, [('#04102e', 7.6), ('#ffe100', 5.4), ('#04102e', 2.6)], lambda u, v: (u + 0.08 * v, v + 0.04 * u), 'D', '#04102e', (3, 5), 0.35)
    loud(p, '20', 270, 58, 82, 78, GOLD, [('#04102e', 6.4), ('#ffffff', 4.4), ('#c40d18', 2.4)], lambda u, v: (u + 0.06 * v, v), 'L', '#04102e', (2.4, 4), 0.3)
    loud(p, '台設置', 364, 74, 92, 34, '#ffffff', [('#04102e', 5.4), ('#c40d18', 3), ('#ffffff', 0.8)], lambda u, v: (u + 0.06 * v, v), 'B', '#04102e', (1.6, 3)); p.text('まとめて', 362, 38, 16, '#ffe100', kana=1, fat=0.02, rim=('#04102e', 2.6), track=0.04)
@sheet('kiosk-guide', 200, 90, 10)
def _(p):
    """beside the lending unit's column, for those who play the first time"""
    p.rect(0, 0, 200, 90, '#f3f2ee', 3); p.rect(0, 0, 200, 18, '#14539a', 3); p.rect(0, 9, 200, 9, '#14539a'); p.text('はじめての方へ', 100, 9.4, 10.6, '#fff', 'D', track=0.08)
    for i, (t, u) in enumerate((('紙幣を', '入れる'), ('「玉貸」を', '押す'), ('ハンドルを', '回す'))):
        x = 34 + i * 66; p.rect(x - 28, 24, 56, 60, '#fff', 3, '#c4c8cd', 0.6); p.circle(x - 21, 31, 4.6, '#d3202c'); p.text(str(i + 1), x - 21, 31, 7.4, '#fff', 'L'); p.lines([t, u], x, 70, 7.4, 9, fill=INK, kana=0.96)
        if i < 2: p.path(f'M {x + 30} 50 l 5 4.5 l -5 4.5 Z', '#14539a')
        if i == 0: p.rect(x - 15, 35, 30, 14, '#cfe0d2', 1, '#3c6b4c', 0.9); p.circle(x, 42, 4.4, 'none', '#3c6b4c', 0.9); p.path(f'M {x - 5} 56 L {x} 61 L {x + 5} 56 M {x} 60 V 52', 'none', '#14539a', 1.4)
        elif i == 1: p.rect(x - 14, 48, 28, 11, '#d9dde2', 2, '#5a6068', 0.9); p.text('玉貸', x, 53.6, 5.6, INK); M.put(p, M.POINT, x + 4, 42, 22, '#fff', INK, 4.4, 180)
        else: p.circle(x, 46, 11, '#d9dde2', '#5a6068', 0.9); p.circle(x, 46, 6.4, '#fff', '#5a6068', 0.9); p.path(f'M {x - 12} 36 A 15.5 15.5 0 0 1 {x + 13} 37.4', 'none', '#d3202c', 1.6); p.path(f'M {x + 14.6} 40 l -5.4 -1.2 l 4.6 -4.4 Z', '#d3202c', '#d3202c', 0.6)
@sheet('rate-strip', 420, 34, 10)
def _(p):
    """under the counter, over each machine"""
    p.rect(0, 0, 420, 34, '#f1f0ec'); p.rect(0, 0, 96, 34, '#b3202b'); p.sum([('4', 27, dict(font='L')), ('円パチンコ', 12.4, {})], 48, 26.4, gap=1); 
    p.sum([('1', 18, dict(font='L', fill=INK)), ('玉', 9.6, dict(fill=INK)), ('4', 23, dict(font='L', fill=RED)), ('円', 9.6, dict(fill=INK))], 146, 24.6, gap=1.2); p.path('M 188 7 V 27', 'none', '#b9bcc0', 0.6)
    p.sum([('1,000', 18, dict(font='L', fill=INK)), ('円＝', 9.6, dict(fill=INK)), ('250', 18, dict(font='L', fill=INK)), ('玉', 9.6, dict(fill=INK))], 254, 24.2, gap=1); p.path('M 320 7 V 27', 'none', '#b9bcc0', 0.6); p.lines(['貸玉料金は', '消費税を含みます'], 370, 12.6, 6.6, 10, fill=INK, font='R', kana=0.97)
def number(n):
    @sheet(f'number-{n}', 46, 28, 20)
    def _(p): p.rect(0, 0, 46, 28, '#1a1c20', 2.4); p.rect(1.2, 1.2, 43.6, 25.6, 'none', 1.6, '#8f959c', 0.4); p.text(str(n), 23, 12.4, 19.5, '#f0f2f3', 'L', track=0.04); p.text('番台', 23, 23.4, 3.9, '#aeb4bb', track=0.4)
for n in (315, 316, 317, 318, 319, 338, 339, 340): number(n)
@sheet('island-number', 240, 240, 6)
def _(p): p.rect(0, 0, 240, 240, NAVY, 12); p.rect(8, 8, 224, 224, 'none', 8, '#c89b3c', 2.4); p.text('3', 120, 96, 170, '#fff', 'L'); p.text('番島', 120, 194, 34, '#fff', track=0.3)
@sheet('seat-taken', 120, 170, 12)
def _(p):
    p.rect(0, 0, 120, 170, '#f7c318', 6); p.rect(4, 4, 112, 162, 'none', 4, INK, 1); p.text('食事休憩中', 60, 34, 19.4, INK, track=0.02, fat=0.008); p.path('M 12 52 H 108', 'none', INK, 0.8)
    M.put(p, 'M -34 -40 V -12 Q -34 -2 -26 0 V 40 Q -26 44 -22 44 Q -18 44 -18 40 V 0 Q -10 -2 -10 -12 V -40 M -22 -40 V -14 M 22 44 Q 18 44 18 40 V -40 Q 36 -34 36 -8 Q 36 4 26 6 V 40 Q 26 44 22 44 Z', 60, 82, 46, 'none', INK, 5)
    p.sum([('40', 34, dict(font='L', fill=RED)), ('分まで', 14, dict(fill=INK))], 60, 134, gap=2); p.text('この台はお客さまがご遊技中です', 60, 152, 6.5, INK, kana=0.96, room=104)
@sheet('hall-belongings', 148, 105, 12)
def _(p):
    p.rect(0, 0, 148, 105, '#fdf6df', 3); p.rect(0, 0, 148, 26, '#e06a12', 3); p.rect(0, 14, 148, 12, '#e06a12'); M.triangle(p, 18, 13.4, 19, '#fff', '#e06a12', False); p.text('置き引きに注意', 86, 13.6, 13.6, '#fff', kana=0.95, track=0.03)
    p.lines(['席を離れるときは', '財布・携帯電話・カードを', '必ずお持ちください'], 74, 42, 11.2, 17.6, fill=INK, kana=0.96); p.text('店内での盗難の責任は負いかねます', 74, 95.4, 5.4, '#5a5c63', 'R')
@sheet('charge-plate', 34, 46, 30)
def _(p):
    p.rect(0, 0, 34, 46, '#101216', 2.4); M.socket(p, 17, 15, 21, '#8ed3ff'); p.text('充電', 17, 31.6, 6.2, '#e4e9ed', track=0.26); p.text('USB  5 V 2 A', 17, 39.4, 3.6, G, 'L', track=0.05)
@sheet('tray-guide', 90, 12, 30)
def _(p):
    p.text('玉をここへ流すと、自動で数えます', 47.6, 6, 4.3, '#c9ced4', kana=0.96, room=80); M.arrow(p, 4.2, 6, 7, CY, tail=False)
@sheet('call-plate', 40, 26, 30)
def _(p): p.rect(0, 0, 40, 26, '#eceae4', 1.6); p.rect(0, 0, 40, 9.4, '#1d5fa8', 1.6); p.rect(0, 6, 40, 3.4, '#1d5fa8'); p.text('ご用の方は', 20, 4.9, 4.3, '#fff', 'D', track=0.06); p.lines(['台の上の「呼出」を', '押してください'], 20, 14.4, 3.7, 6.2, fill=INK, kana=0.96, room=37)
@sheet('hall-stop', 210, 80, 10)
def _(p):
    p.rect(0, 0, 210, 80, '#f0efeb', 3); p.rect(0, 0, 58, 80, '#2a6db5', 3); p.rect(48, 0, 10, 80, '#2a6db5'); M.finger(p, 29, 41, 58, '#fff')
    p.text('のめり込みに注意しましょう', 67, 21, 10.6, INK, align='l', kana=0.95, track=-0.02, room=136); p.path('M 67 34 H 203', 'none', '#2a6db5', 1)
    p.lines(['時間と金額を決めて、', '生活に無理のない範囲で楽しみましょう。'], 67, 47, 7.4, 15, fill=INK, font='R', align='l', kana=0.96, room=136)

# ------------------------------------------------------------------ the engine telegraph and the gauge on the LCD (lcd_telegraph.py)
@sheet('lcd-telegraph', 100, 100, 14)
def _(p):
    for t, a, c in (('停止', 150, '#1b2233'), ('微速', 110, '#0b3a78'), ('半速', 70, '#eef6ff'), ('全速', 30, '#fff4d8')):
        q = math.radians(a); p.text(t, 50 + 30.4 * math.cos(q), 50 - 30.4 * math.sin(q), 10.6, c, rot=(90 - a) * 0.72, fat=0.022, track=-0.03, cond=0.94)
    for i in range(61):
        a = math.radians(170 - i * 160 / 60); r0, r1 = (43.2, 45.4) if i % 5 else (42.2, 45.4)
        p.path(f'M {50 + r0 * math.cos(a):.3f} {50 - r0 * math.sin(a):.3f} L {50 + r1 * math.cos(a):.3f} {50 - r1 * math.sin(a):.3f}', 'none', '#e9d9a8', 0.42 if i % 5 else 0.9, 'butt')
    p.text('ENGINE ORDER', 50, 76.0, 5.4, '#d8c080', 'L', track=0.16)
@sheet('lcd-gauge', 40, 40, 14)
def _(p):
    p.circle(20, 20, 19, '#efe7d2')
    for i in range(41):
        a = math.radians(225 - i * 270 / 40); r0 = 13.2 if i % 5 else 11.8; c = '#c81a10' if i >= 30 else '#1c1a18'
        p.path(f'M {20 + r0 * math.cos(a):.3f} {20 - r0 * math.sin(a):.3f} L {20 + 15.6 * math.cos(a):.3f} {20 - 15.6 * math.sin(a):.3f}', 'none', c, 0.35 if i % 5 else 0.8, 'butt')
    b = [math.radians(v) for v in (22, -45)]; p.path(f'M {20 + 16.6 * math.cos(b[0]):.3f} {20 - 16.6 * math.sin(b[0]):.3f} A 16.6 16.6 0 0 1 {20 + 16.6 * math.cos(b[1]):.3f} {20 - 16.6 * math.sin(b[1]):.3f}', 'none', '#d8200f', 1.8, 'butt')
    for i in range(0, 9): a = math.radians(225 - i * 270 / 8); p.text(str(i * 2), 20 + 9.4 * math.cos(a), 20 - 9.4 * math.sin(a), 3.6, '#1c1a18' if i < 6 else '#c81a10', 'L')

LABELS = 'warn-pinch warn-hot warn-shock warn-sensor sticker-serial sticker-check sticker-seal sticker-lot sticker-spec sticker-notice lender-new-note lender-minor call-plate kiosk-guide seat-taken hall-belongings hall-stop charge-plate rate-strip'.split()
def press_of(n):
    if n in LABELS: return 'label'
    if n.startswith(('lender-screen', 'counter-', 'rival-', 'number-', 'island', 'lender-panel', 'lcd-')) or n in ('plate-rating', 'sticker-maker', 'lender-plate', 'hall-exit'): return None
    return 'offset' if n.startswith(('hall-', 'pop-', 'poster')) else 'silk'

if __name__ == '__main__':
    want = sys.argv[1:] or list(ALL); bad = [n for n in want if n not in ALL]
    if bad: sys.exit('no such print: ' + ' '.join(bad))
    for n in want: w, h, px, fn = ALL[n]; p = Print(w, h); fn(p); p.save(n, px, press_of(n))
    json.dump({n: [v[0], v[1]] for n, v in ALL.items()}, open(HERE + '/sizes.json', 'w'), indent=0)
    # those with a ground of their own are cut from sheet: the radius of their corners (art.put gives them a thickness)
    from PIL import Image
    g = {}
    for n, (w, h, px, _) in ALL.items():
        f = f'{HERE}/{n}.png'
        if not os.path.exists(f): continue
        a = Image.open(f).convert('RGBA').getchannel('A'); W_, H_ = a.size
        if min(a.getpixel(q) for q in ((W_ // 2, 1), (W_ // 2, H_ - 2), (1, H_ // 2), (W_ - 2, H_ // 2))) > 200: x = next(x for x in range(W_) if a.getpixel((x, 1)) > 128) / px; g[n] = round(min(w / 2, h / 2, x + 1.5 / px + math.sqrt(3 * x / px)) if x else 0, 2)
    json.dump(g, open(HERE + '/ground.json', 'w'), indent=0)
    print(len(want), 'prints')
