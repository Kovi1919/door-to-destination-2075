"""Check that no HX-5 leg in a game export flies Mach 5 over land (bible: Mach 5 only over oceans and poles).

    python tools/hx5_land_check.py <journeys.json> <report.txt> <ne_10m_land.geojson>

For every HX-5 leg: follow its path (the listed waypoints, or the great circle) and measure the over-land km
with tools/hx5_land.py (Natural Earth 1:10m land on a 0.1-degree grid; Antarctica, land north of 75 N and the
Greenland ice sheet count as polar; the first and last 150 km are climb-out and descent and are not counted).
The leg must take at least 43 + (km - land) / 5382 * 60 + land / 900 * 60 minutes (tolerance 1 min). Read-only.
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import hx5_land as L  # noqa: E402


def main():
    J = json.load(open(sys.argv[1], encoding="utf-8"))
    out = open(sys.argv[2], "w", encoding="utf-8") if len(sys.argv) > 2 else sys.stdout
    grid = L.build_grid(sys.argv[3] if len(sys.argv) > 3 else "ne_10m_land.geojson")
    legs = [(i, l) for i, l in enumerate(J["legs"]) if l["mode"] == "HX5"]
    used = {}
    for k, t in J["trips"].items():
        for w in ("f", "d"):
            if w in t:
                for i in t[w]["legs"]:
                    used.setdefault(i, set()).add((k, w))
    bad = []
    for i, l in legs:
        pts = [tuple(l["from"])] + [tuple(p) for p in (l.get("flight") or {}).get("waypoints", [])] + [tuple(l["to"])]
        landkm, path = L.over_land_km(grid, pts)
        landkm *= l["km"] / max(1.0, path)          # scale to the flown km
        need = 43 + (l["km"] - landkm) / 5382 * 60 + landkm / 900 * 60
        short = need - l["min"]
        if short > 1.0:
            bad.append((short, i, l, landkm))
    print(f"HX-5 legs: {len(legs)}; flying Mach 5 over land (> 1 min too fast): {len(bad)}", file=out)
    trips = set()
    for short, i, l, landkm in bad:
        for kw in used.get(i, ()):
            trips.add(kw)
    print(f"trip chains using such a leg: {len(trips)} ({len({k for k, w in trips if w == 'f'})} fastest)", file=out)
    for short, i, l, landkm in sorted(bad, reverse=True)[:40]:
        print(f"  {short:6.1f} min too fast | over land {landkm:6.0f} of {l['km']:6.0f} km | {l['label'][:90]}", file=out)


if __name__ == "__main__":
    main()
