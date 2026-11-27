"""Build data/hx5_sea_routes.csv: the fastest legal HX-5 path between every pair of hypersonic hubs (job J100).

    python tools/hx5_sea_routes.py <ne_10m_land.geojson> [--min-km 3000] [--workers 16] [--out data/hx5_sea_routes.csv]

The rule (bible): the HX-5 flies Mach 5 (5,382 km/h) only over oceans and the poles; over other land it flies
subsonic (900 km/h). Land and the poles are defined in tools/hx5_land.py (Natural Earth 1:10m land, public domain).

For each pair of hx_hub rows in data/hubs.csv at least --min-km apart (great circle):

1. Search. Dijkstra on a 0.5-degree grid (8 neighbours, wrapping in longitude, across the poles). Each cell costs
   time per km: 1/5382 h over sea or polar ice, 1/900 h over land, mixed in proportion to the cell's land share on
   the 0.1-degree grid. Cells within 150 km of the departure hub cost the sea rate (climb-out is subsonic anyway).
2. Straighten. The grid path is pulled tight: a run of grid steps is replaced by one great-circle segment whenever
   the segment is no slower, measured exactly on the 0.1-degree grid (samples every 10 km; the first and last
   150 km of the leg are not charged).
3. Measure. Waypoints are rounded to 0.01 degree, then the path length and the over-land km are measured with
   hx5_land.over_land_km, the same function tools/hx5_land_check.py uses.
4. Keep the faster of this path and the plain great circle (with its own over-land km flown subsonic).

Output columns: from_hub, to_hub, straight_km, km (flown), subsonic_km (over land, outside the end allowances),
minutes (HX-5 block time = 43 + (km - subsonic) / 5382 x 60 + subsonic / 900 x 60), waypoints ("lat lon; ...",
between the two hubs, empty for the great circle). The model reads it in both directions.

Needs numpy for the straightening step (the model itself reads the CSV with the standard library only).
"""
import argparse
import csv
import heapq
import math
import multiprocessing as mp
import os
import sys
import tempfile
import time

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import hx5_land as L  # noqa: E402

DATA = os.path.join(os.path.dirname(HERE), "data")
CRUISE, SUB, FIXED = 5382.0, 900.0, 43.0
CR = 0.5                                  # search grid, degrees
CW, CH = int(360 / CR), int(180 / CR)
BLOCK = int(round(CR / L.RES))

G = None          # 0.1-degree grid, numpy (H, W) uint8, 1 = no Mach 5
ROWS = None       # same grid as a list of bytearrays (for hx5_land.over_land_km)
FCELL = None      # search grid cost, hours per km, flat list
NB = None         # per search-grid row: list of (dr, dc, km)


def _init(npy):
    global G, ROWS, FCELL, NB
    G = np.load(npy)
    ROWS = [bytearray(G[r].tobytes()) for r in range(L.H)]
    frac = G.reshape(CH, BLOCK, CW, BLOCK).mean(axis=(1, 3))
    FCELL = ((1 - frac) / CRUISE + frac / SUB).ravel().tolist()
    NB = []
    for r in range(CH):
        lat = 90 - (r + .5) * CR
        out = []
        for dr in (-1, 0, 1):
            for dc in (-1, 0, 1):
                if (dr or dc) and 0 <= r + dr < CH:
                    out.append((dr, dc, L.gc((lat, 0.0), (lat - dr * CR, dc * CR))))
        NB.append(out)


def _ccell(lat, lon):
    r = min(CH - 1, max(0, int((90 - lat) / CR)))
    c = int(((lon + 180) % 360) / CR) % CW
    return r, c


def _ccentre(r, c):
    return (90 - (r + .5) * CR, -180 + (c + .5) * CR)


def _dijkstra(a, targets):
    f = list(FCELL)
    ra, ca = _ccell(*a)
    span = int(L.END_KM / 55) + 2
    for r in range(max(0, ra - span), min(CH, ra + span + 1)):
        cos = max(0.05, math.cos(math.radians(90 - (r + .5) * CR)))
        cspan = min(CW // 2, int(span / cos) + 1)
        for dc in range(-cspan, cspan + 1):
            c = (ca + dc) % CW
            if L.gc(a, _ccentre(r, c)) < L.END_KM:
                f[r * CW + c] = 1 / CRUISE
    n = CW * CH
    dist = [math.inf] * n
    pred = [-1] * n
    s = ra * CW + ca
    dist[s] = 0.0
    want = {t for t in targets}
    heap = [(0.0, s)]
    done = bytearray(n)
    while heap and want:
        d, u = heapq.heappop(heap)
        if done[u]:
            continue
        done[u] = 1
        want.discard(u)
        r, c = divmod(u, CW)
        fu = f[u]
        for dr, dc, km in NB[r]:
            v = (r + dr) * CW + (c + dc) % CW
            if done[v]:
                continue
            nd = d + km * (fu + f[v]) * .5
            if nd < dist[v]:
                dist[v] = nd
                pred[v] = u
                heapq.heappush(heap, (nd, v))
    return pred


def _unit(lat, lon):
    p, l = np.radians(lat), np.radians(lon)
    return np.stack([np.cos(p) * np.cos(l), np.cos(p) * np.sin(l), np.sin(p)], axis=-1)


class _Coster:
    """Exact time (hours) of great-circle segments on the 0.1-degree grid, end allowances free."""

    def __init__(self, a, b):
        self.ua, self.ub = _unit(*a), _unit(*b)
        self.cos_end = math.cos(L.END_KM / L.R_EARTH)

    def seg(self, p, q):
        v1, v2 = _unit(*p), _unit(*q)
        om = math.acos(max(-1.0, min(1.0, float(v1 @ v2))))
        km = om * L.R_EARTH
        if km < 1e-6:
            return 0.0
        n = max(1, int(km / 10))
        fr = (np.arange(n) + .5) / n
        s = math.sin(om)
        v = (np.sin((1 - fr) * om) / s)[:, None] * v1 + (np.sin(fr * om) / s)[:, None] * v2
        lat = np.degrees(np.arctan2(v[:, 2], np.hypot(v[:, 0], v[:, 1])))
        lon = np.degrees(np.arctan2(v[:, 1], v[:, 0]))
        r = np.clip(((90 - lat) / L.RES).astype(int), 0, L.H - 1)
        c = (((lon + 180) % 360) / L.RES).astype(int) % L.W
        land = G[r, c] == 1
        free = (v @ self.ua > self.cos_end) | (v @ self.ub > self.cos_end)
        slow = land & ~free
        step = km / n
        return float(step * (np.count_nonzero(slow) / SUB + (n - np.count_nonzero(slow)) / CRUISE))


def _straighten(pts, coster):
    pre = [0.0]
    for p, q in zip(pts, pts[1:]):
        pre.append(pre[-1] + coster.seg(p, q))
    out, i, n = [pts[0]], 0, len(pts)
    while i < n - 1:
        lo, hi = i + 1, n - 1
        if coster.seg(pts[i], pts[hi]) <= pre[hi] - pre[i] + 1e-12:
            lo = hi
        while lo < hi:
            mid = (lo + hi + 1) // 2
            if coster.seg(pts[i], pts[mid]) <= pre[mid] - pre[i] + 1e-12:
                lo = mid
            else:
                hi = mid - 1
        out.append(pts[lo])
        i = lo
    return out


def _minutes(km, sub):
    return FIXED + (km - sub) / CRUISE * 60 + sub / SUB * 60


def _measure(pts):
    sub, km = L.over_land_km(ROWS, pts)
    return km, sub, _minutes(km, sub)


def route_from(task):
    a_id, a, tgts = task
    cells = {b_id: _ccell(*b) for b_id, b in tgts}
    pred = _dijkstra(a, [r * CW + c for r, c in cells.values()])
    rows = []
    for b_id, b in tgts:
        r, c = cells[b_id]
        u, path = r * CW + c, []
        while u != -1:
            path.append(_ccentre(*divmod(u, CW)))
            u = pred[u]
        path.reverse()
        pts = [a] + path[1:-1] + [b]
        coster = _Coster(a, b)
        pts = _straighten(pts, coster)
        wps = [(round(p[0], 2), round(((p[1] + 180) % 360) - 180, 2)) for p in pts[1:-1]]
        km, sub, mins = _measure([a] + wps + [b])
        gkm, gsub, gmins = _measure([a, b])
        if gmins <= mins:
            km, sub, mins, wps = gkm, gsub, gmins, []
        rows.append((a_id, b_id, round(L.gc(a, b), 1), round(km, 1), round(sub, 1), round(mins, 2),
                     "; ".join(f"{la:.2f} {lo:.2f}" for la, lo in wps)))
    return rows


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("geojson")
    ap.add_argument("--out", default=os.path.join(DATA, "hx5_sea_routes.csv"))
    ap.add_argument("--hubs", default=os.path.join(DATA, "hubs.csv"))
    ap.add_argument("--min-km", type=float, default=3000.0)
    ap.add_argument("--workers", type=int, default=max(1, (os.cpu_count() or 2) - 2))
    ap.add_argument("--only", default="", help="comma-separated hub ids: only pairs among these")
    args = ap.parse_args()
    t0 = time.time()
    with open(args.hubs, encoding="utf-8", newline="") as f:
        hubs = [(r["id"], (float(r["lat"]), float(r["lon"]))) for r in csv.DictReader(f) if r["kind"] == "hx_hub"]
    if args.only:
        keep = set(args.only.split(","))
        hubs = [h for h in hubs if h[0] in keep]
    grid = L.build_grid(args.geojson)
    tmp = tempfile.NamedTemporaryFile(suffix=".npy", delete=False)
    tmp.close()
    np.save(tmp.name, np.array([list(r) for r in grid], dtype=np.uint8))
    print(f"land grid ready ({time.time() - t0:.0f} s); {len(hubs)} hubs", flush=True)
    tasks = []
    for i, (a_id, a) in enumerate(hubs):
        tg = [(b_id, b) for b_id, b in hubs[i + 1:] if L.gc(a, b) >= args.min_km]
        if tg:
            tasks.append((a_id, a, tg))
    rows = []
    with mp.Pool(args.workers, initializer=_init, initargs=(tmp.name,)) as pool:
        for k, rs in enumerate(pool.imap_unordered(route_from, tasks), 1):
            rows += rs
            if k % 20 == 0:
                print(f"  {k}/{len(tasks)} hubs, {len(rows)} pairs ({time.time() - t0:.0f} s)", flush=True)
    os.unlink(tmp.name)
    rows.sort()
    with open(args.out, "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["from_hub", "to_hub", "straight_km", "km", "subsonic_km", "minutes", "waypoints"])
        w.writerows(rows)
    print(f"wrote {len(rows)} pairs to {args.out} ({time.time() - t0:.0f} s)")


if __name__ == "__main__":
    main()
