#!/usr/bin/env python3
"""把 tools/art3d/out（小熊）、tools/art3d/fluent（野餐）和 tools/art3d/guests（恐龍客人）的 *.webp 以 base64 嵌進 montessori_math_game.html（單一檔案、可離線）。

- <style id="art3d">：每張圖一個 .art-<名稱>（小熊除外）
- <image data-art="bear_…">：小熊各部位的 href
可重複執行，結果相同。
"""
import base64, pathlib, re

ROOT = pathlib.Path(__file__).resolve().parents[2]
PAGE = ROOT / 'montessori_math_game.html'
ART = {p.stem: 'data:image/webp;base64,' + base64.b64encode(p.read_bytes()).decode()
       for d in ('out', 'fluent', 'guests') for p in sorted((ROOT / 'tools/art3d' / d).glob('*.webp'))}

text = PAGE.read_bytes().decode('utf-8')
css = '\r\n'.join(f'  .art-{k} {{ background-image: url({v}); }}' for k, v in ART.items() if not k.startswith('bear_'))
text, n = re.subn(r'(<style id="art3d">).*?(</style>)', lambda m: f'{m[1]}\r\n{css}\r\n  {m[2]}', text, flags=re.S)
assert n == 1, '找不到 <style id="art3d">'
text, n = re.subn(r'(data-art="(bear_\w+)" href=")[^"]*', lambda m: m[1] + ART[m[2]], text)
assert n == sum(k.startswith('bear_') for k in ART), n
PAGE.write_bytes(text.encode('utf-8'))
print('embedded', len(ART), 'images,', sum(map(len, ART.values())) // 1024, 'KB')
