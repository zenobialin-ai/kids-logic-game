#!/usr/bin/env python3
"""把綠色背景的角色圖去背、裁邊、縮小成 tools/art3d/guests/*.webp（檔名不變）。

用法：python tools/art3d/cutout.py <放綠底圖的資料夾>，最後跑 embed.py。需要 Pillow、numpy。
角色身上不能有綠色，否則會一起被去掉。
"""
import pathlib, sys
import numpy as np
from PIL import Image

src, out = pathlib.Path(sys.argv[1]), pathlib.Path(__file__).parent / 'guests'
out.mkdir(exist_ok=True)
for f in sorted(p for p in src.iterdir() if p.suffix.lower() in ('.png', '.webp', '.jpg', '.jpeg')):
    a = np.asarray(Image.open(f).convert('RGB')).astype(float)
    bg = np.median(np.concatenate([a[:20].reshape(-1, 3), a[-20:].reshape(-1, 3)]), axis=0)
    green = a[..., 1] - np.maximum(a[..., 0], a[..., 2])
    full = bg[1] - max(bg[0], bg[2])
    alpha = 1 - np.clip((green / full - 0.06) / 0.74, 0, 1)   # 邊緣半透明，不會有鋸齒
    rgb = (a - bg * (1 - alpha[..., None])) / np.maximum(alpha[..., None], 0.05)   # 扣掉混進邊緣的背景色
    rgb[..., 1] = np.minimum(rgb[..., 1], np.maximum(rgb[..., 0], rgb[..., 2]))    # 去掉反射的綠光
    im = Image.fromarray(np.dstack([np.clip(rgb, 0, 255), alpha * 255]).round().astype('uint8'), 'RGBA')
    im = im.crop(im.getchannel('A').point(lambda v: 255 if v > 40 else 0).getbbox())
    im.thumbnail((320, 320), Image.LANCZOS)
    im.save(out / f'{f.stem}.webp', quality=86, method=6)
    print(f.stem, im.size, (out / f'{f.stem}.webp').stat().st_size)
