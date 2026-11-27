"""The real road network for the 2075 pod network (concept 2075, simulated).

Builds a routing graph from Natural Earth 1:10m roads (public domain) plus real fixed links across water, then:
  1. routes every ground leg the game plays along real roads -> game/data/road_routes.json (path, km, links used)
  2. writes the road distance between every pair of places, high-speed road ports and Gates/airports within
     highway range -> timing-model/data/road_km.csv (for the timing model to use instead of straight line x 1.15)

  python game/tools/road_network.py <Natural Earth folder> [--legs-only]

The 2075 high-speed roads and grid trunks are assumed to follow today's main road corridors (a new maglev guideway
is built along existing corridors, as high-speed rail mostly is). Ferries are not used. Where today's road map has
a gap that the land does not (Natural Earth's road layer is thin in parts of Africa, Asia and South America), the
leg falls back to the land-grid route of tools/land_routes.py and says so.
"""
import csv
import heapq
import json
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)
REPO = os.path.dirname(GAME)
NE = sys.argv[1] if len(sys.argv) > 1 else None
R_KM = 6371.0
SNAP = 400.0                     # nodes are merged on a 1/400 degree grid (about 280 m)

def gc(a, b):
    p1, p2 = math.radians(a[0]), math.radians(b[0]); dl = math.radians(b[1] - a[1])
    c = math.sin(p1) * math.sin(p2) + math.cos(p1) * math.cos(p2) * math.cos(dl)
    return R_KM * math.acos(max(-1.0, min(1.0, c)))

FIXED = [
    ("Channel Tunnel", (51.096, 1.135), (50.922, 1.795), "exists"),
    ("Øresund Bridge", (55.616, 12.65), (55.567, 12.905), "exists"),
    ("Great Belt Fixed Link", (55.331, 11.135), (55.315, 10.80), "exists"),
    ("Fehmarn Belt Tunnel", (54.50, 11.20), (54.62, 11.36), "under construction (opens before 2075)"),
    ("Bosporus crossings", (41.045, 29.034), (41.08, 29.06), "exists"),
    ("Seikan Tunnel", (41.28, 140.35), (41.57, 140.12), "exists"),
    ("Hong Kong–Zhuhai–Macau Bridge", (22.29, 113.94), (22.21, 113.58), "exists"),
    ("Kanmon Tunnel and Bridge", (33.96, 130.95), (33.94, 130.92), "exists"),
    ("Akashi Kaikyō Bridge", (34.62, 135.02), (34.58, 135.00), "exists"),
    ("Johor–Singapore Causeway", (1.455, 103.768), (1.475, 103.765), "exists"),
    ("Chesapeake Bay Bridge–Tunnel", (36.93, -76.10), (37.11, -75.98), "exists"),
    ("King Fahd Causeway", (26.17, 50.48), (26.24, 50.30), "exists"),
    ("Qiongzhou Strait Bridge", (20.02, 110.25), (20.24, 110.16), "planned; assumed built by 2075 [P]"),
    ("Messina Strait Bridge", (38.25, 15.63), (38.23, 15.67), "approved; assumed built by 2075 [P]"),
    ("Strait of Gibraltar tunnel", (36.0, -5.6), (35.8, -5.8), "studied; NOT assumed"),
]
FIXED = [f for f in FIXED if "NOT assumed" not in f[3]]

LRES = 0.1
LW, LH = int(360 / LRES), int(180 / LRES)
CROSS = 1.25                     # cross-country guideway where today's road map has a gap: 25% dearer than a road [P]

def land_grid():
    rows = [[] for _ in range(LH)]
    with open(os.path.join(NE, "ne_10m_land.geojson"), encoding="utf-8") as f:
        fc = json.load(f)
    for ft in fc["features"]:
        g = ft["geometry"]
        for poly in (g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]):
            for ring in poly:
                for i in range(len(ring) - 1):
                    x0, y0 = ring[i]; x1, y1 = ring[i + 1]
                    if y0 == y1:
                        continue
                    lo, hi = min(y0, y1), max(y0, y1)
                    for r in range(max(0, int(math.ceil((90 - hi) / LRES - .5))), min(LH - 1, int(math.floor((90 - lo) / LRES - .5))) + 1):
                        yc = 90 - (r + .5) * LRES
                        if lo <= yc < hi:
                            rows[r].append(x0 + (yc - y0) * (x1 - x0) / (y1 - y0))
    g = bytearray(LW * LH)
    for r in range(LH):
        xs = sorted(rows[r])
        for k in range(0, len(xs) - 1, 2):
            c0 = max(0, int(math.ceil((xs[k] + 180) / LRES - .5))); c1 = min(LW - 1, int(math.floor((xs[k + 1] + 180) / LRES - .5)))
            if c1 >= c0:
                g[r * LW + c0: r * LW + c1 + 1] = b"\x01" * (c1 - c0 + 1)
    return g

FRES = 0.05
FW, FH = int(360 / FRES), int(180 / FRES)
def fine_grid():
    """The same land at 0.05 degrees (about 5.5 km), used to check that a cross-country step does not cross water."""
    rows = [[] for _ in range(FH)]
    with open(os.path.join(NE, "ne_10m_land.geojson"), encoding="utf-8") as f:
        fc = json.load(f)
    for ft in fc["features"]:
        g = ft["geometry"]
        for poly in (g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]):
            for ring in poly:
                for i in range(len(ring) - 1):
                    x0, y0 = ring[i]; x1, y1 = ring[i + 1]
                    if y0 == y1:
                        continue
                    lo, hi = min(y0, y1), max(y0, y1)
                    for r in range(max(0, int(math.ceil((90 - hi) / FRES - .5))), min(FH - 1, int(math.floor((90 - lo) / FRES - .5))) + 1):
                        yc = 90 - (r + .5) * FRES
                        if lo <= yc < hi:
                            rows[r].append(x0 + (yc - y0) * (x1 - x0) / (y1 - y0))
    g = bytearray(FW * FH)
    for r in range(FH):
        xs = sorted(rows[r])
        for k in range(0, len(xs) - 1, 2):
            c0 = max(0, int(math.ceil((xs[k] + 180) / FRES - .5))); c1 = min(FW - 1, int(math.floor((xs[k + 1] + 180) / FRES - .5)))
            if c1 >= c0:
                g[r * FW + c0: r * FW + c1 + 1] = b"" * (c1 - c0 + 1)
    return g

def fland(G, lat, lon):
    r = min(FH - 1, max(0, int((90 - lat) / FRES))); c = int(((lon + 180) % 360) / FRES) % FW
    return G.fine[r * FW + c] == 1

def lcell(lat, lon):
    return min(LH - 1, max(0, int((90 - lat) / LRES))), int(((lon + 180) % 360) / LRES) % LW

def lcentre(r, c):
    return (90 - (r + .5) * LRES, -180 + (c + .5) * LRES)

class Graph:
    def __init__(self):
        self.id = {}; self.ll = []; self.adj = []
    def node(self, lat, lon):
        k = (round(lat * SNAP), round(lon * SNAP))
        i = self.id.get(k)
        if i is None:
            i = len(self.ll); self.id[k] = i; self.ll.append((lat, lon)); self.adj.append([])
        return i
    def edge(self, a, b, km, tag=None):
        if a == b:
            return
        self.adj[a].append((b, km, tag)); self.adj[b].append((a, km, tag))

def build():
    with open(os.path.join(NE, "ne_10m_roads.geojson"), encoding="utf-8") as f:
        fc = json.load(f)
    G = Graph(); n = 0
    for ft in fc["features"]:
        p = ft["properties"]
        if p.get("type") in ("Ferry Route",) or p.get("featurecla") == "Ferry":
            continue
        geo = ft["geometry"]
        lines = geo["coordinates"] if geo["type"] == "MultiLineString" else [geo["coordinates"]]
        for line in lines:
            prev = None; prev_ll = None
            for x, y in line:
                i = G.node(y, x)
                if prev is not None:
                    G.edge(prev, i, gc(prev_ll, (y, x)))
                prev, prev_ll = i, (y, x)
            n += 1
    # join the road map: a road that ends without touching another (Natural Earth lines often meet without a shared
    # point) is joined to the nearest node of another road within 3 km, as a real junction would be
    fine = {}
    for i, (la, lo) in enumerate(G.ll):
        fine.setdefault((int(math.floor(la * 40)), int(math.floor(lo * 40))), []).append(i)
    joined = 0
    for i, (la, lo) in enumerate(G.ll):
        if len(G.adj[i]) != 1:
            continue
        nb = {v for v, _, _ in G.adj[i]}; best = None
        ci, cj = int(math.floor(la * 40)), int(math.floor(lo * 40))
        for di in (-1, 0, 1):
            for dj in (-1, 0, 1):
                for k in fine.get((ci + di, cj + dj), ()):
                    if k == i or k in nb:
                        continue
                    d = gc((la, lo), G.ll[k])
                    if d <= 3.0 and (best is None or d < best[0]):
                        best = (d, k)
        if best:
            G.edge(i, best[1], best[0] * 1.3); joined += 1
    print("joined road ends:", joined, flush=True)
    # a spatial index (1 degree cells) to find the nearest node
    G.cell = {}
    for i, (la, lo) in enumerate(G.ll):
        G.cell.setdefault((int(math.floor(la)), int(math.floor(lo))), []).append(i)
    for name, a, b, state in FIXED:
        ia, da = nearest(G, a, 70); ib, db = nearest(G, b, 70)
        if ia is not None and ib is not None:
            G.edge(ia, ib, gc(G.ll[ia], G.ll[ib]) * 1.05, f"{name} ({state})")
        else:
            print("fixed link ends not on the road map:", name, da, db)
    G.land = land_grid(); G.fine = fine_grid(); G.incell = {}
    for i, (la, lo) in enumerate(G.ll):
        r, c = lcell(la, lo); G.incell.setdefault(r * LW + c, []).append(i)
    print("road graph:", len(G.ll), "nodes from", n, "lines; land cells:", sum(G.land), flush=True)
    return G

def neighbours(G, u):
    """Road nodes are ints >= 0; land cells are -(index + 1). A road node steps on to its land cell (and back) at the
    cross-country rate; land cells step to their 8 neighbours over land only, and to the road nodes inside them."""
    if u >= 0:
        yield from G.adj[u]
        la, lo = G.ll[u]; r, c = lcell(la, lo)
        if G.land[r * LW + c]:
            yield (-(r * LW + c) - 1, gc((la, lo), lcentre(r, c)) * CROSS, None)
        return
    k = -u - 1; r, c = divmod(k, LW); here = lcentre(r, c)
    for dr in (-1, 0, 1):
        for dc in (-1, 0, 1):
            if dr == 0 and dc == 0:
                continue
            rr, cc = r + dr, (c + dc) % LW
            if 0 <= rr < LH and G.land[rr * LW + cc]:
                there = lcentre(rr, cc)                     # no hopping across a strait: the step's midpoint must be land too
                if fland(G, (here[0] + there[0]) / 2, (here[1] + there[1]) / 2) and fland(G, *there):
                    yield (-(rr * LW + cc) - 1, gc(here, there) * CROSS, "cross")
    for i in G.incell.get(k, ()):
        yield (i, gc(here, G.ll[i]) * CROSS, None)

def ll_of(G, u):
    return G.ll[u] if u >= 0 else lcentre(*divmod(-u - 1, LW))

def nearest(G, ll, max_km=60, k=1):
    la, lo = ll; best = []
    for dr in range(-1, 2):
        for dc in range(-1, 2):
            for i in G.cell.get((int(math.floor(la)) + dr, int(math.floor(lo)) + dc), ()):
                d = gc(ll, G.ll[i])
                if d <= max_km:
                    best.append((d, i))
    if not best:
        return (None, None) if k == 1 else []
    best.sort()
    return (best[0][1], best[0][0]) if k == 1 else best[:k]

def dijkstra(G, srcs, targets, max_km=2200):
    """srcs: [(node, start_km)]; targets: set of nodes. Returns {node: (km, prev map)} lazily via prev."""
    dist = {}; prev = {}; tag = {}; h = []
    for s, d0 in srcs:
        if d0 < dist.get(s, 1e18):
            dist[s] = d0; heapq.heappush(h, (d0, s))
    left = set(targets); done = set()
    while h and left:
        d, u = heapq.heappop(h)
        if u in done:
            continue
        done.add(u); left.discard(u)
        if d > max_km:
            break
        for v, w, t in neighbours(G, u):
            nd = d + w
            if nd < dist.get(v, 1e18):
                dist[v] = nd; prev[v] = u; tag[v] = t; heapq.heappush(h, (nd, v))
    return dist, prev, tag

def path_to(G, prev, tag, v):
    pts, links, cross = [], [], 0
    while v in prev:
        pts.append(ll_of(G, v))
        if tag.get(v) == "cross": cross += 1
        elif tag.get(v): links.append(tag[v])
        v = prev[v]
    pts.append(ll_of(G, v))
    path_to.cross_km = cross * LRES * 111.32 * .85
    return pts[::-1], sorted(set(links))

def simplify(pts, tol_km=3.0):
    if len(pts) < 3:
        return pts
    def dist(p, a, b):
        k = math.cos(math.radians((a[0] + b[0]) / 2))
        ax, ay, bx, by, px, py = a[1] * k, a[0], b[1] * k, b[0], p[1] * k, p[0]
        vx, vy = bx - ax, by - ay; L = vx * vx + vy * vy
        t = 0 if L == 0 else max(0, min(1, ((px - ax) * vx + (py - ay) * vy) / L))
        return math.hypot(px - ax - t * vx, py - ay - t * vy) * 111.32
    keep = [False] * len(pts); keep[0] = keep[-1] = True; st = [(0, len(pts) - 1)]
    while st:
        i, j = st.pop(); best, bi = 0, None
        for k in range(i + 1, j):
            d = dist(pts[k], pts[i], pts[j])
            if d > best: best, bi = d, k
        if bi is not None and best > tol_km:
            keep[bi] = True; st += [(i, bi), (bi, j)]
    return [p for p, k in zip(pts, keep) if k]

def attach(G, ll, max_km=60):
    """The candidate road nodes near a point, with the access distance (straight, x 1.2 for local roads)."""
    c = nearest(G, ll, max_km, k=6)
    return [(i, d * 1.2) for d, i in c]

def route(G, a, b, max_km=2400):
    sa, sb = attach(G, a), attach(G, b)
    if not sa or not sb:
        return None
    tg = {i: d for i, d in sb}
    dist, prev, tag = dijkstra(G, sa, set(tg), max_km)
    best = min(((dist[i] + d, i) for i, d in tg.items() if i in dist), default=None)
    if not best:
        return None
    pts, links = path_to(G, prev, tag, best[1])
    phys = sum(gc(pts[i], pts[i + 1]) for i in range(len(pts) - 1)) + gc(a, pts[0]) + gc(pts[-1], b)   # the length on the ground
    return {"km": round(phys, 1), "cost_km": round(best[0], 1), "cross_km": round(path_to.cross_km), "path": [list(a)] + [[round(p[0], 4), round(p[1], 4)] for p in simplify(pts)] + [list(b)], "links": links}

def main():
    G = build()
    with open(os.path.join(GAME, "data", "journeys.json"), encoding="utf-8") as f:
        J = json.load(f)
    # ---- 1. every ground leg the game plays
    used = set()
    for t in J["trips"].values():
        for c in (t.get("f"), t.get("d")):
            if c: used.update(c["legs"])
    for s in (J.get("space") or {}).values():
        used.update(s["legs"])
    out, seen = {}, {}
    for i in sorted(used):
        l = J["legs"][i]
        if l["mode"] not in ("H", "T", "R") or not l.get("from") or not l.get("to") or l["km"] < 30:
            continue
        key = tuple(sorted([tuple(l["from"]), tuple(l["to"])]))
        if key in seen:
            r = dict(out[seen[key]])
            if r.get("path") and tuple(r["path"][0]) != tuple(l["from"]):
                r["path"] = r["path"][::-1]
            r["label"] = l["label"]; out[i] = r; continue
        r = route(G, tuple(l["from"]), tuple(l["to"]))
        res = {"label": l["label"], "mode": l["mode"], "model_km": l["km"], "straight_km": round(gc(l["from"], l["to"]), 1)}
        if r:
            res.update(status="road" if r["cross_km"] < 20 else "road+new", cross_km=r["cross_km"], road_km=r["km"], ratio=round(r["km"] / max(1, res["straight_km"]), 2), links=r["links"], path=r["path"])
        else:
            res.update(status="no_road", note="no route on today's road map (thin road data or water); see land_routes.json")
        out[i] = res; seen[key] = i
        print(f"{res['status']:8s} {l['mode']} model {l['km']:7.1f}  road {res.get('road_km', '—')!s:>8}  {l['label'][:90]}", flush=True)
    with open(os.path.join(GAME, "data", "road_routes.json"), "w", encoding="utf-8") as f:
        json.dump({"_about": "Ground legs routed on Natural Earth 1:10m roads (public domain) plus real fixed links; ferries not used. tools/road_network.py.",
                   "fixed_links": [{"name": n, "a": a, "b": b, "state": s} for n, a, b, s in FIXED],
                   "legs": {str(k): v for k, v in out.items()}}, f, ensure_ascii=False, separators=(",", ":"))
    if "--legs-only" in sys.argv:
        return
    # ---- 2. road distances for the timing model: places, ports and hubs, pairs within highway range
    pts = {}
    for r in csv.DictReader(open(os.path.join(REPO, "timing-model", "data", "hubs.csv"), encoding="utf-8")):
        pts[r["id"]] = (float(r["lat"]), float(r["lon"]))
        if (r.get("terminal_lat") or "").strip() and (r.get("terminal_lon") or "").strip():   # a Gate whose ground legs run to a terminal ashore
            pts[r["id"] + "_terminal"] = (float(r["terminal_lat"]), float(r["terminal_lon"]))
    for r in csv.DictReader(open(os.path.join(GAME, "data", "places.csv"), encoding="utf-8")):
        pts[r["id"]] = (float(r["lat"]), float(r["lon"]))
    for p in J["places"]:
        pts.setdefault(p["id"], (p["lat"], p["lon"]))
    ids = sorted(pts); rows = []
    for n_, a in enumerate(ids):
        sa = attach(G, pts[a])
        tg = {b: pts[b] for b in ids if b > a and gc(pts[a], pts[b]) * 1.15 <= 1600}
        if not sa or not tg:
            continue
        tnodes = {}
        for b, ll in tg.items():
            for i, d in attach(G, ll):
                tnodes.setdefault(i, []).append((b, d))
        dist, prev, tag = dijkstra(G, sa, set(tnodes), 2600)
        best = {}
        for i, lst in tnodes.items():
            if i in dist:
                for b, d in lst:
                    if dist[i] + d < best.get(b, (1e18,))[0]:
                        best[b] = (dist[i] + d, i)
        for b in tg:
            if b in best:
                pth, links = path_to(G, prev, tag, best[b][1])
                phys = sum(gc(pth[i], pth[i + 1]) for i in range(len(pth) - 1)) + gc(pts[a], pth[0]) + gc(pth[-1], pts[b])
                rows.append([a, b, round(phys, 1), round(gc(pts[a], pts[b]), 1), "; ".join(links), round(path_to.cross_km)])
            else:
                rows.append([a, b, "", round(gc(pts[a], pts[b]), 1), "no land route (water)", ""])
        print(f"{n_ + 1}/{len(ids)} {a}: {len(tg)} pairs", flush=True)
    # road_km.csv is a frozen model input: write to D2D_ROAD_KM_OUT (a scratch path) and hand it to repo-timing's guard
    out = os.environ.get("D2D_ROAD_KM_OUT") or os.path.join(REPO, "timing-model", "data", "road_km.csv")
    with open(out, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f); w.writerow(["a", "b", "road_km", "straight_km", "fixed_links", "new_guideway_km"]); w.writerows(rows)
    print("wrote", out, ":", len(rows), "pairs")

if __name__ == '__main__':
    main()
