"""Tests for the Door to Destination 2075 timing model.

Run from the timing-model folder:   python -m unittest discover -s tests -v
"""

import io
import os
import sys
import tempfile
import unittest
from contextlib import redirect_stdout

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

import timing_model as tm   # noqa: E402
import validation           # noqa: E402

P = tm.load_params()
RESULTS = tm.run_model(P)
BY_ID = {r.pair.id: r for r in RESULTS}
TOL = validation.TOLERANCE_MIN


def option(pair_id, opt):
    return next(c for c in BY_ID[pair_id].chains if c.option == opt)


class Formulas(unittest.TestCase):
    """The leg formulas of the global system plan, section 4.1-4.2."""

    def test_great_circle(self):
        london, sydney = (51.5074, -0.1278), (-33.8688, 151.2093)
        self.assertAlmostEqual(tm.gc_km(*london, *sydney), 16994, delta=5)
        self.assertAlmostEqual(tm.gc_km(0, 0, 0, 180), 6371 * 3.14159265, delta=1)

    def test_pod_legs(self):
        self.assertAlmostEqual(tm.leg_air(32, P, "").minutes, tm.air_overhead_min(P) + 32 / 250 * 60)
        self.assertAlmostEqual(tm.leg_hs(367, P, "").minutes, tm.hs_overhead_min(P) + 367 / 600 * 60)   # J105: 600 km/h
        self.assertAlmostEqual(tm.leg_trunk(127, P, "").minutes, 4 + 127 / 300 * 60)                   # J105: 300 km/h
        self.assertAlmostEqual(tm.leg_road(4, P, "").minutes, 6)

    def test_aircraft_legs(self):
        self.assertAlmostEqual(tm.flight_leg("SP1", 10021, P, "").minutes, 35.021)
        self.assertAlmostEqual(tm.flight_leg("SP1", 21266, P, "").minutes, 45 + 1266 * 2.25 / 1000)
        self.assertAlmostEqual(tm.flight_leg("HX5", 17302, P, "").minutes, 43 + 17302 / 5382 * 60)
        hx = tm.flight_leg("HX5", 11450, P, "", subsonic_km=900)
        self.assertAlmostEqual(hx.minutes, 43 + 10550 / 5382 * 60 + 60)
        qsa = tm.flight_leg("QSA", 5570, P, "", land_fraction=0.0)
        self.assertAlmostEqual(qsa.minutes, 25 + 5570 / 1807 * 60)   # about 3.5 h, London-New York

    def test_route_factor_is_the_published_one(self):
        self.assertEqual(P["route_factor"], 1.15)
        self.assertEqual(P["energy_rule_saving"], 0.15)


class PublishedNumbers(unittest.TestCase):
    """Model output against the reference figures of bible section 4 (2026-11-25), which quote
    this model. Within +/-2 minutes, or a difference documented in validation.KNOWN_DIFFERENCES."""

    def assertPublished(self, model, published, name):
        diff = model - published
        if abs(diff) <= TOL:
            return
        known = validation.KNOWN_DIFFERENCES.get(name)
        self.assertIsNotNone(known, f"{name}: model {model:.1f} vs reference {published} ({diff:+.1f} min), "
                                    "not within tolerance and not documented")
        self.assertAlmostEqual(diff, known[0], delta=1.0,
                               msg=f"{name}: difference {diff:+.1f} no longer matches the documented {known[0]:+}")

    def test_sp1_from_airports_ferry_rule(self):
        """J117 (aircraft-energy): block time 25 + (d - f)/1,000 + f/15, ferry km at 8.5 kWh a seat; no SP-1 beyond a
        1,500 km ferry at either end; Gates on listed routes keep f = 0."""
        leg = tm.flight_leg("SP1", 15000, P, "", subsonic_km=600)
        self.assertAlmostEqual(leg.minutes, 25 + 14400 / 1000 + 600 / 15)
        self.assertAlmostEqual(leg.seat_kwh, 7.8 * 14400 + 8.5 * 600)
        self.assertAlmostEqual(tm.flight_leg("SP1", 15000, P, "").minutes, 40.0)     # Gate: unchanged
        hubs = tm.load_hubs()
        r = tm.Route("3", "sp1_auto_ap_bos_lancelin", "SP1", "ap_bos", "lancelin", "gc", [], None, 0.0, 0.0, None, "[S]", "")
        o, d = BY_ID["3"].pair.origin, BY_ID["3"].pair.dest
        c = tm.build_flight_chain(o, d, r, hubs, P, [h for h in hubs.values() if h.kind == "hs_port"], "3")
        self.assertIsNotNone(c)
        self.assertGreater(c.flight_leg.minutes, tm.flight_leg("SP1", c.flight_leg.km, P, "").minutes)   # pays its ferry
        self.assertIsNone(tm.build_flight_chain(o, d, r, hubs, dict(P, sp1_max_ferry_km=10), [], "3"))
        self.assertEqual(BY_ID["5"].fastest.vehicle, "SP1")                          # Keflavík: an airport, no Gate needed

    def test_csorvas_singapore_spaceplane_3h05(self):
        self.assertAlmostEqual(option("1", "sp1_adriatic").minutes, 3 * 60 + 5, delta=TOL)
        self.assertIs(BY_ID["1"].fastest, option("1", "sp1_adriatic"))

    def test_spaceport_departure_28(self):
        """J102: spur 6 (airside lane, no ramps), board and strap in 8, doors and checks 4, taxi 7, margin 3."""
        self.assertEqual(P["spaceport_departure_min"], 6 + 8 + 4 + 7 + 3)
        self.assertEqual(P["spaceport_arrival_min"], 22)

    def test_csorvas_singapore_hypersonic_default_4h45(self):
        """J103: the energy rule picks Sofia (lowest energy); Belgrade is 22 min faster but saves less than 15%."""
        self.assertAlmostEqual(option("1", "hx5_sofia").minutes, 4 * 60 + 45, delta=TOL)
        self.assertIs(BY_ID["1"].default, option("1", "hx5_sofia"))

    def test_csorvas_singapore_cautious_corridor_3h12(self):
        self.assertAlmostEqual(option("1", "sp1_pontus").minutes, 3 * 60 + 12, delta=TOL)

    def test_london_sydney_2h34(self):
        self.assertAlmostEqual(BY_ID["2"].fastest.minutes, 2 * 60 + 34, delta=TOL)

    def test_every_2075_headline(self):
        for r in RESULTS:
            with self.subTest(pair=r.pair.label):
                self.assertPublished(r.fastest.minutes, r.pair.published_2075_min,
                                     f"2075 fastest, pair {r.pair.id} {r.pair.label}")

    def test_every_listed_option(self):
        for r in RESULTS:
            for c in r.chains:
                if c.published_min is not None:
                    with self.subTest(option=f"{r.pair.id}/{c.option}"):
                        self.assertPublished(c.minutes, c.published_min, f"2075 option {r.pair.id}/{c.option}")

    def test_every_2026_total(self):
        for r in RESULTS:
            with self.subTest(pair=r.pair.label):
                self.assertPublished(r.pair.total_2026_min, r.pair.published_2026_min,
                                     f"2026 total, pair {r.pair.id} {r.pair.label}")

    def test_medians(self):
        med26 = tm.median([r.pair.total_2026_min for r in RESULTS])
        med75 = tm.median([r.fastest.minutes for r in RESULTS])
        med75d = tm.median([r.default.minutes for r in RESULTS])
        self.assertAlmostEqual(med26, validation.PUBLISHED_MEDIAN_2026_MIN, delta=TOL)          # 31 h 25
        self.assertAlmostEqual(med75, validation.PUBLISHED_MEDIAN_2075_MIN, delta=TOL)          # 3 h 24
        self.assertAlmostEqual(med75d, validation.PUBLISHED_MEDIAN_2075_DEFAULT_MIN, delta=TOL)  # 2 h 44 (J117)

    def test_headline_range(self):
        """'18-40 hours today to about 2 to 5 hours in 2075' (J117: fastest 1 h 50 - 3 h 31, default up to 4 h 46)."""
        for r in RESULTS:
            self.assertTrue(17 * 60 <= r.pair.total_2026_min <= 40 * 60)
            self.assertTrue(1.75 * 60 <= r.fastest.minutes <= 5 * 60)
            self.assertTrue(r.default.minutes <= 5.5 * 60)

    def test_energy(self):
        sp1 = option("1", "sp1_adriatic").flight_leg
        self.assertAlmostEqual(sp1.seat_kwh, 7.8 * 10021, delta=0.01 * 78000)
        self.assertEqual(sp1.seat_kwh_full, 156000)
        self.assertAlmostEqual(option("1", "hx5_sofia").flight_leg.seat_kwh, 17100, delta=0.05 * 17100)
        self.assertAlmostEqual(option("1", "sp1_adriatic").ground_kwh_per_pax(4), 483, delta=0.05 * 483)  # J105: maglev at 600 km/h, strait hop at 350  # Csorvas (J103): 671 km of high-speed road to Pula; strait air hop (J95)

    def test_validation_all_pass(self):
        statuses = {c["status"] for c in validation.checks(RESULTS, P)}
        self.assertEqual(statuses, {"PASS"})
        self.assertEqual(validation.KNOWN_DIFFERENCES, {})


class SeaRouting(unittest.TestCase):
    """HX-5 at Mach 5 only over oceans and poles (bible; job J100): data/hx5_sea_routes.csv."""

    def test_switch_is_on_and_table_covers_every_listed_hx5(self):
        self.assertTrue(P["hx5_sea_routing"])
        hubs = tm.load_hubs()
        for r in tm.load_routes():
            if r.vehicle == "HX5":
                with self.subTest(route=r.option):
                    self.assertIsNotNone(tm.hx5_sea_route(hubs[r.from_hub], hubs[r.to_hub], P))

    def test_every_hx5_leg_uses_the_table(self):
        for r in RESULTS:
            for c in r.chains:
                if c.vehicle == "HX5":
                    with self.subTest(option=f"{r.pair.id}/{c.option}"):
                        self.assertIsNotNone(c.flight_leg.path)
                        self.assertNotIn("HX-5 route not in the sea-route table", c.flags)

    def test_trieste_singapore_goes_by_suez(self):
        km, sub, wps = tm.hx5_sea_route(tm.load_hubs()["hx_trieste"], tm.load_hubs()["hx_singapore"], P)
        self.assertAlmostEqual(km, 11820, delta=20)
        self.assertLess(sub, 300)                                   # Suez and coasts only
        self.assertTrue(any(29 < la < 31.5 and 32 < lo < 33 for la, lo in wps))   # the canal

    def test_both_directions_are_the_same_path(self):
        hubs = tm.load_hubs()
        f = tm.hx5_sea_route(hubs["hx_ushuaia"], hubs["hx_anchorage"], P)
        b = tm.hx5_sea_route(hubs["hx_anchorage"], hubs["hx_ushuaia"], P)
        self.assertEqual(f[:2], b[:2])
        self.assertEqual(f[2], list(reversed(b[2])))

    def test_switch_off_restores_the_ocean_factor(self):
        P2 = dict(P, hx5_sea_routing=False)
        r = tm.run_model(P2, pairs=[BY_ID["5"].pair])[0]
        hx = next(c for c in r.chains if c.vehicle == "HX5").flight_leg
        self.assertAlmostEqual(hx.km, 1.03 * tm.gc_km(64.0, -22.6, -37.0, 174.8), delta=60)
        self.assertIsNone(hx.path)

    def test_moved_hub_gets_no_stale_route(self):
        hubs = tm.load_hubs()
        a = hubs["hx_trieste"]
        moved = tm.Hub(**{**a.__dict__, "lat": a.lat + 1.0})
        self.assertIsNone(tm.hx5_sea_route(moved, hubs["hx_singapore"], P))


class OwnMaglev(unittest.TestCase):
    """High-speed road on the pod's own maglev: Halbach skids, no sleds (bible 3, job J36)."""

    def test_overhead_from_lane_steps(self):
        v, v0, a = 600 / 3.6, 50 / 3.6, 0.12 * 9.80665             # J105: 600 km/h (0.894 min at 550)
        change = (v - v0) ** 2 / (2 * a * v) / 60                 # minutes lost per speed change
        self.assertAlmostEqual(change, 0.992, places=3)
        self.assertAlmostEqual(tm.hs_overhead_min(P), 1.0 + 0.5 + 1.0 + 2 * change, places=6)
        self.assertEqual(len(tm.hs_overhead_steps(P)), 5)

    def test_energy_formula(self):
        v = P["hs_speed_kmh"] / 3.6
        aero = 0.5 * 1.225 * 0.45 * v ** 2
        magnetic = 1700 * 9.80665 / 200
        self.assertAlmostEqual(tm.hs_kwh_per_pod_km(P, "solo"), (aero + magnetic + 20) / 0.85 / 3600, places=6)

    def test_matches_the_digital_twin(self):
        """Twin J35 at 550 km/h: solo 2.14 (baseline); later-upgrade 12-pod platoon at 6 m 1.66, at 3 m 1.32 kWh per pod-km.
        J105: at 600 km/h the same physics gives 2.54 and 1.97 (the twin moves to 600 too)."""
        at550 = dict(P, hs_speed_kmh=550)
        self.assertAlmostEqual(tm.hs_kwh_per_pod_km(at550, "solo"), 2.14, delta=0.01)
        self.assertAlmostEqual(tm.hs_kwh_per_pod_km(at550, "platoon"), 1.66, delta=0.01)
        self.assertAlmostEqual(tm.hs_kwh_per_pod_km(at550, "platoon", gap_m=3), 1.32, delta=0.01)
        self.assertAlmostEqual(tm.hs_kwh_per_pod_km(P, "solo"), 2.54, delta=0.01)
        self.assertAlmostEqual(tm.hs_kwh_per_pod_km(P, "platoon"), 1.97, delta=0.01)
        self.assertAlmostEqual(1 - tm.hs_trailing_drag_ratio(P), 0.246, delta=0.001)

    def test_baseline_is_two_second_headway_solo(self):
        """Bible 14 (26 Nov 2026): 2 s headway, 1,800 pods/h per lane; the chains use the solo energy.
        J105: at 600 km/h the spacing is about 333 m (306 at 550) and the solo energy 2.54 kWh per pod-km.
        Close-gap platooning is a later upgrade only."""
        self.assertEqual(P["hs_energy_case"], "solo")
        self.assertAlmostEqual(tm.hs_headway_spacing_m(P), 333.3, delta=0.1)
        self.assertAlmostEqual(tm.hs_lane_capacity_per_h(P), 1800)
        self.assertAlmostEqual(tm.hs_kwh_per_pod_km(P), 2.54, delta=0.01)
        self.assertAlmostEqual(tm.hs_kwh_per_pod_km(P) * 600, 1520, delta=10)   # about 1,520 kW

    def test_zero_gap_reproduces_the_old_coupled_train(self):
        old = dict(P, hs_speed_kmh=550, hs_other_losses_n=0, hs_magnetic_lift_to_drag=1e12)   # the old train ran at 550
        self.assertAlmostEqual(tm.hs_kwh_per_pod_km(old, "platoon", gap_m=0), 0.69, delta=0.005)

    def test_no_sled_parameters_left(self):
        names = " ".join(tm.load_param_table())
        self.assertNotIn("sled", names)


class RoofRotors(unittest.TestCase):
    """Pod air hop with the roof rotors, aligned with the digital twin's simulation (J56, J59)."""

    def test_hop_time_matches_the_twin(self):
        # twin: 30 km hop 9.607 min from Hive clearance to rotors stowed on the pad
        self.assertAlmostEqual(tm.leg_air(30, P, "").minutes, 9.607, delta=0.01)
        self.assertAlmostEqual(tm.air_overhead_min(P), 2.407, delta=0.01)
        self.assertLess(tm.air_overhead_min(P), 4)      # faster than the earlier 4 min rule

    def test_hop_energy_matches_the_twin(self):
        # twin: 56.9 kWh planned, 60.1 kWh simulated for 30 km; 33.1 for 10 km; 154.8 for 100 km at 250 km/h
        self.assertAlmostEqual(tm.leg_air(30, P, "").pod_kwh, 60.1, delta=0.2)
        self.assertAlmostEqual(tm.leg_air(10, P, "").pod_kwh, 33.1, delta=0.2)
        self.assertAlmostEqual(tm.leg_air(100, dict(P, air_fast_min_km=None), "").pod_kwh, 154.8, delta=0.3)
        # J105: 100 km is in the 350 km/h band, energy per km x 1.24
        self.assertAlmostEqual(tm.leg_air(100, P, "").pod_kwh, 16.324 + 3.24 + 100 * 1.35267 * 1.24, delta=0.3)
        planned = P["air_hover_kwh"] + 30 * P["air_cruise_kwh_per_km"]
        self.assertAlmostEqual(planned, 56.9, delta=0.1)

    def test_range_follows_from_the_battery(self):
        usable = 0.8 * 240 - P["air_hover_kwh"]
        # J105c: both limits are derived exactly from the battery rule, not typed in
        self.assertAlmostEqual(P["air_max_km"], usable / P["air_cruise_kwh_per_km"], places=9)
        self.assertAlmostEqual(P["air_max_km"], 129.87, delta=0.01)   # J105d: the twin's exact figures
        # J105: the 350 km/h band ends where the battery runs out at 1.24 x the energy per km
        self.assertAlmostEqual(P["air_fast_max_km"], usable / (P["air_cruise_kwh_per_km"] * P["air_fast_energy_factor"]), places=9)
        self.assertAlmostEqual(P["air_fast_max_km"], 104.74, delta=0.01)

    def test_two_speed_band_edges(self):
        """J105/J105c: 250 km/h below 60 km, 350 km/h from 60 km to the fast-band battery limit (104.7 km),
        250 km/h from there to the air range (129.9 km), no hop beyond it."""
        for km, v in ((59, 250), (60, 350), (104, 350), (105, 250), (129, 250)):
            self.assertEqual(tm.air_speed_kmh(km, P), v, km)
            leg = tm.leg_air(km, P, "Pod air hop at {v} km/h")
            self.assertAlmostEqual(leg.minutes, tm.air_overhead_min(P, v) + km / v * 60)
            self.assertIn(f"{v} km/h", leg.label)
            factor = 1.24 if v == 350 else 1.0
            self.assertAlmostEqual(leg.pod_kwh, P["air_hover_kwh"] + P["air_climb_transition_kwh"]
                                   + km * P["air_cruise_kwh_per_km"] * factor)
        self.assertLess(tm.leg_air(60, P, "").minutes, tm.leg_air(59, P, "").minutes)   # the faster band pays off at once
        island = tm.Hub("x", "Island Gate", "gate", 0.0, 0.0, 0.0, 0.0, landmass="nowhere")
        at129, at130 = tm.Place("A", 0.0, 129 / 111.195), tm.Place("B", 0.0, 130 / 111.195)
        self.assertIsNotNone(tm.access_legs(at129, island, P, []))
        self.assertIsNone(tm.access_legs(at130, island, P, []))                         # beyond air_max_km: no hop


class Rules(unittest.TestCase):
    """The chain-building and choosing rules of section 4.3, on made-up places."""

    def test_no_land_link_is_flown(self):
        """J95: Bintan (Riau Gate) has no bridge or tunnel to Singapore, so the pod flies the strait."""
        legs = option("1", "sp1_adriatic").legs
        self.assertEqual(legs[-1].mode, "A")
        self.assertIn("over the strait", legs[-1].label)
        self.assertLess(legs[-1].km, P["air_max_km"])
        self.assertFalse(tm.land_linked("bintan", ""))
        self.assertTrue(tm.land_linked("hainan", ""))          # Qiongzhou Strait bridge [P]
        self.assertTrue(tm.land_linked("", ""))
        island = tm.Hub("x", "Island Gate", "gate", 0.0, 0.5, 0.0, 0.5, landmass="nowhere")
        far = tm.Place("Coast city", 0.0, 2.0)                   # about 167 km: beyond air range
        self.assertIsNone(tm.access_legs(far, island, P, []))
        near = tm.Place("Coast city", 0.0, 1.0)                  # about 56 km: flown
        self.assertEqual([l.mode for l in tm.access_legs(near, island, P, [])], ["A"])

    def test_sea_platform_is_flown_within_air_range(self):
        """J96: from a sea-platform Gate, a leg within 130 km is flown platform to door, and the
        arrival is the 15 min platform arrival; longer legs keep the causeway road."""
        legs = BY_ID["12"].fastest.legs                      # Los Angeles -> Mumbai via Konkan Sea Gate
        self.assertEqual(legs[-1].mode, "A")
        self.assertIn("from the sea platform", legs[-1].label)
        self.assertEqual(legs[-2].minutes, P["platform_arrival_min"])
        london = BY_ID["2"].fastest.legs                     # London -> North Sea Gate is 173 km: road
        self.assertIn("H", [l.mode for l in london[:4]])

    def test_real_road_distances(self):
        """J97: a ground leg between two points of data/road_km.csv uses the real road distance."""
        found, km = tm.road_km_between(-1.2921, 36.8219, -3.0, 40.2)          # Nairobi -> Malindi Gate
        self.assertTrue(found)
        self.assertAlmostEqual(km, 496.3, places=1)
        found, km = tm.road_km_between(-6.2088, 106.8456, 1.2897, 103.8501)   # Jakarta -> Singapore: water
        self.assertTrue(found)
        self.assertIsNone(km)
        self.assertEqual(tm.road_km_between(0.0, 0.0, 1.0, 1.0), (False, None))
        legs = BY_ID["9"].fastest.legs                                         # Nairobi -> Vancouver
        self.assertAlmostEqual(next(l.km for l in legs if l.mode == "H"), 496.3, places=1)
        table = tm.load_road_km()
        self.assertGreaterEqual(len(table), 308)

    def test_gates_are_on_land(self):
        """J95: the five Gates that sat offshore now stand on land (checked against Natural Earth 1:10m)."""
        hubs = tm.load_hubs()
        expect = {"wenchang": (19.62, 110.94), "riau": (1.00, 104.60), "java_south": (-7.646, 107.69),
                  "biscay": (44.40, -1.20), "cascadia": (47.05, -124.10)}
        for k, (la, lo) in expect.items():
            self.assertAlmostEqual(hubs[k].lat, la, places=3)
            self.assertAlmostEqual(hubs[k].lon, lo, places=3)

    def test_energy_rule_defaults_to_hypersonic_below_12000_km(self):
        self.assertEqual(BY_ID["1"].default.vehicle, "HX5")     # 9,370 km: SP-1 only when urgent
        self.assertEqual(BY_ID["6"].default.vehicle, "SP1")     # 18,562 km: SP-1 saves >15%
        self.assertEqual(BY_ID["12"].default.option, "sp1_corridor")   # lower energy than the long way

    def test_choose_keeps_low_energy_unless_15_percent_faster(self):
        def chain(name, minutes, kwh):
            return tm.Chain("x", name, "ROAD", [tm.Leg("R", name, minutes, pod_kwh=kwh)])
        slow, slightly_faster, much_faster = chain("a", 100, 10), chain("b", 90, 50), chain("c", 80, 90)
        self.assertIs(tm.choose([slow, slightly_faster], 500, P, 1), slow)      # saves 10% only
        self.assertIs(tm.choose([slow, much_faster], 500, P, 1), much_faster)   # saves 20%
        self.assertIs(tm.choose([slow, slightly_faster, much_faster], 500, P, 1, urgent=True), much_faster)

    def test_high_speed_road_between_two_cities(self):
        croydon, paris = tm.Place("Croydon", 51.3762, -0.0982), tm.Place("Paris", 48.8566, 2.3522)
        chains = tm.build_ground_chains(croydon, paris, P, [])
        self.assertEqual([l.mode for l in chains[0].legs], ["DOOR", "STREETS", "H", "STREETS"])
        self.assertLess(chains[0].minutes, 75)   # plan 5b: 1 h 09 with 5 km of streets at each end

    def test_air_hop_only_if_it_saves_5_minutes(self):
        village = tm.Place("Village", 3.0, 36.7, guideway=False, rural=True)
        clinic = tm.Place("Clinic", 3.0, 37.47, guideway=False)            # about 85 km (J105: the 350 km/h band)
        chains = tm.build_ground_chains(village, clinic, P, [])
        ground = next(c for c in chains if c.option == "pod_ground")      # a grid trunk exists
        air = next(c for c in chains if c.option == "pod_air")            # and the hop saves >= 5 min
        self.assertGreaterEqual(ground.minutes - air.minutes, P["air_min_saving_min"])
        no_trunk = dict(P, trunk_max_km=60)
        chains = tm.build_ground_chains(village, clinic, no_trunk, [])
        self.assertEqual([c.option for c in chains], ["pod_air"])      # no trunk, no road beyond 50 km
        hospital = tm.Place("Hospital", 2.33, 37.99, guideway=False)        # about 160 km
        self.assertEqual(tm.build_ground_chains(village, hospital, P, []), [],
                         "beyond the 130 km roof-rotor planning range: no single air hop")
        near_a, near_b = tm.Place("A", 47.0, 19.0), tm.Place("B", 47.0, 19.25)   # 19 km apart
        chains = tm.build_ground_chains(near_a, near_b, P, [])
        ground = next(c for c in chains if c.option == "pod_ground")
        air = [c for c in chains if c.option == "pod_air"]
        if air:
            self.assertGreaterEqual(ground.minutes - air[0].minutes, P["air_min_saving_min"])

    def test_rural_place_flies_to_the_nearest_port(self):
        r = BY_ID["1"]
        legs = option("1", "sp1_adriatic").legs
        self.assertEqual([l.mode for l in legs[:3]], ["DOOR", "A", "H"])
        self.assertTrue(r.pair.origin.rural)

    def test_supersonic_chain_for_mid_range(self):
        hubs = {
            "a1": tm.Hub("a1", "Airport A", "airport", 40.0, -3.0, 40.0, -3.0),
            "a2": tm.Hub("a2", "Airport B", "airport", 40.0, 25.0, 40.0, 25.0),
        }
        a, b = tm.Place("City A", 40.1, -3.1), tm.Place("City B", 40.1, 25.1)
        chains = tm.build_chains(a, b, hubs, [], P)
        qsa = [c for c in chains if c.vehicle == "QSA"]
        self.assertEqual(len(qsa), 1)
        self.assertTrue(2 * 60 < qsa[0].minutes < 4 * 60)   # plan 3.3: 800-4,000 km in 2-4 h

    def test_sea_platform_by_air_hop(self):
        legs = BY_ID["6"].fastest.legs
        self.assertEqual(legs[-2].minutes, P["platform_arrival_min"])
        self.assertEqual(legs[-1].mode, "A")


class DataAndOutput(unittest.TestCase):

    def test_every_parameter_is_tagged(self):
        for name, rec in tm.load_param_table().items():
            with self.subTest(parameter=name):
                self.assertIn(rec["tag"], ("[F]", "[C]", "[P]", "[S]"))
                self.assertTrue(rec.get("unit") and rec.get("source"))

    def test_twelve_pairs_and_hubs(self):
        self.assertEqual(len(RESULTS), 12)
        hubs = tm.load_hubs()
        gates = [h for h in hubs.values() if h.kind == "gate"]
        self.assertEqual(len(gates), 28)
        self.assertEqual(sorted(h.id for h in gates if h.equatorial),
                         ["alcantara", "kourou", "malindi", "riau"])

    def test_run_writes_outputs_and_itinerary(self):
        import run
        with tempfile.TemporaryDirectory() as out:
            buf = io.StringIO()
            with redirect_stdout(buf):
                code = run.main(["--out", out])
            self.assertEqual(code, 0)
            for f in ("results.csv", "results.md"):
                self.assertTrue(os.path.exists(os.path.join(out, f)))
            try:
                import matplotlib  # noqa: F401
                self.assertTrue(os.path.exists(os.path.join(out, "journeys_2026_vs_2075.png")))
            except ImportError:
                pass
        buf = io.StringIO()
        with redirect_stdout(buf):
            run.main(["--pair", "1"])
        text = buf.getvalue()
        self.assertIn(f"Door to door {tm.hm(BY_ID['1'].fastest.minutes)}", text)
        self.assertIn("own maglev", text)

    def test_chart_labels_are_at_least_11_pt(self):
        import chart
        self.assertGreaterEqual(chart.MIN_PT, 11)


if __name__ == "__main__":
    unittest.main()
