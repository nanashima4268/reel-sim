"""Rebuild the local WOFF2 subsets. See docs/research/print-assets.md."""
from pathlib import Path
from subprocess import run
import sys

sources = [Path('index.html'), *Path('src').rglob('*.ts'), *Path('src').rglob('*.tsx')]
kana = ''.join(chr(i) for i in range(0x3041, 0x3100))
ui = ''.join(sorted(set(''.join(p.read_text() for p in sources) + kana + '〜・、。「」（）！？：／…')))
fox = '狐宵祭大当り小一二三四五六七八九十夜残枚再遊技始動投入待機絵柄揃お囃子中準備化かし道舞勝負花火面刻0123456789G+＋×ー'
# and everything machine 3's LCD writes (src/front/fox-screen.ts)
fox = ''.join(sorted(set(fox + 'ARTVS' + ''.join(c for c in Path('src/front/fox-screen.ts').read_text() if ord(c) > 127))))
for family, chars in {
    'delagothicone': ui,
    'shipporiminchob1': '紅玉坑道回胴模擬遊技台号機試作案前兆なし純増約枚0123456789AB（）RUBY SHAFT',
    'bizudpgothic': ui,
    # the LCD of machine 2: what its screen says, and the names of the end screens
    'reggaeone': ''.join(sorted(set(''.join(p.read_text() for p in [*Path('src/front/lcd').glob('*.ts'), *Path('src/machines').glob('m2*.ts')])) - set('\n'))) + kana,
    'barlowcondensed': ''.join(map(chr, range(32, 127))) + '¥−＋×',
    'shrikhand': ''.join(map(chr, range(32, 127))),
    # the title, tags and lit windows of machine 3, and what its LCD says
    'yujiboku': fox,
    'pottaone': fox,
}.items():
    source = Path('out/type') / family
    output = Path('public/type') / family
    licence = source.with_suffix('.txt').read_text()
    output.with_suffix('.txt').write_text(''.join(line.rstrip() + '\n' for line in licence.splitlines()))
    run([sys.executable, '-m', 'fontTools.subset', source.with_suffix('.ttf'),
         '--flavor=woff2', '--text=' + chars, '--name-IDs=*',
         '--output-file=' + str(output.with_suffix('.woff2'))], check=True)
