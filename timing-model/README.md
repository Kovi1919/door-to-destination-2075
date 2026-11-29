# Timing model: door to door, 2026 against 2075

This small program checks the headline claim of *Door to Destination*. The claim: the far side of the planet takes **18–40 hours** door to door today and takes **about 2–5 hours** in 2075.

It rebuilds every 2075 journey from first principles. It uses:

- the straight-line distance between real coordinates;
- the leg rules of the system plan;
- the timing and energy parameters, each listed below with its tag.

The model is the single source of truth for the entry's door-to-door times and energy. The project bible (§4) and the white papers quote its output, and the validation checks that the output still matches those figures. You can change any number and run it again to see what moves.

## Run it

You need Python 3.8 or later. The model uses only the standard library. Install `matplotlib` if you want the chart; everything else runs without it.

```
python run.py                 # results table, validation, chart -> output/
python run.py --pair 1        # minute-by-minute itinerary, Csorvás -> Singapore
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
| Median of the 12 pairs | **31 h 25** | **2 h 34** | 2 h 44 |
| Range | 18 h 28 – 39 h 36 | 1 h 50 – 3 h 31 | 1 h 50 – 4 h 46 |
| Csorvás (HU) → Singapore | 18 h 28 | **3 h 05** (SP-1 spaceplane, Adriatic Gate) | 4 h 45 (HX-5 hypersonic from Sofia) |
| London → Sydney | 27 h 35 | **2 h 34** (SP-1) | same |

All 12 pairs, with each leg in minutes, are in `output/results.md`.

The design behind these figures:

- **The high-speed road:** each pod rides on its own built-in maglev (see "High-speed road" below).
- **The air hop:** the pod flies on retractable roof rotors (see "Air hop" below).

The project's first figures were built with coupled 12-pod trains and ducted fans: 3 h 20 for pair 1 (then from Őrség), 3 h 01 for London → Sydney and a median of about 3 h 30. They are superseded. The current design is a few minutes faster on every chain that uses the high-speed road or an air hop.

## High-speed road: the pod's own maglev

The high-speed road is a multi-lane maglev highway with a merge lane, a full-speed lane at 600 km/h (550 until J105) and an exit lane.

- **Each pod levitates on its own maglev.** It carries passive Halbach-array magnet skids (about 35–50 kg) under its floor.
- **The wheels retract once it lifts,** above about 50 km/h.
- **The track's linear motor drives it.**
- **Pods run individually,** at a **2-second headway** in the full-speed lane (bible §14, 26 Nov 2026): about 333 m apart at 600 km/h, with block braking, so one lane carries **1,800 pods an hour** [C]. Nothing is driven onto, locked or coupled.
- **Close-gap platooning is a later upgrade only** (6 m gaps, drafting), **if trials prove it** [S]. It is kept below as an option (`--maglev-energy platoon`), not the baseline.

A leg takes `overhead + d / 600 × 60` minutes. The overhead is built from these steps:

| Step | Minutes | Tag |
|---|---:|---|
| From the street up the port ramp to the merge lane, on wheels at about 50 km/h | 1.0 | [P] |
| Merge lane: lift on the skids at 50 km/h, wheels retract, speed up to 600 km/h at 0.12 g | 0.99 | [C] |
| Speed trim and merge into the gap the Hive booked in the full-speed lane | 0.5 | [P] |
| Exit lane: slow from 600 km/h at 0.12 g, touch down at 50 km/h | 0.99 | [C] |
| Wheels down, down the exit ramp and out to the street | 1.0 | [P] |
| **Overhead per high-speed road leg** | **4.5** | The superseded coupled-train rule used 9 |

Each speed change costs (v − v₀)² / (2 a v) against cruising the same distance, with v = 600 km/h, v₀ = 50 km/h and a = 0.12 g. That gives 0.99 minutes (0.89 at 550).

Energy per pod-km at 600 km/h, taken from the grid. The model uses the same physics and inputs as the digital twin (`twin/`, job J35):

```
E = ( ½ ρ CdA_eff v²  +  m g / (L/D)mag  +  F_other ) / η_LSM
      aerodynamic         magnetic drag of    other        linear-motor
      drag                the Halbach skids   losses       efficiency
```

These are the inputs, all for a Five Air pod with its wheels retracted:

- ρ = 1.225 kg/m³ [F];
- CdA = 0.45 m² for one pod alone [S];
- m = 1,700 kg [S]. The take-off mass is held, and the 35–50 kg of skids are traded against payload (bible §10);
- (L/D)mag = 200 for passive Halbach skids at running speed [S];
- F_other = 20 N [S];
- η_LSM = 0.85 [S].

Passive skids need no levitation power. At 600 km/h a lone pod meets 7,656 N of aerodynamic drag (6,433 N at 550) and 83 N of magnetic drag, so the air dominates.

**Baseline: solo energy.** At a 2-second headway the pods are about 333 m apart, far beyond any wake, so every pod pays the full solo drag: **2.54 kWh per pod-km, about 1,520 kW at 600 km/h** [C] (2.14 kWh per pod-km, 1,180 kW at 550). This is what the chains use.

**Later upgrade only: drafting in a close-gap virtual platoon (the twin's curve [S]).** If trials prove it, pods could close up to a few metres. A trailing pod's drag is then r = 1 − 0.733 · exp(−gap / 5.5 m) times a lone pod's. The leader gets no benefit.

| Case | Drag area per pod | kWh per pod-km | Tag |
|---|---:|---:|---|
| **Baseline:** solo, 2 s headway (about 333 m), the default | 0.45 m² | **2.54** | [C] from [S] inputs |
| Later upgrade, if trials prove it: 12 pods, 6 m gaps, each trailing pod saving 24.6% (`--maglev-energy platoon`) | 0.351 m² | 1.97 | [S] |
| Same later upgrade with 3 m gaps (40% saving) | 0.285 m² | 1.56 | [S]; needs about 5 ms brake latency |
| For reference: the old coupled, faired 12-pod train at 550 km/h, drag only | 0.1475 m² | 0.69 | Superseded |

- **Why 2 s and not 6 m.** Two of three final judges found 6 m gaps at 550 km/h not credible (26 Nov 2026). A 2-second headway lets each pod stop on its own block braking, as Paper 1 states.
- **The later upgrade's gap** would be set above the safe gap under the twin's equal-braking rule: v × 20 ms + 2 m, which is 5.3 m at 600 km/h (5.1 at 550); hence 6 m (`hs_platoon_gap_m`). It is [S] until trials prove it.
- **Times do not depend on the spacing.** It changes only energy (and lane capacity). Moving from the 6 m platoon to the 2 s headway changed no trip time; the pair 1 pod legs (then from Őrség) rose from about 181 to about 225 kWh per passenger.
- **Unmeasured inputs.** The drafting curve, the magnetic lift-to-drag ratio of 200 and the 0.45 m² drag area are assumptions, not measured values.
- **Inductive charging is not counted.** The track also charges the pod by induction while it cruises. That is energy delivered to the pod's battery, not energy used to move it.

## Air hop: retractable roof rotors

The pod flies on four arms that swing out of two flush roof rails. Each arm carries a coaxial pair of open rotors, so there are no duct rings and nothing on the pod's sides. The design comes from the bible (§3) and the roof-rotor design note.

The time and energy of a hop match the digital twin's full simulation (`twin/`, job J56). That simulation runs from Hive clearance to the rotors stowed on the pad. A hop takes `overhead + d / v × 60` minutes. Since J105, v depends on the hop's length (see "Two-speed rule" below): 250 km/h, or 350 km/h for hops of 60 to 105 km. The overhead is built from these steps:

| Step | Seconds | Tag |
|---|---:|---|
| Hive clearance | 8 | [P] |
| Roof rotors deploy: doors open, arms swing out and up, rotors spin up | 9 | [P] |
| Vertical climb to 150 m at 5 m/s | 30 | [P] |
| Transition to 250 km/h at 0.2 g, climbing on to 450 m: time lost against cruising the same distance, v / (2a). To 350 km/h: 24.8 s | 17.7 | [C] |
| Slow down at 0.15 g, 300 m approach at 20 km/h, vertical landing: time lost against cruising | 69.7 | [C] (twin) |
| Rotors fold and stow into the roof troughs | 10 | [P] |
| **Overhead per air hop** | **144 s = 2.41 min** (151 s = 2.52 min at 350 km/h) | The superseded ducted-fan rule used 4 min |

Energy per hop, Five Air, from the battery:

```
E = 16.32 kWh (2 min of hover: 450 kW shaft / 0.92)  +  3.24 kWh (climb to 450 m, transition)  +  1.3527 kWh/km x d   (x 1.24 at 350 km/h)
```

| Figure | Roof rotors (model = twin) | Superseded ducted design |
|---|---:|---:|
| Hover power, shaft | about 450 kW | 518 kW |
| 30 km hop: time | **9.6 min** | 11.2 min |
| 30 km hop: energy | **60.1 kWh** (56.9 planned, without the climb to 450 m) | 44.6 kWh |
| Cruise at 250 km/h | 1.3527 kWh/km [C] (1.08 optimistic [P]) | 0.91 kWh/km |
| Cruise at 350 km/h (hops of 60–105 km, J105) | 1.6773 kWh/km [C] (x 1.24) | — |
| Planning range, 20% reserve | **130 km** at 250 km/h (163 optimistic); **105 km** at 350 km/h | 180 km |

- **The cruise figure is higher than the old one.** A wingless pod has to keep its rotors lifting. Its body carries only about 19% of the weight, so the old 0.5–1.0 kWh/km is not reachable at 250 km/h (roof-rotor design §2.5).
- **The planning range is (0.8 × 240 kWh − 16.32 kWh) / 1.3527 kWh/km = 129.9 km, just under 130.** This planning figure leaves out the 3.24 kWh climb, as the twin does. The model uses it as the longest single air hop.
- **Where a hop beats a grid trunk.** Against the 300 km/h grid trunk (J105) on a road 1.15 times the straight line, a hop saves the 5 minutes the plan requires only in the 350 km/h band (60–105 km straight line). Shorter hops, and hops of 106–130 km at 250 km/h, save less, so those trips stay on the ground wherever a trunk or road exists. They are flown only where there is no ground link (a strait, a sea platform).
- **Two-speed rule (J105).** Aircraft-energy's analysis (roof-rotor design §2.5) found the energy per km at 350 km/h is about 1.24 times that at 250, not 1.96 (v²): induced power falls with speed and blade drag stays about flat.
  - **Under 60 km:** 250 km/h. Quiet and cheap, and the city energy balance is kept.
  - **60 to about 105 km:** a 350 km/h compound cruise, with arm-fairing wings and slowed rotors, flown above 450–600 m and away from homes. The exact limit, 104.7 km, is where the same battery rule runs out at 1.678 kWh/km.
  - **From there to just under 130 km:** 250 km/h again. The exact limit is 129.9 km.
  - **Beyond that:** no single hop. Since J105c both limits are computed from the battery rule, not typed in.
  - The Riau Gate → Singapore strait hop (89 km) now flies at 350 km/h: 17.8 min instead of 23.9.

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
   | Grid trunk (T) | 4 + d / 300 × 60 (250 until J105) |
   | Pod air hop (A) | 2.41 + d / 250 × 60 under 60 km and from 106 to 130 km; 2.52 + d / 350 × 60 from 60 to 105 km (J105); at most 130 km (see "Air hop" above) |
   | High-speed road on the pod's own maglev (H) | 4.5 + d / 600 × 60 (see "High-speed road" above) |
   | Airport | 20 out, 10 in |
   | Spaceport ("Gate") | 28 out (J102), 22 in. A sea platform reached by air hop takes 15 in |
   | QSA-2075 supersonic | 25 + d / 1,807 × 60 over sea; 25 + d / 1,220 × 60 over land |
   | HX-5 hypersonic | 43 + d / 5,382 × 60, plus subsonic stretches at 900 km/h; d and the subsonic km come from the sea-route table (see "HX-5 sea routes" below) |
   | SP-1 spaceplane | 25 + d / 1,000. Beyond 20,000 km: 45 + (d − 20,000) × 2.25 / 1,000. From or to an airport (J117): 25 + (d − f) / 1,000 + f / 15, where f is the subsonic ferry km at both ends (see "SP-1 from every airport") |

3. **Access legs (how a door reaches a hub).** For each end, the model times every allowed way and keeps the fastest:
   - city streets, up to 50 km;
   - grid trunk, for 15–150 km;
   - city streets plus high-speed road, for 50–1,600 km of road, where both ends are on the guideway network;
   - a pod air hop, from a village to a high-speed road port within 130 km, or out to a sea platform that is reached only by air.

   Air mode is used only if it saves at least 5 minutes, or if there is no ground way (§4.3).
4. **Chains.** A chain is: door → access → departure handling → flight → arrival handling → access → door.
   - **Listed chains.** Each long-haul option in `data/routes.csv` is built. These are the SP-1 and HX-5 flights between named Gates and hubs that the plan lists, including its alternatives.
   - **Automatic chains.** Pod-only chains are added up to 1,600 km. A QSA chain is added between the airports each end reaches fastest, for 500–6,000 km. None of the 12 pairs is short enough for either.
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
| Csorvás → Singapore, SP-1 (Adriatic Gate) | 3 h 05 | 3 h 05 | pass |
| Csorvás → Singapore, HX-5 from Sofia (energy-rule default) | 4 h 45 | 4 h 45 | pass |
| Csorvás → Singapore, cautious corridor (Pontus Gate) | 3 h 12 | 3 h 12 | pass |
| London → Sydney | 2 h 34 | 2 h 34 | pass |
| The other 10 pairs, every listed option, every 2026 total | — | — | pass |
| Median, 2026 | 31 h 25 | 31 h 25 | pass |
| Median, 2075, fastest chain | 2 h 34 | 2 h 34 | pass |
| Median, 2075, energy-rule default | 2 h 44 | 2 h 44 | pass |
| Air hop 30 km | 9.6 min, 60.1 kWh | 9.6 min, about 57–60 kWh | pass |
| Maglev energy (600 km/h) | 2.54 solo (baseline); 1.97 in the later-upgrade platoon, kWh per pod-km | 2.54, 1.97 | pass |
| Baseline spacing and capacity | 333 m, 1,800 pods an hour per lane | about 333 m, 1,800 | pass |
| SP-1 seat energy, Csorvás → Singapore | 78.0 MWh, up to 156 MWh | 78–156 MWh | pass |
| HX-5 seat energy, Csorvás → Singapore (from Sofia) | 17.1 MWh (10,845 km) | about 17.1 MWh | pass |
| Pod legs, Csorvás → Singapore, 4 aboard | 483 kWh per passenger | about 483 kWh (air hop to the Békéscsaba port; 671 km of high-speed road to Pula at 600 km/h; 89 km strait hop at 350 km/h) | pass |

The run gives **72 PASS**. A PASS is within ±2 minutes (energy within ±5%). `validation.py` holds the reference figures, and `data/pairs.csv` and `data/routes.csv` hold the reference times.

This model found two slips in the first published figures. Both were corrected:

- **Cape Town → Honolulu, 2026.** The total was published as 33 h 09, but its own parts add up to 33 h 34 (0:25 + 2:00 + 29:44 + 1:00 + 0:25). The 2026 median does not change.
- **Őrség → Singapore by HX-5** (pair 1 before J103). It was published as 5 h 27. The plan's last leg, from Changi to the city, was 19 minutes, but by the plan's own rules a 20 km grid-trunk ride takes 9 minutes.

Points that the tables do not show:

- **SP-1 seat energy** is up to about 156 MWh, and about 166 MWh on the longest way round (New York → Perth, Buenos Aires → Tokyo). On those routes the seat-km figure is above the 156 MWh full-flight figure, and the model reports the higher number.
- **Ushuaia → Anchorage** is 4 h 22 (sea route, J100). The plan first gave 4 h 23. The real Anchorage airport position gives 8 km of streets to downtown, which takes 12 minutes.
- **Cape Town → Honolulu by HX-5 direct** is 5 h 00 (sea route, J100). This is an alternative, not the headline. The plan first gave 5 h 08 without legs.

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
| `trunk_speed_kmh` | 300 | km/h | [P] | GSP 4.1; raised from 250 in J105 |
| `trunk_min_km` | 15 | km | [P] | GSP 3.2. Grid trunks serve 15–150 km city and airport links |
| `trunk_max_km` | 150 | km | [P] | GSP 3.2 |
| `air_clearance_s` | 8 | s | [P] | Twin `clearanceTimeS`; bible: under 10 s |
| `air_deploy_s` | 9 | s | [P] | Roof-rotor design 3.2 / twin. Doors, arms out and up, spin-up (ducted: about 20 s) |
| `air_vertical_climb_s` | 30 | s | [P] | Twin: 150 m lift column at 5 m/s |
| `air_transition_accel_g` | 0.2 | g | [P] | Twin `transitionAccelG`. 0 → 250 km/h; time lost v/(2a) = 17.7 s [C] |
| `air_approach_landing_s` | 69.7 | s | [C] | Twin simulation: slowing at 0.15 g, 300 m approach, vertical landing, net of distance covered |
| `air_stow_s` | 10 | s | [P] | Roof-rotor design 3.3 / twin. The hop ends on the pad. Overhead per hop: 144 s = 2.41 min [C], replacing 4 |
| `air_cruise_kmh` | 250 | km/h | [P] | GSP 1.5. Hops under 60 km and from 106 to 130 km (J105) |
| `air_fast_cruise_kmh` | 350 | km/h | [P] | J105, aircraft-energy (roof-rotor design §2.5): compound cruise for hops of 60–105 km, above 450–600 m, away from homes |
| `air_fast_min_km` | 60 | km | [P] | J105. Shorter hops stay at 250 km/h: quiet, cheap, city energy balance kept |
| `air_fast_max_km` | 104.7 (derived) | km | [C] | J105/J105c. Computed in `load_params`: (0.8 × 240 − 16.324) / 1.67731 = 104.7 km. Text: "about 105 km" |
| `air_fast_energy_factor` | 1.24 | x | [C] | J105, aircraft-energy: energy per km at 350 km/h against 250 (induced power falls, blade drag flat; not v²) |
| `air_battery_kwh` | 240 | kWh | [S] | Five Air pack. The air ranges are derived from it (J105c) |
| `air_battery_usable_share` | 0.8 | — | [P] | 20% reserve on landing |
| `air_max_km` | 129.9 (derived) | km | [C] | Computed in `load_params`: (0.8 × 240 − 16.324) / 1.35267 = 129.9 km, Five Air with a 20% reserve (was 180). Text: "under 130 km" |
| `air_min_saving_min` | 5 | min | [P] | GSP 4.3. Air mode only if it saves at least this much, or there is no road |
| `hs_port_ramp_in_min` | 1.0 | min | [P] | Bible 3 (own maglev). Street to the merge lane up the port ramp, on wheels |
| `hs_liftoff_kmh` | 50 | km/h | [P] | Bible 3. The skids lift the pod and the wheels retract above this speed; touch-down at the same speed |
| `hs_lane_accel_g` | 0.12 | g | [P] | GSP 4.1 / twin. Merge and exit lanes; each speed change costs (v − v₀)²/(2av) = 0.89 min [C] |
| `hs_merge_min` | 0.5 | min | [P] | Speed trim and merge into the booked gap in the full-speed lane |
| `hs_exit_touchdown_min` | 1.0 | min | [P] | Wheels down, exit ramp, out to the street. Overhead per leg: 1.0 + 0.89 + 0.5 + 0.89 + 1.0 = 4.3 min [C], replacing the coupled-train 9 min |
| `hs_speed_kmh` | 600 | km/h | [P] | GSP 3.2; raised from 550 in J105. Maglev already run with people aboard at 603 km/h (JR Central L0, 21 April 2015) |
| `hs_min_km` | 50 | km | [P] | GSP 3.3 |
| `hs_max_km` | 1,600 | km | [P] | GSP 3.2; producer decision J97. Longest high-speed road leg, as road distance where known (raised from 1,500 so that London – Madrid, 1,584 km by road through the Channel Tunnel bore [P], stays a pod ride) |
| `airport_departure_min` | 20 | min | [P] | GSP 4.1. Pod docks at the aircraft bridge; no check-in, security or baggage hall |
| `airport_arrival_min` | 10 | min | [P] | GSP 4.1 |
| `spaceport_departure_min` | 28 | min | [P] | GSP 4.1, recalibrated in J102 (was 45). Spur to the spaceplane stand 6, board by bridge and strap in 8, doors closed with automatic count and checks 4, taxi to a dedicated runway 7, margin 3. See "Spaceport departure" below |
| `spaceport_arrival_min` | 22 | min | [P] | GSP 4.1. Runway landing and taxi to the stand, made safe 8, out to the pod 7, spur back 7 (dedicated airside pod lane, no ramps) |
| `platform_arrival_min` | 15 | min | [P] | GSP 4.1. Sea platform reached only by air hop |
| `spaceport_spur_km` | 25 | km | [P] | HXD. Spur from the terminal to the spaceplane stands; its time is inside the handling minutes, its energy is counted |
| `qsa_fixed_min` | 25 | min | [C] | GSP 4.2. Fixed part of the take-off-to-landing time (climb, acceleration, deceleration, descent). Taxi is not in it: it is in the airport departure and arrival times. Fitted to the dossier's London–New York 3.5 h |
| `qsa_sea_kmh` | 1,807 | km/h | [C] | GSP 4.2. Mach 1.7 at 17 km |
| `qsa_land_kmh` | 1,220 | km/h | [C] | GSP 4.2. Mach 1.15 cut-off over land |
| `qsa_min_km` | 500 | km | [P] | GSP 4.2 |
| `qsa_max_km` | 6,000 | km | [P] | HXD |
| `qsa_land_fraction_default` | 1.0 | — | [P] | This model. Share of an automatic QSA route flown over land (cautious: all of it) |
| `hx5_fixed_min` | 43 | min | [C] | GSP 4.2. Fitted to the dossier's London–Tokyo 2.5 h and London–Sydney 3.9 h |
| `hx5_cruise_kmh` | 5,382 | km/h | [C] | GSP 4.2. Mach 5 at 26 km |
| `hx5_subsonic_kmh` | 900 | km/h | [P] | GSP 4.2. Where Mach 5 is not allowed (over land) |
| `hx5_route_factor_ocean` | 1.03 | x | [P] | GSP 4.2. Flown / straight line on ocean and polar routes (plan range 1.03–1.05; lower bound used). Used only with `hx5_sea_routing` off |
| `hx5_sea_routing` | on | switch | [C] | J100. Every HX-5 leg follows `data/hx5_sea_routes.csv` (Natural Earth 1:10m land); see "HX-5 sea routes" |
| `hx5_auto_option_radius_km` | 900 | km | [P] | J108. Every HX-5 hub within this distance of each end of a pair is an automatic HX-5 option |
| `sp1_fixed_min` | 25 | min | [C] | GSP 4.2. 25 + d/1,000 for 5,000–20,000 km; fitted to London–Sydney 42 min and antipodal 45 min |
| `sp1_km_per_min` | 1,000 | km/min | [C] | GSP 4.2 |
| `sp1_long_fixed_min` | 45 | min | [C] | GSP 4.2. Beyond 20,000 km |
| `sp1_long_min_per_1000km` | 2.25 | min | [C] | GSP 4.2 |
| `sp1_long_break_km` | 20,000 | km | [C] | GSP 4.2 |
| `sp1_offer_threshold_km` | 12,000 | km | [P] | GSP 4.3 / HXD. Below this the SP-1 is the urgent option when a hypersonic chain exists |
| `sp1_from_airports` | on | switch | [P] | J117, the user's decision. The SP-1 also flies from every international airport (every HX-5 hub) |
| `sp1_auto_option_radius_km` | 900 | km | [P] | J117. Every Gate and airport within this distance of each end is an automatic SP-1 option |
| `sp1_auto_min_km` | 5,000 | km | [C] | GSP 4.2: the block-time formula covers 5,000–20,000 km |
| `sp1_max_ferry_km` | 1,500 | km | [S] | Aircraft-energy J117 ([A] there): the longest subsonic ferry at each end; beyond it, no SP-1 |
| `sp1_ferry_kwh_per_seat_km` | 8.5 | kWh per seat-km | [C] | Aircraft-energy J117: 30–35 kg LH2 per ferry km, 1.6–1.8 MWh per km at the hub, about 8–9 MWh a seat per 1,000 km |
| `energy_rule_saving` | 0.15 | share | [P] | GSP 4.3. Lowest-energy chain unless a faster one saves at least 15% |
| `pod_occupants` | 4 | people | [P] | GSP 5a. People sharing one pod (`--occupants`) |
| `road_kwh_per_km` | 0.2 | kWh per pod-km | [P] | AERO X-75 spec / GSP 1.4 |
| `trunk_kwh_per_km` | 0.3 | kWh per pod-km | [P] | GSP 5a |
| `hs_energy_case` | solo | solo or platoon | [C] | Which maglev energy figure the chains use (`--maglev-energy`). Solo is the 2 s headway baseline; platoon is the later upgrade [S] |
| `hs_headway_s` | 2 | s | [P] | Bible §14 / Paper 1: baseline headway, about 333 m at 600 km/h, 1,800 pods an hour per lane, block braking |
| `hs_air_density_kgm3` | 1.225 | kg/m³ | [F] | Sea-level standard atmosphere |
| `hs_cda_solo_m2` | 0.45 | m² | [S] | Five Air pod drag area, wheels retracted (AERO X-75 spec; not CFD-verified) |
| `hs_platoon_size` | 12 | pods | [S] | Later upgrade only: pods a few metres apart (virtual platoon) |
| `hs_platoon_gap_m` | 6 | m | [S] | Later upgrade only. Twin `platoonGapM`. Above the safe gap v × 20 ms + 2 m = 5.1 m; 3 m needs about 5 ms brake latency |
| `hs_pod_length_m` | 5.5 | m | [S] | Twin `podLengthM` (Five Air); length scale of the drafting curve |
| `hs_draft_zero_gap_ratio` | 0.267 | — | [S] | Twin `draftCoupledRatio`. r = 1 − (1 − 0.267) exp(−gap / 5.5 m): 24.6% saving at 6 m |
| `hs_pod_mass_kg` | 1,700 | kg | [S] | Twin / bible §10: take-off mass held; skids traded against payload |
| `hs_other_losses_n` | 20 | N | [S] | Twin: other running losses |
| `hs_magnetic_lift_to_drag` | 200 | — | [S] | Passive Halbach skids at running speed (assumed); magnetic drag = weight / 200 = 83 N |
| `hs_lsm_eff` | 0.85 | — | [S] | Track linear motor, grid to thrust (twin `waysideMotorEff`). Result at 600 km/h: 2.54 kWh per pod-km solo (baseline) [C]; 1.97 in the later-upgrade 12-pod platoon at 6 m [S] (2.14 and 1.66 at 550); the old train figure was 0.69 |
| `air_hover_kwh` | 16.324 | kWh per flight | [C] | Twin `hoverBudgetKWh`. 2 min of hover at about 490 kW from the battery (450 kW shaft); was 17.3 at 518 kW |
| `air_climb_transition_kwh` | 3.24 | kWh per flight | [C] | Twin simulation: climb from 150 m to the 450 m cruise height and the transition (simulated minus planned hop) |
| `air_cruise_kwh_per_km` | 1.35267 | kWh per pod-km | [C] | Twin `airEnergyPerKm` / roof-rotor design 2.5. 250 km/h, rotors tilted 11°, from the battery (1.08 optimistic [P]); was 0.91 |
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
  - Csorvás is a small town in Békés County, Hungary (about 4,900 people; 46.63 N, 20.83 E). It has no high-speed road port of its own, so the pod flies 20 km to the Békéscsaba port.
  - Each place carries two flags: on the guideway network or not, and rural or not [P].
- **Hubs** (`data/hubs.csv`): the 28 spaceport Gates and 27 coastal hypersonic hubs of the plan (§4.4), plus two regional high-speed road ports (Zalaegerszeg; Békéscsaba, J103). All 2075 positions are speculation [S] and approximate, though 19 Gate sites exist today as launch or test ranges.
- **2075 airports** (`data/hubs.csv`, rows with ids `ap_…`; J99, 27 November 2026): 278 more `hx_hub` rows (279 with Budapest, added in J103b; 467 after the J104 expansion), each serving the HX-5, the QSA and the SP-1/O spaceplane. They are tier 1 of the game's airport siting study (`game/data/airports_2075.csv`, `game/data/AIRPORT_NETWORK.md`):
  - 300 airports, chosen greedily from Natural Earth airports and populated places, that put 95.2% of 2.37 bn people within 60 min of an airport by the model's own access rules;
  - 22 of the 300 were already model hubs, so 278 rows are new;
  - the site choice is [S], and positions are today's airports [F]; 9 are city sites with no listed airport.
  - Tier 2 (528 more, 98.7% coverage) is used only for coverage figures.
  - Three sites were on airports that have since closed. They now sit on the successors, with positions from OurAirports (public domain); producer decision, 27 November 2026:
    - Berlin Tegel → Berlin Brandenburg (`ap_ber`, was `ap_txl`);
    - Istanbul Atatürk → Istanbul Airport (`ap_ist`);
    - old Islamabad → Islamabad International (`ap_isb`).
    Their road and sea-route rows were rebuilt, and the guard showed no change to any headline figure.
  - The 12 headline pairs are unchanged, because their flights use the Gates and hubs listed in `routes.csv`. The new airports change the game's automatic trips and station trips.
  - The flags (sea platform, reached by air hop, on the guideway) come from the plan's text.
  - Two of them carry the plan's own chain choices:
    - the Konkan Sea Gate is linked ashore by a causeway, not guideway, and places within 130 km are flown (J96);
    - the Riau Gate (Bintan island) has no guideway.
- **Routes** (`data/routes.csv`) [S]: which Gates and hubs each pair flies between, and how. The options are:
  - the great circle;
  - the long way round, when the short route leaves over land;
  - for the HX-5: the sea-route table (J100). The listed sea waypoints and the ocean route factor are used only with the switch off;
  - a 5-minute allowance for a launch corridor over land.

## Land links and Gate positions (job J95, 27 November 2026)

The model has no coastline data. A real-map check by the game (`game/tools/land_routes.py`, Natural Earth 1:10m land) tested every ground leg the model exports. It found:

- 210 legs over land;
- 16 legs that use a real fixed link;
- 8 legs that use a causeway to a sea-platform Gate;
- 6 legs with no land link at all. These are 3 legs, each listed twice: Riau Gate → Singapore, and Wenchang Gate → Hong Kong and → Hanoi.

The model now handles water crossings like this:

- **Islands and fixed links.** Hubs and places can carry a `landmass`; a blank one means the continental network. `data/links.csv` lists which landmasses a bridge or tunnel joins. A ground leg between two landmasses is allowed only if a link joins them.
- **The air-hop rule.** Where a ground leg has no land link and the far end is within the 130 km air range, the pod flies it. This applies to Riau Gate (Bintan) → Singapore: 89 km, 23.9 min, against the 34.5 min trunk ride the model assumed before. Őrség → Singapore by SP-1 is now **3 h 03** (was 3 h 14).

Assumptions recorded in `data/links.csv`:

| Link | State | Tag | Effect |
|---|---|---|---|
| Qiongzhou Strait bridge, Hainan to Guangdong | officially planned | [P] | Wenchang Gate reaches Hong Kong and Hanoi by high-speed road. Times unchanged |
| Bintan to Singapore | no link | [F] | The strait is flown (air hop) |
| Johor–Singapore Causeway | exists | [F] | Singapore counts as joined to the mainland |
| Channel Tunnel, with a separate new 600 km/h high-speed road bore beside it | the tunnel exists; the bore is a 2075 proposal | [F] / [P] | Great Britain counts as joined to the mainland |
| Causeways to the sea-platform Gates reached by road: North Sea (about 42 km to the Suffolk coast), Konkan (about 40 km), Pontus (about 27 km) | 2075 proposal | [S] | Ground legs are measured to the platform, so the causeway is inside the leg. Adriatic: terminal on land at Pula, 25 km spur inside the handling time. Oahu: no causeway, reached by air hop |

Five Gates stood offshore although they are not sea platforms. They are now on land, checked against Natural Earth 1:10m:

| Gate | Old position | New position | Where |
|---|---|---|---|
| Wenchang | 19.60 N, 111.00 E | 19.62 N, 110.94 E | Wenchang launch site, Hainan (1.4 km inland so it is on land at 1:10m) |
| Riau | 1.00 N, 104.80 E | 1.00 N, 104.60 E | East coast of Bintan. Bintan keeps the open sea to the east; the strait to Singapore is flown |
| Java South | 7.70 S, 107.70 E | 7.646 S, 107.69 E | Pameungpeuk launch site |
| Biscay | 44.40 N, 1.30 W | 44.40 N, 1.20 W | Biscarrosse test range |
| Cascadia | 47.00 N, 124.10 W | 47.05 N, 124.10 W | Grays Harbor coast, Ocean Shores side |

The moves change other times only slightly. Lima → Jakarta goes from 3 h 09 to 3 h 08. Nairobi → Vancouver loses 0.7 min. The medians are unchanged.

**Open point: North Sea Gate → Berlin.**

- **Where the causeway lands.** It lands on the Suffolk coast near 52.18 N, 1.63 E (Aldeburgh–Orford Ness), 40 km from the platform. The nearest Dutch or Belgian coast is 105 km away.
- **The real way to Berlin.** It runs through the Channel Tunnel: 1,174 km over land, against the model's straight-line estimate of 877 km.
- **The effect.** On the real path, the North Sea Gate takes 138 min from Berlin, so Berlin would use the Adriatic Gate (117 min) instead. That is 11 min more than the model's 106 min. The model does not route this detour; the game's land check flags it.

**The sea-platform rule (J96, 27 November 2026).** From a sea-platform Gate (North Sea, Konkan, Pontus, Adriatic, Oahu), a leg to a place whose straight line from the platform is within the 130 km air range is flown, platform to door. The arrival is then the 15 min platform arrival of the system plan (§4.1), because there is no spur back to a terminal. Longer legs keep the causeway road.

- **Los Angeles → Mumbai (Konkan Sea Gate):** a 66 km air hop of 18.3 min, against a 22.3 min trunk ride plus a 22 min arrival. The trip is now **2 h 44** (was 2 h 55); the long way round is 2 h 59 (was 3 h 10).
- **Which platforms it reaches.** Of all the places in the model and the game, only Mumbai is within 130 km of a sea platform. The North Sea, Pontus and Adriatic Gates still use their causeways or terminals.
- **Departures keep the full spaceport departure time** (45 min then, 28 min since J102). A pod that flies to a sea platform gets no shorter handling, a cautious choice.

## Real road distances (job J97, 27 November 2026)

The user asked for geographical data rather than a guess from the straight line. A ground leg (city streets, grid trunk or high-speed road) between two points listed in `data/road_km.csv` now uses the **real road distance**.

- **Coverage.** The file covers 308 pairs of places, ports and hubs, every pair whose straight line × 1.15 is at most 1,600 km. `data/road_points.csv` gives each point's coordinates.
- **Source.** Natural Earth 1:10m roads (public domain), with shortest paths computed by `game/tools/road_network.py`. Loose road ends are joined within 3 km.
- **Fixed links.** The real ones (Channel Tunnel, Øresund, Great Belt, Fehmarn, Bosporus, Seikan, Hong Kong–Zhuhai–Macau, Kanmon, Akashi, Johor, Chesapeake) plus the Qiongzhou [P] and Messina [P] bridges. No ferries.
- **Gaps in the road map.** Where the map has a gap, the path uses a cross-country guideway over land, with a 25% cost penalty so that roads are preferred; its physical length is counted. Access from each point to the road network is the straight line × 1.2.
- **No land route.** An empty `road_km` means water. There is then no ground leg, and the strait and sea-platform rules fly it if it is under 130 km.
- **Pairs not in the file** keep straight × 1.15. All of them are beyond the high-speed road's range anyway.
- **The switch.** `use_road_km` in `parameters.json` turns this on or off.

**Calibration.** Over the 308 pairs the median road / straight ratio is 1.138, so the old 1.15 was right on average, but single legs differ a lot:

| Leg | Straight × 1.15 | Road |
|---|---:|---:|
| Cascadia Gate → Vancouver | 297 km | 422 km |
| Haiyang Gate → Beijing | 632 km | 668 km |
| Malindi Gate → Nairobi | 484 km | 496 km |
| Wallops Gate → New York | 395 km | 381 km |
| Tasman Gate → Sydney | 163 km | 174 km |
| North Sea Gate → London | 199 km | 210 km |

**What changes.**

- **Headline pairs:** see the table below.
- **Medians:** 3 h 24 → **3 h 23** (fastest) and 3 h 34 → **3 h 37** (energy-rule default).
- **Őrség → Singapore** is 3 h 05 / 5 h 10. The road from Zalaegerszeg to the Adriatic Gate's Pula terminal is 386 km, against 367 by the old rule.
- **The J95 land-path open points are now inside the model.** North Sea Gate → Berlin and → Paris, and Wenchang → Hong Kong and → Hanoi, run on their real road paths. Berlin now uses the Adriatic Gate.

| # | Pair | Before (straight × 1.15) | With road distances |
|---|---|---:|---:|
| 1 | Őrség → Singapore | 3 h 03 / 5 h 11 | 3 h 05 / 5 h 10 |
| 2 | London → Sydney | 2 h 52 | 2 h 54 |
| 3 | New York → Perth | 3 h 16 | 3 h 13 |
| 4 | Buenos Aires → Tokyo | 3 h 31 | 3 h 32 |
| 5 | Reykjavík → Auckland | 4 h 52 | 4 h 54 |
| 6 | Cape Town → Honolulu | 2 h 33 | 2 h 31 |
| 7 | Santiago → Beijing | 3 h 38 | 3 h 42 |
| 8 | Lima → Jakarta | 3 h 08 | 3 h 08 |
| 9 | Nairobi → Vancouver | 3 h 41 | **3 h 56** (the Cascadia Gate is 422 km from Vancouver by road, round Puget Sound) |
| 10 | Ushuaia → Anchorage | 4 h 25 | 4 h 24 |
| 11 | Madrid → Wellington | 3 h 55 | 3 h 57 |
| 12 | Los Angeles → Mumbai | 2 h 44 | 2 h 43 |

*Later (J100, accepted by the producer):* globe-game regenerated `data/road_km.csv` (3,216 pairs; a strait-hop fix and the King Fahd Causeway). Only pair 3 moved: New York → Wallops is 404 km by road, not 381, so **New York → Perth is 3 h 16**. The fastest median became 3 h 24. `road_km.csv` is now frozen as a model input: a regenerated file is checked against the reference figures, and any change is reported before it is used.

**Two follow-ups, now settled (J97 final):**

- **The Adriatic Gate.** The Pula terminal (44.87 N, 13.85 E) is now a point in the road table (`adriatic_terminal`), so its legs use real roads too. Zalaegerszeg → Pula is 386 km. Rome → Pula is 697 km by road, round the Adriatic.
- **The high-speed road limit is 1,600 km of road distance** (producer decision). London ↔ Madrid (1,584 km by road) stays a pod ride, now 3 h 12 by the real road. Brisbane ↔ Melbourne also becomes a pod ride (3 h 05).

## HX-5 sea routes (job J100, 27 November 2026)

The rule in the project bible is that the HX-5 flies Mach 5 **only over oceans and the poles**. Until now the model applied it loosely: the flown distance was 1.03 × the straight line, and only the Trieste route had listed sea waypoints. The game showed that, on great circles, most HX-5 legs between airports cross land. The user decided: **route over sea**.

**What the model does now.** Every HX-5 leg takes its distance and its subsonic km from `data/hx5_sea_routes.csv`. The switch is `hx5_sea_routing` in `parameters.json`. The table covers all 105,326 pairs of the 494 hypersonic hubs that are at least 3,000 km apart (after the hub moves of J100b, Budapest in J103b and the network expansion of J104). For each pair it gives:

- the flown km, along waypoints;
- the unavoidable over-land km, flown at 900 km/h;
- the block time, 43 + (km − subsonic) / 5,382 × 60 + subsonic / 900 × 60.

**How it is built** (`tools/hx5_sea_routes.py`):

- **Land.** Natural Earth 1:10m land (public domain), on a 0.1° grid.
- **The poles [P].** Mach 5 is allowed over Antarctica (south of 60° S), over land north of 75° N, and over the Greenland ice sheet.
- **Climb and descent.** The first and last 150 km of every leg are subsonic anyway and are inside the 43 min fixed time, so land there costs nothing extra.
- **Search.** The fastest path is found on a 0.5° grid, where each cell costs time at Mach 5 over sea and at 900 km/h over land.
- **Straightening.** The grid path is then pulled tight into great-circle segments, checked on the fine grid.
- **Keeping the better path.** The plain great circle, with its own over-land km flown subsonic, is kept if it is faster.

`tools/hx5_land_check.py` measures any game export with the same land grid. It reports every HX-5 leg that would need Mach 5 over land to make its time.

**What changes.** The sea routes are shorter than the old 1.03 factor on open-ocean routes. The Trieste route needs much less subsonic flying than the plan's estimate: 208 km over the Suez isthmus and coasts, against 900 km.

| HX-5 option | Before | Sea route | Path |
|---|---:|---:|---|
| Őrség → Singapore, Trieste → Singapore | 5 h 10 (11,456 km, 900 km subsonic) | **4 h 36** (11,820 km, 208 km subsonic) | Adriatic, Suez, Red Sea, round Cape Comorin and Sri Lanka, Malacca Strait |
| Reykjavík → Auckland, Keflavík → Auckland | 4 h 54 | **4 h 52** (16,858 km, 60 km subsonic) | over the Greenland ice sheet and the Arctic Ocean, Bering Strait, Pacific |
| Ushuaia → Anchorage | 4 h 24 | **4 h 22** (14,908 km, 10 km subsonic) | round Cape Horn, Pacific |
| Cape Town → Honolulu, HX-5 direct (alternative) | 5 h 05 | **5 h 00** (18,568 km, 20 km subsonic) | great circle over the Southern Ocean and Antarctica |

Every chain still picks its fastest option. The SP-1 stays the fastest for pairs 1 and 6. Pairs 5 and 10 have no Gate and stay on the HX-5. Őrség → Singapore keeps the HX-5 as its energy-rule default.

## Spaceport departure (job J102, 27 November 2026)

The user found the 45 min spaceport departure far too long and asked for a realistically quicker figure. Globe-game proposed a breakdown and the producer accepted it: **28 min** [P]. It is built the same way as the 20 min airport departure. The SP-1 is a winged runway spaceplane, so it is handled like an airliner.

| Step | Was | Now | Why |
|---|---:|---:|---|
| Spur to the spaceplane stand, 25 km | 7 | 6 | 250 km/h on a dedicated airside pod lane with no ramps or merges [P], so the grid-trunk ramp allowance (4 min) does not apply. The arrival spur (7) uses the same lane |
| Board by bridge and strap in | 15 | 8 | Several pods dock in parallel; each party goes straight up in its own lift; auto-harness seats; the health check is already done in the pod |
| Doors closed, automatic cabin count and vehicle checks | 20 | 4 | Propellant is loaded before boarding; seat sensors count. Today an airliner takes about 5 min from door close to push-back |
| Taxi to a dedicated runway, no queue | — | 7 | The old breakdown had no taxi line. Today's unimpeded taxi-out at large European airports is about 8–12 min |
| Margin | 3 | 3 | |
| **Total** | **45** | **28** | |

Spaceport arrival stays at 22 min; the user asked only about departure.

**What changes.** Every SP-1 chain is about 17 min quicker. No chain changes vehicle.

| Pair | Was | Now |
|---|---:|---:|
| 1 Őrség → Singapore, SP-1 (fastest) | 3 h 05 | **2 h 48** |
| 1 Őrség → Singapore, HX-5 (energy-rule default) | 4 h 36 | 4 h 36 |
| 1 Őrség → Singapore, cautious corridor (Pontus Gate) | 4 h 23 | 4 h 06 |
| 2 London → Sydney | 2 h 54 | 2 h 37 |
| 3 New York → Perth | 3 h 16 | 2 h 59 |
| 4 Buenos Aires → Tokyo | 3 h 32 | 3 h 15 |
| 5 Reykjavík → Auckland (HX-5) | 4 h 52 | 4 h 52 |
| 6 Cape Town → Honolulu | 2 h 31 | 2 h 14 |
| 7 Santiago → Beijing | 3 h 42 | 3 h 25 |
| 8 Lima → Jakarta | 3 h 08 | 2 h 51 |
| 9 Nairobi → Vancouver | 3 h 56 | 3 h 39 |
| 10 Ushuaia → Anchorage (HX-5) | 4 h 22 | 4 h 22 |
| 11 Madrid → Wellington | 3 h 57 | 3 h 40 |
| 12 Los Angeles → Mumbai | 2 h 43 | 2 h 26 (the long way round: 2 h 57 → 2 h 40) |
| Median, fastest chain | 3 h 24 | **3 h 07** |
| Median, energy-rule default | 3 h 37 | 3 h 20 |
| Range, both | 2 h 31 – 4 h 52 | 2 h 14 – 4 h 52 |

The headline line becomes "about 2¼ to 5 hours" (the low end is now 2 h 14). The game's door-to-station trips also use this departure time, so each is 17 min quicker.

## Pair 1 from Csorvás (job J103, 27 November 2026)

The user asked to replace Őrség with **Csorvás**, a small town in Békés County, Hungary (about 4,900 people; 46.6348 N, 20.8336 E, between Orosháza and Békéscsaba). It is an ordinary start like the other eleven. The job sections above keep their Őrség figures as a record.

**Inputs.**

- **A regional high-speed road port at Békéscsaba** [P], the county seat 20 km east, in the same way as the Zalaegerszeg port: `port_bekescsaba` in `data/hubs.csv`. Csorvás has no port of its own, so the pod flies there.
- **Real road distances.** These are 75 rows for `csorvas` and `port_bekescsaba` in `data/road_km.csv`, computed with game/tools/road_network.py's own method (Natural Earth 1:10m roads); the 43 `orseg` rows are retired. Csorvás snaps to the Natural Earth line 0.6 km away, which runs Szeged – Orosháza – Békéscsaba (the main road 47 corridor).
- **Every candidate is listed and the model chooses.** Pair 1 has the SP-1 from the Adriatic Gate (Pula, 671 km by road from the port) and the Pontus Gate (760 km). The HX-5 options are Budapest (175 km, added in J103b), Belgrade (233 km), Sofia (530), Bucharest (515), Vienna (403), Trieste (659) and Istanbul (979). Debrecen, Arad and Timișoara are not hypersonic hubs.
- **2026 baseline.** Drive 419 km to Vienna airport (Rome2rio, 238 min) and Scoot TR61 nonstop to Singapore (Tue, Thu, Sat and Sun; 665 min): **18 h 28**. On the other days Turkish via Istanbul from Budapest takes about 19 h 56.

**Results.**

| Pair 1 | Őrség (before) | Csorvás |
|---|---:|---:|
| 2026 | 17 h 04 | **18 h 28** |
| 2075 fastest: SP-1 from the Adriatic Gate | 2 h 48 | **3 h 17** (air hop 20 km 7 min, high-speed road 671 km 78 min, departure 28, SP-1 35, arrival 22, air hop 89 km 24) |
| SP-1 from the Pontus Gate (cautious corridor) | 4 h 06 | 3 h 25 |
| HX-5, energy-rule default | 4 h 36 (Trieste) | **4 h 51 (Sofia**, 10,845 km, 288 km subsonic) |
| HX-5 from Belgrade (fastest HX-5, but more energy; saves less than 15%) | — | 4 h 29 |
| HX-5 from Budapest (hub added in J103b; 175 km of road; 11,922 km sea route, 521 km subsonic; 18.8 MWh seat) | — | 4 h 37 |
| Speed-up | 6.1× | 5.6× |

- **The 12 pairs:** the median of the fastest chain goes from 3 h 07 to **3 h 16**. The default median (3 h 20) and the 2075 range (2 h 14 – 4 h 52) are unchanged.
- **The 2026 range** is now 18 h 28 – 39 h 36 (was 17 h 04). The claim becomes 18–40 hours today.
- **Speed-ups** are 5.6× to 15.0×.
- **No other pair changed.**
- **J103b, Budapest added as an HX-5 hub** (producer network decision). Liszt Ferenc airport `ap_bud` (47.4302 N, 19.2624 E, OurAirports): a hub row, 43 road rows and 240 sea-route rows, built the same way as before. From Csorvás it gives 4 h 37, faster than Sofia (4 h 51) but with more seat energy (18.8 against 17.1 MWh). It saves 4.8%, under the 15% of the energy rule, so **the default stays Sofia** and no figure changes; results.csv is byte-identical.

## Hub network expansion (job J104, 27 November 2026)

The user approved the list of missing hubs, and the producer asked for the HX-5 network to include every capital and every busy airport.

**What was added: 188 airports as `hx_hub` rows**, so the HX-5 hubs grow from 306 to 494 (all hubs, Gates and ports included: 336 to 524). Each new row carries the reason, and for busy airports the traffic source, in its note.

- **100 capital airports.** These are the main scheduled airports of the 105 capitals with no hub within 60 km (Natural Earth capitals; OurAirports airports with scheduled service).
  - **Skipped:** Andorra, Vaduz, Monaco and San Marino have no airport of their own. Yamoussoukro has no scheduled service; Abidjan is already a hub.
  - **Choices made:** Nicosia uses Larnaca (LCA), not Ercan, which is served only from Turkey. Amman uses Queen Alia (AMM). Castries uses Hewanorra (UVF). Mbabane uses King Mswati III (SHO). Phnom Penh uses the new Techo airport (KTI). Hargeisa (Somaliland) is included because Natural Earth lists it as a capital.
- **100 airports with at least 10 M passengers in their latest full year.** These are mostly 2025, with fiscal years for India, Japan, Australia and New Zealand. 12 of them are also capitals, so this adds 88 more airports.
  - **Sources:** ACI-NA 2025; CAAC 2025; UK CAA; ADV; Assaeroporti; Aena; MLIT; KAC; AAI; AOT; FRACS; and the operators. Each source is cited in the hub row.
  - **Second airports in hub cities are included.** Examples are Paris-CDG, Tokyo-Narita, Seoul-Incheon, Bangkok-Suvarnabhumi, São Paulo-Guarulhos, London Gatwick, Stansted and Luton, and New York Newark and LaGuardia.
  - **Weak figures, used as found:** Moscow Sheremetyevo, Oslo, Stockholm Arlanda and Heraklion (10.03 M) rest on Wikipedia or secondary sources. Colombo's 10.2 M depends on the scope counted.
- **Positions** are today's airports from OurAirports. `game/data/airports_2075.csv` has `model_hub` set for each. Bucharest Otopeni now maps to its own hub instead of Băneasa.
- **Road distances:** 4,317 rows, made with game/tools/road_network.py's method on Natural Earth roads (19 min). `road_km.csv` has grown from 3,291 to 7,608 rows; `road_points.csv` has 188 more points.
- **Sea routes:** a full rebuild with tools/hx5_sea_routes.py took 13.5 min on 18 workers. 105,326 pairs (14.6 MB, was 5.7 MB). All 40,583 earlier rows are byte-identical. A model run now takes about 7 s.

**What changes in the 12 pairs: nothing.** results.csv is byte-identical.

- **Pair 1.** It lists every airport in reach, so the 13 new hubs within 900 km of Csorvás became options.
  - New options: Sarajevo 4 h 42, Zagreb 4 h 45, Pristina 4 h 51, Podgorica 4 h 52, Skopje 4 h 54, Bucharest Otopeni 4 h 58, Ljubljana 5 h 01, Tirana 5 h 04, Chișinău 5 h 18, Venice 5 h 23, Munich 5 h 37, Bologna 5 h 38 and Prague 5 h 40.
  - None of them uses less energy than Sofia (17.4 MWh per passenger). None is 15% faster than it either.
  - So the energy-rule default stays HX-5 from Sofia, 4 h 51, and the SP-1 from the Adriatic Gate stays the fastest at 3 h 17.
- **The other pairs.** Pairs 2–4, 7–9, 11 and 12 list only spaceplane options from Gates. Pairs 5, 6 and 10 list hypersonic options from hubs that already existed. New airports near their ends (Gatwick, Newark, Aeroparque, Narita, Daxing, Wellington, Santa Ana) are therefore not options there.
- **Where the expansion does show:** in the game, whose router uses every hub. Station trips, the trip table and the airport map change there.

**J104b: three hubs moved to today's airports** (producer decision, OurAirports positions):
- `ap_tao` to Qingdao Jiaodong (Liuting closed in 2021);
- `ap_hfe` to Hefei Xinqiao (Luogang lost its scheduled flights in 2013);
- `ap_het` to Hohhot Shengle. OurAirports lists Baita as closed, and the switchover is given as 26 November 2026, but no official notice was found.

Their 116 road rows were rebuilt, and the sea table was rebuilt in full: 105,325 pairs, with every other row identical. results.csv and results.md are byte-identical.

**J107: hubs moved to today's airports or retired** (producer decision; globe-game's airport-name check; OurAirports positions):
- **Moved, keeping their ids:**
  - `ap_rep` to Siem Reap-Angkor SAI;
  - `ap_dkr` to Dakar Blaise Diagne DSS;
  - `ap_lad` to Luanda Agostinho Neto NBJ;
  - `ap_tip` to Tripoli Mitiga MJI;
  - `ap_mes` to Medan Kualanamu KNO.
- **Retired:**
  - `ap_ntr` Monterrey Del Norte, a general-aviation field; Monterrey keeps `ap_mty`;
  - `ap_sunchon_airport`, which OurAirports lists as Sunchon Air Base with no scheduled service.
- **Added:** `ap_fnj` Pyongyang Sunan. J104 had missed it because Sunchon lay within 60 km of the capital.
- **Kept:** `ap_iev` and `ap_dok`, closed only by the war, and the plan's coastal hubs `hx_trieste`, `hx_santiago`, `hx_santos` and `hx_london`.

Now 493 HX-5 hubs. The road rows were rebuilt (119), and the sea table was rebuilt in full: 104,900 pairs, with every row not touching these hubs identical. results.csv and results.md are byte-identical. A scratch game export matches the current one for all 2,970 trips and all 55 station trips.

**Scratch check (not adopted):** listing every HX-5 hub within 900 km of each end of each pair adds 605 options. It changes no fastest chain and no default; the medians, range and speed-ups stay the same. Where the SP-1 is the default, it is 42–68% faster than the lowest-energy HX-5 option, against the 15% of the energy rule. The fastest HX-5 alternatives would be:
- London → Sydney 5 h 15;
- New York → Perth 5 h 40;
- Buenos Aires → Tokyo 5 h 16;
- Santiago → Beijing 5 h 20;
- Lima → Jakarta 5 h 01;
- Nairobi → Vancouver 5 h 58;
- Madrid → Wellington 5 h 31;
- Los Angeles → Mumbai 5 h 03.

## Pod speeds (job J105, 27 November 2026)

The user asked for faster pods where 2075 allows. A scratch trial was run first, and aircraft-energy checked the air-hop physics. The producer then approved this set [P]:

- **High-speed road 550 → 600 km/h.** Maglev has already carried people at 603 km/h (JR Central L0, 21 April 2015).
  - The drag energy follows v²: 2.14 → **2.54 kWh per pod-km** solo, about 1,520 kW.
  - The spacing at the 2 s headway becomes about 333 m. Lane capacity stays 1,800 pods an hour.
- **Grid trunk 250 → 300 km/h.**
- **Two-speed air hop.**
  - 250 km/h under 60 km.
  - **350 km/h from 60 to 105 km**, as a compound cruise. Its energy per km is × 1.24, giving 1.677 kWh/km, and about 105 km (104.7) is the battery range at that rate.
  - 250 km/h from 106 to 130 km. The 130 km limit is unchanged.
  - The proposed flat 350 km/h with a 200 km range was dropped. With v² energy the same battery would reach only 66 km, and even at 1.24 × it reaches only 105 km.

| | Before | After |
|---|---:|---:|
| Csorvás → Singapore, SP-1 (fastest) | 3 h 17 | **3 h 05** |
| Csorvás → Singapore, HX-5 Sofia (default) | 4 h 51 | **4 h 45** |
| Csorvás → Singapore, Pontus corridor | 3 h 25 | 3 h 12 |
| Csorvás → Pula, high-speed road, 671 km | 77.5 min | 71.6 min |
| Riau Gate → Singapore, air hop, 89 km | 23.9 min | 17.8 min (350 km/h) |
| Pod energy per passenger, pair 1 SP-1 chain / HX-5 default | 409 / 296 kWh | 483 / 349 kWh |
| 2 London → Sydney | 2 h 37 | 2 h 34 |
| 3 New York → Perth | 2 h 59 | 2 h 55 |
| 4 Buenos Aires → Tokyo | 3 h 15 | 3 h 09 |
| 5 Reykjavík → Auckland | 4 h 52 | 4 h 49 |
| 6 Cape Town → Honolulu | 2 h 14 | 2 h 13 |
| 7 Santiago → Beijing | 3 h 25 | 3 h 18 |
| 8 Lima → Jakarta | 2 h 51 | 2 h 47 |
| 9 Nairobi → Vancouver | 3 h 39 | 3 h 31 |
| 10 Ushuaia → Anchorage | 4 h 22 | 4 h 22 |
| 11 Madrid → Wellington | 3 h 40 | 3 h 32 |
| 12 Los Angeles → Mumbai | 2 h 26 | 2 h 19 |
| Median, fastest / default | 3 h 16 / 3 h 20 | **3 h 07 / 3 h 14** |
| Range (both) | 2 h 14 – 4 h 52 | 2 h 12 – 4 h 49 |
| Speed-ups | 5.6–15.0× | 5.7–15.2× |

- **No pair changes vehicle or chain shape**, and no air hop replaces a road leg.
- **The wording** "about 2¼ to 5 hours", "six to fifteen times faster" and "18–40 hours today" all still hold.
- **The twin and the game** move to the same speeds.

## Options from every hub (job J108, 27 November 2026)

Each pair now lists its HX-5 options automatically, as the game's router does. `auto_hx5_routes` in `timing_model.py` adds every HX-5 hub within 900 km of each end (`hx5_auto_option_radius_km`), unless `data/routes.csv` already lists that hub pair. The flights follow the sea-route table like every HX-5 leg. `routes.csv` is unchanged, and listed options keep their reference times.

**Effect on the headline figures: none.** Every fastest chain, default, median, range and speed-up is unchanged; the existing columns of results.csv are byte-identical. Where the SP-1 is the default, it is 42–68% faster than the lowest-energy HX-5 option, against the 15% the energy rule needs. Pairs 1, 5 and 10 keep their HX-5 defaults.

**New output: the HX-5-only fallback,** the fastest chain if only the HX-5 flies. It appears as columns `hx5_fallback_*` in results.csv and as a section in results.md.

| Pair | Fastest (SP-1 unless marked) | HX-5-only fallback | From → to |
|---|---:|---:|---|
| 1 Csorvás → Singapore | 3 h 05 | 4 h 27 | Belgrade → Singapore (listed) |
| 2 London → Sydney | 2 h 34 | 5 h 14 | Heathrow → Sydney |
| 3 New York → Perth | 2 h 55 | 5 h 39 | New York JFK → Perth |
| 4 Buenos Aires → Tokyo | 3 h 09 | 5 h 14 | Buenos Aires → Tokyo Haneda |
| 5 Reykjavík → Auckland | 4 h 49 (HX-5) | 4 h 49 | Keflavík → Auckland (listed) |
| 6 Cape Town → Honolulu | 2 h 13 | 4 h 59 | Cape Town → Honolulu (listed) |
| 7 Santiago → Beijing | 3 h 18 | 5 h 18 | Santiago → Beijing Capital |
| 8 Lima → Jakarta | 2 h 47 | 4 h 59 | Lima → Jakarta |
| 9 Nairobi → Vancouver | 3 h 31 | 5 h 58 | Nairobi → Vancouver |
| 10 Ushuaia → Anchorage | 4 h 22 (HX-5) | 4 h 22 | Ushuaia → Anchorage (listed) |
| 11 Madrid → Wellington | 3 h 32 | 5 h 30 | Madrid → Wellington |
| 12 Los Angeles → Mumbai | 2 h 19 | 5 h 02 | Los Angeles → Mumbai |

So every pair is under 6 hours door to door even without the spaceplane.

`python run.py --pair N` lists the listed chains plus the three fastest automatic ones.

## SP-1 from every airport (job J117, 28 November 2026)

The user decided that the SP-1 spaceplane flies between continents from every international airport, not only from the 28 Gates. This matches Paper 4, where the SP-1/O flies to orbit from any international airport. Aircraft-energy defined the rule (bible §4, Hypersonic tab) [P]:

- **Take-off and ferry.** The SP-1 takes off from the runway on its air-breathing first stage. It climbs out like an airliner and ferries subsonic at 900 km/h over land to an ignition zone over sea. Arrival mirrors this: re-entry and glide end over sea, then a subsonic ferry to the airport.
- **Block time** = 25 + (d − f) / 1,000 + f / 15 minutes, where f is the ferry km at both ends.
  - Coastal Gates on their listed routes keep f = 0, so their figures are unchanged.
  - The longest ferry is **1,500 km at each end** [S]; beyond it the Hive offers the HX-5.
- **Ferry energy** is 8.5 kWh per seat-km for the ferry km; the SP-1 seat-km rate applies to the rest.
- **Handling** at an airport is as at a Gate: 28 min out, 22 min in, with the apron airside.
- **The ferry table.** `data/sp1_land_km.csv` comes from `tools/sp1_land_bearings.py`, using Natural Earth 1:10m land and the same poles as the HX-5. For every airport and Gate, and every whole-degree bearing, it gives the land km beyond the free first 150 km up to the first sea or polar point. The model uses the bearing to the other end.
- **Automatic options.** Every Gate and airport within 900 km of each end, at least 5,000 km apart, is an SP-1 option, as for the HX-5 (J108). On these options the ferry rule applies at both ends, Gates included, so a short great circle that leaves a Gate over land pays for its land leg. The listed Gate options keep their curated corridors.

| Pair | Before: fastest / default | Now: fastest / default | Now flies |
|---|---:|---:|---|
| 1 Csorvás → Singapore | 3 h 05 / 4 h 45 | 3 h 05 / 4 h 45 | unchanged (Adriatic Gate SP-1; HX-5 Sofia) |
| 2 London → Sydney | 2 h 34 | 2 h 34 | unchanged (North Sea Gate) |
| 3 New York → Perth | 2 h 55 | 2 h 55 | unchanged (Wallops Gate, the long way) |
| 4 Buenos Aires → Tokyo | 3 h 09 / 3 h 09 | **2 h 49** / 3 h 14 | Montevideo → Haneda / Buenos Aires → Narita |
| 5 Reykjavík → Auckland | 4 h 49 (HX-5) | **1 h 57** (SP-1) | Keflavík → Auckland |
| 6 Cape Town → Honolulu | 2 h 13 | **1 h 50** | Cape Town airport → Oahu Sea Gate |
| 7 Santiago → Beijing | 3 h 18 / 3 h 18 | **2 h 35** / 3 h 01 | Santiago → Jinan / Santiago → Haiyang Gate |
| 8 Lima → Jakarta | 2 h 47 | **1 h 59** | Lima airport → Jakarta airport |
| 9 Nairobi → Vancouver | 3 h 31 | 3 h 31 | unchanged (Malindi Gate) |
| 10 Ushuaia → Anchorage | 4 h 22 (HX-5) | **1 h 53** (SP-1) | Ushuaia → Anchorage |
| 11 Madrid → Wellington | 3 h 32 / 3 h 32 | **2 h 34** / 2 h 56 | Bilbao → Wellington / Barcelona → Wellington |
| 12 Los Angeles → Mumbai | 2 h 19 | 2 h 19 | unchanged (Vandenberg Gate) |
| Median, fastest / default | 3 h 07 / 3 h 14 | **2 h 34 / 2 h 44** | |
| Range, fastest / default | 2 h 12 – 4 h 49 | 1 h 50 – 3 h 31 / 1 h 50 – 4 h 46 | |
| Speed-ups | 5.7–15.2× | 6.0–21.1× | |

- **Defaults.** In pairs 4 and 11 the energy rule picks a shorter, lower-energy SP-1 than the fastest one. In pair 4 the default (3 h 14) is now 5 min slower than the old listed long way, because it uses less energy.
- **Pair 1.** Its default stays the HX-5, because the SP-1 is offered below 12,000 km only for urgent trips.
- **HX-5-only fallbacks (J108)** are unchanged; every pair is still under 6 hours without the spaceplane.
- **The headline wording** becomes "about 2 to 5 hours" (fastest 1 h 50 – 3 h 31, default up to 4 h 46) and "six to twenty-one times faster".

## Limits (read before quoting a number)

- **SP-1 from airports (J117): launch corridors on automatic routes are not curated.** The ferry rule checks only where ignition happens (open sea or the poles). The boost then overflies land at altitude, as the listed Gate routes already do. Designated empty desert or ice corridors also count as ignition zones [A], but the table uses sea and poles only, so inland ferries come out conservative.
- **SP-1 automatic options fly the great circle only.** There are no automatic long-way-round routes; the listed long-way Gate options (pairs 3, 4 and 12) remain.

- **Schedules.** Every 2075 time assumes the booking is timed to a departure.
  - That is fair for pods and high-speed roads, which run on demand.
  - It is generous for the SP-1: a reference airport has about two spaceplane departures a day.
  - Small hubs (Keflavík, Ushuaia, Anchorage) would see a few hypersonic flights a week.
  - Add the wait for the next departure when a traveller cannot choose the hour.
- **Launch corridors are speculation.** The spaceplane times for Csorvás → Singapore, Nairobi → Vancouver and Los Angeles → Mumbai assume corridors that leave over land. The model shows the cautious alternatives where the plan gives them:
  - Pontus Gate: 4 h 23;
  - the long way round, Los Angeles → Mumbai: 2 h 57.
- **Coastlines.** The model knows where the sea is only for the HX-5 (the sea-route table, J100) and for ground legs in the road table.
  - Launch directions of the SP-1 are inputs, not computed.
  - Pod-only chains are generated only up to 1,600 km. A land link is assumed unless `data/links.csv` and the `landmass` columns say otherwise (see "Land links" above).
  - Ground legs use real road distances where `data/road_km.csv` has the pair (J97); other legs use 1.15 × the straight line.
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

**2026 itineraries.** Flightmapper route and flight pages, accessed 23 Nov 2026. The URLs for each pair are in `data/pairs.csv` (column `sources_2026`) and are printed by `python run.py --pair N`. The Csorvás drive time to Vienna airport comes from Rome2rio (free-flow), and the TR61 times from Flightmapper and AeroRoutes (winter 2026/27 timetable, checked 27 Nov 2026).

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
data/links.csv      fixed links between landmasses (bridges, tunnels, causeways) and the straits with none
data/road_km.csv    real road distances between places, ports and hubs (Natural Earth 1:10m roads; J97)
data/road_points.csv  coordinates of the points named in road_km.csv
data/hx5_sea_routes.csv  HX-5 path between every pair of hypersonic hubs at least 3,000 km apart: Mach 5 over oceans and poles only (J100)
data/sp1_land_km.csv     SP-1 subsonic ferry km per airport or Gate and whole-degree bearing (J117)
tools/sp1_land_bearings.py  builds data/sp1_land_km.csv
tools/hx5_land.py   the land grid and over-land measure (Natural Earth 1:10m land; the poles)
tools/hx5_sea_routes.py  builds data/hx5_sea_routes.csv (needs numpy)
tools/hx5_land_check.py  checks a game export: no HX-5 leg at Mach 5 over land
data/parameters.json  every timing and energy parameter, with unit, tag and source
tests/test_model.py unittest suite (python -m unittest discover -s tests -v)
output/             written by run.py
```
