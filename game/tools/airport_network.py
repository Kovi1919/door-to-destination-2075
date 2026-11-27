"""The 2075 airport network: every airport of today kept, new ones built only where they are needed
(concept 2075, simulated).

User direction (27 Nov 2026): "we can keep all the recent airports and just build more if we need". Every 2075 airport
serves hypersonic airliners and SP-1 / SP-1/O spaceplanes (project bible), so:

  kept      every airport with scheduled passenger flights today (OurAirports, public domain, ourairports.com: large,
            medium and small airports; heliports, seaplane bases and closed fields left out), today's spaceports
            (Natural Earth 1:10m airports, type "spaceport"), and the timing model's own Gates and hubs
            (timing-model/data/hubs.csv; the rows added from the earlier siting study are matched, not added again)
  demand    Natural Earth 1:10m populated places (7,342 towns and cities with their populations; public domain)
  access    door to the nearest airport on the real network (tools/road_network.py: today's roads, real tunnels and
            bridges, a cross-country guideway only where the road map has a gap), timed by the timing model's own
            rules (city streets, then the grid trunk or the 550 km/h high-speed road), or a pod air hop if quicker
            (130 km range). Same rules as tools/airport_siting.py.
  new       a town that is still more than an hour from every airport is a candidate site; the greedy rule adds the
            site that cuts the population-weighted door-to-airport time most, until 99% of the people are within an
            hour or a new airport would save fewer than 2 million person-minutes. A new site is placed at the town
            itself (in practice it would be just outside it).

  python game/tools/airport_network.py <Natural Earth folder> <OurAirports airports.csv>

Writes game/data/airports_2075.json, game/data/airports_2075.csv and game/data/AIRPORT_NETWORK.md.
"""
import csv
import json
import math
import os
import re
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)
REPO = os.path.dirname(GAME)
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(REPO, "timing-model"))
if len(sys.argv) < 3:
    sys.exit("usage: airport_network.py <Natural Earth folder> <OurAirports airports.csv>")
NEF, OAF = sys.argv[1], sys.argv[2]
import road_network as RN  # noqa: E402
RN.NE = NEF
import timing_model as tm  # noqa: E402

P = tm.load_params()
TARGET, LEVELS, CAP = 60.0, [30, 45, 60, 90], 120.0
MIN_NEW = 100000                              # build a new airport where it brings at least this many people within an hour
MAX_KM = 560                                   # no access route this long fits in 90 min
KEEP_TYPES = {"large_airport": "large", "medium_airport": "medium", "small_airport": "small"}


def ground_min(km):
    """Door-side street time plus the fastest ground leg the model allows for this length (as airport_siting.py)."""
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


def slug(s):
    return re.sub(r"[^a-z0-9]+", "_", s.lower()).strip("_")[:40]


def load_sites():
    sites = []
    with open(OAF, encoding="utf-8") as f:
        for r in csv.DictReader(f):
            war = (r["iso_country"] == "UA" or r["iata_code"] == "ROV") and r["type"] in ("large_airport", "medium_airport")                 and r["iata_code"] and "[CLOSED]" not in r["name"]          # closed to passengers only by the war since 2022
            if r["type"] not in KEEP_TYPES or (r["scheduled_service"] != "yes" and not war):
                continue
            iata = r["iata_code"] or None
            sites.append({"id": f"ap_{iata.lower()}" if iata else f"oa_{r['ident'].lower()}", "name": r["name"], "iata": iata,
                          "lat": float(r["latitude_deg"]), "lon": float(r["longitude_deg"]), "kind": "existing",
                          "size": KEEP_TYPES[r["type"]], "country": r["iso_country"], "src": "OurAirports", "war_closed": war and r["scheduled_service"] != "yes"})
    with open(os.path.join(NEF, "ne_10m_airports.geojson"), encoding="utf-8") as f:
        for ft in json.load(f)["features"]:
            q = ft["properties"]
            if q.get("type") == "spaceport":
                x, y = ft["geometry"]["coordinates"]
                if min(RN.gc((y, x), (s["lat"], s["lon"])) for s in sites) > 5:
                    sites.append({"id": f"sp_{slug(q.get('name_en') or q['name'])}", "name": q.get("name_en") or q["name"], "iata": None,
                                  "lat": y, "lon": x, "kind": "existing", "size": "spaceport", "src": "Natural Earth airports"})
    hubs = list(csv.DictReader(open(os.path.join(REPO, "timing-model", "data", "hubs.csv"), encoding="utf-8")))
    for h in hubs:                                   # the model's own Gates and hubs that are not an airport of today
        if h["kind"] in ("gate", "hx_hub", "airport") and "siting study" not in (h.get("note") or "") + (h.get("notes") or ""):
            la, lo = float(h["lat"]), float(h["lon"])
            if min(RN.gc((la, lo), (s["lat"], s["lon"])) for s in sites) > 15:
                sites.append({"id": h["id"], "name": h["name"], "iata": None, "lat": la, "lon": lo, "kind": "model",
                              "size": "gate" if h["kind"] == "gate" else "hub", "src": "timing model hub"})
    for s in sites:                                  # is it a hub in the timing model already?
        near = min(hubs, key=lambda h: RN.gc((float(h["lat"]), float(h["lon"])), (s["lat"], s["lon"])))
        s["model_hub"] = near["id"] if RN.gc((float(near["lat"]), float(near["lon"])), (s["lat"], s["lon"])) < 15 else None
    return sites, hubs


def main():
    t0 = time.time()
    sites, hubs = load_sites()
    print("sites kept:", len(sites), {k: sum(1 for s in sites if s["size"] == k) for k in ("large", "medium", "small", "spaceport", "gate", "hub")}, flush=True)
    G = RN.build()
    pp = json.load(open(os.path.join(NEF, "ne_10m_populated_places_simple.geojson"), encoding="utf-8"))["features"]
    places = [{"name": f["properties"]["name"], "country": f["properties"].get("adm0name"), "lat": f["properties"]["latitude"],
               "lon": f["properties"]["longitude"], "pop": max(0, f["properties"].get("pop_max") or 0),
               "pop_min": max(0, f["properties"].get("pop_min") or 0)} for f in pp]
    # Natural Earth sometimes gives two towns of the same name the same metro population (the Siberian village Noginsk
    # carries the Moscow-region town's 229,731, with the same pop_min and pop_other fields). The real town is the twin
    # with more towns round it (within about 150 km); the other keeps its own town figure (pop_min) if that differs, else none.
    seen = {}
    for p in places:
        seen.setdefault((p["name"], p["pop"]), []).append(p)
    def neighbours_of(q):
        return sum(1 for r in places if abs(r["lat"] - q["lat"]) < 1.35 and abs(r["lon"] - q["lon"]) < 1.35 / max(.2, math.cos(math.radians(q["lat"]))))
    twins_fixed = []
    for twins in seen.values():
        if len(twins) > 1 and twins[0]["pop"] > 0:
            keep, *rest = sorted(twins, key=neighbours_of, reverse=True)
            for q in rest:
                q["pop"] = q["pop_min"] if q["pop_min"] < q["pop"] and q["pop_min"] != keep["pop_min"] else 0
                twins_fixed.append(f"{q['name']} ({q['country']}, {q['lat']:.1f}, {q['lon']:.1f}) -> {q['pop']:,}")
    print("same-name twins with one population figure:", "; ".join(twins_fixed), flush=True)
    places = [p for p in places if p["pop"] > 0]
    total = sum(p["pop"] for p in places)
    pattach = []
    for p in places:                                 # each place joins the network at its nearest road nodes or its land cell
        att = RN.attach(G, (p["lat"], p["lon"]), 40)
        if not att:
            r, c = RN.lcell(p["lat"], p["lon"])
            if G.land[r * RN.LW + c]:
                att = [(-(r * RN.LW + c) - 1, RN.gc((p["lat"], p["lon"]), RN.lcentre(r, c)) * RN.CROSS)]
        pattach.append(att)
    tnodes = {i for att in pattach for i, _ in att}

    def sattach(s):
        return RN.attach(G, (s["lat"], s["lon"]), 40) or []

    def times_from(srcs, cand_sites):
        """Door-to-airport minutes for every place from the nearest of the given sites."""
        src = [x for s in srcs for x in s]
        out = [1e9] * len(places)
        if src:
            dist, _, _ = RN.dijkstra(G, src, tnodes, MAX_KM * RN.CROSS)
            for k, att in enumerate(pattach):
                km = min((dist[i] + d for i, d in att if i in dist), default=None)
                if km is not None:
                    out[k] = min(out[k], ground_min(km))
        grid = {}
        for s in cand_sites:
            grid.setdefault((int(math.floor(s["lat"])), int(math.floor(s["lon"]))), []).append(s)
        for k, p in enumerate(places):                # the pod air hop, where it is quicker
            la, lo = int(math.floor(p["lat"])), int(math.floor(p["lon"]))
            for dr in (-2, -1, 0, 1, 2):
                for dc in (-3, -2, -1, 0, 1, 2, 3):
                    for s in grid.get((la + dr, lo + dc), ()):
                        t = air_min(RN.gc((p["lat"], p["lon"]), (s["lat"], s["lon"])))
                        if t < out[k]:
                            out[k] = t
        return out

    cur = times_from([sattach(s) for s in sites], sites)
    def stats(c):
        curve = {L: round(sum(p["pop"] for k, p in enumerate(places) if c[k] <= L) / total, 4) for L in LEVELS}
        mean = sum(p["pop"] * min(c[k], CAP) for k, p in enumerate(places)) / total
        return curve, round(mean, 1)
    before, mean_before = stats(cur)
    print("today's airports kept:", before, "mean", mean_before, f"({time.time() - t0:.0f} s)", flush=True)

    # new sites: every town still more than an hour from an airport is a candidate
    cands = [k for k, p in enumerate(places) if cur[k] > TARGET]
    print("candidate new sites:", len(cands), flush=True)
    reach = {}
    for n, k in enumerate(cands):
        p = places[k]; s = {"lat": p["lat"], "lon": p["lon"]}
        r = times_from([sattach(s)], [s])
        reach[k] = {j: t for j, t in enumerate(r) if t <= 90}
        if n % 100 == 0:
            print(f"  {n}/{len(cands)} {p['name']}: {len(reach[k])} places within 90 min ({time.time() - t0:.0f} s)", flush=True)
    new = []
    while True:
        best, bk, bestpm = 0, None, 0
        for k, m in reach.items():
            g = sum(places[j]["pop"] for j, t in m.items() if cur[j] > TARGET >= t)
            pm = sum(places[j]["pop"] * (min(cur[j], CAP) - t) for j, t in m.items() if t < min(cur[j], CAP))
            if (g, pm) > (best, bestpm):
                best, bk, bestpm = g, k, pm
        if bk is None or best < MIN_NEW:
            break
        added = 0
        for j, t in reach.pop(bk).items():
            if t < cur[j]:
                if cur[j] > TARGET >= t:
                    added += places[j]["pop"]
                cur[j] = t
        p = places[bk]
        cov = sum(q["pop"] for k, q in enumerate(places) if cur[k] <= TARGET) / total
        new.append({"id": f"new_{slug(p['name'])}_{slug(p['country'] or '')[:3]}", "name": f"New airport near {p['name']}", "town": p["name"],
                    "country": p["country"], "iata": None, "lat": p["lat"], "lon": p["lon"], "kind": "new", "size": "new",
                    "src": "new site (town more than an hour from every airport)", "model_hub": None, "order": len(new) + 1,
                    "pop_added": added, "person_min_saved": round(bestpm), "coverage": round(cov, 4)})
    after, mean_after = stats(cur)
    print("with", len(new), "new airports:", after, "mean", mean_after, flush=True)
    uncovered = sorted(({"name": p["name"], "country": p["country"], "pop": p["pop"], "min": round(min(cur[k], 999))} for k, p in enumerate(places) if cur[k] > TARGET), key=lambda x: -x["pop"])

    allsites = sites + new
    out = {"_about": "2075 airport network (hypersonic + spaceplane): every airport with scheduled flights today (OurAirports, public domain), "
                     "today's spaceports and the timing model's Gates kept, plus new airports where a town is more than an hour away. "
                     "Access on the real road network (Natural Earth, public domain) with the timing model's rules. tools/airport_network.py. Concept 2075, simulated.",
           "target_min": TARGET, "population_listed": total, "places_listed": len(places),
           "kept": len(sites), "new": len(new),
           "kept_war_closed": sum(1 for s in sites if s.get("war_closed")),
           "kept_by_size": {k: sum(1 for s in sites if s["size"] == k) for k in ("large", "medium", "small", "spaceport", "gate", "hub")},
           "coverage_today": before, "mean_access_today_min": mean_before,
           "coverage_curve": after, "mean_access_min": mean_after,
           "airports": [{"id": s["id"], "name": s["name"], "iata": s["iata"], "lat": round(s["lat"], 4), "lon": round(s["lon"], 4),
                         "size": s["size"], "model_hub": s.get("model_hub"), **({"order": s["order"], "pop_added": s["pop_added"], "coverage": s["coverage"], "town": s["town"], "country": s["country"]} if s["kind"] == "new" else {})}
                        for s in allsites],
           "largest_uncovered": uncovered[:40]}
    with open(os.path.join(GAME, "data", "airports_2075.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    with open(os.path.join(GAME, "data", "airports_2075.csv"), "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(["id", "name", "iata", "lat", "lon", "status", "size_today", "model_hub", "build_order", "pop_newly_within_60min", "coverage_after"])
        for s in allsites:
            w.writerow([s["id"], s["name"], s["iata"] or "", round(s["lat"], 4), round(s["lon"], 4), "new" if s["kind"] == "new" else "kept",
                        "" if s["kind"] == "new" else s["size"], s.get("model_hub") or "", s.get("order", ""), s.get("pop_added", ""), s.get("coverage", "")])
    write_md(out, new, uncovered, hubs)
    print(f"done in {time.time() - t0:.0f} s", flush=True)


def write_md(o, new, uncovered, hubs):
    pct = lambda x: f"{x * 100:.2f}%" if x > .995 else f"{x * 100:.1f}%"
    kb = o["kept_by_size"]
    succ = {"ap_txl": "Berlin Tegel → Berlin Brandenburg (BER)", "ap_ist": "Istanbul Atatürk → Istanbul Airport (IST)", "ap_isb": "old Islamabad → Islamabad International (ISB)",
            "ap_doh": "old Doha → Hamad (DOH)", "ap_uio": "old Quito → new Mariscal Sucre (UIO)", "ap_uln": "Buyant-Ukhaa → New Chinggis Khaan (UBN)"}
    old = {"ap_txl": "Tegel", "ap_ist": "Atatürk", "ap_isb": "Benazir", "ap_doh": "Doha International", "ap_uio": "Mariscal", "ap_uln": "Buyant"}
    closed = [h for h in hubs if h["id"] in succ and old[h["id"]] in h["name"]]          # still on the closed airport
    L = ["# The 2075 airport network (concept 2075, simulated)", "",
         "Every 2075 airport serves hypersonic airliners and SP-1 / SP-1/O spaceplanes (project bible). **Rule (user, 27 Nov 2026): keep every airport we have today and build new ones only where they are needed.** `game/tools/airport_network.py`:", "",
         "- **Kept:** every airport with scheduled passenger flights today (OurAirports, public domain: large, medium and small airports; heliports, seaplane bases and closed fields left out), today's spaceports, and the timing model's Gates.",
         "- **Demand:** Natural Earth 1:10m populated places: 7,342 towns and cities with their populations (public domain).",
         "- **Access:** door to the nearest airport on the real road network (`game/tools/road_network.py`), timed with the timing model's own rules (city streets, grid trunk, 550 km/h high-speed road) or a pod air hop (up to 130 km) if quicker.",
         "- **Also kept:** Ukraine's airports and Rostov-on-Don, closed to passengers only by the war since 2022.",
         "- **New airports:** a town still more than an hour from every airport is a candidate site; each step builds the one that brings the most people within an hour, as long as it brings at least 100,000.", "",
         "## Result", "",
         f"**{o['kept']:,} airports kept** ({kb['large']:,} large, {kb['medium']:,} medium, {kb['small']:,} small, {kb['spaceport']} spaceports, {kb['gate'] + kb['hub']} of the timing model's own Gates and hubs; {o['kept_war_closed']} of them closed only by the war today) **+ {o['new']} new = {o['kept'] + o['new']:,}.**", "",
         "| Within | Today's airports | With the new ones |", "|---|---|---|"]
    for Lm in (30, 45, 60, 90):
        L.append(f"| {Lm} min | {pct(o['coverage_today'][Lm])} | {pct(o['coverage_curve'][Lm])} |")
    L += [f"| Average door to airport | {o['mean_access_today_min']} min | {o['mean_access_min']} min |", "",
          "## New airports, in build order", "", "| # | Near | Country | People newly within an hour | Within an hour after |", "|---|---|---|---|---|"]
    for s in new:
        L.append(f"| {s['order']} | {s['town']} | {s['country']} | {s['pop_added']:,} | {pct(s['coverage'])} |")
    L += ["", "Still more than an hour from an airport (largest towns): " + "; ".join(f"{u['name']} ({u['country']}, " + (f"{u['min']} min)" if u['min'] < 999 else "no road link and no airport within an air hop)") for u in uncovered[:15]) + ".",
          "", "Populations are Natural Earth's figures for each town and its surroundings (pop_max), so a remote town can count a wide area (Am Timan: 416,754 round it, about 30,000 in the town). Where Natural Earth gives two towns of the same name the same figure, the one with more towns round it keeps it.", ""]
    if closed:
        L += ["**For the timing model:** these hub rows sit on airports that have closed since Natural Earth's list was made; their successors are kept here: "
              + "; ".join(f"`{h['id']}` ({succ[h['id']]})" for h in closed) + ".", ""]
    L += ["Sources: OurAirports (ourairports.com, public domain), Natural Earth (naturalearthdata.com, public domain). Files: `game/data/airports_2075.csv` (every airport, kept or new), `game/data/airports_2075.json` (the game's Network app)."]
    with open(os.path.join(GAME, "data", "AIRPORT_NETWORK.md"), "w", encoding="utf-8") as f:
        f.write("\n".join(L) + "\n")


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    main()
