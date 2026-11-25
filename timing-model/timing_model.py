"""Door to Destination 2075: door-to-door timing model.

Standard library only. Every number comes from data/parameters.json, every
place from data/pairs.csv and data/hubs.csv, and every long-haul flight
option from data/routes.csv. Nothing is fitted to the published answers.

How a 2075 journey is built (global system plan, sections 4.1-4.3):

    door -> access legs -> departure handling -> flight -> arrival handling
         -> access legs -> door

Access legs are chosen by rule: city streets, grid trunk, high-speed road
(the pod's own maglev on the track) or a pod air hop, whichever is fastest, but air mode
only when it saves at least 5 minutes or there is no road. Among whole
chains the Hive takes the lowest-energy one unless a faster one saves at
least 15% of the door-to-door time.
"""

import csv
import json
import math
import os
from dataclasses import dataclass, field

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "data")


# ---------------------------------------------------------------- loading

def load_param_table(path=None):
    """Full parameter records: value, unit, tag, source, note."""
    path = path or os.path.join(DATA, "parameters.json")
    with open(path, encoding="utf-8") as f:
        raw = json.load(f)
    return {k: v for k, v in raw.items() if not k.startswith("_")}


def load_params(path=None):
    """Parameter values only, as a plain dict."""
    return {k: v["value"] for k, v in load_param_table(path).items()}


def _yes(s):
    return str(s).strip().lower() in ("y", "yes", "true", "1")


def _num(s, default=None):
    s = str(s).strip() if s is not None else ""
    return float(s) if s else default


@dataclass
class Place:
    name: str
    lat: float
    lon: float
    guideway: bool = True   # served by the high-speed road network
    rural: bool = False     # village with no guideway within 30 km


@dataclass
class Hub:
    id: str
    name: str
    kind: str               # gate | hx_hub | hs_port | airport
    lat: float
    lon: float
    terminal_lat: float
    terminal_lon: float
    sea_platform: bool = False
    air_hop_access: bool = False
    guideway: bool = True
    equatorial: bool = False
    coastal: bool = True
    exists_2026: bool = False
    open_arc: str = ""
    tag: str = "[S]"
    note: str = ""

    @property
    def is_gate(self):
        return self.kind == "gate"


def load_hubs(path=None):
    path = path or os.path.join(DATA, "hubs.csv")
    hubs = {}
    with open(path, encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f):
            lat, lon = float(r["lat"]), float(r["lon"])
            hubs[r["id"]] = Hub(
                id=r["id"], name=r["name"], kind=r["kind"], lat=lat, lon=lon,
                terminal_lat=_num(r["terminal_lat"], lat),
                terminal_lon=_num(r["terminal_lon"], lon),
                sea_platform=_yes(r["sea_platform"]),
                air_hop_access=_yes(r["air_hop_access"]),
                guideway=_yes(r["guideway"]),
                equatorial=_yes(r["equatorial"]),
                coastal=_yes(r["coastal"]),
                exists_2026=_yes(r["exists_2026"]),
                open_arc=r["open_arc"], tag=r["tag"], note=r["note"])
    return hubs


@dataclass
class Pair:
    id: str
    label: str
    origin: Place
    dest: Place
    route_2026: str
    parts_2026: dict        # minutes by component
    published_2026_min: int
    published_2075_min: int
    vehicles_2026: int
    security_2026: int
    note_2026: str
    sources_2026: list

    @property
    def total_2026_min(self):
        """2026 door to door recomputed from its own components."""
        return sum(self.parts_2026.values())


PARTS_2026 = ["access", "preflight", "flights", "connections", "arrival", "transfer"]


def load_pairs(path=None):
    path = path or os.path.join(DATA, "pairs.csv")
    pairs = []
    with open(path, encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f):
            pairs.append(Pair(
                id=r["id"], label=r["label"],
                origin=Place(r["origin"], float(r["origin_lat"]), float(r["origin_lon"]),
                             _yes(r["origin_guideway"]), _yes(r["origin_rural"])),
                dest=Place(r["destination"], float(r["dest_lat"]), float(r["dest_lon"]),
                           _yes(r["dest_guideway"]), _yes(r["dest_rural"])),
                route_2026=r["route_2026"],
                parts_2026={k: int(r[k + "_2026_min"]) for k in PARTS_2026},
                published_2026_min=int(r["published_2026_min"]),
                published_2075_min=int(r["published_2075_min"]),
                vehicles_2026=int(r["vehicles_2026"]),
                security_2026=int(r["security_2026"]),
                note_2026=r["note_2026"],
                sources_2026=[s.strip() for s in r["sources_2026"].split(";") if s.strip()]))
    return pairs


@dataclass
class Route:
    pair_id: str
    option: str
    vehicle: str            # SP1 | HX5 | QSA
    from_hub: str
    to_hub: str
    routing: str            # gc | long_way | waypoints | factor
    waypoints: list
    route_factor: float
    subsonic_km: float
    extra_min: float
    published_min: int
    tag: str
    note: str
    land_fraction: float = None   # QSA only


def load_routes(path=None):
    path = path or os.path.join(DATA, "routes.csv")
    routes = []
    with open(path, encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f):
            wps = []
            for chunk in r["waypoints"].split(";"):
                if chunk.strip():
                    la, lo = chunk.split()
                    wps.append((float(la), float(lo)))
            pub = r["published_min"].strip()
            routes.append(Route(
                pair_id=r["pair_id"], option=r["option"], vehicle=r["vehicle"],
                from_hub=r["from_hub"], to_hub=r["to_hub"], routing=r["routing"],
                waypoints=wps, route_factor=_num(r["route_factor"]),
                subsonic_km=_num(r["subsonic_km"], 0.0),
                extra_min=_num(r["extra_min"], 0.0),
                published_min=int(pub) if pub else None,
                tag=r["tag"], note=r["note"]))
    return routes


# ---------------------------------------------------------------- geometry

def gc_km(lat1, lon1, lat2, lon2, radius=6371.0):
    """Great-circle (haversine) distance in km."""
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = p2 - p1
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * radius * math.asin(min(1.0, math.sqrt(a)))


def initial_bearing(lat1, lon1, lat2, lon2):
    """Initial great-circle bearing in degrees (0 = north, 90 = east)."""
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dl = math.radians(lon2 - lon1)
    x = math.sin(dl) * math.cos(p2)
    y = math.cos(p1) * math.sin(p2) - math.sin(p1) * math.cos(p2) * math.cos(dl)
    return (math.degrees(math.atan2(x, y)) + 360) % 360


def path_km(points, radius):
    return sum(gc_km(a[0], a[1], b[0], b[1], radius) for a, b in zip(points, points[1:]))


# ---------------------------------------------------------------- legs and chains

@dataclass
class Leg:
    mode: str           # DOOR R STREETS T H A DEP ARR QSA HX5 SP1
    label: str
    minutes: float
    km: float = 0.0
    pod_kwh: float = 0.0        # energy for the whole pod (shared by its occupants)
    seat_kwh: float = 0.0       # energy for one aircraft seat (seat-km basis)
    seat_kwh_full: float = 0.0  # one seat's share of a full flight (upper bound)
    note: str = ""

    @property
    def short(self):
        km = f" {self.km:,.0f} km" if self.km and self.mode in ("R", "T", "H", "A", "QSA", "HX5", "SP1") else ""
        name = {"DOOR": "Door", "STREETS": "R", "DEP": "dep", "ARR": "arr",
                "HX5": "HX-5", "SP1": "SP-1"}.get(self.mode, self.mode)
        return f"{name}{km} {self.minutes:.0f}"


VEHICLE_NAMES = {"SP1": "SP-1 spaceplane", "HX5": "HX-5 hypersonic", "QSA": "QSA-2075 supersonic",
                 "ROAD": "pod by road / high-speed road", "AIR": "pod air hop"}


@dataclass
class Chain:
    pair_id: str
    option: str
    vehicle: str
    legs: list
    from_hub: str = ""
    to_hub: str = ""
    published_min: int = None
    note: str = ""
    flags: list = field(default_factory=list)

    @property
    def minutes(self):
        return sum(l.minutes for l in self.legs)

    @property
    def minutes_rounded(self):
        return int(round(self.minutes))

    def energy_per_pax_kwh(self, occupants):
        return sum(l.pod_kwh for l in self.legs) / occupants + sum(l.seat_kwh for l in self.legs)

    def energy_upper_per_pax_kwh(self, occupants):
        seat = sum((l.seat_kwh_full or l.seat_kwh) for l in self.legs)
        return sum(l.pod_kwh for l in self.legs) / occupants + seat

    def ground_kwh_per_pax(self, occupants):
        return sum(l.pod_kwh for l in self.legs) / occupants

    @property
    def flight_leg(self):
        for l in self.legs:
            if l.mode in ("SP1", "HX5", "QSA"):
                return l
        return None

    @property
    def summary(self):
        return " · ".join(l.short for l in self.legs)

    @property
    def name(self):
        return f"{VEHICLE_NAMES.get(self.vehicle, self.vehicle)} ({self.option})"


def leg_door(P):
    return Leg("DOOR", "Pod at the door; doors shut, bags in the cassette", P["door_min"])


def leg_road(km, P, label):
    return Leg("R", label, km / P["local_road_speed_kmh"] * 60, km,
               pod_kwh=km * P["road_kwh_per_km"])


def leg_streets(P, label):
    km = P["city_streets_min"] / 60 * P["local_road_speed_kmh"]
    return Leg("STREETS", label, P["city_streets_min"], km, pod_kwh=km * P["road_kwh_per_km"],
               note="default city-street time")


def leg_trunk(km, P, label):
    return Leg("T", label, P["trunk_ramp_min"] + km / P["trunk_speed_kmh"] * 60, km,
               pod_kwh=km * P["trunk_kwh_per_km"])


def hs_speed_change_min(P):
    """Time lost to one speed change between lift-off speed v0 and cruise v at the lane
    acceleration a, against cruising the same distance: (v - v0)^2 / (2 a v)."""
    v = P["hs_speed_kmh"] / 3.6
    v0 = P["hs_liftoff_kmh"] / 3.6
    a = P["hs_lane_accel_g"] * 9.80665
    return (v - v0) ** 2 / (2 * a * v) / 60


def hs_overhead_steps(P):
    """The fixed steps of one high-speed road leg on the pod's own maglev (bible 3), in minutes."""
    change = hs_speed_change_min(P)
    return [
        ("Port ramp in, on wheels, to the merge lane", P["hs_port_ramp_in_min"]),
        ("Merge lane: lift on the Halbach skids at 50 km/h, wheels retract, speed up to 550 km/h", change),
        ("Speed trim and merge into the booked gap in the full-speed lane", P["hs_merge_min"]),
        ("Exit lane: slow from 550 km/h, touch down at 50 km/h", change),
        ("Wheels down, exit ramp and out to the street", P["hs_exit_touchdown_min"]),
    ]


def hs_overhead_min(P):
    """Fixed minutes of a high-speed road leg: no drive-on, lock or sled (the pod levitates itself)."""
    return sum(m for _, m in hs_overhead_steps(P))


def hs_trailing_drag_ratio(P, gap_m=None):
    """Drag of a trailing pod relative to a lone pod (the digital twin's drafting curve [S]):
    r = 1 - (1 - r0) * exp(-gap / pod length)."""
    gap = P["hs_platoon_gap_m"] if gap_m is None else gap_m
    r0 = P["hs_draft_zero_gap_ratio"]
    return 1 - (1 - r0) * math.exp(-gap / P["hs_pod_length_m"])


def hs_kwh_per_pod_km(P, case=None, gap_m=None):
    """Grid energy per pod-km at 550 km/h on the pod's own maglev (same physics as the twin):

        E = (0.5 * rho * CdA_eff * v^2  +  m * g / (L/D)_magnetic  +  other losses) / eta_LSM

    aerodynamic drag + magnetic drag of the passive Halbach skids + other running losses,
    over the efficiency of the track's linear motor. Passive skids need no levitation power.
    case = 'solo' or 'platoon' (n pods; the leader gets no drafting benefit).
    """
    case = case or P["hs_energy_case"]
    v = P["hs_speed_kmh"] / 3.6
    cda = P["hs_cda_solo_m2"]
    if case == "platoon":
        n = P["hs_platoon_size"]
        cda = cda * (1 + (n - 1) * hs_trailing_drag_ratio(P, gap_m)) / n
    elif case != "solo":
        raise ValueError(f"unknown maglev energy case {case!r}")
    aero = 0.5 * P["hs_air_density_kgm3"] * cda * v ** 2
    magnetic = P["hs_pod_mass_kg"] * 9.80665 / P["hs_magnetic_lift_to_drag"]
    return (aero + magnetic + P["hs_other_losses_n"]) * 1000 / P["hs_lsm_eff"] / 3.6e6


def leg_hs(km, P, label):
    return Leg("H", label, hs_overhead_min(P) + km / P["hs_speed_kmh"] * 60, km,
               pod_kwh=km * hs_kwh_per_pod_km(P))


def air_overhead_steps(P):
    """The fixed steps of one pod air hop with the roof rotors, as the digital twin simulates
    them (J56), in minutes. The hop ends with the pod on the pad, rotors stowed."""
    v = P["air_cruise_kmh"] / 3.6
    transition_s = v / (2 * P["air_transition_accel_g"] * 9.80665)
    return [
        ("Hive clearance", P["air_clearance_s"] / 60),
        ("Roof rotors deploy (doors, arms out and up, spin-up)", P["air_deploy_s"] / 60),
        ("Vertical climb to 150 m", P["air_vertical_climb_s"] / 60),
        ("Transition to 250 km/h, climbing on to 450 m", transition_s / 60),
        ("Slow down, approach and vertical landing", P["air_approach_landing_s"] / 60),
        ("Rotors fold and stow into the roof troughs", P["air_stow_s"] / 60),
    ]


def air_overhead_min(P):
    return sum(m for _, m in air_overhead_steps(P))


def leg_air(km, P, label):
    return Leg("A", label, air_overhead_min(P) + km / P["air_cruise_kmh"] * 60, km,
               pod_kwh=P["air_hover_kwh"] + P["air_climb_transition_kwh"] + km * P["air_cruise_kwh_per_km"])


def _ground_options(a_lat, a_lon, b_lat, b_lon, a_guideway, b_guideway, P, a_name, b_name,
                    inbound=False):
    """Ground ways between two points (a = the city end). Each is a list of legs a->b.
    With inbound=True the labels read b to a (the caller reverses the leg order)."""
    x, y = (b_name, a_name) if inbound else (a_name, b_name)
    streets = (f"City streets from the high-speed road port ({a_name})" if inbound
               else f"City streets to the high-speed road port ({a_name})")
    straight = gc_km(a_lat, a_lon, b_lat, b_lon, P["earth_radius_km"])
    road = straight * P["route_factor"]
    opts = []
    if road <= P["road_max_km"]:
        opts.append([leg_road(road, P, f"City streets, {x} to {y}")])
    if P["trunk_min_km"] <= road <= P["trunk_max_km"]:
        opts.append([leg_trunk(road, P, f"Grid trunk at 250 km/h, {x} to {y}")])
    if a_guideway and b_guideway and P["hs_min_km"] <= road <= P["hs_max_km"]:
        opts.append([leg_streets(P, streets),
                     leg_hs(road, P, f"High-speed road on the pod's own maglev at 550 km/h, {x} to {y}")])
    return opts


def _fastest(options):
    options = [o for o in options if o]
    return min(options, key=lambda legs: sum(l.minutes for l in legs)) if options else None


def access_legs(place, hub, P, ports, outbound=True):
    """Fastest allowed way between a door and a hub terminal (rules of GSP 4.1 and 4.3).

    Returns the legs in travel order, or None if the hub cannot be reached.
    Air mode is used only if it saves at least air_min_saving_min or there is no
    ground way; a rural place flies to a high-speed road port within air range.
    """
    R = P["earth_radius_km"]
    tlat, tlon = hub.terminal_lat, hub.terminal_lon
    ground = []
    if not hub.air_hop_access:            # a hub reached only by air has no ground way
        ground = _ground_options(place.lat, place.lon, tlat, tlon,
                                 place.guideway, hub.guideway, P, place.name, hub.name,
                                 inbound=not outbound)
    air = []
    straight = gc_km(place.lat, place.lon, tlat, tlon, R)
    if hub.air_hop_access and straight <= P["air_max_km"]:
        x, y = (place.name, hub.name) if outbound else (hub.name, place.name)
        air.append([leg_air(straight, P, f"Pod air hop at 250 km/h, {x} to {y}")])
    if place.rural:
        for port in ports:
            d_air = gc_km(place.lat, place.lon, port.lat, port.lon, R)
            if d_air > P["air_max_km"]:
                continue
            onward = _ground_options(port.lat, port.lon, tlat, tlon, True, hub.guideway,
                                     P, port.name, hub.name, inbound=not outbound)
            # the pod lands on the port's pad deck, so no city-street leg at the port
            onward = [[l for l in o if l.mode != "STREETS"] for o in onward]
            best = _fastest(onward)
            if best:
                x, y = (place.name, port.name) if outbound else (port.name, place.name)
                air.append([leg_air(d_air, P, f"Pod air hop at 250 km/h, {x} to {y}")] + best)
    g, a = _fastest(ground), _fastest(air)
    if a and (g is None or sum(l.minutes for l in g) - sum(l.minutes for l in a) >= P["air_min_saving_min"]):
        chosen = a
    else:
        chosen = g
    if chosen is None:
        return None
    return chosen if outbound else list(reversed(chosen))


def flight_km(route, hubs, P):
    """Flown distance for a route option, from the hub coordinates."""
    R = P["earth_radius_km"]
    a, b = hubs[route.from_hub], hubs[route.to_hub]
    straight = gc_km(a.lat, a.lon, b.lat, b.lon, R)
    if route.routing == "gc":
        return straight, straight
    if route.routing == "long_way":
        return 2 * math.pi * R - straight, straight
    if route.routing == "waypoints":
        pts = [(a.lat, a.lon)] + route.waypoints + [(b.lat, b.lon)]
        return path_km(pts, R), straight
    if route.routing == "factor":
        k = route.route_factor or P["hx5_route_factor_ocean"]
        return straight * k, straight
    raise ValueError(f"unknown routing {route.routing!r}")


def flight_leg(vehicle, km, P, label, subsonic_km=0.0, extra_min=0.0, land_fraction=None):
    if vehicle == "SP1":
        if km <= P["sp1_long_break_km"]:
            t = P["sp1_fixed_min"] + km / P["sp1_km_per_min"]
        else:
            t = P["sp1_long_fixed_min"] + (km - P["sp1_long_break_km"]) * P["sp1_long_min_per_1000km"] / 1000
        per_km, full = P["sp1_kwh_per_seat_km"], P["sp1_kwh_per_seat_full"]
    elif vehicle == "HX5":
        t = (P["hx5_fixed_min"] + (km - subsonic_km) / P["hx5_cruise_kmh"] * 60
             + subsonic_km / P["hx5_subsonic_kmh"] * 60)
        per_km, full = P["hx5_kwh_per_seat_km"], P["hx5_kwh_per_seat_full"]
    elif vehicle == "QSA":
        lf = P["qsa_land_fraction_default"] if land_fraction is None else land_fraction
        t = (P["qsa_fixed_min"] + km * (1 - lf) / P["qsa_sea_kmh"] * 60
             + km * lf / P["qsa_land_kmh"] * 60)
        per_km, full = P["qsa_kwh_per_seat_km"], P["qsa_kwh_per_seat_full"]
    else:
        raise ValueError(vehicle)
    seat = per_km * km
    return Leg(vehicle, label, t + extra_min, km, seat_kwh=seat, seat_kwh_full=max(full, seat),
               note=(f"+{extra_min:.0f} min corridor" if extra_min else ""))


def departure_handling(hub, P):
    if hub.is_gate:
        spur = P["spaceport_spur_km"]
        return Leg("DEP", f"Spaceport departure at {hub.name}: spur to the spaceplane stand, board by bridge, strap in",
                   P["spaceport_departure_min"], pod_kwh=spur * P["trunk_kwh_per_km"],
                   note=f"includes the {spur:.0f} km spur")
    return Leg("DEP", f"Airport departure at {hub.name}: pod docks at the aircraft bridge, taxi",
               P["airport_departure_min"])


def arrival_handling(hub, P):
    if hub.is_gate and hub.air_hop_access:
        return Leg("ARR", f"Platform arrival at {hub.name}: runway landing, taxi to the stand, into a waiting pod",
                   P["platform_arrival_min"])
    if hub.is_gate:
        spur = P["spaceport_spur_km"]
        return Leg("ARR", f"Spaceport arrival at {hub.name}: runway landing, taxi to the stand, into the pod, spur to the terminal",
                   P["spaceport_arrival_min"], pod_kwh=spur * P["trunk_kwh_per_km"],
                   note=f"includes the {spur:.0f} km spur")
    return Leg("ARR", f"Airport arrival at {hub.name}: taxi in, pod and cassette meet at the stand",
               P["airport_arrival_min"])


# ---------------------------------------------------------------- chain builder

def build_flight_chain(origin, dest, route, hubs, P, ports, pair_id=""):
    a, b = hubs[route.from_hub], hubs[route.to_hub]
    dep = access_legs(origin, a, P, ports, outbound=True)
    arr = access_legs(dest, b, P, ports, outbound=False)
    if dep is None or arr is None:
        return None
    km, straight = flight_km(route, hubs, P)
    how = {"gc": "great circle", "long_way": "the long way round",
           "waypoints": "by the listed sea waypoints", "factor": "ocean/polar route"}[route.routing]
    fl = flight_leg(route.vehicle, km, P,
                    f"{VEHICLE_NAMES[route.vehicle]} {a.name} to {b.name}, {km:,.0f} km ({how})",
                    subsonic_km=route.subsonic_km, extra_min=route.extra_min,
                    land_fraction=route.land_fraction)
    legs = [leg_door(P)] + dep + [departure_handling(a, P), fl, arrival_handling(b, P)] + arr
    flags = []
    if route.extra_min:
        flags.append(f"+{route.extra_min:.0f} min launch corridor over land")
    if route.vehicle == "SP1" and km > P["sp1_long_break_km"]:
        flags.append("long way round")
    return Chain(pair_id, route.option, route.vehicle, legs, a.id, b.id,
                 route.published_min, route.note, flags)


def build_ground_chains(origin, dest, P, ports, pair_id=""):
    """Pod-only chains (road, trunk, high-speed road, air hop). Only up to hs_max_km:
    the model has no coastline data, so it assumes a land link below that distance."""
    R = P["earth_radius_km"]
    straight = gc_km(origin.lat, origin.lon, dest.lat, dest.lon, R)
    if straight * P["route_factor"] > P["hs_max_km"]:
        return []
    chains = []
    ground = _ground_options(origin.lat, origin.lon, dest.lat, dest.lon,
                             origin.guideway, dest.guideway, P, origin.name, dest.name)
    for opt in ground:   # add city streets at the far end of a high-speed road leg
        if any(l.mode == "H" for l in opt):
            opt.append(leg_streets(P, f"City streets from the high-speed road port ({dest.name})"))
    g = _fastest(ground)
    if g:
        chains.append(Chain(pair_id, "pod_ground", "ROAD", [leg_door(P)] + g))
    if straight <= P["air_max_km"]:
        a = [leg_air(straight, P, f"Pod air hop at 250 km/h, {origin.name} to {dest.name}")]
        if g is None or sum(l.minutes for l in g) - a[0].minutes >= P["air_min_saving_min"]:
            chains.append(Chain(pair_id, "pod_air", "AIR", [leg_door(P)] + a))
    return chains


def build_qsa_chains(origin, dest, hubs, P, ports, pair_id=""):
    """Supersonic chains between the airports that each end reaches fastest."""
    R = P["earth_radius_km"]
    airports = [h for h in hubs.values() if h.kind in ("hx_hub", "airport")]
    best = None
    for a in airports:
        for b in airports:
            if a.id == b.id:
                continue
            d = gc_km(a.lat, a.lon, b.lat, b.lon, R)
            if not (P["qsa_min_km"] <= d <= P["qsa_max_km"]):
                continue
            route = Route(pair_id, "qsa_auto", "QSA", a.id, b.id, "gc", [], None, 0.0, 0.0,
                          None, "[P]", "Automatic QSA candidate (route all over land unless stated)")
            c = build_flight_chain(origin, dest, route, hubs, P, ports, pair_id)
            if c and (best is None or c.minutes < best.minutes):
                best = c
    return [best] if best else []


def build_chains(origin, dest, hubs, routes, P, pair_id=""):
    """Every sensible chain (GSP 4.3 step 2): listed flights + automatic pod and QSA chains."""
    ports = [h for h in hubs.values() if h.kind == "hs_port"]
    chains = []
    for r in routes:
        c = build_flight_chain(origin, dest, r, hubs, P, ports, pair_id)
        if c:
            chains.append(c)
    chains += build_ground_chains(origin, dest, P, ports, pair_id)
    chains += build_qsa_chains(origin, dest, hubs, P, ports, pair_id)
    return chains


def choose(chains, pair_straight_km, P, occupants, urgent=False):
    """The Hive's choice (GSP 4.3 step 3).

    Start from the lowest-energy chain; switch to a faster chain only if it saves
    at least energy_rule_saving of the current door-to-door time. The SP-1 is
    offered above sp1_offer_threshold_km, when no hypersonic chain exists, or
    for urgent trips.
    """
    if not chains:
        return None
    if urgent:
        return min(chains, key=lambda c: c.minutes)
    has_hx = any(c.vehicle == "HX5" for c in chains)
    pool = [c for c in chains
            if not (c.vehicle == "SP1" and pair_straight_km < P["sp1_offer_threshold_km"] and has_hx)]
    pool.sort(key=lambda c: c.energy_per_pax_kwh(occupants))
    chosen = pool[0]
    for c in pool[1:]:
        if c.minutes <= (1 - P["energy_rule_saving"]) * chosen.minutes:
            chosen = c
    return chosen


# ---------------------------------------------------------------- whole model

@dataclass
class PairResult:
    pair: Pair
    straight_km: float
    chains: list
    fastest: Chain
    default: Chain


def run_model(P=None, occupants=None, pairs=None, hubs=None, routes=None):
    P = P or load_params()
    occupants = occupants or P["pod_occupants"]
    pairs = pairs or load_pairs()
    hubs = hubs or load_hubs()
    routes = routes or load_routes()
    results = []
    for p in pairs:
        rs = [r for r in routes if r.pair_id == p.id]
        chains = build_chains(p.origin, p.dest, hubs, rs, P, p.id)
        straight = gc_km(p.origin.lat, p.origin.lon, p.dest.lat, p.dest.lon, P["earth_radius_km"])
        results.append(PairResult(p, straight, chains,
                                  choose(chains, straight, P, occupants, urgent=True),
                                  choose(chains, straight, P, occupants, urgent=False)))
    return results


def median(values):
    v = sorted(values)
    n = len(v)
    return v[n // 2] if n % 2 else (v[n // 2 - 1] + v[n // 2]) / 2


def hm(minutes):
    """Minutes as 'H h MM'."""
    m = int(round(minutes))
    return f"{m // 60} h {m % 60:02d}"


def clock(minutes):
    m = int(round(minutes))
    return f"{m // 60}:{m % 60:02d}"
