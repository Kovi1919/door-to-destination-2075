"""Checks the model against the reference figures of the project.

The reference is the project bible, section 4 (2026-11-25). The producer set it equal to this
model's output: the model is the single source of truth for door-to-door times and energy,
and the papers quote it. The reference values live in data/pairs.csv (published_2026_min,
published_2075_min), data/routes.csv (published_min) and the constants below.

A check PASSES when the model is within TOLERANCE_MIN of the reference (energy within
ENERGY_TOLERANCE). If a parameter is changed, the checks show what moves. A check is
KNOWN only if KNOWN_DIFFERENCES lists it with its reason, and FAIL otherwise.

History, for the record:
- 2026-11-24: this model found two slips in the first published figures, and both were corrected:
  - the 2026 Cape Town -> Honolulu total was 33 h 09 but its own parts add up to 33 h 34;
  - Orseg -> Singapore by HX-5 was 5 h 27; the plan's own rules give 9 min, not 19, for the
    Changi -> city trunk ride.
- 2026-11-24/25: the pod design moved from coupled maglev trains and ducted fans to the pod's
  own built-in maglev (jobs J36, J59) and retractable roof rotors. The reference moved with it.
- 2026-11-27: real road distances (J97, road table regenerated and accepted) and HX-5 sea routing
  (J100: Mach 5 only over oceans and poles, data/hx5_sea_routes.csv). The reference moved with them.
- 2026-11-27: spaceport departure recalibrated from 45 to 28 min (J102, the user's request; producer
  decision). Every SP-1 time is about 17 min quicker. The reference moved with it.
- 2026-11-27: pod speeds (J105, producer decision): high-speed road 600 km/h, grid trunk 300 km/h, and a
  two-speed air hop (350 km/h for 60-105 km hops, energy x 1.24; 250 km/h otherwise). The reference moved with it.
- 2026-11-28: the SP-1 flies from every international airport as well as the Gates (J117, the user's decision;
  aircraft-energy's ferry rule). Seven pairs got faster. The reference moved with it.
- 2026-11-27: pair 1 starts at Csorvas (Bekes County) instead of Orseg (J103, the user's request). New
  Bekescsaba high-speed road port; real road distances; 2026 baseline re-researched. The reference moved with it.
"""

import timing_model as tm

TOLERANCE_MIN = 2.0
ENERGY_TOLERANCE = 0.05   # 5%

# Bible section 4: the medians of the 12 pairs.
PUBLISHED_MEDIAN_2026_MIN = 31 * 60 + 25          # 31 h 25
PUBLISHED_MEDIAN_2075_MIN = 2 * 60 + 34           # 2 h 34, fastest chain (J97 roads, J100 sea routes, J102 departure 28 min, J103 Csorvás, J105 pod speeds, J117 SP-1 from every airport)
PUBLISHED_MEDIAN_2075_DEFAULT_MIN = 2 * 60 + 44   # 2 h 44, energy-rule default (J97 roads; J102 departure 28 min; J105 pod speeds; J117 SP-1 from every airport)

# Bible section 4: the 30 km air hop and the maglev energy.
PUBLISHED_AIR_HOP_30KM_MIN = 9.6
PUBLISHED_AIR_HOP_30KM_KWH = 60.1     # simulated by the twin (57 planned, without the climb to 450 m)
PUBLISHED_MAGLEV_SOLO_KWH_PER_KM = 2.54          # at 600 km/h (J105; 2.14 at 550)
PUBLISHED_MAGLEV_PLATOON_KWH_PER_KM = 1.97   # LATER upgrade only (close-gap platoon, if trials prove it); 1.66 at 550
# Bible section 14 (26 Nov 2026): baseline guideway spacing.
PUBLISHED_HEADWAY_SPACING_M = 333     # 2 s at 600 km/h (J105; "about 300 m at 550 km/h" before)
PUBLISHED_LANE_CAPACITY_PER_H = 1800  # pods an hour per lane

# Energy per passenger for Csorvas -> Singapore (pair 1 since J103; bible section 4; global system plan 5a), kWh.
PUBLISHED_ENERGY = {
    ("1", "sp1_adriatic", "seat"): (78_000, "SP-1 seat, 7.8 kWh x 10,021 km = 78 MWh"),
    ("1", "sp1_adriatic", "full"): (156_000, "SP-1 seat, full flight = up to about 156 MWh"),
    ("1", "hx5_sofia", "seat"): (17_100, "HX-5 seat, Sofia, 10,845 km sea route x 1.58 kWh = about 17.1 MWh (J103)"),
    ("1", "sp1_adriatic", "ground"): (483, "Pod legs to the Gate and from it, 4 aboard: about 483 kWh (air hop to the Bekescsaba port, 671 km of high-speed road to Pula at 600 km/h, J105; 89 km air hop over the Bintan-Singapore strait at 350 km/h, J95/J105)"),
}

# Differences larger than the tolerance that are accepted, with the reason.
# Key: check name. Value: (expected model-minus-reference difference, reason). None at present.
KNOWN_DIFFERENCES = {}


def checks(results, P, occupants=None):
    """List of dicts: name, model, published, diff, unit, status, reason."""
    occupants = occupants or P["pod_occupants"]
    out = []

    def add(name, model, published, unit="min", tol=TOLERANCE_MIN):
        diff = model - published
        known = KNOWN_DIFFERENCES.get(name)
        if abs(diff) <= tol:
            status, reason = "PASS", ""
        elif known and abs(diff - known[0]) <= 1.0:
            status, reason = "KNOWN", known[1]
        else:
            status, reason = "FAIL", (known[1] if known else "")
        out.append(dict(name=name, model=model, published=published, diff=diff,
                        unit=unit, status=status, reason=reason))

    for r in results:
        p = r.pair
        add(f"2026 total, pair {p.id} {p.label}", p.total_2026_min, p.published_2026_min)
        add(f"2075 fastest, pair {p.id} {p.label}", r.fastest.minutes, p.published_2075_min)
        for c in r.chains:
            if c.published_min is not None:
                add(f"2075 option {p.id}/{c.option}", c.minutes, c.published_min)

    add("Median 2026 door to door (12 pairs)",
        tm.median([r.pair.total_2026_min for r in results]), PUBLISHED_MEDIAN_2026_MIN)
    add("Median 2075 door to door, fastest chain (12 pairs)",
        tm.median([r.fastest.minutes for r in results]), PUBLISHED_MEDIAN_2075_MIN)
    add("Median 2075 door to door, energy-rule default (12 pairs)",
        tm.median([r.default.minutes for r in results]), PUBLISHED_MEDIAN_2075_DEFAULT_MIN)

    hop = tm.leg_air(30, P, "")
    add("Air hop 30 km: time", hop.minutes, PUBLISHED_AIR_HOP_30KM_MIN, tol=0.1)
    add("Energy: air hop 30 km, one pod", hop.pod_kwh, PUBLISHED_AIR_HOP_30KM_KWH, unit="kWh",
        tol=ENERGY_TOLERANCE * PUBLISHED_AIR_HOP_30KM_KWH)
    add("Energy: maglev, one pod alone, kWh per pod-km", tm.hs_kwh_per_pod_km(P, "solo"),
        PUBLISHED_MAGLEV_SOLO_KWH_PER_KM, unit="kWh/km", tol=0.01)
    add("Energy: maglev, LATER upgrade (12-pod platoon at 6 m), kWh per pod-km", tm.hs_kwh_per_pod_km(P, "platoon"),
        PUBLISHED_MAGLEV_PLATOON_KWH_PER_KM, unit="kWh/km", tol=0.01)
    add(f"Baseline spacing: 2 s headway at {P['hs_speed_kmh']:g} km/h", tm.hs_headway_spacing_m(P),
        PUBLISHED_HEADWAY_SPACING_M, unit="m", tol=10)
    add("Baseline capacity per full-speed lane", tm.hs_lane_capacity_per_h(P),
        PUBLISHED_LANE_CAPACITY_PER_H, unit="pods/h", tol=0.5)

    by_key = {(r.pair.id, c.option): c for r in results for c in r.chains}
    for (pid, opt, kind), (value, label) in PUBLISHED_ENERGY.items():
        c = by_key.get((pid, opt))
        if c is None:
            continue
        if kind == "seat":
            model = c.flight_leg.seat_kwh
        elif kind == "full":
            model = c.flight_leg.seat_kwh_full
        else:
            model = c.ground_kwh_per_pax(occupants)
        add(f"Energy: {label}", model, value, unit="kWh", tol=ENERGY_TOLERANCE * value)
    return out
