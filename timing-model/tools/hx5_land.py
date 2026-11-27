"""Where the HX-5 may fly Mach 5: the shared land grid and over-land measure (job J100).

The project rule (bible): the HX-5 flies Mach 5 only over oceans and the poles. Over other land it flies
subsonic, at hx5_subsonic_kmh (900 km/h).

* Land: Natural Earth 1:10m land (public domain, naturalearthdata.com), filled on a 0.1-degree grid.
* The poles [P]: land south of 60 S (Antarctica), land north of 75 N (the high-Arctic islands), and the
  Greenland ice sheet (the main island of Greenland) count as polar. Mach 5 is allowed there.
* Climb-out and descent: the first and last 150 km of every HX-5 leg are flown below Mach 5 anyway and are
  inside the model's 43 min fixed time, so land there is not counted.

Both tools/hx5_sea_routes.py (which builds data/hx5_sea_routes.csv) and tools/hx5_land_check.py (which checks a
game export) use this module, so they measure the same over-land km. Standard library only.
"""
import json
import math

RES = 0.1
W, H = int(360 / RES), int(180 / RES)
END_KM = 150.0
POLAR_SOUTH_LAT = -60.0
POLAR_NORTH_LAT = 75.0
GREENLAND_SEED = (72.0, -40.0)      # a point on the Greenland ice sheet
R_EARTH = 6371.0


def _fill(geojson_path):
    """0.1-degree land grid (list of bytearrays, row 0 = 90 N) by even-odd fill of every ring."""
    rows = [[] for _ in range(H)]
    with open(geojson_path, encoding="utf-8") as f:
        fc = json.load(f)
    for ft in fc["features"]:
        g = ft["geometry"]
        polys = g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]
        for poly in polys:
            for ring in poly:
                for (x0, y0), (x1, y1) in zip(ring, ring[1:]):
                    if y0 == y1:
                        continue
                    lo, hi = min(y0, y1), max(y0, y1)
                    r_top = int(math.ceil((90 - hi) / RES - .5))
                    r_bot = int(math.floor((90 - lo) / RES - .5))
                    for r in range(max(0, r_top), min(H - 1, r_bot) + 1):
                        yc = 90 - (r + .5) * RES
                        if lo <= yc < hi:
                            rows[r].append(x0 + (yc - y0) * (x1 - x0) / (y1 - y0))
    grid = []
    for r in range(H):
        line = bytearray(W)
        xs = sorted(rows[r])
        for a, b in zip(xs[0::2], xs[1::2]):
            c0 = max(0, int(math.ceil((a + 180) / RES - .5)))
            c1 = min(W - 1, int(math.floor((b + 180) / RES - .5)))
            for c in range(c0, c1 + 1):
                line[c] = 1
        grid.append(line)
    return grid


def cell(lat, lon):
    r = min(H - 1, max(0, int((90 - lat) / RES)))
    c = int(((lon + 180) % 360) / RES) % W
    return r, c


def _component(grid, seed):
    """Cells of the 4-connected land component that contains seed (lat, lon)."""
    r0, c0 = cell(*seed)
    if not grid[r0][c0]:
        return set()
    seen, stack = {(r0, c0)}, [(r0, c0)]
    while stack:
        r, c = stack.pop()
        for rr, cc in ((r - 1, c), (r + 1, c), (r, (c - 1) % W), (r, (c + 1) % W)):
            if 0 <= rr < H and grid[rr][cc] and (rr, cc) not in seen:
                seen.add((rr, cc))
                stack.append((rr, cc))
    return seen


def build_grid(geojson_path):
    """1 where Mach 5 is NOT allowed (land outside the poles), else 0."""
    grid = _fill(geojson_path)
    for r, c in _component(grid, GREENLAND_SEED):
        grid[r][c] = 0
    for r in range(H):
        lat = 90 - (r + .5) * RES
        if lat < POLAR_SOUTH_LAT or lat > POLAR_NORTH_LAT:
            grid[r] = bytearray(W)
    return grid


def no_mach5(grid, lat, lon):
    r, c = cell(lat, lon)
    return grid[r][c] == 1


def gc(a, b):
    p1, p2 = math.radians(a[0]), math.radians(b[0])
    dl = math.radians(b[1] - a[1])
    c = math.sin(p1) * math.sin(p2) + math.cos(p1) * math.cos(p2) * math.cos(dl)
    return R_EARTH * math.acos(max(-1.0, min(1.0, c)))


def interp(a, b, f):
    """Point a fraction f along the great circle a -> b."""
    p1, l1, p2, l2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    d = gc(a, b) / R_EARTH
    if d == 0:
        return a
    A = math.sin((1 - f) * d) / math.sin(d)
    B = math.sin(f * d) / math.sin(d)
    x = A * math.cos(p1) * math.cos(l1) + B * math.cos(p2) * math.cos(l2)
    y = A * math.cos(p1) * math.sin(l1) + B * math.cos(p2) * math.sin(l2)
    z = A * math.sin(p1) + B * math.sin(p2)
    return (math.degrees(math.atan2(z, math.hypot(x, y))), math.degrees(math.atan2(y, x)))


def over_land_km(grid, pts):
    """(km over land where Mach 5 is not allowed, outside the first and last END_KM; total path km).
    The path is pts joined by great circles, sampled about every 10 km."""
    seg = [gc(a, b) for a, b in zip(pts, pts[1:])]
    total = sum(seg)
    landkm, run = 0.0, 0.0
    for (a, b), s in zip(zip(pts, pts[1:]), seg):
        n = max(1, int(s / 10))
        for i in range(n):
            dist = run + (i + .5) * s / n
            if END_KM < dist < total - END_KM and no_mach5(grid, *interp(a, b, (i + .5) / n)):
                landkm += s / n
        run += s
    return landkm, total
