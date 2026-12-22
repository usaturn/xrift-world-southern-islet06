"""空・砂・樹皮・水面・泡のテクスチャを作る。

使い方: textures.py <取得した素材のディレクトリ> <出力先 public/> <sky|ground|water|foam>
素材は Poly Haven（CC0）。一覧は README の「素材」。
"""
import sys

import cv2
import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.spatial import cKDTree

RAW, OUT, WHAT = sys.argv[1:4]
Q444 = [cv2.IMWRITE_JPEG_SAMPLING_FACTOR, cv2.IMWRITE_JPEG_SAMPLING_FACTOR_444]


def save(name, rgb, q=88, full=False):
    a = np.clip(rgb * 255 + 0.5, 0, 255).astype(np.uint8)
    if a.ndim == 3:
        a = a[..., ::-1]
    cv2.imwrite(f"{OUT}/{name}", a, [cv2.IMWRITE_JPEG_QUALITY, q] + (Q444 if full else []))


def load(name):
    return cv2.imread(f"{RAW}/tex/{name}.jpg")[..., ::-1].astype(np.float32) / 255


def small(a, n):
    return cv2.resize(a, (n, n), interpolation=cv2.INTER_AREA)


def lin(a):
    return np.power(a, 2.2)


def blur(a, s):
    return np.stack([gaussian_filter(a[..., i], s, mode="wrap") for i in range(a.shape[2])], -1)


def noise(n, beta, seed, lo=1, hi=1e9):
    """周期境界のガウスノイズ。振幅は 1/f^beta。"""
    r = np.random.default_rng(seed)
    f = np.fft.fftfreq(n) * n
    k = np.hypot(*np.meshgrid(f, f))
    k[0, 0] = 1
    amp = k**-beta * ((k >= lo) & (k <= hi))
    h = np.fft.ifft2(np.fft.fft2(r.standard_normal((n, n))) * amp).real
    return (h - h.mean()) / h.std()


def sky():
    h = cv2.imread(f"{RAW}/sky.hdr", cv2.IMREAD_UNCHANGED)[..., ::-1]
    H, Wd = h.shape[:2]
    up = h[: H // 2]
    lum = up.max(2)
    y, x = np.unravel_index(lum.argmax(), lum.shape)
    az, el = ((x + 0.5) / Wd - 0.5) * 2 * np.pi, (0.5 - (y + 0.5) / H) * np.pi
    print("sun dir", np.cos(el) * np.cos(az), np.sin(el), np.cos(el) * np.sin(az), "el", np.degrees(el))
    for p in (5, 25, 50, 75, 95, 99):
        print(p, np.percentile(up, p, axis=(0, 1)).round(3))
    print("horizon", h[H // 2 - 20 : H // 2 - 4].mean((0, 1)))

    def enc(a):  # HDR を L/(L+1) で 8bit に収める。シェーダーで e/(1-e) に戻す
        return np.power(a / (a + 1), 1 / 2.2)

    save("sky-8k.jpg", enc(up), 93, True)
    save("sky-4k.jpg", enc(cv2.resize(up, (4096, 1024), interpolation=cv2.INTER_AREA)), 94, True)


def ground():
    n = 1024
    # 砂: 粒の明暗だけを残し、低周波を除いて繰り返しを目立たせない
    a, b = lin(small(load("coast_sand_01_Diffuse"), n)), lin(small(load("sand_03_Diffuse"), n))
    out = []
    for t, s in ((a, 24), (b, 40)):
        out.append(t / np.maximum(blur(t, s), 1e-3))
    d = out[0] ** 0.75 * out[1] ** 0.6
    d = d.mean(2, keepdims=True) * 0.6 + d * 0.4
    save("sand-detail.jpg", np.power(np.clip(d * 0.5, 0, 1), 1 / 2.2), 86)
    na, nb = small(load("coast_sand_01_nor_gl"), n), small(load("sand_03_nor_gl"), n)
    save("sand-normal.jpg", np.clip((na - 0.5) * 0.6 + (nb - 0.5) * 0.8 + 0.5, 0, 1), 88, True)
    save("ripple-normal.jpg", small(load("aerial_beach_01_nor_gl"), n), 88, True)
    s = lin(small(load("shell_floor_01_Diffuse"), n))
    s = s / np.maximum(blur(s, 60).mean(2, keepdims=True), 1e-3) * 0.4
    save("shellgrit.jpg", np.power(np.clip(s, 0, 1), 1 / 2.2), 86)
    save("shellgrit-normal.jpg", small(load("shell_floor_01_nor_gl"), n), 86, True)
    save("bark.jpg", small(load("palm_tree_bark_Diffuse"), n), 86)
    save("bark-normal.jpg", small(load("palm_tree_bark_nor_gl"), n), 88, True)


def water():
    n = 512
    r = np.random.default_rng(4)
    f = np.fft.fftfreq(n) * n
    kx, ky = np.meshgrid(f, f)
    k = np.hypot(kx, ky)
    k[0, 0] = 1
    ang = np.arctan2(ky, kx)
    amp = np.exp(-((3.0 / k) ** 2)) * k**-1.95 * (0.25 + np.cos(ang - 0.5) ** 2) * np.exp(-((k / 150) ** 2))
    spec = np.fft.fft2(r.standard_normal((n, n))) * amp
    h = np.fft.ifft2(spec).real
    gx, gy = np.fft.ifft2(1j * kx * spec).real, np.fft.ifft2(1j * ky * spec).real
    sd = np.sqrt((gx**2 + gy**2).mean())
    # コースティクス: 水面の傾きで曲がった光線が底に集まる密度
    m = 2048
    big = lambda g: cv2.resize(np.pad(g, 8, mode="wrap").astype(np.float32), None, fx=4, fy=4, interpolation=cv2.INTER_CUBIC)[32:-32, 32:-32]
    cx, cy = big(lo(1j * kx * spec)), big(lo(1j * ky * spec))
    c = np.sqrt((cx**2 + cy**2).mean())
    yy, xx = np.mgrid[0:m, 0:m] / m
    px, py = (xx - cx / c * 0.021) % 1, (yy - cy / c * 0.021) % 1
    hist = np.histogram2d(py.ravel(), px.ravel(), bins=n, range=((0, 1), (0, 1)))[0]
    caus = gaussian_filter(hist / hist.mean(), 0.8, mode="wrap")
    print("caustic pct", np.percentile(caus, (5, 50, 95, 99)))
    img = np.stack([gx / sd * 0.16 + 0.5, gy / sd * 0.16 + 0.5, np.clip(caus / 5, 0, 1) ** 0.5], -1)
    save("water.png", img)


def foam():
    n = 1024
    yy, xx = np.mgrid[0:n, 0:n] / n
    wx, wy = noise(n, 2.0, 1, 2, 24), noise(n, 2.0, 2, 2, 24)
    r = np.random.default_rng(7)

    def cells(count, warp, seed):
        pts = np.random.default_rng(seed).random((count, 2))
        q = np.stack([(xx + wx * warp) % 1, (yy + wy * warp) % 1], -1).reshape(-1, 2)
        d, _ = cKDTree(pts, boxsize=1).query(q % 1, k=2, workers=4)
        s = 1 / np.sqrt(count)
        return ((d[:, 1] - d[:, 0]) / s).reshape(n, n), (d[:, 0] / s).reshape(n, n)

    w1, _ = cells(90, 0.018, 1)
    w2, _ = cells(520, 0.012, 2)
    w3, _ = cells(3600, 0.004, 3)
    thick = np.clip(0.5 + 0.28 * noise(n, 1.7, 5, 2, 30), 0.05, 1)
    l1 = np.exp(-((w1 / (0.05 + 0.16 * thick)) ** 1.3))
    l2 = np.exp(-((w2 / (0.08 + 0.22 * thick)) ** 1.3)) * np.clip(thick * 1.7 - 0.35, 0, 1)
    l3 = np.exp(-((w3 / 0.33) ** 1.5))
    lace = np.clip(np.maximum(l1, l2 * 0.9) * (0.62 + 0.5 * l3), 0, 1)
    bub = np.clip(0.42 + 0.5 * l3 + 0.12 * noise(n, 0.7, 8, 8), 0, 1)
    low = np.clip(0.5 + 0.2 * noise(n, 1.8, 9, 1, 60), 0, 1)
    save("foam.jpg", np.stack([gaussian_filter(lace, 0.6, mode="wrap"), bub, low], -1), 88, True)


{"sky": sky, "ground": ground, "water": water, "foam": foam}[WHAT]()
