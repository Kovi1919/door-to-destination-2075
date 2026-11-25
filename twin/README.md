# AERO X-75 Digital Twin: three-mode pod

A browser model of the *Door to Destination* pod for the NASA "Life and the World in 2075" entry. One pod has three modes:

- **Road:** wheels hidden in fairings, up to 130 km/h.
- **Air (v3 roof rotors, ROOF_ROTOR_DESIGN.md):** two slim flush rails along the upper canopy edges hide four arms. On the pad the rail doors open, the arms rise from the roof crest into an X (45° out, 35° up) and the blades of **8 open rotors in 4 coaxial pairs** (2.3 m, 3 fan-folding blades each) unfold: about 9 s. The pod climbs vertically to 150 m, then cruises at 250 km/h with the rotor pods tilted about 11° (no wings: the rotors keep lifting). Stowing takes about 10 s. No duct rings, nothing on the sides.
- **High-speed:** a **multi-lane maglev highway**. Each pod has its **own built-in maglev**: passive Halbach-array skids under the floor. It enters on its wheels, the track's linear motor drives it, it lifts off at about 50 km/h and retracts its wheels. It speeds up in a merge lane, merges into the full-speed lane (550 km/h, 600 km/h maximum) and leaves by an exit lane. In the full-speed lane the shared traffic model can run pods a few metres apart as a **virtual platoon**, so followers draft. **No carrier sleds, no trains.** The track also charges the battery by induction while the pod cruises.

The twin backs the papers' pod numbers with running code: hover power, air energy and range, the 30 km hop, and the first legs of the Őrség → Singapore journey.

> **Simulated · assumption-dependent · not certified.** This is a software concept demonstrator, not a vehicle or flight controller. It makes no claim of safety readiness, airworthiness, validated aerodynamics, real magnetic hardware or passenger-transport feasibility. No vehicle is perfectly safe. The 800 Wh/kg battery is 2075 speculation [S].

**Privacy.** The page collects no personal data, sets no cookies, has no analytics or tracking, and makes no network requests (an end-to-end test checks this).

## Open it

- **No install:** open `dist-single/index.html` in a modern browser, straight from disk. It is one self-contained file of about 1.12 MB (all JavaScript and CSS inlined) and can be served as-is by GitHub Pages.
- **From source** (Node 18 or later; built with Node 24.15 and npm 11.12):

```bash
npm install
npm run dev          # http://localhost:5173
npm test             # Vitest: physics, air mode, state machine, simulation, rotor deploy animation (87 tests)
npm run build        # typecheck + dist/ + dist-single/index.html
npm run test:e2e     # optional Playwright UI checks (uses the installed Google Chrome), 11 tests
```

`npm run build:single` rebuilds only the single file. Playwright uses `channel: 'chrome'`, so it needs no browser download. To use Chromium instead, run `npx playwright install chromium` and set `PW_CHANNEL=chromium`. The e2e run writes screenshots to `e2e/screenshots/`.

## Route presets

| Preset | What it shows |
|---|---|
| **Village → port by air → maglev (Őrség)** | The first legs of the global plan's §5a journey. The pod lifts off from a meadow in Őriszentpéter, flies 32 km to the Zalaegerszeg high-speed road, enters the maglev highway on its own maglev, speeds up in the merge lane, joins a 12-pod virtual platoon in the full-speed lane for 367 km at 550 km/h, and leaves by the exit lane near Pula. The track's induction charging refills the battery after the flight (about 48 kWh). |
| **Air hop 30 km** | Doorstep to a district port pad, then a short drive. |
| **Mid-journey air request from moving traffic** | The request is refused, because a pod never lifts out of moving traffic. The trip continues by road. |
| Urban road only (14 km) | Battery and road physics only. |
| Road + 60 km solo on the maglev highway (no platoon) + road | The pod runs alone at 550 km/h (the old 400 km/h solo cap is gone) and pays the full solo drag. |
| Intercity 500 km (multi-lane highway, platoon of 12) | A city pair: speed-up lane, merge, 12-pod virtual platoon at 550 km/h, exit lane. |
| 800 km/h research scenario | Marked UNVALIDATED. |

Choose the **X-75 Lounge** on an air preset to see air mode refused: the Lounge has no rotors.

## What the model computes

**Air mode** (bible §3; global plan §1.3–1.4)

- **Hover shaft power** from momentum theory on 4 discs (one per coaxial pair): P = T^1.5 / √(2ρA) × 0.905 (coaxial pair against a single rotor of the same disc [F, Leishman]) / FM 0.75, with T = weight × 1.07 for the download on the roof [C, rough; needs CFD]. Battery power = shaft / 0.92.
  - Five Air (4 × 2.3 m coaxial, 16.6 m², 1,074 N/m²): **450 kW** (the old ducted design: 518 kW). 483 kW at 1,780 kg, 512 kW at 1,850 kg.
  - Duo Air (8 × 2.0 m in 4 coaxial pairs, bible §3; span 4.46 m): 307 kW. Access Air (1,900 kg): 532 kW.
- **One rotor out** (design §2.4): the arms are re-trimmed (that arm and the opposite one to 72 % thrust, the other two to 128 %), so the total is **about 477 kW** and the worst motor runs at **82 kW of its 100 kW rating**. Motor ratings (bible §3): Duo 70 kW, Five 100 kW, Access 110 kW. At 1,850 kg a Five's worst motor needs 93 kW, still inside the rating; the Hive refuses any flight whose one-rotor-out worst motor would exceed its rating ("one-rotor-out margin"; for a Five that starts at about 1,950 kg).
  - The Access Air at 1,900 kg needs about 97 kW from its worst motor (110 kW motors); the Duo needs about 56 kW (70 kW motors).
- **Cruise at 250 km/h, wingless compound multicopter** (design §2.5): induced k·W²/(2ρv·πb²/4), with b = 5.28 m deployed span and k calibrated to the design (interference and the body-lift split), + parasite ½ρ(CdA 0.45 + 0.19 for arms, pods and roots = 0.64)v³ + rotor profile power at advance ratio 0.5. Five Air: **119 + 131 + 61 = 311 kW shaft, 338 kW from the battery = 1.35 kWh/km**. The optimistic case (interference 1.2, CdA 0.55, profile 40 kW) gives about **1.08 kWh/km**. This **corrects the old 0.5–1.0 kWh/km**, which no wingless pod can reach at 250 km/h. Flying slower does not help: about 1.4 kWh/km at 215 km/h. By road the same pod uses about 0.16 kWh/km.
- **Air range with a 20 % reserve:** (0.8 × pack − two minutes of hover from the battery) / cruise energy per km.

| Model | Planning case | Optimistic case |
|---|---|---|
| **Five Air** | **130 km** | **163 km** |
| Duo Air | 115 km | 142 km |
| Access Air | 112 km | 139 km |

The Five Air has 176 kWh usable after the reserve and two hovers. **This replaces the old 190–260 km band.**

**Air hop, 30 km, Five Air:**
- energy: 60 kWh simulated, against 57 kWh planned (two minutes of hover plus 30 × 1.35);
- time: 9.6 min from the Hive request to rotors stowed, against 11.2 min from the timing model (4 + d/250 × 60).

The deploy (9 s) and stow (10 s) are faster than the old ducts (20 s each). Bible §9 now books these roof-rotor figures (57 kWh planned, 60 simulated).

**High-speed mode:**
- **Built-in maglev (bible §3, corrected 24 Nov 2026):** each pod carries two passive Halbach-array skids under the floor (about 35–50 kg, inside the take-off mass budget). There are **no carrier sleds and no trains**.
  - The pod enters the speed-up lane on its wheels and stops at the entry line for a 3 s handshake: the track's motor section locks on and the Hive confirms the merge slot.
  - The track's **linear synchronous motor** (0.85 efficiency) then drives it. The pod carries no propulsion for this mode and draws nothing from its battery.
  - Passive lift grows with speed: none below 25 km/h, the full weight at about **50 km/h (lift-off)**. Only then do the wheels retract, and they come down again only below 75 km/h. Invariants check both rules.
  - **Magnetic drag** of Inductrack-type skids: m·g / (L/D), where L/D grows in proportion to speed (200 at 550 km/h [S]). That is about 83 N on a Five Air at cruise, about 0.03 kWh per pod-km. Other losses are a 20 N placeholder.
  - **Fail-safe:** if the track loses power, the passive skids keep lifting with no power and no backup battery. The pod brakes on eddy brakes, its wheels come down at low speed, and it stops on the mainline.
  - **Induction charging:** while cruising, the track charges the battery at 150 kW with 0.9 efficiency [S]. After the Őrség air hop this puts back about 63 kWh, so the pod reaches the off-ramp full.
- A pod alone in a lane has the drag area of its body (Five Air CdA 0.45 m²).
- **Virtual platoons (J35).** Nothing is coupled, so a follower only drafts.
  - Drafting model [S]: a follower has the solo drag × r, with r = 1 − (1 − 0.267)·exp(−gap / pod length). The value 0.267 is the coupled limit from the spec (0.12 / 0.45). The decay of one pod length gives about 45 % less drag at half a length, the order measured for close road platoons. The leader is given no benefit.
  - **Safe gap and braking logic.** The worst case is that the pod ahead brakes as hard as any pod can: 0.3 g, a settle onto its skid glide pads with eddy brakes. The brake command reaches the followers through the shared traffic model and the track's linear motor in τ = 20 ms [P].
    - **Equal-braking rule:** every follower is guaranteed to brake at least as hard (0.3 g). Then the gap only has to cover v·τ plus a margin: 3.1 m + 2 m = **5.1 m at 550 km/h**. The set gap is **6 m**.
    - If followers could brake only 0.25 g, the gap would need v²/2·(1/a_f − 1/a_l) more, about 790 m at 550 km/h. That kills drafting, so above 50 m the Hive runs the pod **solo at moving-block spacing**. A test covers this case.
    - A merge is allowed only into a slot whose gaps are at least the safe gap, at matched speed.
  - **The solo cap is removed.** The old 400 km/h limit was an energy rule, not a safety limit: braking and spacing do not depend on coupling. The twin now shows the solo energy instead. The parameter remains if anyone wants a cap.

**Wayside energy per pod-km, Five Air** (aerodynamic drag + Halbach magnetic drag + placeholder losses; aerodynamic drag only in brackets) [C]:

| Speed | Solo pod | 4-pod platoon, 6 m gaps | **12-pod platoon, 6 m gaps** | Superseded coupled 12-train |
|---|---|---|---|---|
| 400 km/h | 1.16 (1.11) | 0.95 | 0.91 | 0.41 |
| 500 km/h | 1.77 (1.74) | 1.45 | 1.38 | 0.61 |
| **550 km/h** | **2.14 (2.10)** | 1.75 | **1.66 (1.63)** | 0.72 (0.69) |
| 600 km/h | 2.53 (2.50) | 2.07 | 1.97 | 0.85 |

Other models at 550 km/h, solo against a 12-pod platoon:

| Model | Solo | 12-pod platoon |
|---|---|---|
| Duo | 1.80 | 1.52 |
| Access | 2.47 | 1.92 |
| Lounge | 2.41 | 1.72 |

- A virtual platoon saves about 22 % against a solo pod. It still costs about 2.3 times the coupled train it replaces, because a gap of about one pod length lets most of the wake recover.
- **Tighter gaps** help, but need a faster brake command:

  | Gap | Energy, 12-pod platoon at 550 km/h | Condition |
  |---|---|---|
  | 3 m | 1.32 kWh per pod-km | τ ≤ 5 ms and a 1 m margin |
  | 10 m | 1.91 kWh per pod-km | |
  | 20 m | 2.10 kWh per pod-km | almost solo |

- **Per passenger** (4 aboard, 12-pod platoon at 550 km/h): about 0.42 kWh per passenger-km.
- **500 km city pair** (the intercity preset, including the speed-up and braking): about **0.82 MWh per pod** in a 12-pod platoon, or 1.05 MWh solo, against about 0.35 MWh in the old coupled train.
- **Time is unchanged.** The guideway leg still takes 56.6 min from the start of the speed-up lane to the roll-off. The merge and the exit add 12 s, the entry handshake 3 s, and nothing waits for coupling.
- The Őrség chain runs from the doorstep to the off-ramp near Pula in **54 min**. The timing model gives 61 min (air 11.7 + high-speed 49).

### State machine

| Mode | States |
|---|---|
| Road | PARKED, ROAD_READY, ROAD_DRIVE |
| High-speed | PORT_APPROACH (on-ramp), GUIDEWAY_ENTRY (into the guide channel on wheels, handshake, alignment), MAGLEV_ACCEL (speed-up lane, Halbach lift-off, wheels up), MERGE (into the full-speed lane), MAGLEV_CRUISE (full-speed lane, virtual platoon), EXIT (to the exit lane), MAGLEV_BRAKE (exit lane, wheels down), GUIDEWAY_EXIT (roll off). The sled states and COUPLE are gone. |
| Air | AIR_CLEARANCE (Hive approval), ROTORS_OUT (rail doors, arms, blades), VERTICAL_CLIMB, TRANSITION, AIR_CRUISE, APPROACH, LANDING, ROTORS_STOWED, PARACHUTE |
| Emergency | ABORT, SAFE_STOP, MAINTENANCE |

**Guards on take-off.** The Hive refuses a flight when any of these fails:

- the pod has rotors (the Lounge has none);
- mass is no more than the maximum take-off mass;
- the clear circle is at least 30 m across (24 m for the Duo);
- steady wind is at most 15 m/s and gusts at most 20 m/s;
- there is no icing;
- the planned energy leaves at least a 20 % battery reserve.

A request from moving traffic, a grid trunk or the guideway is refused before it reaches the Hive.

**Guards on the guideway:**
- the track's linear motor only takes a pod that is centred in the guide channel on a reserved segment;
- the wheels retract only at full Halbach lift and extend only below 1.5 × lift-off speed;
- a merge needs a slot whose gaps are at least the safe gap, at matched speed; a pod is never in a full-speed lane below cruise speed and never brakes to a stop there (it brakes in the exit lane);
- a pod never enters an unreserved segment;
- the drive-on speed is at most 20 km/h.

**Faults you can inject.** Each runs from its default time, or "now" at the playhead.

| Mode | Fault | Response |
|---|---|---|
| Air | One of 8 rotors out | Re-trim to about 477 kW; the worst motor runs at 82 kW of 100; land at the nearest pad and finish by road. |
| Air | Whole arm lost | Three arms cannot be trimmed. Above the 60 m minimum (target 35–40 m once tested): the rocket fires from the tail deck, aft and up between the rear rotor discs; all motors brake the rotors to a stop in 0.4 s (before the lines come taut, so no added delay); about 530 m² of canopies. Below 60 m: a descent on the remaining thrust. |
| Air | Battery string fault | Eight strings, one per rotor: the string stops its rotor, the other seven fly the one-rotor-out trim, land now. |
| Air | Hive link lost | The pod flies its filed plan. |
| High-speed | Highway slot cancelled | The approach is refused and the pod stays on the road. |
| High-speed | Pod off-centre in the guide channel | One re-centring try, then an abort. The linear motor never takes the pod. |
| High-speed | Loss of lift (skid damage) | The pod settles on the glide pads of its skids and brakes at 0.3 g; the wheels stay up. In a platoon, the same command reaches the followers within 20 ms and they brake at 0.3 g too, so the 6 m gaps shrink by at most about 3 m. |
| High-speed | Guideway power loss | Eddy-current brakes. The passive skids keep lifting with no power at all; the wheels come down at low speed and the pod stops on the mainline. |

## The app

**3D scene.** An original procedural pod is lofted to match the project's concept image:
- a long, low silver teardrop with a sharp nose and a thin blue nose light;
- a continuous dark glass canopy and dark sculpted flanks;
- a swept tail fin, a slim red tail light and blue sill lines;
- hidden wheels.

**The roof rotors deploy and stow step by step** (design §3.2–3.3; `src/scene/rotorAnimation.ts`, `src/scene/roofRotors.ts`). Stowing plays the stages in reverse (blades fold, doors open, arms swing down, doors close).

| Stage | Time in the 9 s deploy | What moves |
|---|---|---|
| 1 | 0–1.5 s | Four **rail doors** (1.7 m × 0.26 m, gloss black, flush with the glass) swing 110° inward on their inboard hinges, showing the dark troughs. |
| 2 | 1.5–6.5 s | The **arms** (1.5 m carbon box beams with a blue line) swing from their troughs at the roof crest, 45° out and 35° up, into an X. The blades stay folded along each arm like a closed fan. |
| 3 | 6.5–7 s | **Down-locks** engage (the lock light turns from blue to green). |
| 4 | 7–8.5 s | The **doors close flush** again; the root shoes seal the notches, so the roof is smooth in flight. |
| 5 | 7–9 s | The **blades swing out** on their pins to 120° spacing and the 8 rotors spin up (the lower rotor of each pair turns the other way). |

- In cruise the rotor pods tilt forward about 11°. A rotor out stops one rotor; a lost arm disappears; for the parachute all rotors brake to a stop.
- **Slow motion:** when playback passes through ROTORS_OUT or ROTORS_STOWED, it drops to 2×, whatever speed you chose.
- **Rotor demo:** a 26 s loop that deploys, hovers, tilts for cruise, levels and stows. It is visual only and does not change the simulation.
- **Stage readout:** the HUD names the current stage, for example "2/5 Arms rising into the X (45° out, 35° up)".
- **Close-up camera:** a near three-quarter view of the front arm and the roof rail.
- **Canopy:** the glass now has a fixed centre strip between the rails and two gullwing side panels hinged on them (design §3.5); the twin draws the rails as the canopy frame.

**Other detail:**
- door seams;
- slim white LED headlight strips above the blue nose line;
- camera pods instead of mirrors;
- a charge-port flap outline;
- a dark floor pan and a rear diffuser;
- wheel hubs with blue rings.

Through the lighter tinted canopy you can see the cabin:
- cream seats with blue headrest light bars, each fitted under the local roof line;
- a slim dashboard (no steering wheel) with a glowing screen strip;
- the floor, and a blue ambient light line along the beltline.

The Access cabin also has a wheelchair docking plate and clamps.

The scene also has:
- the Halbach skids under every pod, and the wheels folding up into the fairings after lift-off;
- a **multi-lane highway deck**: the speed-up / exit lane beside two full-speed lanes. The pod slides across during MERGE and EXIT, and other pods run on their own maglev in virtual platoons in both full-speed lanes. The pod's platoon passes it while it speeds up and opens a slot for it;
- the elevated U-channel guideway;
- take-off and landing pads drawn as clear circles;
- a ballistic parachute.

Cameras: Follow, Close-up, Orbit and Side cutaway. The cutaway shows the seats, the battery, the road motors, the arms stowed in the roof rails and the luggage cassette.

**Controls and readouts:**
- the model selector, the virtual-platoon size (1 = solo, with the gap, safe gap and drafting ratio shown), the route presets, and fault injection;
- a summary that shows the energy per pod-km beside the solo and old coupled-train figures;
- a parameter editor in which every value shows its range, unit and source class (bible, spec, brief, assumed, scenario);
- the state timeline and the event log with interlock messages;
- charts of speed, height, power, energy, state of charge and acceleration;
- CSV and JSON export.

**Engine.** The engine (`src/simulation`) is pure TypeScript with a deterministic fixed 20 ms step and no DOM. The whole trip is computed first; the UI only plays back the recorded telemetry.

## Tests

`npm test` runs **87 Vitest tests**: 43 carried over from v1 (adapted to the new state names and the multi-lane design) and 44 new. Six of the new tests cover the roof-rotor deploy timeline (9 s / 10 s, doors before arms, locks before blades), stage labels and the demo loop. Fourteen cover the multi-lane maglev highway:
- the solo energy (2.10 kWh per pod-km, drag only);
- the drafting ratio;
- the safe gap (5.06 m, and the brick-wall case);
- the 12-pod platoon energy (1.63 drag only);
- the Halbach lift curve and magnetic drag (83 N at 550 km/h);
- lift-off at about 50 km/h, wheels up only at full lift and down only below 75 km/h;
- no battery draw on the highway, and induction charging refilling the battery after the Őrség flight;
- the gap never falling below the safe gap;
- the simulated platoon energy matching the formula;
- no solo cap;
- merge and exit only at full speed, with no braking in a full-speed lane;
- weaker followers forcing solo running;
- the merge guard;
- COUPLE and the sled states removed.

**New tests for air mode:**
- Hover shaft power: 450 kW ± 2 % for the Five Air (also the disc area, the disc loading and the 1,780 / 1,850 kg rows).
- One rotor out: about 477 kW in all, worst motor about 82 kW of 100 (93 kW at 1,850 kg, still inside; refused at 1,950 kg); every model inside its motor rating (70 / 100 / 110 kW).
- Cruise power parts 119 + 131 + 61 = 311 kW shaft, and 1.1–1.35 kWh/km (planning and optimistic).
- Air range falls inside the bible band for every flying model.
- A 30 km hop is planned at about 57 kWh.
- The full air state sequence runs. Clearance takes under 10 s, the climb to 150 m happens before any forward speed, and the rotors are fully deployed whenever the pod is airborne.
- Simulated cruise energy matches the formula within 1 %, and the hop stays inside the timing model.
- **The Lounge refuses AIR.**
- **A take-off request from moving traffic is refused**, and so is one from a trunk.
- The weight, circle, wind, gust, icing and reserve guards each refuse.
- A 125 km flight lands with at least 20 % battery left.
- The Őrség chain is checked end to end.
- Each air fault is checked: one of 8 rotors out, a whole arm lost above and below 60 m (rotors braked, parachute from the tail deck), a battery string fault and a lost Hive link.
- Air runs are deterministic.

**Old golden tests, all still passing:**
- Drag is zero at rest; doubling speed gives 4× the force and 8× the power.
- Drag power is 159–161 kW at 83.333 m/s and 1.27–1.29 MW at 166.667 m/s.
- 0–600 km/h at 0.15 g takes about 113 s and 9.44 km, in closed form and in the simulator.
- An 800 km/h phase is about 16.8 km.
- The superseded coupled 12-train still computes 0.689 kWh per pod-km and 3.87 MW at 550 km/h (kept as a reference).
- The solo-cap golden test is replaced: the cap is gone, but the optional limit still works when set.
- A 500 km guideway trip takes about 57 minutes.
- A segment that is too short is marked INVALID.
- Every refusal and fault path, determinism, independence from the frame rate, the regeneration bound, and the exports.

The road-range golden test (about 550 km at 130 km/h) is kept on the superseded road-only Five (2,800 kg, 108 kWh usable). It shows the road physics did not change.

**What changed in the adapted tests:**
- The state names (ALIGN → GUIDEWAY_ENTRY, LOAD_TRANSFER and COUPLE → MAGLEV_ACCEL + MERGE, LANDING → GUIDEWAY_EXIT).
- The skid-landing checks now check the glide pads of the pod's own skids.
- The guideway power-loss path now ends with the wheels down on the mainline (no backup battery needed).
- The battery-depletion test uses a small 40 kWh pack. The new 160 kWh type X pack would never run flat on that route.

`npm run test:e2e` runs **11 Playwright checks**:
- the air hop;
- the roof rotors deploying stage by stage (screenshots 09–13), slow motion, and the rotor demo;
- the Őrség chain merging into a platoon;
- the multi-lane trip: speed-up lane, merge, full-speed lane in a platoon of 12, exit lane;
- loss of lift;
- the parachute;
- the Lounge refusing air mode;
- a refused drive-on;
- the exports;
- **no network requests;**
- the phone layout.

## Assumptions and limits

- **Model:** one-dimensional along-track dynamics plus height.
  - There is no electromagnetic, structural, thermal, CFD, acoustic, crosswind or gust model. Wind is only a go/no-go limit.
  - There is no traffic, airspace, signalling or moving-block simulation.
- **Noise** (target: 65 dBA at 100 m) is the largest open risk of air mode and is not modelled.
- **Assumed values:**
  - CdA values, the roof download (7 %) and the cruise induced-power factor are illustrative or calibrated to the design study, not CFD results.
  - The Halbach L/D (200 at 550 km/h), the other guideway losses (20 N) and the induction charging (150 kW, 0.9) are assumptions [S].
  - The drafting curve and the 20 ms brake-command latency are assumptions. Close-gap platoons at 550 km/h are untested anywhere, so the platoon figures are [S].
  - A lane change at 550 km/h without moving guideway parts (the pod's guidance hands over from one track to the next) is assumed to be possible [S].
- **Fallback rule:** a refused or diverted air leg is finished by road over the same distance, with no route factor. A refused guideway leg is driven at road service speed.
- **3D scene:** a schematic local set re-centred on the pod. It is not to scale with the route and is not a packaging study.
  - The roof-rotor geometry (rail troughs, canted hinge, blade fold) is drawn from the design study; the CAD check of the hinge and trough fit, edgewise-rotor dynamics at 250 km/h and coaxial open-rotor noise (66–68 dBA estimated against the 65 dBA target) are open studies.
- **Faults:** the responses are demonstrator behaviours, not validated responses for passenger service.

## Layout

```
src/
  app/          App shell, playback clock, styles
  components/   charts, state timeline, event log, parameter editor
  scene/        lofted pod geometry, pod + roof rotors (rails, doors, X arms, coaxial rotors, staged deploy) + Halbach skids, multi-lane maglev highway with platoon traffic, parachute, cameras
  simulation/   physics (road, guideway, air), state machine and guards, simulator, accumulator, export
  data/         models, parameters (with metadata and sources), route presets
  types/        shared types (SI units internally)
  tests/        Vitest suites
e2e/            Playwright UI checks and screenshots
dist-single/    the single-file build (index.html)
```

**Sources** (for baseline physics only):
- NASA Glenn Research Center, "Drag Equation";
- rotor momentum theory (ideal induced power with a figure of merit) and the coaxial-rotor power ratio (Leishman);
- JR Central superconducting maglev, 603 km/h record (2015);
- Shanghai Transrapid, in commercial service since 2004.

The project's own figures come from its project bible and global system plan, and are tagged there as [F] fact, [C] calculated, [P] projection or [S] speculation.
