"""スキャン素材の色を島に合わせる（岩は灰褐色へ、流木は日に焼けた銀灰色へ）。

使い方: recolor.py <取得した素材のディレクトリ>  （素材を直接書き換える。1 回だけ実行する）
"""
import glob
import sys

import cv2
import numpy as np

SET = {  # 名前: (彩度, 明るさの倍率, ガンマ, 色 RGB)
    "boulder_01": (0.35, 0.9, 1.0, (1.0, 0.96, 0.9)),
    "namaqualand_boulder_02": (0.3, 0.85, 1.05, (1.0, 0.96, 0.9)),
    "dead_tree_trunk_02": (0.42, 1.45, 0.9, (1.0, 0.97, 0.92)),
    "dry_branches_medium_01": (0.4, 1.7, 0.85, (1.0, 0.97, 0.92)),
    "namaqualand_stones_01": (0.55, 1.15, 0.95, (1.0, 0.98, 0.94)),
}
for name, (sat, gain, gam, tint) in SET.items():
    for p in glob.glob(f"{sys.argv[1]}/mdl/{name}/textures/*diff*"):
        a = cv2.imread(p)[..., ::-1].astype(np.float32) / 255
        g = a.mean(2, keepdims=True)
        a = (g + (a - g) * sat) ** gam * gain * np.array(tint)
        cv2.imwrite(p, np.clip(a * 255, 0, 255).astype(np.uint8)[..., ::-1], [cv2.IMWRITE_JPEG_QUALITY, 92])
        print(p, a.mean((0, 1)).round(2))
