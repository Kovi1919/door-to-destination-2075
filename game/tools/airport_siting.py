"""Where the 2075 network needs airports (concept 2075, simulated).

Every 2075 airport serves both hypersonic airliners and SP-1 / SP-1/O spaceplanes (project bible). This study picks
the airports from real data:
  demand     Natural Earth 1:10m populated places (7,342 towns and cities, with their populations; public domain)
  candidates Natural Earth 1:10m airports (today's major and mid airports and spaceports; public domain), plus the
             timing model's own Gates and hubs (timing-model/data/hubs.csv)
  access     door to airport on the real network (tools/road_network.py: today's roads, real fixed links, and a
             cross-country guideway only where the road map has a gap), timed by the timing model's own rules:
             city streets, then the high-speed road (550 km/h) or grid trunk, or a pod air hop if quicker (130 km
             range). The ground route is the network's; the times are the model's.
  rule       greedy maximum coverage: keep adding the airport that brings the most people within the target time
             (60 min door to airport) until 99% of the population of the listed places is covered.

  python game/tools/airport_siting.py <Natural Earth folder>

Writes game/data/airports_2075.json and game/data/AIRPORT_NETWORK.md.
"""
import csv
import json
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)
REPO = os.path.dirname(GAME)
sys.path.insert(0, HERE); sys.path.insert(0, os.path.join(REPO, "timing-model"))
import road_network as RN  # noqa: E402
import timing_model as tm  # noqa: E402

NEF = sys.argv[1] if len(sys.argv) > 1 else sys.exit("usage: airport_siting.py <Natural Earth folder>")
RN.NE = NEF
P = tm.load_params()
TARGET = 60.0
LEVELS = [30, 45, 60, 90]
MAX_KM = 560                      # no access route this long fits in 60 min

def ground_min(km):
    """Door-side street time plus the fastest ground leg the model allows for this length."""
    opts = []
    if km <= P["road_max_km"]:
        opts.append(km / P["local_road_speed_kmh"] * 60)
    if P["trunk_min_km"] <= km <= P["trunk_max_km"]:
        opts.append(P["city_streets_min"] + P["trunk_ramp_min"] + km / P["trunk_speed_kmh"] * 60)
    if P["hs_min_km"] <= km <= P["hs_max_km"]:
        opts.append(P["city_streets_min"] + tm.hs_overhead_min(P) + km / P["hs_speed_kmh"] * 60)
    return min(opts) if opts else 1e9

def air_min(straight):
    return tm.air_overhead_min(P) + straight / P["air_cruise_kmh"] * 60 if straight <= P["air_max_km"] else 1e9

def main():
    cache = os.environ.get("D2D_SITING_CACHE")
    if cache and os.path.exists(cache):
        import pickle
        with open(cache, "rb") as f:
            places, cand, reach, total = pickle.load(f)
        print("reach loaded from cache", flush=True)
        return choose(places, cand, reach, total)
    G = RN.build()
    pp = json.load(open(os.path.join(NEF, "ne_10m_populated_places_simple.geojson"), encoding="utf-8"))["features"]
    places = [{"name": f["properties"]["name"], "country": f["properties"].get("adm0name"), "lat": f["properties"]["latitude"], "lon": f["properties"]["longitude"], "pop": max(0, f["properties"].get("pop_max") or 0)} for f in pp]
    places = [p for p in places if p["pop"] > 0]
    total = sum(p["pop"] for p in places)
    # each place joins the network at its nearest road nodes, or its own land cell where there is no road near
    targets = {}
    for k, p in enumerate(places):
        att = RN.attach(G, (p["lat"], p["lon"]), 40)
        if not att:
            r, c = RN.lcell(p["lat"], p["lon"])
            if G.land[r * RN.LW + c]:
                att = [(-(r * RN.LW + c) - 1, RN.gc((p["lat"], p["lon"]), RN.lcentre(r, c)) * RN.CROSS)]
        for i, d in att:
            targets.setdefault(i, []).append((k, d))
    # candidates: today's airports (not military-only, not small), and the model's hubs
    cand = []
    for f in json.load(open(os.path.join(NEF, "ne_10m_airports.geojson"), encoding="utf-8"))["features"]:
        q = f["properties"]; t = q.get("type", "")
        if t in ("small", "military", "military mid", "military major"):
            continue
        x, y = f["geometry"]["coordinates"]
        cand.append({"name": q.get("name_en") or q.get("name"), "iata": q.get("iata_code"), "lat": y, "lon": x, "kind": "spaceport" if t == "spaceport" else "airport", "major": "major" in t, "src": "Natural Earth airports"})
    for r in csv.DictReader(open(os.path.join(REPO, "timing-model", "data", "hubs.csv"), encoding="utf-8")):
        if r["kind"] in ("gate", "hx_hub", "airport"):
            cand.append({"name": r["name"], "iata": None, "lat": float(r["lat"]), "lon": float(r["lon"]), "kind": r["kind"], "src": "timing model hub", "hub_id": r["id"]})
    print("places:", len(places), "population:", round(total / 1e9, 2), "bn; candidates:", len(cand), flush=True)
    # access time from every candidate to every place within reach
    tnodes = set(targets)
    def reach_of(c):
        src = RN.attach(G, (c["lat"], c["lon"]), 40) or []
        best = {}
        if src:
            dist, prev, tag = RN.dijkstra(G, src, tnodes, MAX_KM * RN.CROSS)
            for i, lst in targets.items():
                if i in dist:
                    for k, d in lst:
                        km = dist[i] + d
                        if km < best.get(k, 1e18):
                            best[k] = km
        m = {}
        for k, km in best.items():
            t = ground_min(km)
            if t <= LEVELS[-1]:
                m[k] = t
        for k, p in enumerate(places):                                       # the air hop, where it is quicker
            if abs(p["lat"] - c["lat"]) < 1.3 and abs(p["lon"] - c["lon"]) < 1.3 / max(.2, math.cos(math.radians(p["lat"]))):
                t = air_min(RN.gc((p["lat"], p["lon"]), (c["lat"], c["lon"])))
                if t < m.get(k, 1e9):
                    m[k] = t
        return m
    reach = []
    for n, c in enumerate(cand):
        reach.append(reach_of(c))
        if n % 50 == 0:
            print(f"{n}/{len(cand)} {c['name']}: {len(reach[-1])} places within {LEVELS[-1]} min", flush=True)
    # second pass: a city of 300,000 or more that is more than an hour from every listed airport becomes a site itself
    # (Natural Earth's 893 airports leave out real ones such as Krasnoyarsk, Naha or Trabzon, or a new airport is needed)
    near = [min((m.get(k, 1e9) for m in reach), default=1e9) for k in range(len(places))]
    extra = [k for k, p in enumerate(places) if p["pop"] >= 300000 and near[k] > TARGET]
    print("city sites added:", len(extra), flush=True)
    for k in extra:
        p = places[k]; c = {"name": f"{p['name']} ({p['country']})", "iata": None, "lat": p["lat"], "lon": p["lon"], "kind": "city site", "major": True, "src": "city of 300,000+ with no listed airport within an hour"}
        cand.append(c); reach.append(reach_of(c))
    if cache:
        import pickle
        with open(cache, "wb") as f:
            pickle.dump((places, cand, reach, total), f)
    return choose(places, cand, reach, total)

def choose(places, cand, reach, total):
    # greedy: add the airport that cuts the population-weighted door-to-airport time the most (a place with no
    # airport within 90 min counts as 120 min). Today's major airports are preferred over mid ones (3%). Stop when
    # 99% of the population is within the target time, or when an airport would save fewer than 2 million person-minutes.
    CAP = 120.0
    cur = [CAP] * len(places); chosen = []; used = set()
    weight = [(.97 if cand[j].get("kind") == "airport" and cand[j]["src"] == "Natural Earth airports" and cand[j].get("major") is False else 1.0) for j in range(len(cand))]
    while True:
        best, bi = 0, None
        for j, m in enumerate(reach):
            if j in used:
                continue
            g = sum(places[k]["pop"] * (cur[k] - t) for k, t in m.items() if t < cur[k]) * weight[j]
            if g > best:
                best, bi = g, j
        cov = sum(p["pop"] for k, p in enumerate(places) if cur[k] <= TARGET) / total
        if bi is None or (cov >= .99) or best < 2e6:
            break
        used.add(bi); added = 0
        for k, t in reach[bi].items():
            if t < cur[k]:
                if cur[k] > TARGET >= t: added += places[k]["pop"]
                cur[k] = t
        cov = sum(p["pop"] for k, p in enumerate(places) if cur[k] <= TARGET) / total
        chosen.append({**cand[bi], "cidx": bi, "order": len(chosen) + 1, "pop_added": added, "person_min_saved": round(best), "coverage": round(cov, 4)})
    covered = {k for k in range(len(places)) if cur[k] <= TARGET}
    mean_min = sum(p["pop"] * min(cur[k], CAP) for k, p in enumerate(places)) / total
    # coverage curve at every level for the chosen network
    curve = {}
    for L in LEVELS:
        s = set()
        for c in chosen:
            s.update(k for k, t in reach[c["cidx"]].items() if t <= L)
        curve[L] = round(sum(places[k]["pop"] for k in s) / total, 4)
    uncovered = sorted((p for k, p in enumerate(places) if k not in covered), key=lambda p: -p["pop"])[:40]
    for c in chosen:                                                          # is it already in the model?
        near = min((x for x in cand if x["src"] == "timing model hub"), key=lambda x: RN.gc((x["lat"], x["lon"]), (c["lat"], c["lon"])))
        d = RN.gc((near["lat"], near["lon"]), (c["lat"], c["lon"]))
        c["model_hub"] = near.get("hub_id") if d < 60 else None
    out = {"_about": "2075 airports (hypersonic + spaceplane) sited from Natural Earth populated places and airports (public domain), access on the real road network with the timing model's rules. tools/airport_siting.py.",
           "target_min": TARGET, "population_listed": total, "mean_access_min": round(mean_min, 1), "coverage_curve": curve, "airports": chosen, "largest_uncovered": uncovered}
    with open(os.path.join(GAME, "data", "airports_2075.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=0)
    print(f"chosen {len(chosen)} airports; coverage {curve}; mean door-to-airport {mean_min:.1f} min", flush=True)
    by = {}
    for c in chosen:
        by[c["model_hub"] is not None] = by.get(c["model_hub"] is not None, 0) + 1
    print("already in the model:", by.get(True, 0), " new:", by.get(False, 0))

if __name__ == "__main__":
    main()
