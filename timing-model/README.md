# Timing model: door to door, 2026 against 2075

This small program checks the headline claim of *Door to Destination*. The claim: the far side of the planet takes **17–40 hours** door to door today and takes **about 3–5 hours** in 2075.

It rebuilds every 2075 journey from first principles. It uses:

- the straight-line distance between real coordinates;
- the leg rules of the system plan;
- the timing and energy parameters, each listed below with its tag.

The model is the single source of truth for the entry's door-to-door times and energy. The project bible (§4) and the white papers quote its output, and the validation checks that the output still matches those figures. You can change any number and run it again to see what moves.

## Run it

You need Python 3.8 or later. The model uses only the standard library. Install `matplotlib` if you want the chart; everything else runs without it.

```
python run.py                 # results table, validation, chart -> output/
python run.py --pair 1        # minute-by-minute itinerary, Őrség village -> Singapore
python run.py --pair 1 --option hx5_trieste   # one particular chain
python run.py --occupants 2   # two people share each pod instead of four
python run.py --list          # the 12 city pairs
python -m unittest discover -s tests -v       # the tests
```

`run.py` writes these files:

- `output/results.csv` and `output/results.md`: the 2026 and 2075 times for each pair, the speed-up, the chosen chain and the energy per passenger. The Markdown file also holds every check against the reference figures.
- `output/journeys_2026_vs_2075.png`: the comparison chart. It uses the papers' palette, and every label is 11 pt or larger.

`run.py` exits with code 1 if any check fails.

## Results (as produced by `python run.py`)

| | 2026 | 2075, fastest chain | 2075, energy-rule default |
|---|---|---|---|
| Median of the 12 pairs | **31 h 25** | **3 h 24** | 3 h 34 |
| Range | 17 h 04 – 39 h 36 | 2 h 33 – 4 h 52 | 2 h 33 – 5 h 11 |
| Őrség village (HU) → Singapore | 17 h 04 | **3 h 14** (SP-1 spaceplane) | 5 h 11 (HX-5 hypersonic) |
| London → Sydney | 27 h 35 | **2 h 52** (SP-1) | same |

All 12 pairs, with each leg in minutes, are in `output/results.md`.

The design behind these figures:

- **The high-speed road:** each pod rides on its own built-in maglev (see "High-speed road" below).
- **The air hop:** the pod flies on retractable roof rotors (see "Air hop" below).

The project's first figures were built with coupled 12-pod trains and ducted fans: 3 h 20 for Őrség → Singapore, 3 h 01 for London → Sydney and a median of about 3 h 30. They are superseded. The current design is a few minutes faster on every chain that uses the high-speed road or an air hop.

## High-speed road: the pod's own maglev

The high-speed road is a multi-lane maglev highway with a merge lane, a full-speed lane at 550 km/h and an exit lane.

- **Each pod levitates on its own maglev.** It carries passive Halbach-array magnet skids (about 35–50 kg) under its floor.
- **The wheels retract once it lifts,** above about 50 km/h.
- **The track's linear motor drives it.**
- **Pods run individually,** a few metres apart in virtual platoons. Nothing is driven onto, locked or coupled.

A leg takes `overhead + d / 550 × 60` minutes. The overhead is built from these steps:

| Step | Minutes | Tag |
|---|---:|---|
| From the street up the port ramp to the merge lane, on wheels at about 50 km/h | 1.0 | [P] |
| Merge lane: lift on the skids at 50 km/h, wheels retract, speed up to 550 km/h at 0.12 g | 0.89 | [C] |
| Speed trim and merge into the gap the Hive booked in the full-speed lane | 0.5 | [P] |
| Exit lane: slow from 550 km/h at 0.12 g, touch down at 50 km/h | 0.89 | [C] |
| Wheels down, down the exit ramp and out to the street | 1.0 | [P] |
| **Overhead per high-speed road leg** | **4.3** | The superseded coupled-train rule used 9 |

Each speed change costs (v − v₀)² / (2 a v) against cruising the same distance, with v = 550 km/h, v₀ = 50 km/h and a = 0.12 g. That gives 0.89 minutes.

Energy per pod-km at 550 km/h, taken from the grid. The model uses the same physics and inputs as the digital twin (`twin/`, job J35):

```
E = ( ½ ρ CdA_eff v²  +  m g / (L/D)mag  +  F_other ) / η_LSM
      aerodynamic         magnetic drag of    other        linear-motor
      drag                the Halbach skids   losses       efficiency
```

These are the inputs, all for a Five Air pod with its wheels retracted:

- ρ = 1.225 kg/m³ [F];
- CdA = 0.45 m² for one pod alone [S];
- m = 1,700 kg [S]. The take-off mass is held, and the 35–50 kg of skids are traded against payload (bible §10);
- (L/D)mag = 200 for passive Halbach skids at 550 km/h [S];
- F_other = 20 N [S];
- η_LSM = 0.85 [S].

Passive skids need no levitation power. At 550 km/h a lone pod meets 6,433 N of aerodynamic drag and 83 N of magnetic drag, so the air dominates.

**Drafting in a virtual platoon (the twin's curve [S]).** A trailing pod's drag is r = 1 − 0.733 · exp(−gap / 5.5 m) times a lone pod's. The leader gets no benefit.

| Case | Drag area per pod | kWh per pod-km | Tag |
|---|---:|---:|---|
| Solo: one pod alone in the lane (`--maglev-energy solo`) | 0.45 m² | **2.14** | [C] from [S] inputs |
| Virtual platoon (the default): 12 pods, 6 m gaps, each trailing pod saving 24.6% | 0.351 m² | **1.66** | [S] |
| Same platoon with 3 m gaps (40% saving) | 0.285 m² | 1.32 | [S]; needs about 5 ms brake latency |
| For reference: the old coupled, faired 12-pod train, drag only | 0.1475 m² | 0.69 | Superseded |

- **Why 6 m by default.** The gap is set above the safe gap under the twin's equal-braking rule: v × 20 ms + 2 m, which is 5.1 m at 550 km/h.
- **The 3 m option** is a one-parameter change (`hs_platoon_gap_m`). It is for the producer to choose.
- **Times do not depend on the gap.** It changes only energy.
- **Unmeasured inputs.** The drafting curve, the magnetic lift-to-drag ratio of 200 and the 0.45 m² drag area are assumptions, not measured values.
- **Inductive charging is not counted.** The track also charges the pod by induction while it cruises. That is energy delivered to the pod's battery, not energy used to move it.

## Air hop: retractable roof rotors

The pod flies on four arms that swing out of two flush roof rails. Each arm carries a coaxial pair of open rotors, so there are no duct rings and nothing on the pod's sides. The design comes from the bible (§3) and the roof-rotor design note.

The time and energy of a hop match the digital twin's full simulation (`twin/`, job J56). That simulation runs from Hive clearance to the rotors stowed on the pad. A hop takes `overhead + d / 250 × 60` minutes, and the overhead is built from these steps:

| Step | Seconds | Tag |
|---|---:|---|
| Hive clearance | 8 | [P] |
| Roof rotors deploy: doors open, arms swing out and up, rotors spin up | 9 | [P] |
| Vertical climb to 150 m at 5 m/s | 30 | [P] |
| Transition to 250 km/h at 0.2 g, climbing on to 450 m: time lost against cruising the same distance, v / (2a) | 17.7 | [C] |
| Slow down at 0.15 g, 300 m approach at 20 km/h, vertical landing: time lost against cruising | 69.7 | [C] (twin) |
| Rotors fold and stow into the roof troughs | 10 | [P] |
| **Overhead per air hop** | **144 s = 2.41 min** | The superseded ducted-fan rule used 4 min |

Energy per hop, Five Air, from the battery:

```
E = 16.3 kWh (2 min of hover: 450 kW shaft / 0.92)  +  3.24 kWh (climb to 450 m, transition)  +  1.353 kWh/km x d
```

| Figure | Roof rotors (model = twin) | Superseded ducted design |
|---|---:|---:|
| Hover power, shaft | about 450 kW | 518 kW |
| 30 km hop: time | **9.6 min** | 11.2 min |
| 30 km hop: energy | **60.1 kWh** (56.9 planned, without the climb to 450 m) | 44.6 kWh |
| Cruise at 250 km/h | 1.353 kWh/km [C] (1.08 optimistic [P]) | 0.91 kWh/km |
| Planning range, 20% reserve | **130 km** (163 optimistic) | 180 km |

- **The cruise figure is higher than the old one.** A wingless pod has to keep its rotors lifting. Its body carries only about 19% of the weight, so the old 0.5–1.0 kWh/km is not reachable at 250 km/h (roof-rotor design §2.5).
- **The planning range is (0.8 × 240 kWh − 16.3 kWh) / 1.353 kWh/km = 130 km.** This planning figure leaves out the 3.24 kWh climb, as the twin does. The model uses it as the longest single air hop.
- **Where a hop beats a grid trunk.** With a 2.4-minute overhead, a hop beats a 250 km/h grid trunk by the 5 minutes the plan requires once the trip is longer than about 95 km. Shorter trips stay on the ground wherever a trunk or road exists.

## What it computes

1. **Distance.** It takes the great-circle (haversine) distance between coordinates on a sphere of radius 6,371 km.
   - Road, grid-trunk and high-speed-road legs are 1.15 times the straight line.
   - Air hops and aircraft fly the straight line.
   - The exceptions are listed per route in `data/routes.csv`: the long way round, sea waypoints, or an ocean route factor.
2. **Legs.** These are the formulas of the system plan (§4.1–4.2). Times are in minutes and distances `d` in km.

   | Leg | Time |
   |---|---|
   | Door | 3 |
   | City streets | d / 40 × 60. A city-centre door to a high-speed road port takes a default 6 |
   | Grid trunk (T) | 4 + d / 250 × 60 |
   | Pod air hop (A) | 2.41 + d / 250 × 60, at most 130 km (see "Air hop" above) |
   | High-speed road on the pod's own maglev (H) | 4.3 + d / 550 × 60 (see "High-speed road" above) |
   | Airport | 20 out, 10 in |
   | Spaceport ("Gate") | 45 out, 22 in. A sea platform reached by air hop takes 15 in |
   | QSA-2075 supersonic | 25 + d / 1,807 × 60 over sea; 25 + d / 1,220 × 60 over land |
   | HX-5 hypersonic | 43 + d / 5,382 × 60, plus subsonic stretches at 900 km/h |
   | SP-1 spaceplane | 25 + d / 1,000. Beyond 20,000 km: 45 + (d − 20,000) × 2.25 / 1,000 |

3. **Access legs (how a door reaches a hub).** For each end, the model times every allowed way and keeps the fastest:
   - city streets, up to 50 km;
   - grid trunk, for 15–150 km;
   - city streets plus high-speed road, for 50–1,500 km, where both ends are on the guideway network;
   - a pod air hop, from a village to a high-speed road port within 130 km, or out to a sea platform that is reached only by air.

   Air mode is used only if it saves at least 5 minutes, or if there is no ground way (§4.3).
4. **Chains.** A chain is: door → access → departure handling → flight → arrival handling → access → door.
   - **Listed chains.** Each long-haul option in `data/routes.csv` is built. These are the SP-1 and HX-5 flights between named Gates and hubs that the plan lists, including its alternatives.
   - **Automatic chains.** Pod-only chains are added up to 1,500 km. A QSA chain is added between the airports each end reaches fastest, for 500–6,000 km. None of the 12 pairs is short enough for either.
5. **Choice (the Hive's energy rule, §4.3).** The model starts from the lowest-energy chain and switches to a faster one only if it saves at least 15% of the door-to-door time.
   - The SP-1 is offered by default only above 12,000 km, or when no hypersonic chain exists.
   - Below 12,000 km it is the "urgent" option.
   - The model reports both:
     - the **fastest** chain, which is the headline number;
     - the **default** chain, which is what the Hive offers first.
6. **Energy per passenger.**
   - Pod energy (road, trunk, maglev, hover and cruise, and the 25 km spaceport spurs) is divided by the number of people in the pod.
   - Aircraft energy is per seat, on a seat-km basis. The full-flight share is given as an upper bound: up to about 156 MWh for an SP-1 seat; about 166 MWh on the longest way round, where the seat-km figure is the higher one.

The 2026 side is not modelled. It is the sum of the real itinerary's parts, listed in `data/pairs.csv`:

- the trip to the airport;
- 2 h before departure;
- the scheduled flights;
- the connections;
- 1 h on arrival;
- the transfer to the centre.

## Validation against the reference figures

The reference is the project bible, §4 (25 November 2026). It quotes this model's output, and the papers use the same figures. The validation is therefore a regression check: if a parameter or data file changes, it shows which quoted figure moves.

| Check | Model | Reference | Status |
|---|---|---|---|
| Őrség → Singapore, SP-1 | 3 h 14 | 3 h 14 | pass |
| Őrség → Singapore, HX-5 (energy-rule default) | 5 h 11 | 5 h 11 | pass |
| Őrség → Singapore, cautious corridor (Pontus Gate) | 4 h 37 | 4 h 37 | pass |
| London → Sydney | 2 h 52 | 2 h 52 | pass |
| The other 10 pairs, every listed option, every 2026 total | — | — | pass |
| Median, 2026 | 31 h 25 | 31 h 25 | pass |
| Median, 2075, fastest chain | 3 h 24 | 3 h 24 | pass |
| Median, 2075, energy-rule default | 3 h 34 | 3 h 34 | pass |
| Air hop 30 km | 9.6 min, 60.1 kWh | 9.6 min, about 57–60 kWh | pass |
| Maglev energy | 2.14 solo, 1.66 platoon kWh per pod-km | 2.14, 1.66 | pass |
| SP-1 seat energy, Őrség → Singapore | 78.2 MWh, up to 156 MWh | 78–156 MWh | pass |
| HX-5 seat energy, Őrség → Singapore | 18.1 MWh | about 18 MWh | pass |
| Pod legs, Őrség → Singapore, 4 aboard | 181 kWh per passenger | about 181 kWh | pass |

The run gives **51 PASS**. A PASS is within ±2 minutes (energy within ±5%). `validation.py` holds the reference figures, and `data/pairs.csv` and `data/routes.csv` hold the reference times.

This model found two slips in the first published figures. Both were corrected:

- **Cape Town → Honolulu, 2026.** The total was published as 33 h 09, but its own parts add up to 33 h 34 (0:25 + 2:00 + 29:44 + 1:00 + 0:25). The 2026 median does not change.
- **Őrség → Singapore by HX-5.** It was published as 5 h 27. The plan's last leg, from Changi to the city, was 19 minutes, but by the plan's own rules a 20 km grid-trunk ride takes 9 minutes.

Points that the tables do not show:

- **SP-1 seat energy** is up to about 156 MWh, and about 166 MWh on the longest way round (New York → Perth, Buenos Aires → Tokyo). On those routes the seat-km figure is above the 156 MWh full-flight figure, and the model reports the higher number.
- **Ushuaia → Anchorage** is 4 h 25. The plan first gave 4 h 23. The real Anchorage airport position gives 8 km of streets to downtown, which takes 12 minutes.
- **Cape Town → Honolulu by HX-5 direct** is 5 h 16. This is an alternative, not the headline. The plan first gave 5 h 08 without legs.

## Assumptions and their tags

Tags: **[F]** fact (2026, sourced); **[C]** calculated in the project dossiers from other figures; **[P]** projection for 2075; **[S]** speculation. "GSP" is the entry's global system plan. "HXD" is its "Hypersonic and spaceplanes" engineering dossier.

### Parameters (`data/parameters.json`)

| Parameter | Value | Unit | Tag | Source and note |
|---|---|---|---|---|
| `earth_radius_km` | 6,371 | km | [F] | Mean Earth radius; haversine great-circle distance |
| `door_min` | 3 | min | [P] | GSP 4.1. Pod is at the door as booked; boarding and bags into the cassette |
| `route_factor` | 1.15 | x | [P] | GSP 4.1. Road, grid trunk and high-speed road distance = straight line x 1.15. Air hops and aircraft use the straight line |
| `local_road_speed_kmh` | 40 | km/h | [P] | GSP 4.1. Average on city streets |
| `road_max_km` | 50 | km | [P] | GSP 3.3. Longest leg a pod drives on ordinary roads; longer legs use grid trunk, high-speed road or air |
| `city_streets_min` | 6 | min | [P] | GSP 4.1. Default city-street time between a city-centre door and the high-speed road port |
| `trunk_ramp_min` | 4 | min | [P] | GSP 4.1. Grid trunk on- and off-ramps |
| `trunk_speed_kmh` | 250 | km/h | [P] | GSP 4.1 |
| `trunk_min_km` | 15 | km | [P] | GSP 3.2. Grid trunks serve 15–150 km city and airport links |
| `trunk_max_km` | 150 | km | [P] | GSP 3.2 |
| `air_clearance_s` | 8 | s | [P] | Twin `clearanceTimeS`; bible: under 10 s |
| `air_deploy_s` | 9 | s | [P] | Roof-rotor design 3.2 / twin. Doors, arms out and up, spin-up (ducted: about 20 s) |
| `air_vertical_climb_s` | 30 | s | [P] | Twin: 150 m lift column at 5 m/s |
| `air_transition_accel_g` | 0.2 | g | [P] | Twin `transitionAccelG`. 0 → 250 km/h; time lost v/(2a) = 17.7 s [C] |
| `air_approach_landing_s` | 69.7 | s | [C] | Twin simulation: slowing at 0.15 g, 300 m approach, vertical landing, net of distance covered |
| `air_stow_s` | 10 | s | [P] | Roof-rotor design 3.3 / twin. The hop ends on the pad. Overhead per hop: 144 s = 2.41 min [C], replacing 4 |
| `air_cruise_kmh` | 250 | km/h | [P] | GSP 1.5 |
| `air_max_km` | 130 | km | [C] | Twin `airRangeKm` / bible 3. (0.8 × 240 − 16.3) / 1.353 = 130 km, Five Air with a 20% reserve (was 180) |
| `air_min_saving_min` | 5 | min | [P] | GSP 4.3. Air mode only if it saves at least this much, or there is no road |
| `hs_port_ramp_in_min` | 1.0 | min | [P] | Bible 3 (own maglev). Street to the merge lane up the port ramp, on wheels |
| `hs_liftoff_kmh` | 50 | km/h | [P] | Bible 3. The skids lift the pod and the wheels retract above this speed; touch-down at the same speed |
| `hs_lane_accel_g` | 0.12 | g | [P] | GSP 4.1 / twin. Merge and exit lanes; each speed change costs (v − v₀)²/(2av) = 0.89 min [C] |
| `hs_merge_min` | 0.5 | min | [P] | Speed trim and merge into the booked gap in the full-speed lane |
| `hs_exit_touchdown_min` | 1.0 | min | [P] | Wheels down, exit ramp, out to the street. Overhead per leg: 1.0 + 0.89 + 0.5 + 0.89 + 1.0 = 4.3 min [C], replacing the coupled-train 9 min |
| `hs_speed_kmh` | 550 | km/h | [P] | GSP 3.2 |
| `hs_min_km` | 50 | km | [P] | GSP 3.3 |
| `hs_max_km` | 1,500 | km | [P] | GSP 3.2. Guideways link neighbouring cities 100–1,500 km apart |
| `airport_departure_min` | 20 | min | [P] | GSP 4.1. Pod docks at the aircraft bridge; no check-in, security or baggage hall |
| `airport_arrival_min` | 10 | min | [P] | GSP 4.1 |
| `spaceport_departure_min` | 45 | min | [P] | GSP 4.1. Spur to the spaceplane stand 7, board by bridge and strap in 15, close-out and count 20, margin 3 (the SP-1 is a winged runway spaceplane) |
| `spaceport_arrival_min` | 22 | min | [P] | GSP 4.1. Runway landing and taxi to the stand, made safe 8, out to the pod 7, spur back 7 |
| `platform_arrival_min` | 15 | min | [P] | GSP 4.1. Sea platform reached only by air hop |
| `spaceport_spur_km` | 25 | km | [P] | HXD. Spur from the terminal to the spaceplane stands; its time is inside the handling minutes, its energy is counted |
| `qsa_fixed_min` | 25 | min | [C] | GSP 4.2. Fitted to the dossier's London–New York 3.5 h |
| `qsa_sea_kmh` | 1,807 | km/h | [C] | GSP 4.2. Mach 1.7 at 17 km |
| `qsa_land_kmh` | 1,220 | km/h | [C] | GSP 4.2. Mach 1.15 cut-off over land |
| `qsa_min_km` | 500 | km | [P] | GSP 4.2 |
| `qsa_max_km` | 6,000 | km | [P] | HXD |
| `qsa_land_fraction_default` | 1.0 | — | [P] | This model. Share of an automatic QSA route flown over land (cautious: all of it) |
| `hx5_fixed_min` | 43 | min | [C] | GSP 4.2. Fitted to the dossier's London–Tokyo 2.5 h and London–Sydney 3.9 h |
| `hx5_cruise_kmh` | 5,382 | km/h | [C] | GSP 4.2. Mach 5 at 26 km |
| `hx5_subsonic_kmh` | 900 | km/h | [P] | GSP 4.2. Where Mach 5 is not allowed (over land) |
| `hx5_route_factor_ocean` | 1.03 | x | [P] | GSP 4.2. Flown / straight line on ocean and polar routes (plan range 1.03–1.05; lower bound used) |
| `sp1_fixed_min` | 25 | min | [C] | GSP 4.2. 25 + d/1,000 for 5,000–20,000 km; fitted to London–Sydney 42 min and antipodal 45 min |
| `sp1_km_per_min` | 1,000 | km/min | [C] | GSP 4.2 |
| `sp1_long_fixed_min` | 45 | min | [C] | GSP 4.2. Beyond 20,000 km |
| `sp1_long_min_per_1000km` | 2.25 | min | [C] | GSP 4.2 |
| `sp1_long_break_km` | 20,000 | km | [C] | GSP 4.2 |
| `sp1_offer_threshold_km` | 12,000 | km | [P] | GSP 4.3 / HXD. Below this the SP-1 is the urgent option when a hypersonic chain exists |
| `energy_rule_saving` | 0.15 | share | [P] | GSP 4.3. Lowest-energy chain unless a faster one saves at least 15% |
| `pod_occupants` | 4 | people | [P] | GSP 5a. People sharing one pod (`--occupants`) |
| `road_kwh_per_km` | 0.2 | kWh per pod-km | [P] | AERO X-75 spec / GSP 1.4 |
| `trunk_kwh_per_km` | 0.3 | kWh per pod-km | [P] | GSP 5a |
| `hs_energy_case` | platoon | solo or platoon | [S] | Which maglev energy figure the chains use (`--maglev-energy`) |
| `hs_air_density_kgm3` | 1.225 | kg/m³ | [F] | Sea-level standard atmosphere |
| `hs_cda_solo_m2` | 0.45 | m² | [S] | Five Air pod drag area, wheels retracted (AERO X-75 spec; not CFD-verified) |
| `hs_platoon_size` | 12 | pods | [S] | Pods a few metres apart in the full-speed lane (virtual platoon) |
| `hs_platoon_gap_m` | 6 | m | [P] | Twin `platoonGapM`. Above the safe gap v × 20 ms + 2 m = 5.1 m; 3 m needs about 5 ms brake latency |
| `hs_pod_length_m` | 5.5 | m | [S] | Twin `podLengthM` (Five Air); length scale of the drafting curve |
| `hs_draft_zero_gap_ratio` | 0.267 | — | [S] | Twin `draftCoupledRatio`. r = 1 − (1 − 0.267) exp(−gap / 5.5 m): 24.6% saving at 6 m |
| `hs_pod_mass_kg` | 1,700 | kg | [S] | Twin / bible §10: take-off mass held; skids traded against payload |
| `hs_other_losses_n` | 20 | N | [S] | Twin: other running losses |
| `hs_magnetic_lift_to_drag` | 200 | — | [S] | Passive Halbach skids at 550 km/h (assumed); magnetic drag = weight / 200 = 83 N |
| `hs_lsm_eff` | 0.85 | — | [S] | Track linear motor, grid to thrust (twin `waysideMotorEff`). Result: 2.14 kWh per pod-km solo, 1.66 in a 12-pod platoon at 6 m [C]; the old train figure was 0.69 |
| `air_hover_kwh` | 16.32 | kWh per flight | [C] | Twin `hoverBudgetKWh`. 2 min of hover at about 490 kW from the battery (450 kW shaft); was 17.3 at 518 kW |
| `air_climb_transition_kwh` | 3.24 | kWh per flight | [C] | Twin simulation: climb from 150 m to the 450 m cruise height and the transition (simulated minus planned hop) |
| `air_cruise_kwh_per_km` | 1.353 | kWh per pod-km | [C] | Twin `airEnergyPerKm` / roof-rotor design 2.5. 250 km/h, rotors tilted 11°, from the battery (1.08 optimistic [P]); was 0.91 |
| `qsa_kwh_per_seat_km` | 1.15 | kWh per seat-km | [C] | HXD. Hydrogen energy at the hub |
| `hx5_kwh_per_seat_km` | 1.58 | kWh per seat-km | [C] | HXD |
| `sp1_kwh_per_seat_km` | 7.8 | kWh per seat-km | [C] | HXD |
| `qsa_kwh_per_seat_full` | 6,900 | kWh per seat | [C] | HXD. A full flight's energy divided by its seats (upper bound) |
| `hx5_kwh_per_seat_full` | 31,500 | kWh per seat | [C] | HXD |
| `sp1_kwh_per_seat_full` | 156,000 | kWh per seat | [C] | HXD. Up to about 156 MWh; about 166 MWh on the longest way round |
| `city_kwh_per_resident_day` | 13.35 | kWh per resident per day | [C] | Bible §4 and §9: city balance about 13.3–13.4 GWh/day for 1 million people (with roof-rotor air hops; 12.9 before, 9.46 the 2026 baseline). Used only to express seat energy as years of one resident's share |

### Places, hubs and routes

- **City coordinates** (`data/pairs.csv`) [F]: the usual centre coordinates of each city.
  - "Door" means the city centre.
  - Őrség is the village of Őriszentpéter.
  - Each place carries two flags: on the guideway network or not, and rural or not [P].
- **Hubs** (`data/hubs.csv`): the 28 spaceport Gates and 27 coastal hypersonic hubs of the plan (§4.4), plus one regional high-speed road port. All 2075 positions are speculation [S] and approximate, though 19 Gate sites exist today as launch or test ranges.
  - The flags (sea platform, reached by air hop, on the guideway) come from the plan's text.
  - Two of them carry the plan's own chain choices:
    - the Konkan Sea Gate is linked ashore by grid trunk, not guideway;
    - the Riau Gate (Bintan island) has no guideway.
- **Routes** (`data/routes.csv`) [S]: which Gates and hubs each pair flies between, and how. The options are:
  - the great circle;
  - the long way round, when the short route leaves over land;
  - sea waypoints, for the HX-5 from Trieste;
  - an ocean route factor;
  - a 5-minute allowance for a launch corridor over land.

## Limits (read before quoting a number)

- **Schedules.** Every 2075 time assumes the booking is timed to a departure.
  - That is fair for pods and high-speed roads, which run on demand.
  - It is generous for the SP-1: a reference airport has about two spaceplane departures a day.
  - Small hubs (Keflavík, Ushuaia, Anchorage) would see a few hypersonic flights a week.
  - Add the wait for the next departure when a traveller cannot choose the hour.
- **Launch corridors are speculation.** The spaceplane times for Őrség → Singapore, Nairobi → Vancouver and Los Angeles → Mumbai assume corridors that leave over land. The model shows the cautious alternatives where the plan gives them:
  - Pontus Gate: 4 h 37;
  - the long way round, Los Angeles → Mumbai: 3 h 10.
- **No coastline data.** The model does not know where the sea is.
  - Hypersonic routes over sea and launch directions are inputs, not computed.
  - Pod-only chains are generated only up to 1,500 km, on the assumption that there is a land link.
- **Hub choice.** For the 12 pairs, the departure and arrival Gates or hubs come from the plan; the model does not search every hub in the world for them. Access to those hubs is chosen by rule.
- **2026 data.**
  - All flight times come from one timetable aggregator (Flightmapper, northern-winter 2026/27, read on 23 Nov 2026).
  - Ground transfers and security counts are estimates.
  - Connections touching North America carry ±1 h, because of the clock change.
  - Some routes (pairs 5 and 10) probably need separate tickets.
- **Energy.**
  - Aircraft figures are the dossiers' calculations for assumed 2075 vehicles [C from A].
  - Pod figures assume the Five Air pod and an 800 Wh/kg battery [S].
  - Hypersonic and rocket climate effects, such as high-altitude water vapour, are not modelled.
- **Nothing here is validated engineering.** The model checks that our numbers are consistent with our stated assumptions. It does not prove the assumptions.

## Sources

**2026 itineraries.** Flightmapper route and flight pages, accessed 23 Nov 2026. The URLs for each pair are in `data/pairs.csv` (column `sources_2026`) and are printed by `python run.py --pair N`. The Őrség drive time comes from a Vienna-airport shuttle site.

**2075 rules and figures.** These are the entry's own planning documents:

- Global system plan: the three-mode pod, the network, the timing model (§4), the twelve pairs (§4.5) and the worked journeys (§5).
- The engineering dossier "Hypersonic and spaceplanes": QSA-2075, HX-5 and SP-1 speeds, ranges and energy per seat.
- The AERO X-75 pod specification.

Those documents cite their own public sources, for example:

- ESA LAPCAT, for a 300-seat Mach 5 airliner;
- NASA's acceleration technical brief, for passenger g limits;
- the US Rocket Cargo programme;
- DOE electrolysis targets.

## Files

```
run.py              command line: table, validation, chart, itineraries
timing_model.py     the model (distance, legs, access, chain builder, energy rule)
validation.py       published numbers and the explained differences
chart.py            the PNG chart (matplotlib, optional)
data/pairs.csv      12 city pairs: coordinates and the 2026 itinerary parts, with sources
data/hubs.csv       Gates, hypersonic hubs and a high-speed road port: coordinates and flags
data/routes.csv     long-haul flight options per pair
data/parameters.json  every timing and energy parameter, with unit, tag and source
tests/test_model.py unittest suite (python -m unittest discover -s tests -v)
output/             written by run.py
```
