"""Render roasted coffee beans as a sprite atlas.
Each bean is a small 3D model (domed back, flatter front with an S-shaped crease, wrinkled
surface), lit per pixel, and rendered at FRAMES angles as it rolls over its long axis
from the smooth side (frame 0) to the crease side (last frame)."""
import numpy as np, sys
from PIL import Image
from scipy.ndimage import gaussian_filter, zoom, maximum_filter

FRAMES = 13
VARIANTS = 8
LEN = 96            # final bean length in px (sprite drawn at 2x)
SS = 3              # supersampling
CW, CH = 112, 112   # final cell size (square so any in-plane rotation fits)

rng_master = np.random.default_rng(42)

def fbm(shape, rng, octaves=5, base=4):
    h, w = shape
    out = np.zeros(shape)
    amp, tot = 1.0, 0.0
    for o in range(octaves):
        n = base * 2 ** o
        g = rng.standard_normal((n + 3, n + 3))
        up = zoom(g, (h / (n + 3), w / (n + 3)), order=3)[:h, :w]
        out += amp * up; tot += amp; amp *= 0.55
    out /= tot
    return out / (out.std() + 1e-9)

def sample(field, u, v):
    """bilinear lookup of a field defined on [-1,1]^2"""
    h, w = field.shape
    fx = (u + 1) / 2 * (w - 1); fy = (v + 1) / 2 * (h - 1)
    x0 = np.clip(np.floor(fx).astype(int), 0, w - 2); y0 = np.clip(np.floor(fy).astype(int), 0, h - 2)
    tx = fx - x0; ty = fy - y0
    return (field[y0, x0] * (1 - tx) * (1 - ty) + field[y0, x0 + 1] * tx * (1 - ty)
            + field[y0 + 1, x0] * (1 - tx) * ty + field[y0 + 1, x0 + 1] * tx * ty)

def make_variant(k):
    rng = np.random.default_rng(100 + k)
    P = dict(
        b=rng.uniform(0.56, 0.64),          # half width (half length = 1)
        cb=rng.uniform(0.36, 0.42),         # back dome height
        cf=rng.uniform(0.20, 0.26),         # front height
        bend=rng.uniform(-0.06, 0.06),      # slight banana bend
        egg=rng.uniform(0.02, 0.06),        # one end fatter
        s_amp=rng.uniform(0.08, 0.16) * rng.choice([-1, 1]),
        s_off=rng.uniform(-0.04, 0.04),
        gw=rng.uniform(0.035, 0.045),        # groove width
        gd=rng.uniform(0.17, 0.22),          # groove depth
        roast=rng.uniform(0.0, 1.0),
        chaff=rng.uniform(0.0, 1.0),
    )
    N = 256
    P['wr'] = fbm((N, N), rng, 6, 6)           # fine wrinkles
    P['lump'] = fbm((N, N), rng, 3, 2)         # low bumps
    P['col'] = fbm((N, N), rng, 4, 3)          # color mottling
    P['spec'] = fbm((N, N), rng, 3, 3)         # patchy oil
    P['ch'] = fbm((N, N), rng, 4, 8)           # chaff breakup
    return P

def surface(P, side, nu=1300, nv=1000):
    """points and normals for one half. side=+1 back (dome), -1 front (crease)."""
    t = np.linspace(0, 1, nu)
    rho = np.sin(t * np.pi / 2) ** 0.8         # denser near the rim
    phi = np.linspace(0, 2 * np.pi, nv, endpoint=False)
    R, F = np.meshgrid(rho, phi)
    u = R * np.cos(F); v = R * np.sin(F)        # unit disk
    x = u
    width = P['b'] * (1 + P['egg'] * x)         # egg shape
    y = v * width + P['bend'] * (1 - x ** 2)
    r2 = np.clip(u ** 2 + v ** 2, 0, 1)
    lump = sample(P['lump'], u, v); wr = sample(P['wr'], u, v)
    if side > 0:
        z = P['cb'] * (1 - r2) ** 0.5 * (1 + 0.02 * lump) + 0.0018 * wr * (1 - r2) ** 0.3
        groove = np.zeros_like(z)
    else:
        z = -P['cf'] * (1 - r2) ** 0.32 * (1 + 0.02 * lump) - 0.0016 * wr * (1 - r2) ** 0.3
        s = P['s_amp'] * np.sin(np.pi * x * 0.95) + P['s_off'] + P['bend'] * (1 - x ** 2)
        env = np.clip(1 - (x / 0.93) ** 2, 0, 1) ** 0.6
        groove = np.exp(-((y - s) / P['gw']) ** 2) * env
        # lips: the two lobes rise slightly next to the groove
        lips = np.exp(-((np.abs(y - s) - P['gw'] * 1.8) / (P['gw'] * 1.6)) ** 2) * env
        z = z + P['gd'] * groove - 0.025 * lips
        z = np.where(r2 > 0.999, 0, z)
    return x, y, z, u, v, groove, r2

def normals(x, y, z):
    # derivatives along the parameter grid, cross product
    xu = np.gradient(x, axis=1); yu = np.gradient(y, axis=1); zu = np.gradient(z, axis=1)
    xv = np.gradient(x, axis=0); yv = np.gradient(y, axis=0); zv = np.gradient(z, axis=0)
    n = np.stack([yu * zv - zu * yv, zu * xv - xu * zv, xu * yv - yu * xv], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True) + 1e-12
    return n

def shade(P, side, th, img, depth, alpha):
    x, y, z, u, v, groove, r2 = surface(P, side)
    n = normals(x, y, z)
    # make normals point outward
    flip = np.sign(n[..., 2] * side); flip[flip == 0] = 1
    n = n * flip[..., None]
    c, s = np.cos(th), np.sin(th)
    # roll about the long (x) axis
    Y = y * c - z * s; Z = y * s + z * c
    nY = n[..., 1] * c - n[..., 2] * s; nZ = n[..., 1] * s + n[..., 2] * c
    nX = n[..., 0]
    vis = nZ > -0.05
    # lighting (screen y points down)
    L = np.array([-0.32, -0.42, 0.85]); L /= np.linalg.norm(L)
    ndl = nX * L[0] + nY * L[1] + nZ * L[2]
    diff = np.clip((ndl + 0.25) / 1.25, 0, 1)
    H = L + np.array([0, 0, 1.0]); H /= np.linalg.norm(H)
    ndh = np.clip(nX * H[0] + nY * H[1] + nZ * H[2], 0, 1)
    oil = 0.5 + 0.5 * np.tanh(sample(P['spec'], u, v))
    spec = (0.16 + 0.34 * oil) * ndh ** 38 + 0.05 * ndh ** 7
    # albedo: roasted brown with mottling, darker in the crease
    base = np.array([0.205, 0.078, 0.022]) * (0.55 + 0.55 * P['roast'])
    mott = 1 + 0.16 * sample(P['col'], u, v) + 0.05 * sample(P['wr'], u, v)
    alb = base[None, None, :] * mott[..., None]
    alb = alb * (1 - 0.06 * (1 - r2)[..., None])           # center a touch darker
    if side < 0:
        ao = 1 - 0.93 * groove ** 0.7
        alb = alb * ao[..., None]
        # silver skin caught in the crease
        chaff = (np.exp(-(groove - 0.98) ** 2 / 0.0005) > 0.5) & (sample(P['ch'], u, v) > 0.9 - 0.7 * P['chaff'])
        alb = np.where(chaff[..., None], np.array([0.30, 0.21, 0.12]), alb)
        spec = spec * (1 - groove)
    rim = 0.38 + 0.62 * np.clip(nZ, 0, 1) ** 0.8
    col = alb * (0.16 + 0.95 * diff)[..., None] * rim[..., None] + spec[..., None] * np.array([1.0, 0.93, 0.85])
    # splat
    Hh, Ww = img.shape[:2]
    scale = (LEN * SS) / 2.0
    px = (x * scale + Ww / 2).astype(int); py = (Y * scale + Hh / 2).astype(int)
    ok = vis & (px >= 0) & (px < Ww) & (py >= 0) & (py < Hh)
    px, py, Zs, col = px[ok], py[ok], Z[ok], col[ok]
    order = np.argsort(Zs)
    px, py, Zs, col = px[order], py[order], Zs[order], col[order]
    cur = depth[py, px]
    keep = Zs > cur - 1e9
    img[py, px] = np.where((Zs >= depth[py, px])[:, None], col, img[py, px])
    depth[py, px] = np.maximum(depth[py, px], Zs)
    alpha[py, px] = 1

def render(P, th):
    Hh, Ww = CH * SS, CW * SS
    img = np.zeros((Hh, Ww, 3)); depth = np.full((Hh, Ww), -1e9); alpha = np.zeros((Hh, Ww))
    shade(P, +1, th, img, depth, alpha)
    shade(P, -1, th, img, depth, alpha)
    # close tiny splat holes
    for _ in range(2):
      holes = (alpha == 0) & (maximum_filter(alpha, 5) > 0)
      if holes.any():
        fill = holes & (gaussian_filter(alpha, 1.2) > 0.5)
        for ch in range(3):
            f = maximum_filter(img[..., ch], 5)
            img[..., ch] = np.where(fill, f, img[..., ch])
        alpha = np.where(fill, 1, alpha)
    # downsample
    def down(a):
        return a.reshape(CH, SS, CW, SS, *a.shape[2:]).mean((1, 3))
    A = down(alpha); C = down(img * alpha[..., None])
    C = np.where(A[..., None] > 1e-4, C / np.maximum(A[..., None], 1e-4), 0)
    # contact shadow, offset down and right
    sh = gaussian_filter(A, 3.2)
    sh = sh * 0.8
    out_a = A + sh * (1 - A)
    shadow_col = np.array([0.03, 0.012, 0.004])
    out_c = (C * A[..., None] + shadow_col * (sh * (1 - A))[..., None]) / np.maximum(out_a[..., None], 1e-4)
    srgb = np.clip(out_c, 0, 1) ** (1 / 2.2)
    rgba = np.dstack([srgb * 255, out_a * 255]).round().astype(np.uint8)
    return rgba

def main(out):
    atlas = np.zeros((VARIANTS * CH, FRAMES * CW, 4), np.uint8)
    for k in range(VARIANTS):
        P = make_variant(k)
        for f in range(FRAMES):
            th = np.pi * f / (FRAMES - 1)
            atlas[k * CH:(k + 1) * CH, f * CW:(f + 1) * CW] = render(P, th)
        print('variant', k, flush=True)
    Image.fromarray(atlas, 'RGBA').save(out + '.png')
    Image.fromarray(atlas, 'RGBA').save(out + '.webp', quality=90, method=6)

if __name__ == '__main__':
    main(sys.argv[1])
