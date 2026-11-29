"""SP-1 from airports (job J117): how far a spaceplane flies subsonic over land before it reaches the sea.

    python tools/sp1_land_bearings.py <ne_10m_land.geojson> [--out data/sp1_land_km.csv] [--step 1]

The SP-1 takes off from an airport runway and climbs out subsonic like an airliner (air-breathing first stage [P]). It
lights its rocket only over sea, or over the polar regions that count as clear for the HX-5 (tools/hx5_land.py:
Natural Earth 1:10m land, land south of 60 S, north of 75 N and the Greenland ice sheet). Arrival mirrors it: the glide
ends over sea, then subsonic to the airport.

For every HX-5 hub and Gate and every bearing (step 1 degree; the model uses the nearest bearing, because land edges make neighbouring bearings jump), walk the great circle from the hub. The first 150 km are free
(climb-out or descent, inside the fixed minutes, as for the HX-5). The table gives the land km from there to the first
point that is not land: the stretch flown at 900 km/h. Capped at 5,000 km. Writes hub,bearing_deg,land_km.
"""
import argparse
import csv
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import hx5_land as L  # noqa: E402

DATA = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data")
R = 6371.0
STEP_KM = 2.0
CAP_KM = 5000.0


def destination(lat, lon, bearing_deg, km):
    p1, l1, b, d = math.radians(lat), math.radians(lon), math.radians(bearing_deg), km / R
    p2 = math.asin(math.sin(p1) * math.cos(d) + math.cos(p1) * math.sin(d) * math.cos(b))
    l2 = l1 + math.atan2(math.sin(b) * math.sin(d) * math.cos(p1), math.cos(d) - math.sin(p1) * math.sin(p2))
    return math.degrees(p2), (math.degrees(l2) + 540) % 360 - 180


def land_km(grid, lat, lon, bearing):
    km = L.END_KM
    while km <= CAP_KM:
        if not L.no_mach5(grid, *destination(lat, lon, bearing, km)):
            return km - L.END_KM
        km += STEP_KM
    return CAP_KM - L.END_KM


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("geojson")
    ap.add_argument("--out", default=os.path.join(DATA, "sp1_land_km.csv"))
    ap.add_argument("--step", type=int, default=1)
    a = ap.parse_args()
    grid = L.build_grid(a.geojson)
    hubs = [r for r in csv.DictReader(open(os.path.join(DATA, "hubs.csv"), encoding="utf-8")) if r["kind"] in ("hx_hub", "gate")]
    with open(a.out, "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["hub", "bearing_deg", "land_km"])
        for n, h in enumerate(hubs):
            for b in range(0, 360, a.step):
                w.writerow([h["id"], b, round(land_km(grid, float(h["lat"]), float(h["lon"]), b), 1)])
            if n % 50 == 0:
                print(f"{n}/{len(hubs)}", flush=True)
    print("wrote", a.out)


if __name__ == "__main__":
    main()
