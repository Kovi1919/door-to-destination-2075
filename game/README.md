# Door to Destination 2075: Globe Journey

**Pick any start and any destination, on Earth or in orbit, and play the 2075 trip door to door.**
*Concept 2075, simulated.* It is a browser game, not a certified simulator.

![The globe planner: Paris to Tokyo](screenshots/01_globe_planner.png)

## Play it

- **From disk, no network:** open `dist/door-to-destination-globe.html`. Everything is inside one file of 2.3 MB.
- **Hosted (for example GitHub Pages):** open `index.html`. It loads three.js r170 from a pinned CDN URL with a subresource-integrity hash, and nothing else.

Controls:
- Choose **From** and **To**. There are 55 places on every continent, from big cities to remote villages, and six stations in orbit. **Home** (a village in Őrség, Hungary) is one of the starts. You can also click places on the globe: first the start, then the destination; zoom in to see every place.
- **Fastest** is the quickest chain the model finds. **Hive default** is the chain the Hive offers first, using its energy rule.
- **Graphics** (Auto, High, Low) sets the drawing resolution. Auto caps it at about 2.4 million pixels. If frames run slow it first turns the glow off, then lowers the resolution, then turns shadows off.
- **Glow** (On, Off): bright things (the pod's light bar, engine plumes, the Sun, lamps) bleed a little light, as in a camera. It roughly halves the frame rate, which stays above 60 a second on the test laptop; Low turns it off.
- **Play** runs the journey. Space pauses; ← and → move between steps; 1, 2 and 4 set the speed; H hides the whole interface for a clean view; ? shows the controls; Esc returns to the planner. Click any step on the timeline to jump to it.

The interface while a journey plays (our own design, the "flight deck"):
- **Trip bar** (top): the route, the door-to-door clock, the total, how long until you arrive, and how much the scene is sped up.
- **Now card** (left): the mode, what is happening right now in plain words, the step's time, distance and energy, and what comes next and when.
- **Flight deck** (bottom). Its glowing edge takes the colour of the mode you are in.
  - **Speed dial:** the speed of whatever is carrying you, the pod or the aircraft, in every mode. The dial's scale follows the mode (0–60 km/h in the street, 0–600 on the highway, 0–6,000 for the HX-5, 0–28,000 for the spaceplane), with Mach or km/s beside it in flight.
  - **Height:** the height, with what it means there: the Hive's air layers in air mode, the flight's altitude profile in flight, the lane and the maglev state on the highway.
  - **Tiles:** distance or time left in this step, time until arrival with the local time there, and the energy used so far per passenger.
  - **Timeline:** one block for each step, sized by its time, with an icon, a name and a duration.
- **Right side:** a small globe with your position, the local time at both ends, and the race against the same trip in 2026.
- On a phone the deck shrinks to the controls, speed, height, the step and the arrival time.

## What you see

The full door-to-door chain plays with a live clock. The bar along the bottom shows every leg, and the clock shows how much time is compressed in each leg.

| Leg | Scene |
|---|---|
| **At the door** | The travellers walk out of the front door and get into the pod, and at the far end they walk from the pod to the door. From a village, or wherever the trip starts with an air hop: a house with its garden. The pod waits on the drive at the door, then rolls in road mode down the drive to the garden pad. |
| **Air mode** | The pod flies on small open rotors that come out of its roof; there are no duct rings. Two rail doors open, four arms rise from the roof rails into an X (45° out, 35° up), and at each tip a pair of rotors spins up as its blades swing out: 8 rotors of 2.3 m, 3 blades each. The real sequence takes about 9 s to deploy and 10 s to stow; the game shows it in about 4 s and 3 s. The Hive clears the take-off. The pod lifts straight up to 150 m inside the 30 m clear circle, moves into the Hive's air layers (local 300–600 m, or regional 600–1,500 m) and cruises at 250 km/h. It comes straight down on the pad of a high-speed road port, beside the on-ramp, with the highway and its traffic in view. |
| **High-speed mode** | A multi-lane maglev highway, played as one unbroken ride. The pod drives from the pad to the on-ramp and up it on its wheels, in a queue of other pods. In the outer **speed-up lane** the track's motor accelerates it; above about 50 km/h its magnet skids lift it and the wheels retract. The Hive holds a gap, and it moves over into the inner **full-speed lane** at 550 km/h. Every lane carries traffic, and every pod has a slot of its own, so no pod ever passes through another. The full-speed lane is a stream of 13 m slots; every sixth slot is kept free for the pods coming up the ramp, and the slots either side of ours stay empty. Other pods join from, or leave for, other ports on the same speed profile as ours. Both lanes of the opposite carriageway run behind a glass screen. Near the Gate it moves back out, brakes, touches down and drives down the off-ramp. Pods travel one by one; there are no carrier sleds and no coupled trains. |
| **Gate or airport** | Every airport serves both hypersonic airliners and spaceplanes; the stand next to yours holds the other kind. The pod comes down the highway's off-ramp, which stands behind the apron, drives along the stand road and across the apron, and docks at the aircraft door. There is no check-in hall: the sealed luggage cassette goes into the hold, and the pod drives clear before the aircraft moves. The aircraft then taxis forward along the yellow line to the runway and takes off; an arriving aircraft lands, taxis in nose first and stops on the stand. **No aircraft ever reverses.** |
| **HX-5, QSA-2075, SP-1** | The three aircraft are modelled in detail: lofted bodies, airfoil wings, window rows that follow the hull, cockpit glazing, a plume at every engine nozzle, navigation lights and landing gear that retracts. **In flight** you see the aircraft itself from alongside at its true height over a true-size Earth: clouds far below, the curve of the horizon, a deep indigo sky at 26 km and a black one with stars on the SP-1's arc. The rest of the flight is drawn as an arc over the globe at its true altitude: 26 km for the HX-5, 17 km for the QSA and a suborbital arc for the SP-1. Day and night move with the clock. |
| **Arrival on Earth** | At the far Gate a pod takes the highway (or a grid trunk, a powered dual carriageway at 250 km/h) to the city, whose skyline rises at the end of the road. It then drives through the city streets in **road mode**, following every traffic rule: lights, zebra crossings, the junction box and safe gaps. The drive carries straight on to the destination door, where the pod pulls into the kerb bay under a canopy. The trip ends only when it has parked. If the destination is a village, the pod flies the last hop from the road port instead, lands on the garden pad and drives up to the door. |
| **Up to a station** | **One spaceplane flight from the airport you start at, with no change of aircraft.** The six stations fly one ring over the equator, 500 km up. From an airport on the equator the SP-1/O climbs straight up as a station comes over (one passes every 17 minutes). From any other airport it first cruises to the equator inside the atmosphere at about Mach 8, turning on its wings, then climbs to the ring: still one flight. It docks on the station's axis. |
| **The six stations** | Daedalus, Destiny, Aurora, Apollo, Enterprise and Challenger are identical. They share **one ring over the equator, 500 km up, 60° apart**, with their spin axes parallel to the Earth's. Each is the project's cylinder design in its final form: 1.66 km across and 1.66 km long, 28 Mt, **solar skin on 99.9% of the outside**, 48 light tunnels of 4 m (4 rows of 12), each under a 12 m collector, two ring radiators 76 m wide, and solar-skin end caps that turn with the drum. Only the dock hub on the axis does not spin. There is no Transfer Wheel and no Orchard Ring. |
| **Inside the station** | After docking, a lift takes you down the end wall. You walk out on Harbour Town's avenue under blossom trees; the land rises on both sides and closes overhead, the light spine on the axis is the sky light (sun-spectrum lamps, 10,000 lux at midday), the sunbeams from the 48 tunnels rise to mirrors on the spine and come down on 16 sun squares, and the far end wall holds the oxygen works. The land is continuous: towns, fields, woods and lakes. The station keeps Universal Time: if you arrive between 23:00 and 05:00 the sky light is dimmed to moonlight and the sunbeams are off (trips from East Asia and the Pacific usually arrive at night). |

Each scene shows the place the pod has just left or is about to reach, and a short fade marks each change of scene, so the trip reads as one ride from door to door.

A **"same trip, same moment"** panel compares your progress with the same trip in 2026, for the model's 12 sourced city pairs. For every other pair the 2026 time is an estimate and is marked "≈". It shows where a 2026 traveller would be at the same time, for example still in check-in or waiting for a connection. A small globe shows where you are during the local scenes.

**Modelled in Blender.** `tools/blender_assets.py` builds the trees, the people, a humanoid helper robot and three towers of a 2075 city in Blender 5.3, bakes their shading (ambient occlusion) into the models and writes them to `data/assets.json` (about 0.8 MB). Everything is modelled from scratch; no model is downloaded. To rebuild them:

```
"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" --background --python game/tools/blender_assets.py
```

**What 2075 looks like here.** Only technology that the laws of physics allow is shown, drawn from credible forecasts and from science fiction that does not break physics:
- humanoid helper robots (Musk forecasts more humanoid robots than people): they carry luggage cassettes at the door, work the airport apron and help on the pavements;
- holograms: light signs drawn in the air over the pad, the ramps, the junction and the stand;
- towers that twist, swell and carry roof gardens and pod decks;
- spaceplanes from runways for long trips (SpaceX's Starship point-to-point idea, flown here as a runway spaceplane, the project's own design);
- no teleporting, no faster-than-light travel, no anti-gravity: in Michio Kaku's terms, only "Class I" ideas, which break no known law of physics.

**The dock.** There is no jet bridge and no stairs. The aircraft lowers two slim lit rails from its door to the pod; a glass lift capsule rides down them, seals to the pod's side, takes the travellers up to the cabin and folds away. The stand has a lit docking bay with a guide ring and chevrons.

**The aircraft** now carry panel seams, heat-shield tile lines (spaceplanes), cockpit frame bars, lit door frames, antennas, a satcom blister, landing lights, nozzle petals, an air-data probe and their name on the hull.

Small things to look for:
- on the planner globe, the day's other flights move along great circles between the airports (illustrative traffic, not a schedule);
- over the village, a flock of birds, and a pond beside the house;
- along the highway, country-road bridges on earth ramps, a power line, a solar farm and a river;
- in the city, a 2075 skyline of Blender-modelled towers, parcel drones above the roofs, delivery robots, helper robots, benches and bins;
- at the airport, another aircraft climbing out in the distance and a windsock that moves;
- inside the station, sailing boats on the lakes.

## Where the numbers come from

- **Every Earth time and energy figure comes from the runnable timing model** in [`../timing-model/`](../timing-model/), with the same data files, rules and code. `tools/export_journeys.py` runs the model for every pair of places and writes `data/journeys.json`; the game only plays what the model computed.
  - **Places.** The 24 places of the model's 12 city pairs, plus 31 more in `data/places.csv`: cities on every continent and seven villages (Zermatt, Loiyangalani, Hampi, Shirakawa-go, Monument Valley, Ollantaytambo, Silverton). A village needs a high-speed road port within the pod's air range (130 km with the roof rotors), so that file also adds one port near each. These additions are game data, tagged [S].
  - **The 12 model pairs** have their listed long-haul options and sourced 2026 itineraries. Őrség → Singapore shows **3 h 15** by SP-1 (fastest) or **5 h 12** by HX-5 (Hive default). London → Sydney shows **2 h 52**. The test reads these from the model's results file, so the game follows the model if it changes.
  - **Reversed pairs** use the same flights reversed. Their 2026 figure is the forward trip's, and the game says so.
  - **Every other pair is auto-routed.** The model's own rules choose between candidate SP-1 flights between the two Gates each end reaches fastest, candidate HX-5 flights between the two nearest hypersonic hubs, a QSA flight, or the pod alone. **Launch corridors and Mach 5 sea routing are not checked for these pairs**, and the game flags them.
  - **Pairs with no chain.** Of 2,970 ordered pairs, 2,830 have a chain. The other 140 are pairs too close for a long-haul flight with no ground link or shared airport in the model (for example Wellington to Sydney); the game says so. Every place has a trip to a station.
- **2026 comparison.** It is sourced for the 12 pairs. For every other pair it is an **estimate**, marked "≈": 45 min to the airport (150 from a village), 120 min before the flight, flights at 880 km/h on a route 8% longer than the straight line with 30 min a flight, 3 h per connection (one above 10,000 km, two above 17,500 km), 60 min after landing and 30 min to the door (150 to a village). Under 300 km it is a car at 80 km/h. The numbers are fitted to the 12 sourced trips and stored in `journeys.json`.
- **Station trips** use the model for the Earth part: the door, the air hop or city streets, the high-speed road and 45 minutes of spaceplane handling at the airport. The flight up is this game's proposal, in `data/space_parameters.json`: ONE SP-1/O flight in two phases, an air-breathing hypersonic cruise inside the atmosphere to the equator at about Mach 8 (8,700 km/h; NASA's X-43A scramjet reached Mach 9.6 in 2004), then the rocket climb to the ring, 90 min from the equator to docking, then 30 min to dock and ride the lift down. All 55 places have a station trip, each from the airport that gives the shortest time; the full list is in `data/station_trip_times.md`. Examples: Singapore **2 h 58**, New York **3 h 29**, London **3 h 45**, Nairobi **3 h 53**, Home (Őrség) **4 h 11** from Trieste–Venice. The median is 3 h 53. Energy is shown only for the Earth part, because the model has no orbital energy.
- **Open point of the one-flight rule.** A flight from a high latitude must turn east into the equatorial ring. The game assumes the spaceplane makes this turn on its wings in the upper air as it crosses the equator. The propellant and heating this costs are not modelled. The timing model and the project bible still treat spaceports (Gates) and hypersonic airports as separate places; in the game every airport launches the SP-1/O, and the Earth trips keep the model's own airports until the model is changed.
- **Why one ring over the equator.** Near the equator the Earth's magnetic field turns away most cosmic rays: the dose inside is about 13 to 14 mSv a year behind the 2.1 t/m² wall, below the 20 mSv a year limit for radiation workers; the same wall in an orbit inclined 58° would give about 44. Six stations on one circle can never meet, and a station passes over an equatorial Gate every 17 minutes. The price is that a flight from an airport away from the equator must cruise to the equator first. The numbers are from the project's station note (`DAEDALUS_V7_LOW_ORBIT.md`), which cites Globus and Strout (2017).
- **Can the Earth's magnetic field protect a station from space debris? No.** The field turns charged particles, so it cuts radiation in low orbit. Debris is uncharged matter moving at 7–8 km/s and is not deflected. The stations rely on their rock shield (about 1.7 m, 4.5 t/m²), which stops small fragments, and on the Hive tracking larger objects so that they can be avoided or removed by clean-up tugs. Low orbit is where debris is densest, so this is the price of being 1.5 hours from Earth.
- **Not settled by the game:** building six stations of about 70 million tonnes each in low orbit, and keeping them clear of the atmosphere's drag, is not costed here. The papers are being brought into line with this design.
- Gate handling keeps the timing model's minutes: 45 min to leave and 22 min to arrive. The game describes the runway-spaceplane design. The model's own notes still describe the older pad and tower.
- The high-speed road uses the model's own-maglev rule (4.3 + d / 550 × 60 min) and its energy figure for pods a few metres apart in the full-speed lane.

To regenerate the data and the build:

```
python game/tools/export_journeys.py     # timing model -> game/data/journeys.json
node game/tools/build.mjs                # -> game/index.html and game/dist/door-to-destination-globe.html
```

`build.mjs` needs `esbuild` and `three` (0.170.0). It uses `game/node_modules` if present, or else the digital twin's (`npm install` in `twin/`).

## The traffic-rule engine

Road mode runs a compact port of the rule engine from the earlier game (now in [`legacy/`](legacy/)):
- intelligent-driver car following;
- the amber-light dilemma rule;
- zebra crossings, and keeping the junction box clear;
- the same automated checks, each counted live:
  - speeding;
  - running a red light;
  - running an amber light after deciding to stop;
  - tailgating with a gap under 1.0 s;
  - collision;
  - failing to yield to a pedestrian;
  - **harsh braking below −3.2 m/s²**;
  - stopping inside the junction box.

**Fix for the legacy marginal harsh-braking case.** The old game braked at −3.5 m/s² while keeping a crossing clear behind a bus. In the new engine, stop targets that are a choice (red or amber stop, zebra yield, keep-clear) are decided only while they can be met at 2.0 m/s² or less. Each one then follows a constant-deceleration speed envelope (v ≤ √(2 · 1.6 · d)) instead of the IDM interaction term. In the test, the pod's hardest braking is −2.41 m/s².

## Tests

```
node game/tests/run_tests.mjs            # checks; writes tests/test-report.json
node game/tests/run_tests.mjs --shots    # also renders the screenshots below
node game/tests/perf.mjs 1600 1000 2     # frames per second in each scene, at a 3200 x 2000 screen
```

The test uses Playwright with Chrome and checks 26 things. The latest run passed all 26 (`tests/test-report.json`):
- The self-contained build opens from disk with no console errors or warnings and makes no network request.
- The game times match `timing-model/output/results.csv` for all 12 pairs, both fastest and Hive default, to within the CSV's 0.1 min rounding.
- For all 2,830 Earth trips between the 55 places and all 55 station trips, the legs add up to the totals the model gave.
- Every place has a station trip, and each is one spaceplane flight with no change of aircraft.
- Every place reaches at least 30 others; the 2026 time is sourced for the 24 model trips and an estimate for the rest.
- The headline numbers match the model's results file: 3 h 15, 5 h 12 and 2 h 52.
- **Traffic rules: one simulated hour, 37 departures and 36 arrivals, 5.5 million checks, 0 violations.** The played journeys also have 0 violations.
- These journeys play end to end, each shows the in-flight view, and the clock stops on the model's total: Home → Singapore (SP-1 and HX-5), London → Sydney, Zermatt → Ollantaytambo (village to village), Paris → Tokyo, New York → Daedalus and Nairobi → Apollo.
- **No jumps.** On every frame of the played journeys (about 16,000 frames) the pod and the camera move continuously within each shot.
- **No pod passes through another pod.** The same frames are checked for overlapping pods and for the pod touching the aircraft: 0 overlaps. The highway, the grid trunk and both Gate scenes are also swept in 1,000 steps each: 0 overlaps among the 164 pods on the highway.
- Every scene holds 30 frames a second or more, with no stall over a quarter of a second when a scene first appears.
- In air mode the pod has 4 arms out with 8 open rotors of 3 blades and no duct rings; on the highway everything is stowed; no wheels show in the air or on the maglev.
- Inside the station the sky light is full by day and dimmed to moonlight at night.
- The interface shows a live speed in every mode (for example 550 km/h on the highway, 5,382 for the HX-5, 27,400 in orbit), and the height, step, arrival, energy and next-step fields are filled.
- The phone layout (390 × 844) works.
- `index.html` loads three.js from the pinned CDN with SRI, and makes no other request.

## Screenshots

| | |
|---|---|
| ![Home](screenshots/02_home_at_the_door.png) At home: the pod at the door | ![Drive](screenshots/03_home_drive_to_the_pad.png) Down the drive to the garden pad |
| ![Rotors](screenshots/04a_roof_rotors_deploy.png) The roof rotors deploy | ![Night](screenshots/24a_station_at_night.png) Inside the station at night |
| ![Take-off](screenshots/04_air_mode_takeoff.png) Air mode: vertical lift | ![Cruise](screenshots/05_air_mode_cruise.png) Cruise in the Hive's layers |
| ![Landing](screenshots/06_landing_beside_the_highway.png) Landing beside the highway | ![Pad to ramp](screenshots/07_pad_to_the_on_ramp.png) From the pad to the on-ramp |
| ![On-ramp](screenshots/08_on_ramp_queue.png) Up the on-ramp, in the queue | ![Speed-up](screenshots/09_speed_up_lane.png) The speed-up lane |
| ![Full speed](screenshots/10_full_speed_lane_traffic.png) The full-speed lane, 550 km/h | ![Off-ramp](screenshots/11_off_ramp_to_the_gate.png) The off-ramp to the Gate |
| ![Stand](screenshots/12_gate_pod_arrives_at_the_stand.png) The pod reaches the stand | ![Boarding](screenshots/13_gate_boarding.png) Docked at the spaceplane |
| ![Take-off](screenshots/14_gate_runway_takeoff.png) Runway take-off | ![Arc](screenshots/15_spaceplane_arc.png) SP-1 arc over the globe |
| ![HX-5](screenshots/16_hx5_hypersonic.png) HX-5 at Mach 5, 26 km | ![Trunk](screenshots/17_grid_trunk.png) Grid trunk to the city |
| ![City](screenshots/18_city_drive_by_day.png) Through the city streets | ![Door](screenshots/19_destination_door.png) At the destination door |
| ![Up](screenshots/20_straight_up_to_the_station.png) The SP-1/O on its way up to the station | ![Station](screenshots/21_station_exterior.png) A station in the ring over the equator |
| ![Docking](screenshots/22_station_docking.png) Docking on the axis | ![Town](screenshots/23_station_harbour_town.png) Harbour Town's avenue |
| ![Inside](screenshots/24_station_inside.png) Inside: the land closes overhead | ![Six stations](screenshots/25_six_stations_planner.png) The six stations on the planner |
| ![HX-5 in flight](screenshots/16a_hx5_in_flight.png) The HX-5 in flight at 26 km | ![SP-1](screenshots/15a_sp1_above_the_air.png) The SP-1 above the air |
| ![Village landing](screenshots/20a_inbound_hop_lands_in_the_village.png) The last hop lands in the village | ![Village door](screenshots/20b_village_door.png) At a village door |

## Honesty notes

- This is a concept for 2075. Every vehicle, Gate and habitat is a design proposal, and the physics is simplified.
- Altitudes on the globe are true to scale. Vehicle markers are not. On-screen distances in the local scenes are compressed, but the speeds and times shown are the model's.
- The SP-1 altitude profile is illustrative; the model gives its block time, not its trajectory.
- Coastlines are hand-drawn simplifications, accurate to about 1–2°.
- **Privacy:** there are no accounts, cookies, storage, analytics or tracking. The self-contained build makes no network request.
- **The pod is the AERO X-75**, modelled on the project's concept image and at the spec's sizes (Five 5.5 × 2.05 × 1.55 m, Duo 4.2 m, Lounge 7.2 m). It has a low nose with a blue light bar, one smoked-glass bubble over pale seats, silver fenders and rear haunch, a dark flank scoop with blue accent and sill lines, a slim red tail bar, a dark roof blade, hidden wheels and blue underglow. The nose is long and pointed, with the glass running almost to its tip. The wheels sit inboard behind silver fairings with a blue hairline along their foot, so on the road only the lower edge of each tyre shows; they fold up into the fairings in the air and on the maglev. The glass canopy is a fixed centre strip between the two roof rails, with a gullwing half on each side. On the road and on the maglev only the two thin gloss-black roof rails, each with a blue hairline, show; in air mode four arms rise from them with eight small open rotors (see Air mode above). The other pods in the air carry the same arms and rotors. On the highway the wheels retract and the underfloor magnet skids glow. The camera stays close to the pod in every scene. All 3D models are original and built in code.

## Files

| Path | What |
|---|---|
| `index.html` | The game. three.js comes from the pinned CDN. |
| `dist/door-to-destination-globe.html` | The same game in one self-contained file that works from disk. |
| `src/` | Source (ES modules): `main.js` (planner, playback, HUD), `globe.js`, `street.js` (road and rule engine), `air.js` (home and air mode), `corridor.js` (multi-lane maglev highway and grid trunk), `cruise.js` (the aircraft in flight over a true-size Earth), `scenery.js` (sky, instanced traffic, highway, city and airport backdrops), `hub.js` (Gates and airports), `space.js` (the station, outside and inside), `pod.js`, `vehicles.js`, `geo.js` |
| `data/journeys.json` | All trips, exported from the timing model (generated) |
| `data/places.csv` | The 31 extra places and 7 extra road ports (game data) |
| `data/space_parameters.json` | The six stations (Daedalus, Destiny, Aurora, Apollo, Enterprise, Challenger), the flight up, and the debris note |
| `tools/` | `export_journeys.py`, `build.mjs` |
| `tests/` | `run_tests.mjs` (the headless test), `perf.mjs` (frame-rate probe), `test-report.json` |
| `legacy/` | The earlier road-only game, *Universal Pod Ride*, kept for reference |

Licence: MIT (code). See the repository's `LICENSE`.
