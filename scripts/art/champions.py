"""The 3D champions of the site:  python scripts/art/champions.py <output folder> [score|hunt|survive|faces|arenas|arena-<id>|all] [width] [samples]
Needs bpy 5.3 and numpy. scripts/art/champions_webp.py turns the renders into public/art/*.webp."""
import bpy, math, sys, random
import numpy as np
from mathutils import Vector, Matrix

out, which = sys.argv[1], (sys.argv[2:] or ['all'])[0]
WIDTH, SAMPLES = int((sys.argv[3:] or [1600])[0]), int((sys.argv[4:] or [64])[0])

INK = '#14241d'
COLORS = {  # body, band, belly glow
    'gold': ('#ffb914', '#ff9500'), 'red': ('#e8301c', '#ff6a45'), 'mint': ('#35c98a', '#8ff0bd'),
    'sky': ('#4aa8f5', '#8fd0ff'), 'pink': ('#ff7fb0', '#ffb3d0'), 'cream': ('#ffe9bd', '#fff7e2'), 'violet': ('#9a78f0', '#c3aefc'),
}

def lin(h):
    v = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in v] + [1]

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MATS.clear()
MATS = {}
def mat(h, rough=.32, coat=.5, sss=.12, metal=0, emit=0):
    key = (h, rough, coat, sss, metal, emit)
    if key in MATS: return MATS[key]
    m = bpy.data.materials.new(h); b = m.node_tree.nodes['Principled BSDF']; I = b.inputs
    I['Base Color'].default_value = lin(h); I['Roughness'].default_value = rough; I['Metallic'].default_value = metal
    I['Coat Weight'].default_value = coat; I['Coat Roughness'].default_value = .12
    if sss: I['Subsurface Weight'].default_value = sss; I['Subsurface Radius'].default_value = (.5, .25, .12); I['Subsurface Scale'].default_value = .2
    if emit: I['Emission Color'].default_value = lin(h); I['Emission Strength'].default_value = emit
    MATS[key] = m; return m

def link(o, parent=None):
    bpy.context.collection.objects.link(o)
    if parent: o.parent = parent
    return o
def mesh(name, verts, faces, mats, idx=None, parent=None):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in verts], [], faces); me.update()
    for m in mats: me.materials.append(m)
    me.polygons.foreach_set('use_smooth', [True] * len(faces))
    if idx is not None: me.polygons.foreach_set('material_index', idx)
    return link(bpy.data.objects.new(name, me), parent)
def sphere(loc, r, m, parent=None, scale=(1, 1, 1), rot=None):
    n, k = 40, 20; v = []; f = []
    for i in range(k + 1):
        a = math.pi * i / k
        for j in range(n): b = 2 * math.pi * j / n; v.append((r * math.sin(a) * math.cos(b) * scale[0], r * math.sin(a) * math.sin(b) * scale[1], r * math.cos(a) * scale[2]))
    for i in range(k):
        for j in range(n): f.append((i * n + j, (i + 1) * n + j, (i + 1) * n + (j + 1) % n, i * n + (j + 1) % n))
    o = mesh('s', v, f, [m], parent=parent); o.location = loc
    if rot is not None: o.rotation_euler = rot
    return o

def spline(P, n=900):
    """Centripetal-ish Catmull-Rom through P, resampled to even arc length."""
    P = np.array(P, float); Q = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]]); C = []
    for i in range(len(P) - 1):
        a, b, c, d = Q[i:i + 4]
        for t in np.linspace(0, 1, 60, endpoint=False):
            C.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    C = np.array(C + [P[-1]]); s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(C, axis=0), axis=1))]
    u = np.linspace(0, s[-1], n); return np.stack([np.interp(u, s, C[:, k]) for k in range(3)], 1), s[-1]

def worm(path, r, color, face='smile', look=(0, 0), up=(0, 0, 1), facing=None, extra=None, headscale=1.22, band=None):
    """A vinyl worm from tail to head along `path` (points of the centre line). Returns the empty at its head."""
    body, stripe = COLORS[color]
    C, L = spline(path, max(300, int(26 * len(path) * 4)))
    n, seg = len(C), 48; s = np.linspace(0, L, n)
    T = np.gradient(C, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]
    # radius: tapered tail, soft rings, a slightly swollen head end
    band = band or r * 1.55
    rad = r * np.minimum(1, (.12 + .88 * np.sqrt(np.clip(s / (r * 5.5), 0, 1))))
    phase = (s % band) / band; groove = np.exp(-((np.minimum(phase, 1 - phase)) * band / (r * .1)) ** 2)
    rad = rad * (1 - .075 * groove)
    N = np.zeros_like(C); a = np.cross(T[0], (0, 0, 1.)); N[0] = a / (np.linalg.norm(a) + 1e-9)
    for i in range(1, n):
        v = N[i - 1] - T[i] * (N[i - 1] @ T[i]); N[i] = v / np.linalg.norm(v)
    B = np.cross(T, N); th = np.linspace(0, 2 * np.pi, seg, endpoint=False)
    V = (C[:, None] + rad[:, None, None] * (np.cos(th)[None, :, None] * N[:, None] + np.sin(th)[None, :, None] * B[:, None])).reshape(-1, 3)
    F = [(i * seg + j, i * seg + (j + 1) % seg, (i + 1) * seg + (j + 1) % seg, (i + 1) * seg + j) for i in range(n - 1) for j in range(seg)]
    idx = [int(int(s[i] / band) % 2 == 1) for i in range(n - 1) for j in range(seg)]
    V = list(V); V.append(C[0]); F += [(len(V) - 1, (j + 1) % seg, j) for j in range(seg)]; idx += [0] * seg
    M = [mat(body), mat(stripe)]; mesh('body', V, F, M, idx)
    # head frame: x forward, z up
    f = Vector(facing or T[-1]).normalized(); u = Vector(up); u = (u - f * u.dot(f)).normalized(); l = u.cross(f)
    H = bpy.data.objects.new('head', None); link(H); H.matrix_world = Matrix((( *(f.x, l.x, u.x), C[-1][0]), (f.y, l.y, u.y, C[-1][1]), (f.z, l.z, u.z, C[-1][2]), (0, 0, 0, 1)))
    R = r * headscale
    sphere((0, 0, 0), R, M[0], H, scale=(1.08, 1.02, .98))
    make_face(H, R, face, look, body)
    if extra: extra(H, R)
    return H

def tube(points, r, m, parent):
    cu = bpy.data.curves.new('t', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r; cu.bevel_resolution = 6; cu.use_fill_caps = True
    s = cu.splines.new('POLY'); s.points.add(len(points) - 1)
    for q, p in zip(s.points, points): q.co = (*p, 1)
    cu.materials.append(m); o = link(bpy.data.objects.new('t', cu), parent)
    for p in (points[0], points[-1]): sphere(p, r, m, parent)
    return o
def on_head(R, az, el, lift=1.0):
    """Point on the head: azimuth from straight ahead (left +), elevation, in degrees."""
    a, e = math.radians(az), math.radians(el)
    return Vector((1.08 * math.cos(e) * math.cos(a), 1.02 * math.cos(e) * math.sin(a), .98 * math.sin(e))) * R * lift

def lid(H, c, er, m, normal, cut):
    """Eyelid: the part of a slightly larger sphere above a slanted plane."""
    n, k, q = 48, 32, er * 1.055; w = Vector(normal).normalized(); V = []; F = []
    a = w.orthogonal().normalized(); b = w.cross(a); lim = math.acos(cut)
    for shell in (1, .9):
        for i in range(k + 1):
            e = lim * i / k
            for j in range(n):
                g = 2 * math.pi * j / n; V.append(c + (w * math.cos(e) + (a * math.cos(g) + b * math.sin(g)) * math.sin(e)) * q * shell)
    s = (k + 1) * n
    for i in range(k):
        for j in range(n): F.append((i * n + j, (i + 1) * n + j, (i + 1) * n + (j + 1) % n, i * n + (j + 1) % n))
    for j in range(n): F.append((k * n + j, s + k * n + j, s + k * n + (j + 1) % n, k * n + (j + 1) % n))
    mesh('lid', V, F, [m], parent=H)

def make_face(H, R, face, look, body):
    white, ink = mat('#ffffff', .12, .8, 0), mat(INK, .1, 1, 0)
    for k in (-1, 1):
        c = on_head(R, (27 if face == 'scared' else 31) * k, 29, .84); er = R * dict(scared=.5, calm=.41).get(face, .455)
        if face == 'calm':  # closed lids: a sphere in body colour with a dark crescent
            sphere(c, er, mat(body), H)
            pts = [c + Vector((math.cos(math.radians(-14)) * math.cos(t), math.sin(t), math.sin(math.radians(-14)) - .22 * math.cos(t) ** 2)).normalized() * er * 1.0 for t in np.linspace(-.95, .95, 24)]
            tube([p + Vector((.02 * R, 0, 0)) for p in pts], R * .045, ink, H)
        else:
            sphere(c, er, white, H)
            d = Vector((1, .12 * -k + look[0], .05 + look[1])).normalized(); pr = er * (.5 if face == 'scared' else .62)
            sphere(c + d * (er - pr * .62), pr, ink, H, scale=(1, 1, 1))
            hl = (d + Vector((.0, .3, .42))).normalized(); sphere(c + d * (er - pr * .62) + hl * pr * .93, pr * .24, mat('#ffffff', .3, 0, 0, emit=1), H)
        if face == 'fierce': lid(H, c, er, mat(body), (.42, -.62 * k, 1), .30)
        if face == 'smile': lid(H, c, er, mat(body), (-.25, .1 * k, 1), .42)
        if face == 'scared':
            p = lambda a, e, q: on_head(R, a * k, e, q); tube([p(8, 74, 1.36), p(24, 72, 1.42), p(42, 60, 1.4)], R * .05, ink, H)
    if face == 'fierce':
        tube([on_head(R, a, -14 - 7 * math.cos(math.radians(a) * 2.6) + (5 if a > 20 else 0), 1.0) for a in np.linspace(-34, 34, 24)], R * .045, ink, H)
        for k in (-1, 1):
            c = on_head(R, 17 * k, -19, 1.0); cone = [(0, 0)]
            n = 20; V = [c + Vector((0, math.cos(2 * math.pi * j / n) * R * .085, math.sin(2 * math.pi * j / n) * R * .05)) for j in range(n)] + [c + Vector((R * .03, 0, -R * .25))]
            mesh('fang', V, [(j, (j + 1) % n, n) for j in range(n)], [white], parent=H)
    elif face == 'scared':
        sphere(on_head(R, 0, -18, .97), R * .13, ink, H, scale=(.5, 1, 1.25))
    elif face == 'calm':
        tube([on_head(R, a, -20 - 8 * math.cos(math.radians(a) * 3), 1.0) for a in np.linspace(-20, 20, 20)], R * .04, ink, H)
    else:  # wide smile
        tube([on_head(R, a, -8 - 17 * math.cos(math.radians(a) * 2.6), 1.0) for a in np.linspace(-32, 32, 24)], R * .048, ink, H)
    if face in ('smile', 'calm'):
        for k in (-1, 1): sphere(on_head(R, 50 * k, -8, .94), R * .15, mat('#ff7d5a', .5, 0, .2), H, scale=(.7, 1, .7))

def crown(H, R):
    g = mat('#ffd34d', .16, .6, 0, metal=1); n = 120; w = R * .56; rows = 5; V = []; F = []
    for shell in (1, .9):
        for i in range(rows + 1):
            for j in range(n):
                a = 2 * math.pi * j / n; peak = abs(((a * 5 / (2 * math.pi)) % 1) - .5) * 2; h = R * (.3 + .42 * peak); t = i / rows
                q = w * shell * (1 + .16 * t); V.append((q * math.cos(a), q * math.sin(a), h * t))
    for sh in range(2):
        b = sh * (rows + 1) * n
        for i in range(rows):
            for j in range(n):
                q = (b + i * n + j, b + i * n + (j + 1) % n, b + (i + 1) * n + (j + 1) % n, b + (i + 1) * n + j); F.append(q if sh == 0 else q[::-1])
    t0, t1 = rows * n, (rows + 1) * n + rows * n
    for j in range(n): F.append((t0 + j, t0 + (j + 1) % n, t1 + (j + 1) % n, t1 + j))
    K = bpy.data.objects.new('crown', None); link(K, H); K.location = (-R * .3, 0, R * .86); K.rotation_euler = (0, -.22, 0)
    mesh('crown', V, F, [g], parent=K)
    tube([(w * 1.0 * math.cos(a), w * 1.0 * math.sin(a), R * .03) for a in np.linspace(0, 2 * math.pi, 80)], R * .06, g, K)
    for i in range(5):
        a = 2 * math.pi * i / 5; q = w * 1.17; sphere((q * math.cos(a), q * math.sin(a), R * .74), R * .085, g, K)
        a += math.pi / 5; sphere((w * 1.06 * math.cos(a), w * 1.06 * math.sin(a), R * .17), R * .085, mat(['#e8301c', '#2f8df0', '#1fae6c', '#e8301c', '#2f8df0'][i], .08, 1, 0), K, scale=(.6, .6, 1))

def pellets(spots, r=.15):
    pal = ['#ffd34d', '#ff7a5c', '#8ff0bd', '#8fd0ff', '#ffb3d0', '#fff4d6']
    for i, (x, y, *k) in enumerate(spots):
        q = r * (k[0] if k else 1); sphere((x, y, q), q, mat(pal[i % len(pal)], .15, 1, .3))

def arc(cx, cy, rad, a0, a1, z, n=14, z1=None):
    return [(cx + rad * math.cos(math.radians(a)), cy + rad * math.sin(math.radians(a)), z if z1 is None else z + (z1 - z) * t) for t, a in zip(np.linspace(0, 1, n), np.linspace(a0, a1, n))]

TO_CAMERA = (0, -1, .32)
def score():
    r = .56
    P = [(4.0, 3.4, r), (1.6, 3.55, r), (-1.6, 3.5, r), (-3.7, 3.0, r), (-4.1, 1.9, r), (-3.1, 1.25, r), (-.6, 1.4, r), (2.2, 1.5, r), (3.9, 1.0, r), (4.15, -.2, r), (3.1, -.95, r), (1.2, -.85, r), (-.5, -.6, r), (-1.9, -.55, r + .05), (-2.5, -1.0, r + .5), (-2.0, -1.5, r + 1.25), (-1.1, -1.75, r + 1.75)]
    worm(P, r, 'gold', 'smile', look=(-.12, -.12), facing=(.22, -1, .25), extra=crown, headscale=1.62)
    pellets([(1.0, -2.9, 1.35), (1.95, -2.3), (2.6, -3.0, 1.2), (3.5, -2.1, 1.1), (.4, -3.8), (1.8, -3.8, 1.1), (-3.7, -2.7), (4.3, -3.2, 1.3), (-4.6, -1.2, 1.1), (3.0, -4.1), (5.1, 1.7), (-5.0, .6), (.1, 2.4), (.8, .3, .9), (-2.6, -3.5, 1.2)], .17)
def hunt():
    r = .54
    P = [(4.9, -2.6, r), (4.5, -1.5, r), *arc(.2, -.1, 3.3, -8, -285, r, 30), (.1, 3.1, r + .5), (-.45, 2.65, r + 1.35), (-.35, 2.0, r + 2.0), (0, 1.35, r + 2.2)]
    worm(P, r, 'red', 'fierce', look=(.04, -.24), facing=(.03, -1, .06), headscale=1.62)
    worm([(1.75, .55, .3), (1.2, .15, .3), (.75, .5, .3), (.2, .2, .3), (-.1, -.35, .45), (.05, -.85, .85), (.2, -1.1, 1.05)], .3, 'sky', 'scared', look=(-.05, .6), facing=(.1, -1, .3), headscale=1.7)
    pellets([(-1.7, -.4), (1.9, -1.1, 1.1), (-1.2, -1.9, .9), (5.4, .9, 1.2), (-4.3, -2.6), (-4.2, 2.7, 1.2), (4.2, 3.2), (2.6, -3.9, 1.1)], .17)
def survive():
    r = .62
    P = [*arc(0, .5, 1.95, 60, 60 + 372, r, 30), *arc(0, .5, 1.8, 60 + 400, 60 + 580, r + 1.0, 16)]
    P += [(-1.15, -1.0, r + 1.02), (-.45, -1.35, r + 1.15)]
    worm(P, r, 'mint', 'calm', facing=(.08, -1, .22), headscale=1.62)
    worm([(-6.0, 1.3, .3), (-5.4, .7, .3), (-4.8, .95, .3), (-4.2, .35, .3), (-3.7, .0, .4)], .3, 'pink', 'fierce', look=(.3, .1), facing=(.75, -1, .25), headscale=1.7)
    worm([(6.2, -.8, .3), (5.5, -1.3, .3), (4.9, -.8, .3), (4.2, -1.1, .3), (3.7, -.9, .4)], .3, 'violet', 'fierce', look=(-.3, .1), facing=(-.75, -1, .25), headscale=1.7)
    worm([(4.7, 3.6, .3), (4.1, 3.2, .3), (3.9, 2.6, .3), (3.3, 2.3, .3), (3.0, 2.0, .4)], .3, 'sky', 'scared', facing=(-.5, -1, .3), headscale=1.7)
    pellets([(-3.2, -2.4, 1.2), (2.4, -3.0, 1.1), (-5.0, -1.4), (4.9, 1.3, 1.2), (-3.2, 3.2), (-1.2, -3.4, 1.1), (4.3, -3.0)], .17)
def walk(x, y, a, r, n=6, wig=.35, step=None, seed=0):
    """Centre line of a crawling worm that ends at (x, y) heading `a` degrees."""
    step = step or r * 2.4; h = math.radians(a); P = []
    for i in range(n):
        d = (n - 1 - i) * step; s = wig * step * math.sin(i * 1.7 + seed); P.append((x - d * math.cos(h) - s * math.sin(h), y - d * math.sin(h) + s * math.cos(h), r))
    P[-1] = (*P[-1][:2], r * 1.35); return P
def kid(x, y, a, color, face='smile', r=.3, n=6, look=(0, 0), turn=.55, **k):
    """Small worm whose face turns towards the camera by `turn`."""
    h = math.radians(a); f = Vector((math.cos(h), math.sin(h), 0)).lerp(Vector((0, -1, .3)), turn)
    return worm(walk(x, y, a, r, n, seed=x * 3), r, color, face, look=look, facing=tuple(f), headscale=1.65, **k)
def a_mixed():
    kid(-1.3, -.9, -60, 'gold'); kid(1.5, -.7, -120, 'sky'); kid(.2, .9, -80, 'red', 'fierce'); kid(-2.2, 1.6, -40, 'mint', 'calm'); kid(2.6, 1.5, -130, 'pink')
    pellets([(0, -2), (-2.9, -.8), (3, -.6), (.6, -.3, .9), (-.7, 2.6), (1.4, 2.7)], .17)
def a_swarm():
    random.seed(5); C = list(COLORS)
    for i, (x, y) in enumerate([(-3, -1.3), (-1.1, -1.6), (1, -1.4), (3, -1.5), (-2.2, .1), (-.1, .1), (2, .2), (-3.3, 1.6), (-1.2, 1.7), (.9, 1.8), (3.2, 1.6), (-2.1, 3.1), (0, 3.2), (2.2, 3.2)]):
        kid(x, y, -90 + random.uniform(-50, 50), C[i % 7], 'smile' if i % 3 else 'scared', r=.24, n=5)
def a_pack():
    kid(-1.7, .3, -40, 'red', 'fierce', r=.36, look=(.4, -.2)); kid(1.8, .3, -140, 'red', 'fierce', r=.36, look=(-.4, -.2)); kid(.05, 1.6, -90, 'red', 'fierce', r=.36, look=(0, -.3)); kid(.1, -1.2, -90, 'sky', 'scared', r=.27, n=4, look=(0, .5))
def a_duel():
    kid(-.85, -.3, -8, 'red', 'fierce', r=.46, n=6, look=(.5, 0), turn=.45); kid(.95, -.3, 188, 'sky', 'fierce', r=.46, n=6, look=(-.5, 0), turn=.45)
def a_cage():
    m = mat('#ffe9bd', .5, .2, .05)
    for q in np.linspace(-2.7, 2.7, 10):
        for (x, y) in ((q, 2.5), (-2.7, q * .93), (2.7, q * .93)): tube([(x, y, 0), (x, y, 1.7 if y > 2.4 else 1.1)], .1, m, None)
    for z in (.5, 1.35): tube([(-2.7, 2.5, z), (2.7, 2.5, z)], .07, m, None)
    for x in (-2.7, 2.7): tube([(x, -2.5, .7), (x, 2.5, .7)], .07, m, None)
    kid(-1.1, -.9, -70, 'violet', 'scared'); kid(1.0, -1.0, -110, 'red', 'fierce'); kid(0, .7, -80, 'gold', 'scared'); kid(-1.5, 1.3, -30, 'mint', 'fierce'); kid(1.7, 1.2, -140, 'pink', 'scared')
def a_famine():
    pellets([(0, -.6, 1.3)], .2); kid(-1.5, -.2, -15, 'mint', 'scared', r=.34, look=(.4, -.4)); kid(1.5, .0, 195, 'gold', 'scared', r=.34, look=(-.4, -.4)); kid(.1, 1.5, -90, 'violet', 'scared', r=.34, look=(0, -.4))
def a_meadow():
    random.seed(9); spots = [(random.uniform(-4.4, 4.4), random.uniform(-2.7, 3.8), random.uniform(.8, 1.5)) for _ in range(90)]
    pellets([p for p in spots if min(math.hypot(p[0] - x, p[1] - y) for x, y in ((-1.6, -.4), (-2.2, .4), (-2.8, 1), (1.9, .3), (2.4, 1), (2.9, 1.6), (-1.2, -1), (1.5, -.3))) > .85], .2)
    kid(-1.3, -.7, -45, 'mint', 'smile', r=.38, look=(.2, -.2)); kid(1.6, .0, -125, 'pink', 'smile', r=.38, look=(-.2, -.2))
def a_elite():
    for x, h, w, c in ((0, 1.35, 1.0, '#fff4d6'), (-2.15, .8, 1.0, '#fff4d6'), (2.15, .5, 1.0, '#fff4d6')):
        n = 64; V = [(x + w * math.cos(2 * math.pi * j / n), .5 + w * math.sin(2 * math.pi * j / n), z) for z in (0, h) for j in range(n)]
        F = [(j, (j + 1) % n, n + (j + 1) % n, n + j) for j in range(n)] + [tuple(range(n, 2 * n))]
        o = mesh('step', V, F, [mat(c, .4, .3, .05)]); o.data.polygons[-1].use_smooth = False
        tube([(x + w * math.cos(q), .5 + w * math.sin(q), h - .04) for q in np.linspace(0, 2 * math.pi, 80)], .07, mat('#ffb914', .2, .6, 0, metal=.6), None)
    for x, h, c, f, e in ((0, 1.35, 'gold', 'smile', crown), (-2.15, .8, 'red', 'fierce', None), (2.15, .5, 'mint', 'calm', None)):
        P = [*[(x + q[0], q[1], q[2]) for q in arc(0, .55, .5, 40, 330, h + .3, 14)], (x + .3, .1, h + .55), (x + .1, .2, h + 1.0), (x, .1, h + 1.35)]
        worm(P, .3, c, f, facing=(-x * .08, -1, .2), look=(0, -.05), extra=e, headscale=1.75)
def a_physics():
    for dy, z in ((-.9, .3), (0, .9), (.8, .5)): tube([(-4.4, dy, z), (-2.4 + dy * .3, dy, z)], .06, mat('#fff4d6', .5, 0, 0), None)
    worm([(-2.6, .9, .7), (-1.8, .5, .8), (-.8, .2, .9), (.3, -.1, 1.05), (1.4, -.4, 1.25)], .5, 'pink', 'smile', look=(.3, .1), facing=(.75, -1, .15), headscale=1.6); pellets([(3.1, -1.2, 1.2), (2.9, .6), (.2, -1.9)], .19)
ARENAS = dict(meadow=(a_meadow, 52), mixed=(a_mixed, 56), famine=(a_famine, 52), physics=(a_physics, 52), swarm=(a_swarm, 54), pack=(a_pack, 58), duel=(a_duel, 50), cage=(a_cage, 56), elite=(a_elite, 50))
SCENES = {'score': (score, (0, -12.4, 7.6), (.05, -.1, .75), 46), 'hunt': (hunt, (0, -12.4, 7.6), (.2, -.05, .85), 46), 'survive': (survive, (0, -12.4, 7.2), (.1, .1, .8), 46)}

def area(loc, size, energy, target=(0, 0, 0), color=(1, 1, 1)):
    l = bpy.data.lights.new('l', 'AREA'); l.size = size; l.energy = energy; l.color = color; o = link(bpy.data.objects.new('l', l)); o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
def shoot(name, build, cam, at, lens, w, h, floor=True):
    reset(); S = bpy.context.scene; build()
    if floor:
        bpy.ops.mesh.primitive_plane_add(size=80); fl = bpy.context.object; fl.is_shadow_catcher = True; fl.data.materials.append(mat('#1b5c43', .6, 0, 0))
    area((-6, 1, 9), 4, 1050, (0, 0, .5)); area((7, -6, 6), 6, 380, color=(.88, .94, 1)); area((1, 9, 4), 5, 420)
    W = bpy.data.worlds.new('w'); S.world = W; b = W.node_tree.nodes['Background']; b.inputs[0].default_value = (.82, .95, .9, 1); b.inputs[1].default_value = .75
    c = bpy.data.cameras.new('c'); c.lens = lens; o = link(bpy.data.objects.new('c', c)); o.location = cam; o.rotation_euler = (Vector(at) - Vector(cam)).to_track_quat('-Z', 'Y').to_euler(); S.camera = o
    S.render.engine = 'CYCLES'; S.cycles.samples = SAMPLES; S.cycles.use_denoising = True; S.cycles.max_bounces = 6; S.cycles.seed = 7
    S.render.film_transparent = True; S.view_settings.view_transform = 'Standard'; S.render.image_settings.file_format = 'PNG'; S.render.image_settings.color_mode = 'RGBA'
    S.render.resolution_x, S.render.resolution_y = w, h; S.render.filepath = f'{out}/{name}.png'; bpy.ops.render.render(write_still=True)
def bust(color, face, extra=None):
    return lambda: worm([(-.5, 3.2, -1.2), (-.4, 1.9, -1.0), (-.25, .9, -.6), (-.05, .35, .3), (0, 0, 1.2)], .62, color, face, look=(0, -.05), facing=(.12, -1, .06), extra=extra, headscale=1.62)
FACES = {'face-score': bust('gold', 'smile', crown), 'face-hunt': bust('red', 'fierce'), 'face-survive': bust('mint', 'calm')}
for name, (b, cam, at, lens) in SCENES.items():
    if which in (name, 'all'): shoot(name, b, cam, at, lens, WIDTH, WIDTH * 3 // 4)
for name, b in FACES.items():
    if which in (name, 'all', 'faces'): shoot(name, b, (0, -9, 1.9), (0, 0, 1.42 if 'score' in name else 1.12), 88 if 'score' in name else 98, WIDTH // 3, WIDTH // 3, False)
for name, (b, lens) in ARENAS.items():
    if which in ('arena-' + name, 'arenas'): shoot('arena-' + name, b, (0, -11, 7.2), (0, .15, .8 if name in ('elite', 'cage') else .45), lens, WIDTH, WIDTH * 2 // 3)
