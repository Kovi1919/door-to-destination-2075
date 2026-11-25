# Universal Pod Ride: road mode + air hop demo

> **Superseded designs (history only).** This earlier game is kept for reference. Several of its designs have since been replaced, so do not take them as the project's current design:
> - **Ducted fans** in the pod's sills: replaced by small open rotors on four arms that rise from two roof rails (eight rotors of 2.3 m), fully retracted on the road.
> - **Carrier sleds and pod trains** on the high-speed road: replaced by each pod riding on its own built-in maglev, one by one, in a multi-lane highway.
> - **The old space stations** (the Transfer Wheel, the Orchard Ring and the cylinder at L5 called Meridian): replaced by six identical cylinder stations (Daedalus, Destiny, Aurora, Apollo, Enterprise, Challenger) in one ring over the equator, 500 km up.
>
> The current game is in the folder above: `../index.html` and `../README.md`.

**Road mode + air hop demo · traffic coordinated by the Hive · concept 2075, simulated**

A single-file, in-browser 3D model of one *Door to Destination* trip in 2075. You ride inside a family pod from a suburban kerb, through a town, along a pod-only grid trunk at 250 km/h, and up to an aircraft stand. Every road user follows the same traffic rules, and an automated checker counts any violation. An optional air hop shows the pod's air mode: four ducted fans unfold, the pod climbs vertically to 150 m, flies 3 km and lands on a second pad.

Everything here is a concept for 2075, simulated. The vehicles, the Hive and the numbers are design assumptions, not products.

## What it shows

- **The pod design.** The pod is built procedurally in three.js to match the project's concept image. It is a long, low silver teardrop with a sharp nose and a thin blue light line. It has one continuous dark-tinted glass canopy, dark sculpted flanks, blue sill lines and a swept tail fin with a slim red tail light. Its wheels sit inside fairings. Gull-wing doors are hinged at the roof spine. The tailgate drops down as a ramp when the sealed luggage cassette rolls out at the dock. Traffic pods of 1 to 8 seats use the same shape at their own sizes.
- **Road mode under rules.** Every vehicle, cyclist and pedestrian runs on one car-following controller:
  - 2 s following gap (3 s in rain);
  - comfortable braking only;
  - never above the legal limit;
  - stops for red and amber correctly;
  - gives way at zebra crossings and roundabouts;
  - makes a full stop at STOP signs;
  - passes cyclists with 1.5 m clearance;
  - keeps junctions clear;
  - clears the way for an ambulance.
  The pod never makes a U-turn. It slides sideways into kerbs and docks only below 10 km/h. The Trip tab explains each manoeuvre ("why the pod did that") and shows the violation count.
- **Traffic coordinated by the Hive.** Pods share one live picture of the road. Traffic lights broadcast their countdown. On the grid trunk, close-coupled platoons of 10 pods book merge slots, open gaps for a pod with a fault and slow down together when the link is lost.
- **Air hop (optional).** The hop runs from the Home kerb:
  1. The pod taxis at walking pace to a marked 30 m pad, waiting for anyone on the footway.
  2. It waits for the Hive's take-off approval, which comes in under 10 s.
  3. Four ducted fans unfold, two per side at the corners. Each fan is 1.6 m across, has two motors and sits in a folding shroud.
  4. The pod climbs vertically to 150 m, turns towards the East Fields pad and accelerates to 250 km/h. The ducts tilt forward as the body carries more of the lift.
  5. It slows to a hover, descends vertically, lands and stows the fans.
  "Fly back" reverses the trip and returns the pod to its kerb. Every motion is rate-limited: speeds, climb and sink rates, and yaw rate all change smoothly, so the pod never jumps. Hover power is calculated from momentum theory (about 0.54 MW at 1,500 kg). Cruise energy is the project's assumption of about 1 kWh/km.

## How to run

Open `index.html` in a current desktop browser (Chrome, Edge, Firefox or Safari). It needs WebGL and an internet connection for the two pinned libraries listed below.

To serve it locally instead:

```
npx serve .
```

Then open the address it prints (usually http://localhost:3000).

## Controls

| Action | How |
|---|---|
| Choose a destination | Trip tab → *Where to?* (Home, City stop, Airport plaza, Straight to aircraft) |
| Air hop | Trip tab → *Air hop demo* → **Fly to East Fields pad** (from the Home kerb), then **Fly back to Linden Row** |
| Look around | Drag, or the W A S D / arrow keys |
| Cabin or outside view | **Outside view** / **Cabin view** button (top bar); in outside view the mouse wheel or a pinch zooms |
| Time of day, weather | **Dusk** (cycles day, dusk, night) and **Rain** |
| Speed | **Fast ×4** |
| Traffic side | Trip tab → *Traffic side* (right-hand or left-hand; it changes at the next stop) |
| Turn on the spot | Trip tab → *Wheels* → **Turn on the spot** (when parked) |
| Typed commands | e.g. "take me straight to my plane", "fly", "rain", "night", "tint the glass", "order a coffee" |

The other tabs show door screening, the luggage cassette, an in-ride shop (demo only; nothing is bought) and cabin settings (light, temperature, seat recline, tray).

## Checking the rules yourself

The page counts rule violations as it runs. Open the browser console:

- `podRules.count`: the number of violations so far (0 expected);
- `podRules.violations`: details of any violation;
- `podRules.log()`: the rules the pod has applied.

`index.html?sim=8` runs eight 1/30 s simulation steps per drawn frame (up to 400), which speeds up automated runs. It changes nothing else.

Our checks ran in headless Chrome with fixed 1/30 s steps. Each run covered:
- the air hop, out and back;
- 19 road arrivals: a first trip that leaves the Home kerb straight away, and trips in right-hand traffic, left-hand traffic, rain and Fast ×4.

The checker ran about 130,000 to 140,000 times per run. Results:
- Every trip arrived.
- The air hop recorded no rule events.
- There were no console errors.
- The last run recorded one marginal event: the pod braked at −3.5 m/s² (the checker's limit is −3.2) from 16 km/h, keeping a junction clear behind a bus near the roundabout.

The checker is strict. These rare events come from the original traffic engine. Running the unchanged original through the same trips also flagged events: a bus touching a cyclist at the roundabout, and the pod pulling out in front of a cyclist at the kerb. The test run captures these into `screenshots/` on your machine; the repository does not include them.

Testing found and fixed these edge cases in the ride pod's own behaviour:
- **Cyclists at the kerb.** The pod only checked the lane it was joining, so it could pull out across the cycle track in front of a cyclist. It now waits for a cyclist alongside or riding up from behind.
- **Zebra after a stop.** A pedestrian could step onto a zebra just ahead while the pod was still standing at a stop. The pod then pulled out and had to brake hard. It now waits for anyone at a zebra within 25 m ahead, and pedestrians treat a pod that is pulling out as moving traffic.
- **Roundabout approach.** The pod now eases to about 12 km/h at the roundabout give-way line, so a vehicle that appears late does not need hard braking.

## Privacy and network use

- No tracking, no analytics, no cookies, no storage and no personal data.
- The only network requests are:
  - three.js r128, pinned, from cdnjs: `https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js`;
  - the Google Fonts stylesheet and font files (Unbounded, Manrope and IBM Plex Mono).

  If either fails to load, the page shows a message (three.js) or falls back to system fonts.
- There is no voice input, because browser speech recognition can send audio to a cloud service. Spoken replies are off by default. When you switch them on, the page uses only voices installed on your device.

## Files

- `index.html`: the whole game (HTML, CSS and JavaScript in one file).
- `screenshots/` (made by the test run, not in the repository): road mode, a traffic-light stop and the air hop, captured headless.

## Credits

Concept, design direction and story: the *Door to Destination 2075* entry team. Built with [three.js](https://threejs.org/) (MIT licence). Written with AI assistance, as disclosed in the entry.
