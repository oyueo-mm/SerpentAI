"""python scripts/art/champions_webp.py <folder of champions.py>  → public/art/*.webp (needs pillow and numpy)"""
import glob, os, sys
import numpy as np
from PIL import Image
for f in sorted(glob.glob(sys.argv[1] + '/*.png')):
    name = os.path.basename(f)[:-4]; a = np.asarray(Image.open(f).convert('RGBA')).copy(); h, w = a.shape[:2]
    if not name.startswith('face-'):  # floor shadows end softly at the border of the picture
        n = w * .16; x = np.minimum(1, np.minimum(np.arange(w), np.arange(w)[::-1]) / n); y = np.minimum(1, np.minimum(np.arange(h), np.arange(h)[::-1]) / n)
        opaque = a[..., 3] > 250; fade = (a[..., 3] * np.sqrt(y[:, None] * x[None]) ** 3).astype(np.uint8); a[..., 3] = np.where(opaque, a[..., 3], fade)
    Image.fromarray(a).save(f'public/art/{name}.webp', quality=84, method=6, alpha_quality=88)
