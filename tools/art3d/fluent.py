#!/usr/bin/env python3
"""把 Microsoft Fluent Emoji 的 3D 圖（MIT，見 fluent/LICENSE）縮小成 tools/art3d/fluent/*.webp。

用法：python tools/art3d/fluent.py <放原始 *_3d.png 的資料夾>
要加新圖：把名字加進 NAMES 再執行，最後跑 embed.py。需要 Pillow。
"""
import pathlib, sys
from PIL import Image

BIG = 't-rex sauropod rabbit_face cat_face dog_face frog chipmunk teddy_bear deciduous_tree evergreen_tree palm_tree umbrella_on_ground playground_slide tent birthday_cake'.split()
NAMES = BIG + '''strawberry cookie red_apple sandwich cupcake doughnut banana watermelon
sailboat crab spiral_shell sunflower tulip mushroom wood cloud sun candle bubbles lotus
umbrella_with_rain_drops butterfly rainbow kite'''.split()
src, out = pathlib.Path(sys.argv[1]), pathlib.Path(__file__).parent / 'fluent'
for n in NAMES:
    im = Image.open(src / f'{n}_3d.png').convert('RGBA')
    if n == 'bubbles':   # 只取最大的那一顆泡泡
        im, n = im.crop((92, 0, 256, 164)), 'bubble'
        px = im.load()
        for y in range(im.height):
            for x in range(im.width):
                if (x - 84) ** 2 + (y - 73) ** 2 > 77 ** 2: px[x, y] = (0, 0, 0, 0)
    if n == 'birthday_cake': im = im.crop((0, 75, 256, 256))   # 去掉原本的 3 根蠟燭，孩子才不會多數
    im = im.crop(im.getbbox())
    im.thumbnail((224, 224) if n in BIG else (144, 144), Image.LANCZOS)
    im.save(out / f'{n}.webp', quality=84, method=6)
