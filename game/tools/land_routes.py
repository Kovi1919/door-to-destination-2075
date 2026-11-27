"""Real-map check of every ground leg (concept 2075, simulated).

Uses Natural Earth 1:10m land (public domain, naturalearthdata.com) to test each high-speed road, grid trunk and
street leg that the timing model exports: is there a way over land (or over a real fixed link: a tunnel or bridge
that exists today or is under construction) between its two ends, how long is that way, and where does it run?

  python game/tools/land_routes.py <folder with ne_10m_land.geojson and ne_50m_land.geojson>

Writes game/data/land_routes.json (one entry per ground leg: status, land-path km, the fixed links used, a
simplified path for the globe) and game/data/coast.json (the 1:50m coastlines, simplified, for the globe), and prints
a report. The timing model has no coastline data; this file is the check the model's ground legs are measured against.
Method: a global land grid of 0.05 degrees (about 5.5 km) filled from the 1:10m polygons, an A* search over land
cells (8 neighbours, true distances), with fixed links and the sea-platform causeways added as extra edges.
"""
import heapq
import json
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)
REPO = os.path.dirname(GAME)
NE = sys.argv[1] if len(sys.argv) > 1 else None
if not NE:
    sys.exit("usage: land_routes.py <folder with the Natural Earth geojson files>")

RES = 0.05
W, H = int(360 / RES), int(180 / RES)
R_KM = 6371.0

def gc(a, b):
    p1, p2 = math.radians(a[0]), math.radians(b[0]); dl = math.radians(b[1] - a[1])
    c = math.sin(p1) * math.sin(p2) + math.cos(p1) * math.cos(p2) * math.cos(dl)
    return R_KM * math.acos(max(-1.0, min(1.0, c)))

# ---- the land grid ----------------------------------------------------------------------------------------------
def rings_of(path):
    with open(path, encoding="utf-8") as f:
        fc = json.load(f)
    for ft in fc["features"]:
        g = ft["geometry"]
        polys = g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]
        for poly in polys:
            for ring in poly:
                yield ring

def build_grid():
    rows = [[] for _ in range(H)]
    for ring in rings_of(os.path.join(NE, "ne_10m_land.geojson")):
        n = len(ring)
        for i in range(n - 1):
            x0, y0 = ring[i]; x1, y1 = ring[i + 1]
            if y0 == y1:
                continue
            lo, hi = (y0, y1) if y0 < y1 else (y1, y0)
            r_top = int(math.ceil((90 - hi) / RES - .5)); r_bot = int(math.floor((90 - lo) / RES - .5))
            for r in range(max(0, r_top), min(H - 1, r_bot) + 1):
                yc = 90 - (r + .5) * RES
                if lo <= yc < hi:
                    rows[r].append(x0 + (yc - y0) * (x1 - x0) / (y1 - y0))
    grid = bytearray(W * H)
    for r in range(H):
        xs = sorted(rows[r])
        for k in range(0, len(xs) - 1, 2):
            c0 = max(0, int(math.ceil((xs[k] + 180) / RES - .5))); c1 = min(W - 1, int(math.floor((xs[k + 1] + 180) / RES - .5)))
            if c1 >= c0:
                grid[r * W + c0: r * W + c1 + 1] = b"\x01" * (c1 - c0 + 1)
    return grid

def cell(lat, lon):
    return min(H - 1, max(0, int((90 - lat) / RES))), int(((lon + 180) % 360) / RES) % W

def centre(r, c):
    return (90 - (r + .5) * RES, -180 + (c + .5) * RES)

def nearest_land(grid, lat, lon, max_km=40):
    r0, c0 = cell(lat, lon)
    if grid[r0 * W + c0]:
        return (r0, c0), 0.0
    best = None
    rad = int(max_km / 5.5) + 2
    for dr in range(-rad, rad + 1):
        for dc in range(-rad * 3, rad * 3 + 1):
            r, c = r0 + dr, (c0 + dc) % W
            if 0 <= r < H and grid[r * W + c]:
                d = gc((lat, lon), centre(r, c))
                if d <= max_km and (best is None or d < best[1]):
                    best = ((r, c), d)
    return best if best else (None, None)

# ---- links that cross water: real fixed links, and the causeways to the sea-platform Gates (a 2075 proposal) -----
FIXED = [
    ("Channel Tunnel", (51.096, 1.135), (50.922, 1.795), "exists"),
    ("Øresund Bridge", (55.616, 12.65), (55.567, 12.905), "exists"),
    ("Great Belt Fixed Link", (55.331, 11.135), (55.315, 10.80), "exists"),
    ("Fehmarn Belt Tunnel", (54.65, 11.35), (54.44, 11.19), "under construction (opens before 2075)"),
    ("Bosporus bridges and Eurasia Tunnel", (41.045, 29.034), (41.06, 29.07), "exists"),
    ("Seikan Tunnel", (41.28, 140.35), (41.57, 140.12), "exists"),
    ("Hong Kong–Zhuhai–Macau Bridge", (22.29, 113.94), (22.21, 113.58), "exists"),
    ("Kanmon Tunnel and Bridge", (33.96, 130.95), (33.94, 130.92), "exists"),
    ("Akashi Kaikyō Bridge", (34.62, 135.02), (34.58, 135.00), "exists"),
    ("Johor–Singapore Causeway", (1.455, 103.768), (1.475, 103.765), "exists"),
    ("Chesapeake Bay Bridge–Tunnel", (36.93, -76.10), (37.11, -75.98), "exists"),
    ("King Fahd Causeway", (26.17, 50.48), (26.24, 50.30), "exists"),
    ("Qiongzhou Strait Bridge", (20.02, 110.25), (20.24, 110.16), "planned; assumed built by 2075 [P], user decision 27 Nov 2026"),
]

def load_csv(path):
    import csv
    with open(path, encoding="utf-8") as f:
        return list(csv.DictReader(f))

# ---- A* over land -------------------------------------------------------------------------------------------------
NB = [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]
def astar(grid, a, b, extra, margin_deg):
    (ra, ca), (rb, cb) = a, b
    la, lb = centre(ra, ca), centre(rb, cb)
    rmin = max(0, min(ra, rb) - int(margin_deg / RES)); rmax = min(H - 1, max(ra, rb) + int(margin_deg / RES))
    # columns: a window round both ends (no wrap needed for these places)
    cmin = min(ca, cb) - int(margin_deg * 1.6 / RES); cmax = max(ca, cb) + int(margin_deg * 1.6 / RES)
    goal = (rb, cb)
    openh = [(gc(la, lb), 0.0, a)]; g = {a: 0.0}; prev = {}
    dy = RES * 111.32
    while openh:
        f, d, u = heapq.heappop(openh)
        if u == goal:
            path = [u]; links = []
            while u in prev:
                u, lk = prev[u]; path.append(u)
                if lk: links.append(lk)
            return d, path[::-1], links[::-1]
        if d > g.get(u, 1e18):
            continue
        r, c = u; lat = 90 - (r + .5) * RES; dx = RES * 111.32 * math.cos(math.radians(lat))
        for drr, dcc in NB:
            rr, cc = r + drr, c + dcc
            if rr < rmin or rr > rmax or cc < cmin or cc > cmax or not grid[rr * W + (cc % W)]:
                continue
            nd = d + math.hypot(drr * dy, dcc * dx)
            v = (rr, cc)
            if nd < g.get(v, 1e18):
                g[v] = nd; prev[v] = (u, None); heapq.heappush(openh, (nd + gc(centre(rr, cc), lb), nd, v))
        for v, cost, name in extra.get(u, ()):
            nd = d + cost
            if nd < g.get(v, 1e18):
                g[v] = nd; prev[v] = (u, name); heapq.heappush(openh, (nd + gc(centre(*v), lb), nd, v))
    return None, None, None

def simplify(pts, tol_km=12.0):
    """Douglas-Peucker on lat/lon points with a distance tolerance in km."""
    if len(pts) < 3:
        return pts
    def dist(p, a, b):
        ax, ay, bx, by, px, py = a[1], a[0], b[1], b[0], p[1], p[0]
        k = math.cos(math.radians((a[0] + b[0]) / 2))
        ax *= k; bx *= k; px *= k
        vx, vy = bx - ax, by - ay; L = vx * vx + vy * vy
        t = 0 if L == 0 else max(0, min(1, ((px - ax) * vx + (py - ay) * vy) / L))
        return math.hypot(px - ax - t * vx, py - ay - t * vy) * 111.32
    keep = [False] * len(pts); keep[0] = keep[-1] = True; stack = [(0, len(pts) - 1)]
    while stack:
        i, j = stack.pop(); best, bi = 0, None
        for k in range(i + 1, j):
            d = dist(pts[k], pts[i], pts[j])
            if d > best: best, bi = d, k
        if bi is not None and best > tol_km:
            keep[bi] = True; stack += [(i, bi), (bi, j)]
    return [p for p, k in zip(pts, keep) if k]

def main():
    print("building the land grid from Natural Earth 1:10m ...", flush=True)
    grid = build_grid()
    print("land cells:", sum(grid), flush=True)
    extra = {}
    def link(p, q, cost, name):
        a, _ = nearest_land(grid, *p, max_km=25); b, _ = nearest_land(grid, *q, max_km=25)
        if not (a and b): print('fixed link not on land:', name, p, q, a, b)
        if a and b:
            extra.setdefault(a, []).append((b, cost, name)); extra.setdefault(b, []).append((a, cost, name))
    for name, p, q, state in FIXED:
        link(p, q, gc(p, q), f"{name} ({state})")
    hubs = load_csv(os.path.join(REPO, "timing-model", "data", "hubs.csv"))
    places = load_csv(os.path.join(GAME, "data", "places.csv"))
    model_places = load_csv(os.path.join(REPO, "timing-model", "data", "pairs.csv"))
    # sea-platform Gates with a guideway reach the coast by a causeway (a 2075 proposal): an edge to the nearest land
    platforms = {}
    for h in hubs:
        if h.get("sea_platform") == "y":
            lat, lon = float(h["lat"]), float(h["lon"])
            (cl, d) = nearest_land(grid, lat, lon, max_km=150)
            platforms[h["name"]] = {"lat": lat, "lon": lon, "coast_km": round(d, 1) if d is not None else None, "guideway": h.get("guideway")}
    # ---- every place and hub: on land, or how far off the coast
    with open(os.path.join(GAME, "data", "journeys.json"), encoding="utf-8") as f:
        J = json.load(f)
    checks = []
    for p in J["places"]:
        (c, d) = nearest_land(grid, p["lat"], p["lon"], max_km=60)
        checks.append({"id": p["id"], "name": p["name"], "kind": "place", "lat": p["lat"], "lon": p["lon"], "off_coast_km": None if d is None else round(d, 1)})
    for h in J["hubs"]:
        (c, d) = nearest_land(grid, h["lat"], h["lon"], max_km=150)
        checks.append({"id": h["id"], "name": h["name"], "kind": h.get("kind", "hub"), "lat": h["lat"], "lon": h["lon"], "off_coast_km": None if d is None else round(d, 1), "sea_platform": h["name"] in platforms})
    # ---- every ground leg
    used = set()
    for t in J["trips"].values():
        for c in (t.get("f"), t.get("d")):
            if c:
                used.update(c["legs"])
    for s in (J.get("space") or {}).values():
        used.update(s["legs"])
    out, seen = {}, {}
    for i in sorted(used):
        l = J["legs"][i]
        if l["mode"] not in ("H", "T", "R") or not l.get("from") or not l.get("to") or l["km"] < 30:
            continue
        key = tuple(sorted([tuple(l["from"]), tuple(l["to"])]))
        if key in seen:
            out[i] = dict(out[seen[key]]); continue
        a_ll, b_ll = tuple(l["from"]), tuple(l["to"])
        res = {"mode": l["mode"], "label": l["label"], "model_km": l["km"], "straight_km": round(gc(a_ll, b_ll), 1)}
        ends, causeway = [], []
        for ll in (a_ll, b_ll):
            (c, d) = nearest_land(grid, *ll, max_km=40)
            if c is None:                                            # a sea platform: its causeway
                pl = min(platforms.values(), key=lambda q: gc((q["lat"], q["lon"]), ll)) if platforms else None
                (c, d) = nearest_land(grid, *ll, max_km=150)
                causeway.append(round(d, 1) if d is not None else None)
            ends.append((c, d))
        if any(c is None for c, _ in ends):
            res.update(status="no_land", note="an end is more than 150 km from land")
        else:
            d, path, links = astar(grid, ends[0][0], ends[1][0], extra, 6)
            if d is None:
                d, path, links = astar(grid, ends[0][0], ends[1][0], extra, 16)
            if d is None:
                res.update(status="no_land_link", note="no way over land or a fixed link")
            else:
                d += sum(x or 0 for _, x in ends)
                pts = [centre(*p) for p in path]
                res.update(status="causeway" if causeway else ("fixed_link" if links else "land"), land_km=round(d, 1),
                           ratio=round(d / max(1, res["straight_km"]), 2), links=sorted(set(links)), causeway_km=causeway,
                           path=[[round(a, 3), round(b, 3)] for a, b in simplify([a_ll] + pts + [b_ll])])
        out[i] = res; seen[key] = i
        print(f"{res['status']:13s} {l['mode']} model {l['km']:7.1f} km  land {res.get('land_km', '—')!s:>7}  {l['label'][:80]}", flush=True)
    # ---- the coastlines for the globe (1:50m, simplified)
    coast = []
    for ring in rings_of(os.path.join(NE, "ne_50m_land.geojson")):
        pts = simplify([(y, x) for x, y in ring], tol_km=8.0)
        if len(pts) >= 4:
            coast.append([[round(x, 2), round(y, 2)] for y, x in pts])
    with open(os.path.join(GAME, "data", "coast.json"), "w", encoding="utf-8") as f:
        json.dump({"_about": "Natural Earth 1:50m land (public domain, naturalearthdata.com), simplified to about 8 km. [lon, lat] rings.", "rings": coast}, f, separators=(",", ":"))
    with open(os.path.join(GAME, "data", "land_routes.json"), "w", encoding="utf-8") as f:
        json.dump({"_about": "Ground legs checked against Natural Earth 1:10m land (public domain). Status: land, fixed_link (a real tunnel or bridge), causeway (to a sea-platform Gate, a 2075 proposal), no_land_link.",
                   "fixed_links": [{"name": n, "a": a, "b": b, "state": s} for n, a, b, s in FIXED],
                   "legs": {str(k): v for k, v in out.items()}, "places": checks}, f, ensure_ascii=False, separators=(",", ":"))
    print("wrote land_routes.json and coast.json; coast rings:", len(coast))

main()
