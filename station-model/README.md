# Station model (Paper 4, "A Commons in Orbit")

Two plain Python scripts (standard library only) that produce every figure tagged "calculated" in Paper 4.

- `meridian_design_calc.py`: one Daedalus-class station and the ring of six. Orbit, spin and gravity, wall and hull stress,
  mass, radiation tables (from Globus and Strout, 2017), solar power, lamps and light tunnels, heat and radiators, drag,
  debris hits and the sidestep, air leaks, the lunar export ladder and total deliveries, the building schedule, the commons
  budget (deposits, fees, removals) and the money checks. The file keeps its old name; the station design is the Daedalus class.
- `daedalus_operations_calc.py`: the operating loops of one station with 12,000 people aboard: water, air, food, power tiers
  and yearly top-ups from Earth and the Moon.

Run:

    python meridian_design_calc.py
    python daedalus_operations_calc.py

Main inputs (change them at the top of each file): orbit 500 km over the equator; drum 1.66 km across and long; one turn a
minute; air at 0.7 of sea-level pressure; aluminium hull 0.40 m at 200 MPa; rock armour 1.0 t/m2 on average; solar cells 40%
(projection); lamps 250 lm/W (projection); deposit USD 200,000; lane fee USD 15,000 a satellite a year; lunar exports
38 t (2032), 30,000 t (2042), 600,000 t (2047), 7 million t (2052). Tags in the output: F fact, C calculated, P projection,
S speculation.
