# Door to Destination 2075: Globe Journey

**Pick any start and any destination, on Earth or in orbit, and play the 2075 trip door to door.**
*Concept 2075, simulated.* It is a browser game, not a certified simulator.

![Concept image: the AERO X-75 pod in air mode over a village](../docs/images/pod_air_village.jpg)

## Play it

- **From disk, no network:** open `dist/door-to-destination-globe.html`. Everything is inside one file of 6.8 MB.
- **Hosted (for example GitHub Pages):** open `index.html`. It loads three.js r170 from a pinned CDN URL with a subresource-integrity hash, and nothing else.

Controls:
- **The planner is a mission console that never needs scrolling.** Five sections sit in the top bar: **Journey** (plan and play a trip), **Emergency**, **Featured** trips, **Network** (every airport on the globe) and **About** (display settings and credits). One compact card on the left holds the section; the globe sits clear of it. For a planned journey a **step ribbon** runs along the bottom: one block for each step with its clock time, how long it takes and the distance, wider for the longer steps. Point at a block to light that step on the globe; click it to play the journey from there. A test checks at 1280 × 720, 1600 × 1000 and 1920 × 1080 that every panel is inside the window, nothing needs scrolling and no panels overlap.
- Choose **From** and **To**. There are 55 places on every continent, from big cities to remote villages, and six stations in orbit. Csorvás, a small town in Békés County, Hungary, is one of them. You can also click places on the globe: first the start, then the destination; zoom in to see every place.
- **Fastest** is the quickest chain the model finds. **Hive default** is the chain the Hive offers first, using its energy rule.
- **Graphics** (Auto, High, Low) sets the drawing resolution. Auto caps it at about 2.4 million pixels. If frames run slow it first turns the glow off, then lowers the resolution, then turns shadows off.
- **Glow** (On, Off): bright things (the pod's light bar, engine plumes, the Sun, lamps) bleed a little light, as in a camera. It roughly halves the frame rate, which stays above 60 a second on the test laptop; Low turns it off.
- **Play** runs the journey. Space pauses; ← and → move between steps; 1, 2 and 4 set the speed; H hides the whole interface for a clean view; ? shows the controls; Esc returns to the planner. Click any step on the timeline to jump to it.
- **Look around** while a journey plays: drag to turn the camera round what it is looking at (the pod or the aircraft when they are in view), scroll to zoom. The view stays where you put it, also into the next steps; double-click, press C or use the **View** button for the scene's own camera again.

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
| **Air mode** | The pod flies on small open rotors that come out of its roof; there are no duct rings. The deploy follows the design note step by step: the rail doors swing open 110°, four arms rise from the roof rails into an X (45° out, 35° up) with the folded blades clipped along them, the down-locks engage and a blue lock light comes on round each motor pod, the doors close flush, and each coaxial pair spins up while its blades swing out on their pins: 8 rotors of 2.3 m, 3 blades each. The stow is not the deploy played backwards: after touchdown the motors brake the rotors and turn each hub on to a fold position, the fold springs swing the blades back along the arm like closing a fan, the doors open, the arms swing down while each mast telescopes to the 0.22 m stowed depth, and the doors close and latch. The wheels fold into their fairings only once the pod is a few metres up, and come down again before touchdown. While the rotors turn near the ground a ring of downwash spreads across the pad. Position lights sit on the arm tips: red to port, green to starboard, white strobes at the rear. The real sequence takes about 9 s to deploy and 10 s to stow; the game shows them in about 3.3 s and 3 s. The Hive clears the take-off. The pod lifts straight up to 150 m inside the 30 m clear circle, moves into the Hive's air layers (local 300–600 m, or regional 600–1,500 m) and cruises at 250 km/h. It comes straight down on the pad of a high-speed road port, beside the on-ramp, with the highway and its traffic in view. |
| **High-speed mode** | A multi-lane maglev highway, played as one unbroken ride. The pod drives from the pad to the on-ramp and up it on its wheels, in a queue of other pods. In the outer **speed-up lane** the track's motor accelerates it; above about 50 km/h its magnet skids lift it and the wheels retract. The Hive holds a gap, and it moves over into the inner **full-speed lane** at 550 km/h. Every lane carries traffic, and every pod has a slot of its own, so no pod ever passes through another. The full-speed lane runs at a **2-second headway** (bible §14, 26 Nov 2026): one pod in each slot of about 306 m at 550 km/h, 1,800 pods an hour per lane, with block braking. A short light on the guide lines marks every slot boundary and travels with the stream, so the moving blocks the Hive holds between pods can be seen. The slots next to ours are kept for the pods queuing on our ramp. Close-gap platooning is only a later upgrade, if trials prove it, and the game does not show it. Other pods join from, or leave for, other ports on the same speed profile as ours. Both lanes of the opposite carriageway run behind a glass screen. Near the Gate it moves back out, brakes, touches down and drives down the off-ramp. Pods travel one by one; there are no carrier sleds and no coupled trains. |
| **Gate or airport** | Every airport serves both hypersonic airliners and spaceplanes; the stand next to yours holds the other kind. The pod comes down the highway's off-ramp, which stands behind the apron, drives along the stand road and across the apron, and docks at the aircraft door. There is no check-in hall: the sealed luggage cassette goes into the hold, and the pod drives clear before the aircraft moves. The aircraft then taxis forward along the yellow line to the runway and takes off; an arriving aircraft lands, taxis in nose first and stops on the stand. **No aircraft ever reverses.** |
| **HX-5, QSA-2075, SP-1** | The three aircraft are modelled in detail: lofted bodies, airfoil wings, window rows that follow the hull, cockpit glazing, a plume at every engine nozzle, navigation lights and landing gear that retracts. **In flight** you see the aircraft itself from alongside at its true height over a true-size Earth: clouds far below, the curve of the horizon, a deep indigo sky at 26 km and a black one with stars on the SP-1's arc. The rest of the flight is drawn as an arc over the globe at its true altitude: 26 km for the HX-5, 17 km for the QSA and a suborbital arc for the SP-1. Day and night move with the clock. |
| **Arrival on Earth** | At the far Gate a pod takes the highway (or a grid trunk, a powered dual carriageway at 300 km/h) to the city, whose skyline rises at the end of the road. It then drives through the city streets in **road mode**, following every traffic rule: lights, zebra crossings, the junction box and safe gaps. The drive carries straight on to the destination door, where the pod pulls into the kerb bay under a canopy. The trip ends only when it has parked. If the destination is a village, the pod flies the last hop from the road port instead, lands on the garden pad and drives up to the door. |
| **Up to a station** (the stations are an original design by Robert Kovacs) | **One spaceplane flight from the airport you start at, with no change of aircraft.** The six stations fly one ring over the equator, 500 km up. From an airport on the equator the SP-1/O climbs straight up as a station comes over (one passes every 17 minutes). From any other airport it first cruises to the equator inside the atmosphere at about Mach 8, turning on its wings, then climbs to the ring: still one flight. On the globe its path runs due south (or north) at 32 km to the equator, then climbs along the ring. It docks on the station's axis. |
| **The six stations** | Daedalus, Destiny, Aurora, Apollo, Enterprise and Challenger are identical. They share **one ring over the equator, 500 km up, 60° apart**, with their spin axes parallel to the Earth's. Each is the project's cylinder design in its final form: 1.66 km across and 1.66 km long, 28 Mt, **solar skin on 99.9% of the outside**, 48 light tunnels of 4 m (4 rows of 12), each under a 12 m collector, two ring radiators 76 m wide, and solar-skin end caps that turn with the drum. Only the dock hub on the axis does not spin. There is no Transfer Wheel and no Orchard Ring. |
| **Inside the station** | After docking, a lift takes you down the end wall. You walk out on Harbour Town's avenue under blossom trees; the land rises on both sides and closes overhead, the light spine on the axis is the sky light (sun-spectrum lamps, 10,000 lux at midday), the sunbeams from the 48 tunnels rise to mirrors on the spine and come down on 16 sun squares, and the far end wall holds the oxygen works. The land is continuous: towns, fields, woods and lakes. The station keeps Universal Time: if you arrive between 23:00 and 05:00 the sky light is dimmed to moonlight and the sunbeams are off (trips from East Asia and the Pacific usually arrive at night). |

Each scene shows the place the pod has just left or is about to reach, and a short fade marks each change of scene, so the trip reads as one ride from door to door.

A **"same trip, same moment"** panel compares your progress with the same trip in 2026, for the model's 12 sourced city pairs. For every other pair the 2026 time is an estimate and is marked "≈". It shows where a 2026 traveller would be at the same time, for example still in check-in or waiting for a connection. A small globe shows where you are during the local scenes.

**Modelled in Blender.** `tools/blender_assets.py` builds the trees, the people (standing, a walk cycle of two stride poses, and seated), a humanoid helper robot, three towers of a 2075 city, and for the emergencies a stretcher and an AED drone in Blender 5.3, bakes their shading (ambient occlusion) into the models and writes them to `data/assets.json` (about 0.96 MB). People on foot turn to face the way they walk and step through the walk cycle, paced by the distance they cover. Everything is modelled from scratch; no model is downloaded. To rebuild them:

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

## Emergencies

**Generate an emergency** on the planner plays one of four situations, from the first sign of illness to the start of treatment. The person's implant (the UII in the project bible) reads the warning signs and raises the alarm. The Hive sends the nearest suitable pod and clears its way. The pod lands on the garden pad, picks the patient up at the door and flies straight to the hospital's own pad, where the team is waiting. A panel shows the implant's live readings and ECG trace. The button picks a situation at random; the chips under it pick one. During the medical flights a red corridor shows the lane the Hive keeps clear, and at the hospital a sign shows the team is ready with the implant's data.

**The readings follow the patient's course.** Each situation has a timeline of heart rate, blood pressure, oxygen and temperature that moves minute by minute with what happens, with a little beat-to-beat wobble, and the ECG trace shows the rhythm: the heart attack's ST elevation with an extra beat now and then, ventricular fibrillation, the regular waves of chest compressions, and the normal rhythm once a heart restarts. Every treatment is logged with its time from the first sign (aspirin, the shocks, the tourniquet, the blood). **On the way to hospital the view cuts inside the pod** (a cutaway with the glass roof lifted off): the medical pod's seats give way to the ambulance module, with the patient on the stretcher, the paramedic on a jump seat and a monitor showing the implant's readings. In the cardiac arrest the drone's shock buys time but the heart keeps fibrillating; the chest-compression machine goes on and the crew loads and goes with CPR running, as some services do today with shock-resistant arrests, and a third shock in the pod restarts his heart. In the farm accident the blood runs in and his pressure comes back up; in the sepsis case her mother holds her while the doctor watches her readings on the pod's screen. The timelines are this game's illustration [S]; the step times are the ones above.

| Situation | 2075 (first sign to treatment) | The same emergency in 2026 |
|---|---|---|
| Heart attack in Csorvás → Gyula heart centre (34 km by air hop, 36 km by road) | **24 min** to the catheter | 2 h 23, the England mean from the 999 call to catheter insertion (NHS England, July 2025) |
| Cardiac arrest in a London garden → heart attack centre (3.4 km). An AED drone lands about 2 min after the collapse and a first-aider called by her implant gives the first shock | **15 min** to the cath lab | about 36 min (estimate: London's mean response of 6 min 57 s in 2025/26, the measured median of 14 min on scene, and about 15 min to hospital) |
| Farm accident, heavy bleeding, Silverton → Broken Hill hospital (23 km) | **18 min** to the trauma bay | about 1 h 02 (estimate: a road ambulance from Broken Hill, 25 km each way, and 20 min on scene) |
| A child with sepsis, Ollantaytambo → Cusco children's hospital (44 km). The Hive diverts the nearest empty passenger pod, 2 km away | **16 min** to antibiotics | about 2 h 15 (estimate: transport, then the road to Cusco) |

Where the numbers come from: `tools/export_emergency.py` writes `data/emergency.json`. **The alarm is almost instant** (user direction, 27 Nov 2026): the implant confirms a heart attack or shock in about 15 s from a continuous ECG and blood markers [P], the Hive picks the pod and clears its corridor in about 2 s [P], and the medical pod, on hot standby with its rotors turning, lifts in about 5 s [P]: about 20 s from the first sign to a pod in the air. **In an emergency the pod sprints at 450 km/h** in its cleared priority corridor [P], about what today's fastest compound rotorcraft have flown (Eurocopter X3 472 km/h in 2013, Sikorsky X2 463 km/h in 2010); ordinary pod hops stay at the timing model's 250 km/h. The hops use the timing model's own air-hop rule (`timing_model.leg_air`: lift, transition at 0.2 g, approach and landing, plus the cruise) with that sprint speed, so short hops are still mostly climb and landing. The other steps are this game's proposals, each tagged: detection of ventricular fibrillation in about 10 s, as implanted defibrillators do today [F], the time on scene and the handover [S]. The 2026 figures are sourced where marked and called estimates where not. The AED drone follows a real trial: in western Sweden, drones reached the patient before the ambulance in 67% of cases, by a median 3 min 14 s (Schierbeck et al., Lancet Digital Health, 2023).

**The pick-up at the house is built from today's measured on-scene times** (re-calculated 26 Nov 2026). Today an ambulance crew spends a median 14–16 min on scene with a suspected heart attack (US statewide data, PMC8475668; rural US, PMC10830062; Austin-Travis County's goal is 15 min) and 13–15 min with a cardiac arrest (Korea nationwide, PMC11464506; Miami, PMC6289556). The parts of that time are: reaching the patient (median 1.25 min from the ambulance stopping, below the third floor: PubMed 16036822), the first 12-lead ECG (median 4–6 min after arrival: rural US; Queensland Ambulance 2019–20), treatment, then the stretcher and loading (for scale, taking a patient out of an ambulance at hospital averages 59 s). In 2075 the implant has sent the ECG and the diagnosis before the pod lands, the pod stops a few metres from the patient, and drips and drugs are given on the way. Each 2075 pick-up is the sum of its parts:

| Pick-up | Parts (minutes) | 2075 | Today on scene |
|---|---|---|---|
| Heart attack | drive up the drive 0.25 · reach her 0.3 · ECG 0 (already sent) · aspirin and oxygen 1.0 · stretcher and loading 1.5 · back to the pad 0.25 | **3.3 min** | median 14–16 min |
| Cardiac arrest | drive up 0.25 · reach him 0.3 · rhythm check, airway, chest-compression machine 2.0 · stretcher and loading 1.5 · back 0.25 | **4.3 min** | median 13–15 min |
| Heavy bleeding | drive up 0.25 · reach him 0.3 · tourniquet and dressing 1.0 · stretcher and loading 1.5 · back 0.25 | **3.3 min** | target 5–10 min (STAB-5, "platinum ten minutes") |
| Sepsis, child | drive up 0.25 · her mother carries her in 0.5 · back 0.25 | **1.0 min** | no ambulance comes |

The drive is the game's 38 m from the garden pad to the door at 9 km/h [C]; the other parts are proposals [S]. The cardiac arrest shows the case where the drone's early shock restarts the heart; if it had not, the crew would stay and resuscitate as today.

Points for the producer:
- The bible puts medical flights in the priority layer (1,500–3,000 m). For hops of a few kilometres, climbing that high would cost minutes, so these pods fly low in a corridor the Hive clears for them. The game proposes the priority layer for medical flights over 50 km.
- The medical pod is a Five Air with the ambulance module (bible: mission modules) and one paramedic. The diverted passenger pod in the sepsis case carries no paramedic; a children's doctor watches by video.

## Where the numbers come from

- **Every Earth time and energy figure comes from the runnable timing model** in [`../timing-model/`](../timing-model/), with the same data files, rules and code. `tools/export_journeys.py` runs the model for every pair of places and writes `data/journeys.json`; the game only plays what the model computed.
  - **Places.** The 24 places of the model's 12 city pairs, plus 31 more in `data/places.csv`: cities on every continent and seven villages (Zermatt, Loiyangalani, Hampi, Shirakawa-go, Monument Valley, Ollantaytambo, Silverton). A village needs a high-speed road port within the pod's air range (130 km with the roof rotors), so that file also adds one port near each. These additions are game data, tagged [S].
  - **The 12 model pairs** have their listed long-haul options and sourced 2026 itineraries. Csorvás → Singapore shows **3 h 05** by SP-1 (fastest) or **4 h 45** by HX-5 (Hive default). London → Sydney shows **2 h 34**. The test reads these from the model's results file, so the game follows the model if it changes.
  - **Reversed pairs** use the same flights reversed. Their 2026 figure is the forward trip's, and the game says so.
  - **Every other pair is auto-routed.** The model's own rules choose between the eight quickest SP-1 flights between any airports or Gates near the two ends (see the next point), candidate HX-5 flights between the five hypersonic airports each end reaches fastest, a QSA flight, or the pod alone. Every HX-5 flight follows the model's sea route (J100). **SP-1 launch corridors are not checked for these pairs** beyond the land rule below, and the game flags them.
  - **The SP-1 flies from every international airport** (user decision, applied in the timing model as J117, 28 Nov 2026), not only from the 28 coastal Gates. It lights its rockets only over the sea: from an inland airport it first flies subsonic (900 km/h, 12 km up) along its heading to the coast, and the same at the far end. The model's table `timing-model/data/sp1_land_km.csv` gives that land distance for every airport and heading; an end with more than 1,500 km of it gets no SP-1. For each pair the exporter times every pair of nearby airports with the model's figures (minutes to reach the airport, the land stretch, the flight) and hands the eight quickest to the model, which builds and chooses the chain. A search three times wider finds no faster trip. Of the 2,970 trips, 1,820 are now fastest by SP-1 and 1,667 of those use an airport at one end or both; the median fastest trip fell from 3 h 34 to 3 h 09. The land rule also checks what the earlier build did not: 580 trips that used an unchecked SP-1 between two Gates across a continent are slower now (for example Ollantaytambo → Mumbai, 2 h 54 before, 6 h 30 by HX-5 now), because that flight would have crossed land under rocket power.
  - **Every pair has a trip.** All 2,970 ordered pairs between the 55 places have a chain. An earlier build had 140 pairs without one (too close for a long-haul flight, with no ground link or shared airport); the airports added to the model at the capitals and the busiest cities closed them. Every place has a trip to a station.
- **2026 comparison.** It is sourced for the 12 pairs. For every other pair it is an **estimate**, marked "≈": 45 min to the airport (150 from a village), 120 min before the flight, flights at 880 km/h on a route 8% longer than the straight line with 30 min a flight, 3 h per connection (one above 10,000 km, two above 17,500 km), 60 min after landing and 30 min to the door (150 to a village). Under 300 km it is a car at 80 km/h. The numbers are fitted to the 12 sourced trips and stored in `journeys.json`.
- **Station trips** use the model for the Earth part: the door, the air hop or city streets, the high-speed road and 28 minutes of spaceplane handling at the airport. The flight up is this game's proposal, in `data/space_parameters.json`: ONE SP-1/O flight in two phases, an air-breathing hypersonic cruise inside the atmosphere to the equator at about Mach 8 (8,700 km/h; NASA's X-43A scramjet reached Mach 9.6 in 2004), then the rocket climb to the ring, 90 min from the equator to docking, then 30 min to dock and ride the lift down. All 55 places have a station trip, each from the airport that gives the shortest time; the full list is in `data/station_trip_times.md`. Examples: Singapore **2 h 40**, New York **3 h 11**, London **3 h 20**, Nairobi **2 h 51**, Csorvás **3 h 37** from Budapest. The median is 3 h 10 (`data/station_trip_times.md`). Energy is shown only for the Earth part, because the model has no orbital energy.
- **Open point of the one-flight rule.** A flight from a high latitude must turn east into the equatorial ring. The game assumes the spaceplane makes this turn on its wings in the upper air as it crosses the equator. The propellant and heating this costs are not modelled. Every airport launches the SP-1/O, and since J117 the SP-1 of the Earth trips flies from every international airport too.
- **Why one ring over the equator.** Near the equator the Earth's magnetic field turns away most cosmic rays: the dose inside is about 13 to 14 mSv a year behind the 2.1 t/m² wall, below the 20 mSv a year limit for radiation workers; the same wall in an orbit inclined 58° would give about 44. Six stations on one circle can never meet, and a station passes over an equatorial Gate every 17 minutes. The price is that a flight from an airport away from the equator must cruise to the equator first. The numbers are from the project's station note (`DAEDALUS_V7_LOW_ORBIT.md`), which cites Globus and Strout (2017).
- **Can the Earth's magnetic field protect a station from space debris? No.** The field turns charged particles, so it cuts radiation in low orbit. Debris is uncharged matter moving at 7–8 km/s and is not deflected. The stations rely on their rock shield (about 1.7 m, 4.5 t/m²), which stops small fragments, and on the Hive tracking larger objects so that they can be avoided or removed by clean-up tugs. Low orbit is where debris is densest, so this is the price of being 1.5 hours from Earth.
- **Not settled by the game:** building six stations of about 70 million tonnes each in low orbit, and keeping them clear of the atmosphere's drag, is not costed here. The papers are being brought into line with this design.
- Gate handling keeps the timing model's minutes: 28 min to leave (spur 6, board and strap in 8, doors and automatic checks 4, taxi to a dedicated runway 7, margin 3; recalibrated on 27 Nov 2026 from 45) and 22 min to arrive. The game describes the runway-spaceplane design. The model's own notes still describe the older pad and tower.
- The high-speed road uses the model's own-maglev rule (a fixed part for the ramps plus d / 600 × 60 min; 600 km/h since J105, 27 Nov 2026, was 550) and its baseline energy figure: a solo pod at the 2 s headway, 2.14 kWh per pod-km (the 6 m platoon figure, 1.66, is only a later upgrade).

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
node game/tests/journeys_all.mjs         # plays one journey for every distinct sequence of steps
node game/tests/perf.mjs 1600 1000 2     # frames per second in each scene, at a 3200 x 2000 screen
```

`journeys_all.mjs` plays one journey for each of the 55 distinct step sequences in the export and checks the 287 handovers between scenes: a city drive that leaves for the high-speed road, the grid trunk or the airport must end inside the port gate, and the pod's speed must carry over the cut. The latest run passed all 55 (`tests/journeys_all_report.json`).

`run_tests.mjs` uses Playwright with Chrome and checks 36 things. The latest run passed all 36 (`tests/test-report.json`):
- The self-contained build opens from disk with no console errors or warnings and makes no network request.
- The game times match `timing-model/output/results.csv` for all 12 pairs, both fastest and Hive default, to within the CSV's 0.1 min rounding.
- For all 2,970 Earth trips between the 55 places and all 55 station trips, the legs add up to the totals the model gave.
- Every place has a station trip, and each is one spaceplane flight with no change of aircraft.
- Every place reaches at least 30 others; the 2026 time is sourced for the 24 model trips and an estimate for the rest.
- The headline numbers match the model's results file: 3 h 05, 4 h 45 and 2 h 34.
- **Traffic rules: one simulated hour, 37 departures and 36 arrivals, 5.5 million checks, 0 violations.** The played journeys also have 0 violations.
- These journeys play end to end, each shows the in-flight view, and the clock stops on the model's total: Csorvás → Singapore (SP-1 and HX-5), London → Sydney, Zermatt → Ollantaytambo (village to village), Paris → Tokyo, New York → Daedalus and Nairobi → Apollo.
- **No jumps.** On every frame of the played journeys (about 16,000 frames) the pod and the camera move continuously within each shot.
- **No pod passes through another pod.** The same frames are checked for overlapping pods and for the pod touching the aircraft: 0 overlaps. The highway, the grid trunk and both Gate scenes are also swept in 1,000 steps each: 0 overlaps among the 164 pods on the highway.
- Every scene holds 30 frames a second or more, with no stall over a quarter of a second when a scene first appears.
- In air mode the pod has 4 arms out with 8 open rotors of 3 blades and no duct rings; on the highway everything is stowed; no wheels show in the air or on the maglev.
- Inside the station the sky light is full by day and dimmed to moonlight at night.
- Each of the four emergencies plays end to end: the clock ends on the exported total, the steps add up, the pod's hops follow the timing model's air-hop rule, and treatment starts sooner than in 2026.
- The rotor deploy and stow, run frame by frame at real-time pace (60 fps): no arm tip or blade tip jumps (moves more than 15 cm in a frame) outside spin-up, the hubs turn only forwards to their fold positions, and the wheels are down whenever the pod is within 1.5 m of the pad.
- The interface shows a live speed in every mode (for example 600 km/h on the highway, 5,382 for the HX-5, 27,400 in orbit), and the height, step, arrival, energy and next-step fields are filled.
- Over land the HX-5 flies subsonic: 12 km up at 900 km/h on the stretches the model marks, Mach 5 only over sea.
- An SP-1 from an inland airport flies subsonic at 12 km over land, and its arc above 100 km lies over the sea; more than 100 fastest trips use an airport, not a Gate.
- At the airport the camera stays on the vehicle the travellers are in: the pod until they board, the aircraft after.
- The distance to go counts down only with ground covered, not during the vertical lift or the landing.
- The planner needs no scrolling at 1280 × 720, 1600 × 1000 and 1920 × 1080.
- The phone layout (390 × 844) works.
- `index.html` loads three.js from the pinned CDN with SRI, and makes no other request.

## What you will see

The repository does not include screenshots. `node tests/run_tests.mjs --shots` captures them into `screenshots/` on your machine, one picture for each step below.

| Part of the trip | Steps |
|---|---|
| At the door | The pod at the door · down the drive to the garden pad |
| Air mode | The roof rotors deploy · vertical lift · cruise in the Hive's layers · landing beside the highway |
| High-speed road | From the pad to the on-ramp · the on-ramp queue · the speed-up lane · the full-speed lane at 600 km/h · the off-ramp to the Gate |
| Gate and aircraft | The pod reaches the stand · docked at the spaceplane · runway take-off · the SP-1 arc over the globe and above the air · the HX-5 at Mach 5, 26 km |
| Arrival | Grid trunk to the city · through the city streets · at the destination door · the last hop lands in a village · at a village door |
| Emergency | The implant's alarm over the patient · the AED drone and first-aiders · the paramedic and the stretcher at the door · the hospital team on the pad |
| Space | The SP-1/O on its way to the station · a station in the ring over the equator · docking on the axis · Harbour Town's avenue · inside, where the land closes overhead · the station at night · the six stations on the planner |

## Honesty notes

- This is a concept for 2075. Every vehicle, Gate and habitat is a design proposal, and the physics is simplified.
- Altitudes on the globe are true to scale. Vehicle markers are not. On-screen distances in the local scenes are compressed, but the speeds and times shown are the model's.
- The SP-1 altitude profile is illustrative; the model gives its block time, not its trajectory.
- **Real roads and real distances.** `tools/road_network.py` routes every ground leg on the real road network: Natural Earth 1:10m roads (public domain) with loose ends joined into junctions, the real tunnels and bridges, no ferries, and a cross-country guideway over land only where today's road map has a gap (25% dearer, so roads come first). On the globe each ground leg is drawn along its road route. The same tool writes `timing-model/data/road_km.csv`, the road distance between every pair of places, ports and Gates within highway range, and the timing model now uses it in place of straight line × 1.15 (J97, 27 Nov 2026; the median real route is 1.14 × the straight line, but single trips differ: London → Madrid is 1,584 km by road, beyond the 1,500 km highway limit, a limit since raised to 1,600 km; London → Madrid now takes 2 h 19, a short ride to a new airport near London and a QSA flight).
- **Where the airports are.** Every airport we have today stays and gets hypersonic and spaceplane stands; new ones are built only where they are needed (user direction, 27 Nov 2026). `tools/airport_network.py` (`data/AIRPORT_NETWORK.md`, `data/airports_2075.csv`) keeps all 4,164 airports with scheduled passenger flights today (OurAirports, public domain: 1,158 large, 2,133 medium, 865 small) plus the 23 in Ukraine and Rostov closed only by the war, today's spaceports and the timing model's Gates, and times the door-to-airport trip for 7,342 towns and cities on the real road network by the timing model's rules. With today's airports alone 99.96% of those people are within an hour (8.4 min on average); a new airport is built wherever it brings at least 100,000 more people within an hour, which gives 3 (near Am Timan in Chad, Nema in Mauritania and Arlit in Niger) and 99.99%. The **Network** app on the tablet shows the figures and puts all 4,190 airports on the globe. The earlier study (`tools/airport_siting.py`, which chose 828 airports from Natural Earth's shorter list) supplied the 278 airports now in the timing model as hubs; three of those rows sat on airports that have since closed (Berlin Tegel, Istanbul Atatürk, old Islamabad); the timing model moved them to Berlin Brandenburg, Istanbul Airport and Islamabad International on 27 Nov 2026.
- **Step by step**, like a city journey planner: the step ribbon under the globe shows every step with its clock time, a line in the mode's colour, how long it takes and the km (by road for the ground steps).
- **The map is real.** The globe shows country borders (Natural Earth 1:50m, land borders only, `tools/borders.py`). The globe's land is Natural Earth 1:50m (public domain, naturalearthdata.com), simplified to about 8 km (`data/coast.json`). Every high-speed road, grid trunk and street leg is checked against Natural Earth 1:10m land by `tools/land_routes.py` (`data/land_routes.json`): it is routed over land on a 0.05° grid, and water may be crossed only on a real fixed link (the Channel Tunnel, Øresund, the Great Belt, the Fehmarn Belt tunnel now being built, the Bosporus crossings, Seikan, the Hong Kong–Zhuhai–Macau bridge and a few more). On the globe each ground leg is drawn along that land path, and its step names the tunnel it uses (London → Madrid runs through the Channel Tunnel and France, 1,464 km over land against the timing model's 1,453). A 550 km/h guideway under the Channel would need its own bore beside today's rail tunnel [P].
- **Settled by the map check** (user decisions, 27 Nov 2026, applied in the timing model as J95): a ground leg across water with no fixed link and under 130 km is flown by the pod (Riau Gate on Bintan → Singapore is now an 89 km air hop over the strait), and Wenchang Gate on Hainan reaches Hong Kong and Hanoi over the planned Qiongzhou Strait bridge [P]. Five Gates were moved onto land. Gates on sea platforms (North Sea, Konkan, Pontus, Adriatic, Oahu) are reached by a causeway, a 2075 proposal; a place within 130 km of a platform is reached by a pod air hop straight from the platform instead (J96: Mumbai from Konkan, so Los Angeles → Mumbai is 2 h 44). Still open (recorded in the model): over real land some legs are longer than the model's straight line × 1.15, for example North Sea Gate → Berlin (1,174 km against 877, by the Suffolk causeway and the Channel Tunnel) and Wenchang → Hong Kong (690 against 518) or → Hanoi (750 against 638) round the bay over the bridge.
- **Every destination and airport is named, with today's real names.** All 55 destinations are labelled on the globe (a smaller place gives way only where its label would sit on another). Each hub that stands on a real airport is shown with that airport's own name and IATA code (for example Singapore Changi Airport (SIN), Tokyo Haneda International Airport (HND)): 472 of the model's airport hubs, matched to the largest airport with scheduled flights within 5 km (OurAirports, public domain). The planned journey's airports are named on the globe, and with the airport layer on, pointing at any of the 4,190 airports shows its name. The destinations' coordinates were checked against Natural Earth's populated places.
- **Pod speeds were reviewed for 2075** (user direction, 27 Nov 2026; applied in the timing model as J105): the high-speed road runs at 600 km/h (Japan's L0 maglev ran 603 km/h in a manned test in 2015), the grid trunk at 300 km/h, and an air hop of 60 to 105 km flies at 350 km/h (shorter hops stay at 250 km/h, quiet and cheap; so do the longest, which the battery cannot cover at 350). City streets stay at 40 km/h on average under a 50 km/h limit: that is set by the safety of people on foot, not by technology. The game takes these speeds from the export, in labels, dials and animation.
- **No jumps between scenes.** A city drive that hands over to the high-speed road, the grid trunk or the airport ends at a port: the pod turns into a slip lane, climbs a short ramp and drives in through a lit gate, and the next scene starts on the other side. `tests/journeys_all.mjs` plays one journey for every distinct sequence of steps in the export (45 patterns) end to end and checks every change of scene.
- **The HX-5 flies Mach 5 only over sea and the poles** (user decision, applied in the timing model as J100, 27 Nov 2026). The model routes every HX-5 flight over water (`timing_model.hx5_sea_route`, table `timing-model/data/hx5_sea_routes.csv`); any part that must cross land is flown subsonic. The globe draws each HX-5 flight along that sea route, and `timing-model/tools/hx5_land_check.py` confirms that none of the game's 2,288 HX-5 legs flies Mach 5 over land. Csorvás → Singapore by HX-5 is 4 h 51. In the game you see where: the stretches over land are drawn in pale amber on the globe, the aircraft drops to 12 km and the speed dial to 900 km/h there, and the playback spends longer on them in the model's own ratio of speeds; the step list gives the model's over-land km. The exporter measures the stretches with the model's land grid (`timing-model/tools/hx5_land.py`), so set `D2D_NE_LAND` to Natural Earth's `ne_10m_land.geojson` when you re-export; without it the flights are shown at Mach 5 throughout, and the times are the model's either way.
- **Privacy:** there are no accounts, cookies, storage, analytics or tracking. The self-contained build makes no network request.
- **The pod is the AERO X-75**, modelled on the project's concept image and at the spec's sizes (Five 5.5 × 2.05 × 1.55 m, Duo 4.2 m, Lounge 7.2 m). It has a low nose with a blue light bar, one smoked-glass bubble over pale seats, silver fenders and rear haunch, a dark flank scoop with blue accent and sill lines, a slim red tail bar, a dark roof blade, hidden wheels and blue underglow. The nose is long and pointed, with the glass running almost to its tip. The wheels sit inboard behind silver fairings with a blue hairline along their foot, so on the road only the lower edge of each tyre shows; they fold up into the fairings in the air and on the maglev. The glass canopy is a fixed centre strip between the two roof rails, with a gullwing half on each side. On the road and on the maglev only the two thin gloss-black roof rails, each with a blue hairline, show; in air mode four arms rise from them with eight small open rotors (see Air mode above). The other pods in the air carry the same arms and rotors. On the highway the wheels retract and the underfloor magnet skids glow. The camera stays close to the pod in every scene. All 3D models are original and built in code.

## Files

| Path | What |
|---|---|
| `index.html` | The game. three.js comes from the pinned CDN. |
| `dist/door-to-destination-globe.html` | The same game in one self-contained file that works from disk. |
| `src/` | Source (ES modules): `main.js` (planner, playback, HUD), `globe.js`, `street.js` (road and rule engine), `air.js` (the door and air mode), `corridor.js` (multi-lane maglev highway and grid trunk), `cruise.js` (the aircraft in flight over a true-size Earth), `scenery.js` (sky, instanced traffic, highway, city and airport backdrops), `hub.js` (Gates and airports), `space.js` (the station, outside and inside), `pod.js`, `vehicles.js`, `geo.js` |
| `data/journeys.json` | All trips, exported from the timing model (generated) |
| `data/places.csv` | The 31 extra places and 7 extra road ports (game data) |
| `data/space_parameters.json` | The six stations (Daedalus, Destiny, Aurora, Apollo, Enterprise, Challenger), the flight up, and the debris note |
| `tools/` | `export_journeys.py`, `build.mjs` |
| `tests/` | `run_tests.mjs` (the headless test), `perf.mjs` (frame-rate probe), `test-report.json` |
| `legacy/` | The earlier road-only game, *Universal Pod Ride*, kept for reference |

Licence: MIT (code). See the repository's `LICENSE`.
