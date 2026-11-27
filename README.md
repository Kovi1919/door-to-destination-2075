# Door to Destination 2075

**From anywhere on Earth to anywhere on Earth, door to door, in a few hours.**

This is a working model behind our entry to NASA's *Public Input on Life and the World in 2075* challenge (CrowdPlat). The four white papers explain the idea. This repository lets anyone run the numbers and see the system move.

![A three-mode pod lifting off from a village lane in Hungary](docs/images/pod_air_village.jpg)
*Concept image (AI-generated, checked against our design).*

## The idea in one paragraph
In 2075 one booking chains three kinds of travel:
- a **three-mode personal pod**, which can:
  - **drive** on roads;
  - **fly** on retractable roof rotors. Eight open rotors in four coaxial pairs sit on four arms that fold away into two flush roof rails;
  - **ride the high-speed road on its own built-in maglev.** Halbach skids under the floor lift it on a multi-lane maglev highway at 600 km/h, with a merge lane, a full-speed lane and an exit lane;
- a **hypersonic airliner or spaceplane** for the long leg;
- a **pod** waiting at the other end.

All of it is coordinated by **the Hive**: one shared, real-time model that every vehicle and controller reads and writes, with humans in charge. Every part is tracked by a trusted **digital thread** from factory to recycling. Today the far side of the planet takes 18–40 hours door to door. In 2075 it takes **about 2¼ to 5 hours**:

- **The median** of 12 very distant city pairs falls from 31 h 25 to **3 h 07**.
- **Csorvás, a small town in Hungary → Singapore** falls from 18 h 28 to **3 h 05** by spaceplane, or 4 h 45 by hypersonic airliner from Sofia (Mach 5 only over oceans and the poles).

These figures come from the timing model in this repository.

![Door to door, 2026 against 2075](docs/images/journeys_2026_vs_2075.jpg)

## What is in this repository

| Folder | What it is | How to run it |
|---|---|---|
| [`timing-model/`](timing-model/) | Recomputes all 12 city-pair trips (2026 against 2075), energy per passenger and the chart above, from open data and stated assumptions. It is the single source of truth for the entry's times: the papers quote its output, and all 51 validation checks pass. It found 2 slips in our first published figures, and both are corrected. | `python run.py`; for a minute-by-minute trip, `python run.py --pair 1`; tests: `python -m unittest discover -s tests` |
| [`twin/`](twin/) | **AERO X-75 digital twin.** A browser simulator of the three-mode pod, with physics, energy charts and fault injection:<br>• **Road** to the pad.<br>• **Air:** Hive clearance, roof rotors out, vertical climb, cruise, landing, rotors stowed.<br>• **High-speed road:** up the port ramp, lift-off on its own maglev, merge lane, the full-speed lane at a 2 s headway (about 300 m; close-gap platooning only as a later upgrade), exit lane. | Open `twin/dist-single/index.html`; or `npm install` then `npm run dev`; tests: `npm test` |
| [`game/`](game/) | **Globe Journey.** Pick any start and any destination among 55 places on every continent, or one of six stations in orbit, then play the 2075 trip as one ride from door to door: from the house to the garden pad, air mode to the highway, a multi-lane maglev highway with a speed-up lane and a full-speed lane in dense traffic (550 km/h, individual pods), a runway Gate, an HX-5 or SP-1 arc over a day-and-night globe with the aircraft seen in flight, or a station trip. The six stations fly in one ring over the equator, 500 km up, and any airport reaches them in one SP-1/O spaceplane flight with no change of aircraft. Earth trips end on the highway and the city streets at the destination door. Every Earth time comes from the timing model. The earlier road-only game is in `game/legacy/`. | Open `game/dist/door-to-destination-globe.html` (works from disk) or `game/index.html`; tests: `node game/tests/run_tests.mjs` |
| [`docs/papers/`](docs/papers/) | The four white papers (PDF) | Read |

## The four papers
1. **Topic 1, Integrated Mobility & Societal Systems:** *Door to Destination.* Three-mode pods, the operational Hive, energy, housing and community services, and physical and emotional safety.
2. **Topic 2, Secure & Transparent Digital Ecosystems:** *The Open Thread.* A trusted digital record for everything that flies: supply chain, AI compliance, secure data sharing, economic stability.
3. **Topic 3, Advanced Materials & Manufacturing:** a certified core plus a personal layer printed in community micro-factories, with a closed material loop.
4. **Topic 4, Space–Earth Integration:** *A Commons in Orbit.* Gates, orbital habitats, debris clean-up and resource security.

## Honesty notes
- This is a **concept for 2075**. The software models are simplified and **not certified**. No real vehicle is controlled.
- Every number in the data files carries a tag: **[F]** established fact, **[C]** calculated, **[P]** projection, **[S]** speculation.
- The 2026 timetable data comes from one aggregator and is dated in `timing-model/README.md`.
- The 2075 times assume bookings timed to departures, and approved launch corridors for spaceplanes.
- Concept images are AI-generated and labelled as such. The 3D models in the twin and the game are original.
- Our designs are original. Where we mention today's products (for example robotaxis or airport baggage carriers), they are public reference points only, and no company is involved.

## Licence
- Code (`timing-model/`, `twin/`, `game/`): MIT License, copyright (c) 2026 Robert Kovacs; see [LICENSE](LICENSE).
- Papers, images and text (`docs/`, README files): Creative Commons Attribution 4.0 (CC BY 4.0), by Robert Kovacs.
