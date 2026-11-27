"""Country borders for the globe (Natural Earth 1:50m admin-0 countries, public domain).

  python game/tools/borders.py <folder with ne_50m_admin_0_countries.geojson and ne_50m_land.geojson>

Keeps only land borders (a segment is kept when there is land on both sides of it, so coastlines are dropped),
simplifies them to about 15 km and writes game/data/borders.json: segments as int16 pairs (degrees x 100), base64.
"""
import base64
import json
import math
import os
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)
NE = sys.argv[1] if len(sys.argv) > 1 else sys.exit("usage: borders.py <Natural Earth folder>")
RES = .1
W, H = int(360 / RES), int(180 / RES)

def rings(path):
    with open(path, encoding="utf-8") as f:
        fc = json.load(f)
    for ft in fc["features"]:
        g = ft["geometry"]
        for poly in (g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]):
            for ring in poly:
                yield ring

def land_grid():
    rows = [[] for _ in range(H)]
    for ring in rings(os.path.join(NE, "ne_50m_land.geojson")):
        for i in range(len(ring) - 1):
            x0, y0 = ring[i]; x1, y1 = ring[i + 1]
            if y0 == y1:
                continue
            lo, hi = min(y0, y1), max(y0, y1)
            for r in range(max(0, int(math.ceil((90 - hi) / RES - .5))), min(H - 1, int(math.floor((90 - lo) / RES - .5))) + 1):
                yc = 90 - (r + .5) * RES
                if lo <= yc < hi:
                    rows[r].append(x0 + (yc - y0) * (x1 - x0) / (y1 - y0))
    g = bytearray(W * H)
    for r in range(H):
        xs = sorted(rows[r])
        for k in range(0, len(xs) - 1, 2):
            c0 = max(0, int(math.ceil((xs[k] + 180) / RES - .5))); c1 = min(W - 1, int(math.floor((xs[k + 1] + 180) / RES - .5)))
            if c1 >= c0:
                g[r * W + c0: r * W + c1 + 1] = b"\x01" * (c1 - c0 + 1)
    return g

def is_land(g, lat, lon):
    r = min(H - 1, max(0, int((90 - lat) / RES))); c = int(((lon + 180) % 360) / RES) % W
    return g[r * W + c] == 1

def simplify(pts, tol):
    if len(pts) < 3:
        return pts
    keep = [False] * len(pts); keep[0] = keep[-1] = True; st = [(0, len(pts) - 1)]
    while st:
        i, j = st.pop(); (x1, y1), (x2, y2) = pts[i], pts[j]; best, bi = 0, None
        for k in range(i + 1, j):
            x0, y0 = pts[k]; dx, dy = x2 - x1, y2 - y1; L = dx * dx + dy * dy
            t = 0 if L == 0 else max(0, min(1, ((x0 - x1) * dx + (y0 - y1) * dy) / L))
            d = math.hypot(x0 - x1 - t * dx, y0 - y1 - t * dy)
            if d > best: best, bi = d, k
        if bi is not None and best > tol:
            keep[bi] = True; st += [(i, bi), (bi, j)]
    return [p for p, k in zip(pts, keep) if k]

g = land_grid()
seen, segs = set(), []
for ring in rings(os.path.join(NE, "ne_50m_admin_0_countries.geojson")):
    pts = simplify([(x, y) for x, y in ring], .13)
    for i in range(len(pts) - 1):
        (x0, y0), (x1, y1) = pts[i], pts[i + 1]
        key = tuple(sorted([(round(x0, 2), round(y0, 2)), (round(x1, 2), round(y1, 2))]))
        if key in seen:
            continue
        mx, my = (x0 + x1) / 2, (y0 + y1) / 2; dx, dy = x1 - x0, y1 - y0; L = math.hypot(dx, dy) or 1
        nx, ny = -dy / L * .25, dx / L * .25
        if is_land(g, my + ny, mx + nx) and is_land(g, my - ny, mx - nx):   # land on both sides: a border, not a coast
            seen.add(key); segs += [x0, y0, x1, y1]
data = struct.pack("<%dh" % len(segs), *[round(v * 100) for v in segs])
with open(os.path.join(GAME, "data", "borders.json"), "w", encoding="utf-8") as f:
    json.dump({"_about": "Country land borders from Natural Earth 1:50m admin-0 (public domain), simplified to about 15 km; int16 degrees x 100 as lon0, lat0, lon1, lat1.", "segs": base64.b64encode(data).decode()}, f)
print("border segments:", len(segs) // 4, "bytes:", len(data))
