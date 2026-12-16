"""Rebuild the local WOFF2 subsets. See docs/research/print-assets.md."""
from pathlib import Path
from subprocess import run
import sys

sources = [Path('index.html'), *Path('src').rglob('*.ts'), *Path('src').rglob('*.tsx')]
kana = ''.join(chr(i) for i in range(0x3041, 0x3100))
ui = ''.join(sorted(set(''.join(p.read_text() for p in sources) + kana + '〜・、。「」（）！？：／…')))
for family, chars in {
    'delagothicone': ui,
    'shipporiminchob1': '紅玉坑道回胴模擬遊技台号機試作案前兆なし純増約枚0123456789AB（）',
    'bizudpgothic': ui,
    'barlowcondensed': ''.join(map(chr, range(32, 127))) + '¥−＋×',
    'shrikhand': ''.join(map(chr, range(32, 127))),
}.items():
    source = Path('out/type') / family
    output = Path('public/type') / family
    licence = source.with_suffix('.txt').read_text()
    output.with_suffix('.txt').write_text(''.join(line.rstrip() + '\n' for line in licence.splitlines()))
    run([sys.executable, '-m', 'fontTools.subset', source.with_suffix('.ttf'),
         '--flavor=woff2', '--text=' + chars, '--name-IDs=*',
         '--output-file=' + str(output.with_suffix('.woff2'))], check=True)
