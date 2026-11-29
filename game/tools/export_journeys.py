"""Export every journey the game can play, computed by the runnable timing model.

    python game/tools/export_journeys.py        (from the repository root)

Writes game/data/journeys.json. The game never invents an Earth time: every leg's
minutes, kilometres and energy come from ../timing-model (same data files, same
rules, same code). The player can choose any start and any destination:

* the 24 places of the model's 12 city pairs (data/pairs.csv), and
* the extra places in game/data/places.csv, spread over every continent, with a
  few rural and remote ones. Rural places need a high-speed road port within air
  range, so that file also adds a port near each of them (ports every 50-150 km,
  as in the system plan). These are game data, tagged [S].

Three kinds of trip:

* model      - one of the 12 pairs, with its listed long-haul options and its
               sourced 2026 itinerary;
* reversed   - the same pair played the other way (the listed flights reversed;
               the 2026 figure is the forward trip's);
* auto       - any other pair. The route table has no entry, so the exporter
               offers the model the eight quickest SP-1 pairs of Gates or airports
               (minutes to reach them plus the subsonic ferry over land plus the
               flight, J117) and the HX-5 between the five hypersonic hubs each end
               reaches fastest. The model's own rules then build, time and
               choose the chain; every HX-5 flight takes the model's sea route
               (J100). SP-1 launch corridors are not checked for these: flagged
               in the game.
               Where the model finds no chain, the pair is left out and the game
               says so.

2026 comparison: sourced for the 12 pairs. For every other pair it is an ESTIMATE
from the formula in estimate_2026() below, fitted to the 12 sourced itineraries.

Space trips go from the door to the nearest Gate with the model's access legs and
handling time, then straight up by SP-1/O spaceplane to one of the six stations in
low orbit (game/data/space_parameters.json).

To keep the file small, identical legs are stored once in "legs" and each chain
is a list of indices into it.
"""

import csv
import re
import math
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)
REPO = os.path.dirname(GAME)
sys.path.insert(0, os.path.join(REPO, "timing-model"))

import timing_model as tm  # noqa: E402
sys.path.insert(0, os.path.join(REPO, "timing-model", "tools"))
import hx5_land  # noqa: E402  (the model's own Mach-5 land grid, job J100)


# ------------------------------------------------------------------ where the HX-5 slows down over land
# The model charges the over-land km of an HX-5 sea route at hx5_subsonic_kmh. The game shows WHERE: the stretches of
# the flown path (fractions 0..1 of its length) over land where Mach 5 is not allowed, measured with the model's own
# grid (timing-model/tools/hx5_land.py; Natural Earth 1:10m land, poles allowed, first and last 150 km not counted).
# Needs the Natural Earth land file: set D2D_NE_LAND to ne_10m_land.geojson. Without it the stretches are left out
# and the game shows the flight at Mach 5 throughout (the times are the model's either way).
_HXGRID = None
def _hxgrid():
    global _HXGRID
    if _HXGRID is None:
        f = os.environ.get("D2D_NE_LAND")
        _HXGRID = hx5_land.build_grid(f) if f and os.path.exists(f) else False
        print("HX-5 land grid:", "built from " + f if _HXGRID else "not set (D2D_NE_LAND); subsonic stretches not exported", flush=True)
    return _HXGRID

_SUBCACHE = {}
def subsonic_runs(pts):
    """[[f0, f1], ...]: stretches of the path pts (lat, lon) over land where Mach 5 is not allowed; joined across gaps
    under 40 km, and stretches under 15 km dropped. Also returns their total km."""
    g = _hxgrid()
    if not g:
        return None, 0.0
    key = tuple(tuple(round(x, 3) for x in q) for q in pts)
    if key in _SUBCACHE:
        return _SUBCACHE[key]
    seg = [hx5_land.gc(a, b) for a, b in zip(pts, pts[1:])]
    total = sum(seg) or 1.0
    runs, run = [], 0.0
    for (a, b), s in zip(zip(pts, pts[1:]), seg):
        n = max(1, int(s / 10))
        for i in range(n):
            d0, d1 = run + i * s / n, run + (i + 1) * s / n
            mid = (d0 + d1) / 2
            if hx5_land.END_KM < mid < total - hx5_land.END_KM and hx5_land.no_mach5(g, *hx5_land.interp(a, b, (i + .5) / n)):
                if runs and d0 - runs[-1][1] < 40:
                    runs[-1][1] = d1
                else:
                    runs.append([d0, d1])
        run += s
    runs = [r for r in runs if r[1] - r[0] >= 15]
    out = ([[round(r[0] / total, 4), round(r[1] / total, 4)] for r in runs], sum(r[1] - r[0] for r in runs))
    _SUBCACHE[key] = out
    return out


# ------------------------------------------------------------------ places
SHORT = {
    "csorvas": "Csorvás, Hungary", "singapore": "Singapore", "london": "London", "sydney": "Sydney",
    "new_york": "New York", "perth": "Perth", "buenos_aires": "Buenos Aires", "tokyo": "Tokyo",
    "reykjavik": "Reykjavík", "auckland": "Auckland", "cape_town": "Cape Town", "honolulu": "Honolulu",
    "santiago": "Santiago", "beijing": "Beijing", "lima": "Lima", "jakarta": "Jakarta",
    "nairobi": "Nairobi", "vancouver": "Vancouver", "ushuaia": "Ushuaia", "anchorage": "Anchorage",
    "madrid": "Madrid", "wellington": "Wellington", "los_angeles": "Los Angeles", "mumbai": "Mumbai",
}
REGION = {
    "csorvas": "Europe", "london": "Europe", "reykjavik": "Europe", "madrid": "Europe",
    "singapore": "Asia", "tokyo": "Asia", "beijing": "Asia", "jakarta": "Asia", "mumbai": "Asia",
    "sydney": "Oceania", "perth": "Oceania", "auckland": "Oceania", "wellington": "Oceania", "honolulu": "Oceania",
    "new_york": "North America", "vancouver": "North America", "anchorage": "North America", "los_angeles": "North America",
    "buenos_aires": "South America", "santiago": "South America", "lima": "South America", "ushuaia": "South America",
    "cape_town": "Africa", "nairobi": "Africa",
}
MAJOR = {"csorvas", "london", "singapore", "sydney", "new_york", "buenos_aires", "tokyo", "nairobi", "cape_town",
         "honolulu", "los_angeles", "mumbai", "beijing", "lima", "anchorage", "reykjavik"}


def _yes(s):
    return str(s).strip().lower() in ("y", "yes", "true", "1")


def load_places(pairs, hubs):
    """The model's 24 places plus game/data/places.csv. Returns (places, meta, ids) and adds the extra ports to hubs."""
    places, meta, ids = {}, {}, {}

    def pid(name):
        key = (name.split("(")[0].split(",")[0].strip().lower()
               .replace("ő", "o").replace("ö", "o").replace("í", "i").replace("é", "e").replace("á", "a").replace("ú", "u").replace(" ", "_"))
        return {"oriszentpeter": "orseg", "waikiki": "honolulu", "santiago_de_chile": "santiago"}.get(key, key)

    for p in pairs:
        for pl in (p.origin, p.dest):
            k = pid(pl.name)
            ids[pl.name] = k
            if k not in places:
                places[k] = pl
                meta[k] = {"name": SHORT.get(k, pl.name), "region": REGION.get(k, ""), "major": k in MAJOR, "model": True}
    with open(os.path.join(GAME, "data", "places.csv"), encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f):
            lat, lon = float(r["lat"]), float(r["lon"])
            if r["kind"] == "hs_port":
                hubs[r["id"]] = tm.Hub(id=r["id"], name=r["name"], kind="hs_port", lat=lat, lon=lon,
                                       terminal_lat=lat, terminal_lon=lon, guideway=True, coastal=False,
                                       tag="[S]", note=r["note"])
            else:
                places[r["id"]] = tm.Place(r["name"], lat, lon, _yes(r["guideway"]), _yes(r["rural"]))
                meta[r["id"]] = {"name": r["name"].split(" (")[0], "region": r["region"], "major": _yes(r["major"]), "model": False}
    return places, meta, ids


# ------------------------------------------------------------------ geometry for the globe
def access_geometry(legs, start, end, ports):
    """from/to points for a run of access legs between a door and a hub terminal (in travel order)."""
    out, pos = [], start
    for i, l in enumerate(legs):
        if l.mode in ("DOOR", "STREETS"):
            out.append((pos, pos))
            continue
        nxt = end
        if i < len(legs) - 1:
            # an intermediate stop is the high-speed road port named in an air-hop label
            hop = l if l.mode == "A" else legs[i + 1] if legs[i + 1].mode == "A" else None
            if hop is not None:
                port = next((p for p in ports if p.name in hop.label), None)
                if port is not None:
                    nxt = [port.lat, port.lon]
        out.append((pos, nxt))
        pos = nxt
    return out


def leg_geometry(chain, origin, dest, hubs, ports):
    legs = chain.legs
    o, d = [origin.lat, origin.lon], [dest.lat, dest.lon]
    i_dep = next((i for i, l in enumerate(legs) if l.mode == "DEP"), None)
    i_arr = next((i for i, l in enumerate(legs) if l.mode == "ARR"), None)
    if i_dep is None:
        return access_geometry(legs, o, d, ports)
    a, b = hubs[chain.from_hub], hubs[chain.to_hub]
    ta, tb = [a.terminal_lat, a.terminal_lon], [b.terminal_lat, b.terminal_lon]
    return (access_geometry(legs[:i_dep], o, ta, ports) + [(ta, [a.lat, a.lon]), ([a.lat, a.lon], [b.lat, b.lon]), ([b.lat, b.lon], tb)]
            + access_geometry(legs[i_arr + 1:], tb, d, ports))


class Pool:
    """Identical legs are stored once; a chain is a list of indices."""
    def __init__(self):
        self.legs, self.index = [], {}

    def add(self, leg):
        key = json.dumps(leg, sort_keys=True, ensure_ascii=False)
        if key not in self.index:
            self.index[key] = len(self.legs)
            self.legs.append(leg)
        return self.index[key]


PARAMS = None                                                         # the model's parameters, set in main()

# ------------------------------------------------------------------ real airport names
# The model names some of its hubs after the city ("Singapore", "Tokyo", "New York") or with an older name. The game shows
# the airport's own name of today and its IATA code wherever a hub stands on a real airport: the largest airport with
# scheduled flights within 5 km of the hub (game/data/airports_2075.csv, from OurAirports, public domain). Hubs that are
# not on an airport of today (the Gates, the model's own coastal hubs) keep the model's name. Times are untouched.
AIRNAME = {}
FLIGHT_MODES = ("DEP", "ARR", "HX5", "QSA", "SP1", "SP1O")


def load_airport_names(hubs):
    path = os.path.join(GAME, "data", "airports_2075.csv")
    if not os.path.exists(path):
        return
    rank = {"large": 0, "medium": 1, "small": 2}
    with open(path, encoding="utf-8") as f:
        rows = [r for r in csv.DictReader(f) if r.get("status") == "kept" and r.get("size_today") in rank]
    grid = {}
    for r in rows:
        r["lat"], r["lon"] = float(r["lat"]), float(r["lon"])
        grid.setdefault((round(r["lat"]), round(r["lon"])), []).append(r)
    for h in hubs.values():
        if h.kind not in ("hx_hub", "airport"):
            continue
        near = []
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                for r in grid.get((round(h.lat) + dy, round(h.lon) + dx), ()):
                    d = tm.gc_km(h.lat, h.lon, r["lat"], r["lon"])
                    if d <= 5:
                        near.append((rank[r["size_today"]], d, r))
        if near:
            r = min(near, key=lambda x: x[:2])[2]
            AIRNAME[h.id] = (r["name"], r["iata"] or None)


def shown(h):
    """The name the game shows for a hub: the real airport and its code, or the model's own name."""
    n = AIRNAME.get(h.id)
    return (f"{n[0]} ({n[1]})" if n[1] else n[0]) if n else h.name


def rename(label, mode, hubs_ab):
    names = {h.name: shown(h) for h in hubs_ab if h is not None and shown(h) != h.name}
    if not names:
        return label
    if mode in FLIGHT_MODES:
        rx = re.compile("|".join(re.escape(n) for n in sorted(names, key=len, reverse=True)))
        return rx.sub(lambda m: names[m.group(0)], label)
    for n, r in names.items():                                        # a ground leg names the hub at one end only
        if label.endswith(" to " + n):
            label = label[:-len(n)] + r
        elif f", {n} to " in label:
            label = label.replace(f", {n} to ", f", {r} to ", 1)
    return label


def leg_json(l, frm, to, flight=None, label=None):
    r4 = lambda p: [round(x, 3) for x in p] if p else None
    d = {"mode": l.mode, "label": label or l.label, "min": round(l.minutes, 4), "km": round(l.km, 1),
         "pod_kwh": round(l.pod_kwh, 2), "seat_kwh": round(l.seat_kwh, 1), "from": r4(frm), "to": r4(to)}
    if l.mode == "A" and PARAMS is not None and hasattr(tm, "air_speed_kmh"):
        d["kmh"] = round(tm.air_speed_kmh(l.km, PARAMS))               # the model's air-hop speed band for this distance
    if flight:
        d["flight"] = flight
    return d


def chain_json(chain, origin, dest, hubs, ports, route, occ, pool):
    geo = leg_geometry(chain, origin, dest, hubs, ports)
    idx = []
    for l, (frm, to) in zip(chain.legs, geo):
        flight = None
        sea = getattr(l, "path", None) if l.mode == "HX5" else None     # J100: the model's HX-5 sea route (None = not used)
        if sea is not None and frm and to:
            runs, sub_km = subsonic_runs([tuple(frm)] + [tuple(q) for q in sea] + [tuple(to)])
            if sea:
                flight = {"routing": "sea", "waypoints": [list(q) for q in sea]}
            if runs:
                flight = flight or {"routing": "gc", "waypoints": []}
                flight["subsonic"] = runs; flight["subsonic_km"] = round(sub_km)
        elif sea is None and route is not None and l.mode in ("SP1", "HX5", "QSA") and route.routing in ("waypoints", "long_way"):
            flight = {"routing": route.routing, "waypoints": route.waypoints}
        if l.mode == "SP1" and route is not None and PARAMS.get("sp1_from_airports") and l.km > 0:
            # J117: from an airport the SP-1 flies subsonic over land to the sea before it lights its rockets, and the
            # same at the far end. The km are the model's (tm.sp1_land_km); the game shows them as the two end stretches.
            a, b = hubs[chain.from_hub], hubs[chain.to_hub]
            turn, strict = (180 if route.routing == "long_way" else 0), route.option.startswith("sp1_auto_")
            lo = tm.sp1_land_km(a, tm.bearing_deg(a.lat, a.lon, b.lat, b.lon) + turn, strict) or 0.0
            li = tm.sp1_land_km(b, tm.bearing_deg(b.lat, b.lon, a.lat, a.lon) + turn, strict) or 0.0
            runs = ([[0.0, round(lo / l.km, 4)]] if lo >= 15 else []) + ([[round(1 - li / l.km, 4), 1.0]] if li >= 15 else [])
            if runs:
                flight = flight or {"routing": "gc", "waypoints": []}
                flight["subsonic"] = runs; flight["subsonic_km"] = round(lo + li); flight["ferry_km"] = [round(lo), round(li)]
        ab = (hubs.get(chain.from_hub), hubs.get(chain.to_hub)) if chain.from_hub else ()
        idx.append(pool.add(leg_json(l, frm, to, flight, rename(l.label, l.mode, ab))))
    return {"option": chain.option, "vehicle": chain.vehicle, "min": round(chain.minutes, 4),
            "kwh": round(chain.energy_per_pax_kwh(occ), 1), "kwh_upper": round(chain.energy_upper_per_pax_kwh(occ), 1),
            "from_hub": chain.from_hub, "to_hub": chain.to_hub, "flags": chain.flags, "legs": idx}


def reverse_route(r):
    return tm.Route(r.pair_id, r.option, r.vehicle, r.to_hub, r.from_hub, r.routing,
                    list(reversed(r.waypoints)), r.route_factor, r.subsonic_km, r.extra_min,
                    None, r.tag, r.note)


class Router:
    def __init__(self, hubs, P, occ):
        self.hubs, self.P, self.occ = hubs, P, occ
        self.ports = [h for h in hubs.values() if h.kind == "hs_port"]
        self.cache = {}

    def best(self, key, place, kind, outbound, n=5):
        k = (key, kind, outbound)
        if k not in self.cache:
            scored = []
            for h in self.hubs.values():
                if h.kind != kind:
                    continue
                legs = tm.access_legs(place, h, self.P, self.ports, outbound=outbound)
                if legs is not None:
                    scored.append((sum(l.minutes for l in legs), h.id))
            scored.sort()
            self.cache[k] = [hid for _, hid in scored[:n]]
        return self.cache[k]

    def reach(self, key, place, outbound):
        """Minutes from the place to every Gate and airport it can reach (or back), cached."""
        k = (key, "reach", outbound)
        if k not in self.cache:
            out = {}
            for h in self.hubs.values():
                if h.kind in ("gate", "hx_hub"):
                    legs = tm.access_legs(place, h, self.P, self.ports, outbound=outbound)
                    if legs is not None:
                        out[h.id] = sum(l.minutes for l in legs)
            self.cache[k] = out
        return self.cache[k]

    def sp1_ends(self, key, place, other, outbound, n=40):
        """The n Gates or airports that cost this end least for an SP-1 towards the other place: minutes to reach the
        hub plus the subsonic ferry over land on that bearing (the model's table, strict rule). A first sieve only."""
        P, hubs = self.P, self.hubs
        scored = []
        for hid, mins in self.reach(key, place, outbound).items():
            h = hubs[hid]
            f = tm.sp1_land_km(h, tm.bearing_deg(h.lat, h.lon, other.lat, other.lon), True)
            if f is None or f > P.get("sp1_max_ferry_km", 1e9) + 400:      # the bearing to the partner hub differs a little
                continue
            scored.append((mins + f / P["hx5_subsonic_kmh"] * 60, hid, mins))
        scored.sort()
        return [(hid, mins) for _, hid, mins in scored[:n]]

    def sp1_pairs(self, ok, origin, dk, dest, n=8):
        """J117: the SP-1 flies from every international airport as well as the Gates. Every pair of the two ends'
        candidate hubs is timed with the model's own figures (minutes to the hub, the ferry over land on the true
        bearing between the two hubs, the block-time rule), and the n quickest pairs go to the model as options."""
        P, hubs, R = self.P, self.hubs, self.P["earth_radius_km"]
        sub, cap, min_km = P["hx5_subsonic_kmh"], P.get("sp1_max_ferry_km", 1e9), P.get("sp1_auto_min_km", 5000)
        scored = []
        for g1, m1 in self.sp1_ends(ok, origin, dest, True):
            a = hubs[g1]
            for g2, m2 in self.sp1_ends(dk, dest, origin, False):
                b = hubs[g2]
                if g1 == g2:
                    continue
                d = tm.gc_km(a.lat, a.lon, b.lat, b.lon, R)
                if d < min_km:
                    continue
                lo = tm.sp1_land_km(a, tm.bearing_deg(a.lat, a.lon, b.lat, b.lon), True)
                li = tm.sp1_land_km(b, tm.bearing_deg(b.lat, b.lon, a.lat, a.lon), True)
                if lo is None or li is None or max(lo, li) > cap:
                    continue
                scored.append((m1 + m2 + P["sp1_fixed_min"] + (d - lo - li) / P["sp1_km_per_min"] + (lo + li) / sub * 60, g1, g2))
        scored.sort()
        return [(g1, g2) for _, g1, g2 in scored[:n]]

    def auto_routes(self, ok, origin, dk, dest):
        """Candidate long-haul flights for a pair the route table does not list."""
        R, hubs, routes = self.P["earth_radius_km"], self.hubs, []
        if self.P.get("sp1_from_airports"):
            sp1 = self.sp1_pairs(ok, origin, dk, dest)
        else:
            sp1 = [(g1, g2) for g1 in self.best(ok, origin, "gate", True) for g2 in self.best(dk, dest, "gate", False)
                   if g1 != g2 and tm.gc_km(hubs[g1].lat, hubs[g1].lon, hubs[g2].lat, hubs[g2].lon, R) >= 5000]
        for g1, g2 in sp1:
            routes.append(tm.Route("auto", f"sp1_auto_{g1}_{g2}", "SP1", g1, g2, "gc", [], None, 0.0, 0.0, None, "[S]",
                                   "Auto-routed by the game export (J117: any airport or Gate): launch corridor not checked"))
        for h1 in self.best(ok, origin, "hx_hub", True):
            for h2 in self.best(dk, dest, "hx_hub", False):
                a, b = hubs[h1], hubs[h2]
                if h1 != h2 and tm.gc_km(a.lat, a.lon, b.lat, b.lon, R) >= 3000:
                    routes.append(tm.Route("auto", f"hx5_auto_{h1}_{h2}", "HX5", h1, h2, "factor", [], None, 0.0, 0.0, None, "[S]",
                                           "Auto-routed by the game export; the flight path and its subsonic part come from the model's HX-5 sea-route table"))
        return routes

    def trip(self, origin, dest, routes, pair_id, pool):
        P, occ = self.P, self.occ
        chains = tm.build_chains(origin, dest, self.hubs, routes, P, pair_id)
        if not chains:
            return None
        straight = tm.gc_km(origin.lat, origin.lon, dest.lat, dest.lon, P["earth_radius_km"])
        fastest = tm.choose(chains, straight, P, occ, urgent=True)
        default = tm.choose(chains, straight, P, occ, urgent=False)
        rmap = {r.option: r for r in routes}
        cj = lambda c: chain_json(c, origin, dest, self.hubs, self.ports, rmap.get(c.option), occ, pool)
        t = {"km": round(straight), "f": cj(fastest)}
        if default is not fastest:
            t["d"] = cj(default)
        return t


# ------------------------------------------------------------------ 2026 estimate
EST_2026 = {
    "_about": "Game estimate of a 2026 door-to-door trip for pairs with no sourced itinerary. Fitted to the 12 sourced itineraries in timing-model/data/pairs.csv (their medians: 45 min to the airport, 120 min before the flight, 60 min after landing, 30 min to the door, about 3 h per connection, and about 880 km/h block speed on routes about 8% longer than the straight line). Tag [A]: an estimate, not a timetable.",
    "access_city_min": 45, "access_rural_min": 150, "preflight_min": 120, "arrival_min": 60,
    "transfer_city_min": 30, "transfer_rural_min": 150,
    "block_kmh": 880, "per_flight_min": 30, "route_factor": 1.08, "nonstop_max_km": 10000, "two_stop_min_km": 17500,
    "connection_min": 180, "drive_max_km": 300, "drive_kmh": 80, "drive_route_factor": 1.3,
}


def estimate_2026(origin, dest, km):
    E = EST_2026
    if km <= E["drive_max_km"]:
        drive = km * E["drive_route_factor"] / E["drive_kmh"] * 60
        return {"min": round(drive), "parts": {"access": 0, "preflight": 0, "flights": round(drive), "connections": 0, "arrival": 0, "transfer": 0},
                "vehicles": 1, "security": 0, "route": "by car", "estimate": True}
    flights = 1 if km <= E["nonstop_max_km"] else 2 if km <= E["two_stop_min_km"] else 3
    fly = km * (1 if flights == 1 else E["route_factor"]) / E["block_kmh"] * 60 + flights * E["per_flight_min"]
    parts = {"access": E["access_rural_min"] if origin.rural else E["access_city_min"], "preflight": E["preflight_min"],
             "flights": round(fly), "connections": (flights - 1) * E["connection_min"], "arrival": E["arrival_min"],
             "transfer": E["transfer_rural_min"] if dest.rural else E["transfer_city_min"]}
    return {"min": sum(parts.values()), "parts": parts, "vehicles": flights + 2, "security": 1 if flights == 1 else 2,
            "route": f"car or taxi, {flights} flight{'s' if flights > 1 else ''}, taxi", "estimate": True}


# ------------------------------------------------------------------ space
def load_space():
    with open(os.path.join(GAME, "data", "space_parameters.json"), encoding="utf-8") as f:
        raw = json.load(f)
    return {k: v for k, v in raw.items() if not k.startswith("_")}


def space_trip(origin, router, S, pool):
    """Door -> the airport -> ONE SP-1/O flight to the ring of stations -> dock.
    Every airport serves spaceplanes as well as hypersonic aircraft, and nobody changes aircraft on the way to a
    station (user, 25 Nov 2026). The six stations fly one ring over the equator, 500 km up. From an airport on the
    equator the spaceplane climbs straight up; from any other it first cruises to the equator inside the atmosphere
    at about Mach 8 (sp1o_cruise_kmh), then climbs. The airport is the one that gives the shortest total time."""
    P, occ, hubs, ports = router.P, router.occ, router.hubs, router.ports
    R = P["earth_radius_km"]
    v = lambda k: S[k]["value"]
    best = None
    for h in hubs.values():
        if h.kind not in ("gate", "hx_hub", "airport"):
            continue
        legs = tm.access_legs(origin, h, P, ports, outbound=True)
        if legs is None:
            continue
        arc = abs(h.lat) * math.pi / 180 * R
        total = sum(l.minutes for l in legs) + arc / v("sp1o_cruise_kmh") * 60
        if best is None or total < best[0]:
            best = (total, h, legs, arc)
    if best is None:
        return None
    _, h, acc_legs, arc = best
    model_legs = [tm.leg_door(P)] + acc_legs
    r3 = lambda p: [round(x, 3) for x in p]
    term, hp = [h.terminal_lat, h.terminal_lon], [h.lat, h.lon]
    geo = access_geometry(model_legs, [origin.lat, origin.lon], term, ports)
    legs = [leg_json(l, a, b, None, rename(l.label, l.mode, (h,))) for l, (a, b) in zip(model_legs, geo)]
    hname = shown(h)
    extra = lambda mode, label, minutes, kwh, km, frm, to: {"mode": mode, "label": label, "min": round(minutes, 4), "km": round(km, 1), "pod_kwh": round(kwh, 2), "seat_kwh": 0, "from": frm, "to": to}
    legs.append(extra("DEP", f"Spaceport departure at {hname}: spur to the stand, board from the pod, taxi, runway take-off",
                      P["spaceport_departure_min"], P["spaceport_spur_km"] * P["trunk_kwh_per_km"] if h.is_gate else 0, 0, r3(term), r3(hp)))
    straight = arc < 700
    label = (f"SP-1/O spaceplane from {hname} straight up to the station (equatorial ring, 500 km)" if straight
             else f"SP-1/O spaceplane from {hname} to the station in one flight: {arc:,.0f} km of hypersonic cruise to the equator at about Mach 8, then the climb to the ring at 500 km")
    legs.append(extra("SP1O", label, v("sp1o_to_station_min") + arc / v("sp1o_cruise_kmh") * 60, 0, arc, r3(hp), None))
    legs.append(extra("DOCK", "Dock at the hub on the station's axis (the hub does not spin); lift down the end wall to Harbour Town", v("station_dock_min"), 0, 0, None, None))
    return {"gate": h.id, "gate_name": hname, "gate_lat": h.lat, "gate_lon": h.lon, "arc_km": round(arc), "straight_up": straight,
            "min": round(sum(l["min"] for l in legs), 4), "kwh": round(sum(l["pod_kwh"] for l in legs) / occ, 2),
            "legs": [pool.add(l) for l in legs]}


# ------------------------------------------------------------------ main
def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    global PARAMS
    P = PARAMS = tm.load_params()
    occ = P["pod_occupants"]
    hubs = tm.load_hubs()
    pairs = tm.load_pairs()
    routes = tm.load_routes()
    places, meta, ids = load_places(pairs, hubs)
    load_airport_names(hubs)
    S = load_space()
    router, pool = Router(hubs, P, occ), Pool()

    by_ids = {(ids[p.origin.name], ids[p.dest.name]): p for p in pairs}
    trips, none = {}, []
    for ok, o in places.items():
        for dk, d in places.items():
            if ok == dk:
                continue
            if (ok, dk) in by_ids:
                p, kind = by_ids[(ok, dk)], "model"
                rs = [r for r in routes if r.pair_id == p.id]
                rs += tm.auto_hx5_routes(p.id, o, d, hubs, rs, P) + tm.auto_sp1_routes(p.id, o, d, hubs, rs, P)
            elif (dk, ok) in by_ids:
                p, kind = by_ids[(dk, ok)], "reversed"
                rs = [reverse_route(r) for r in routes if r.pair_id == p.id]
                rs += tm.auto_hx5_routes(p.id, o, d, hubs, rs, P) + tm.auto_sp1_routes(p.id, o, d, hubs, rs, P)
            else:
                p, kind = None, "auto"
                rs = router.auto_routes(ok, o, dk, d)
            t = router.trip(o, d, rs, p.id if p else "auto", pool)
            if t is None:
                none.append(f"{ok}>{dk}")
                continue
            t["k"] = kind[0]
            if p is not None:
                t["pair"] = p.id
                t["y"] = {"min": p.total_2026_min, "route": p.route_2026, "parts": p.parts_2026, "vehicles": p.vehicles_2026,
                          "security": p.security_2026, "opposite": kind != "model"}
            else:
                t["y"] = estimate_2026(o, d, t["km"])
            trips[f"{ok}>{dk}"] = t

    space = {}
    for ok, o in places.items():
        s = space_trip(o, router, S, pool)
        if s:
            space[ok] = s

    out_places = [{"id": k, "name": meta[k]["name"], "full": pl.name, "lat": pl.lat, "lon": pl.lon, "rural": pl.rural,
                   "region": meta[k]["region"], "major": meta[k]["major"], "model": meta[k]["model"]} for k, pl in places.items()]
    out_hubs = [{"id": h.id, "name": h.name, "shown": shown(h), "kind": h.kind, "lat": h.lat, "lon": h.lon,
                 "equatorial": h.equatorial, "sea_platform": h.sea_platform} for h in hubs.values()]
    doc = {
        "_about": "Generated by game/tools/export_journeys.py from ../timing-model. Do not edit by hand.",
        "occupants": occ, "estimate_2026": EST_2026,
        "hx5": {"cruise_kmh": P["hx5_cruise_kmh"], "subsonic_kmh": P["hx5_subsonic_kmh"]},
        "speeds": {"hs_kmh": P["hs_speed_kmh"], "trunk_kmh": P["trunk_speed_kmh"], "air_kmh": P["air_cruise_kmh"],
                   "air_fast_kmh": P.get("air_fast_cruise_kmh"), "air_fast_min_km": P.get("air_fast_min_km"),
                   "air_fast_max_km": P.get("air_fast_max_km"), "air_max_km": P["air_max_km"], "street_kmh": P["local_road_speed_kmh"]},
        "places": out_places, "hubs": out_hubs, "stations": S["stations"]["value"],
        "legs": pool.legs, "trips": trips, "space": space, "no_chain": none,
    }
    path = os.path.join(GAME, "data", "journeys.json")
    with open(path, "w", encoding="utf-8") as f:
        json.dump(doc, f, ensure_ascii=False, separators=(",", ":"))
    leg = lambda t: sum(pool.legs[i]["min"] for i in t["legs"])
    first = ids[pairs[0].origin.name]                                  # the model's pair 1 start
    t1, t2 = trips[f"{first}>singapore"], trips["london>sydney"]
    print(f"{len(places)} places · {len(trips)} Earth trips ({len(none)} pairs with no chain) · {len(space)} station trips · "
          f"{len(pool.legs)} distinct legs -> {os.path.relpath(path, REPO)} ({os.path.getsize(path) / 1e6:.2f} MB)")
    print(f"{SHORT.get(first, first)} → Singapore fastest", tm.hm(leg(t1["f"])), t1["f"]["vehicle"], "| default", tm.hm(leg(t1["d"])), t1["d"]["vehicle"])
    print("London → Sydney fastest", tm.hm(leg(t2["f"])), t2["f"]["vehicle"])
    unreachable = sorted({k.split(">")[0] for k in none} & {k.split(">")[1] for k in none})
    bad = [k for k in places if sum(1 for n in none if n.startswith(k + ">")) > len(places) // 2]
    print("places with no chain to most others:", bad or "none")
    for k in (first, "zermatt", "loiyangalani", "silverton"):
        print(f"  {k} -> a station via {space[k]['gate_name']}: {tm.hm(space[k]['min'])}" if k in space else f"  {k}: no Gate in reach")


if __name__ == "__main__":
    main()
