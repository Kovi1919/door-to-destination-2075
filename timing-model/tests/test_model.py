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
        self.assertAlmostEqual(tm.leg_hs(367, P, "").minutes, tm.hs_overhead_min(P) + 367 / 550 * 60)
        self.assertAlmostEqual(tm.leg_trunk(127, P, "").minutes, 4 + 127 / 250 * 60)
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

    def test_orseg_singapore_spaceplane_3h14(self):
        self.assertAlmostEqual(option("1", "sp1_adriatic").minutes, 3 * 60 + 14, delta=TOL)
        self.assertIs(BY_ID["1"].fastest, option("1", "sp1_adriatic"))

    def test_orseg_singapore_hypersonic_5h11(self):
        self.assertAlmostEqual(option("1", "hx5_trieste").minutes, 5 * 60 + 11, delta=TOL)
        self.assertIs(BY_ID["1"].default, option("1", "hx5_trieste"))

    def test_orseg_singapore_cautious_corridor_4h37(self):
        self.assertAlmostEqual(option("1", "sp1_pontus").minutes, 4 * 60 + 37, delta=TOL)

    def test_london_sydney_2h52(self):
        self.assertAlmostEqual(BY_ID["2"].fastest.minutes, 2 * 60 + 52, delta=TOL)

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
        self.assertAlmostEqual(med75d, validation.PUBLISHED_MEDIAN_2075_DEFAULT_MIN, delta=TOL)  # 3 h 34

    def test_headline_range(self):
        """'17-40 hours today to about 3 to 5 hours in 2075.'"""
        for r in RESULTS:
            self.assertTrue(17 * 60 <= r.pair.total_2026_min <= 40 * 60)
            self.assertTrue(2.5 * 60 <= r.fastest.minutes <= 5 * 60)
            self.assertTrue(r.default.minutes <= 5.5 * 60)

    def test_energy(self):
        sp1 = option("1", "sp1_adriatic").flight_leg
        self.assertAlmostEqual(sp1.seat_kwh, 7.8 * 10021, delta=0.01 * 78000)
        self.assertEqual(sp1.seat_kwh_full, 156000)
        self.assertAlmostEqual(option("1", "hx5_trieste").flight_leg.seat_kwh, 18000, delta=0.05 * 18000)
        self.assertAlmostEqual(option("1", "sp1_adriatic").ground_kwh_per_pax(4), 181, delta=0.05 * 181)

    def test_validation_all_pass(self):
        statuses = {c["status"] for c in validation.checks(RESULTS, P)}
        self.assertEqual(statuses, {"PASS"})
        self.assertEqual(validation.KNOWN_DIFFERENCES, {})


class OwnMaglev(unittest.TestCase):
    """High-speed road on the pod's own maglev: Halbach skids, no sleds (bible 3, job J36)."""

    def test_overhead_from_lane_steps(self):
        v, v0, a = 550 / 3.6, 50 / 3.6, 0.12 * 9.80665
        change = (v - v0) ** 2 / (2 * a * v) / 60                 # minutes lost per speed change
        self.assertAlmostEqual(change, 0.894, places=3)
        self.assertAlmostEqual(tm.hs_overhead_min(P), 1.0 + 0.5 + 1.0 + 2 * change, places=6)
        self.assertEqual(len(tm.hs_overhead_steps(P)), 5)

    def test_energy_formula(self):
        v = 550 / 3.6
        aero = 0.5 * 1.225 * 0.45 * v ** 2
        magnetic = 1700 * 9.80665 / 200
        self.assertAlmostEqual(tm.hs_kwh_per_pod_km(P, "solo"), (aero + magnetic + 20) / 0.85 / 3600, places=6)

    def test_matches_the_digital_twin(self):
        """Twin J35: solo 2.14, 12-pod platoon at 6 m 1.66, at 3 m 1.32 kWh per pod-km."""
        self.assertAlmostEqual(tm.hs_kwh_per_pod_km(P, "solo"), 2.14, delta=0.01)
        self.assertAlmostEqual(tm.hs_kwh_per_pod_km(P, "platoon"), 1.66, delta=0.01)
        self.assertAlmostEqual(tm.hs_kwh_per_pod_km(P, "platoon", gap_m=3), 1.32, delta=0.01)
        self.assertAlmostEqual(1 - tm.hs_trailing_drag_ratio(P), 0.246, delta=0.001)

    def test_zero_gap_reproduces_the_old_coupled_train(self):
        old = dict(P, hs_other_losses_n=0, hs_magnetic_lift_to_drag=1e12)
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
        # twin: 56.9 kWh planned, 60.1 kWh simulated for 30 km; 33.1 for 10 km; 154.8 for 100 km
        self.assertAlmostEqual(tm.leg_air(30, P, "").pod_kwh, 60.1, delta=0.2)
        self.assertAlmostEqual(tm.leg_air(10, P, "").pod_kwh, 33.1, delta=0.2)
        self.assertAlmostEqual(tm.leg_air(100, P, "").pod_kwh, 154.8, delta=0.3)
        planned = P["air_hover_kwh"] + 30 * P["air_cruise_kwh_per_km"]
        self.assertAlmostEqual(planned, 56.9, delta=0.1)

    def test_range_follows_from_the_battery(self):
        usable = 0.8 * 240 - P["air_hover_kwh"]
        self.assertAlmostEqual(P["air_max_km"], usable / P["air_cruise_kwh_per_km"], delta=1)


class Rules(unittest.TestCase):
    """The chain-building and choosing rules of section 4.3, on made-up places."""

    def test_energy_rule_defaults_to_hypersonic_below_12000_km(self):
        self.assertEqual(BY_ID["1"].default.vehicle, "HX5")     # 9,707 km: SP-1 only when urgent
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
        clinic = tm.Place("Clinic", 2.6, 37.6, guideway=False)              # about 110 km
        chains = tm.build_ground_chains(village, clinic, P, [])
        ground = next(c for c in chains if c.option == "pod_ground")      # a grid trunk exists
        air = next(c for c in chains if c.option == "pod_air")            # and the hop saves >= 5 min
        self.assertGreaterEqual(ground.minutes - air.minutes, P["air_min_saving_min"])
        no_trunk = dict(P, trunk_max_km=100)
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
