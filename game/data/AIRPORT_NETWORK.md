# The 2075 airport network (concept 2075, simulated)

Every 2075 airport serves hypersonic airliners and SP-1 / SP-1/O spaceplanes (project bible). **Rule (user, 27 Nov 2026): keep every airport we have today and build new ones only where they are needed.** `game/tools/airport_network.py`:

- **Kept:** every airport with scheduled passenger flights today (OurAirports, public domain: large, medium and small airports; heliports, seaplane bases and closed fields left out), today's spaceports, and the timing model's Gates.
- **Demand:** Natural Earth 1:10m populated places: 7,342 towns and cities with their populations (public domain).
- **Access:** door to the nearest airport on the real road network (`game/tools/road_network.py`), timed with the timing model's own rules (city streets, grid trunk, 550 km/h high-speed road) or a pod air hop (up to 130 km) if quicker.
- **Also kept:** Ukraine's airports and Rostov-on-Don, closed to passengers only by the war since 2022.
- **New airports:** a town still more than an hour from every airport is a candidate site; each step builds the one that brings the most people within an hour, as long as it brings at least 100,000.

## Result

**4,187 airports kept** (1,158 large, 2,133 medium, 865 small, 3 spaceports, 28 of the timing model's own Gates and hubs; 23 of them closed only by the war today) **+ 3 new = 4,190.**

| Within | Today's airports | With the new ones |
|---|---|---|
| 30 min | 98.6% | 98.6% |
| 45 min | 99.82% | 99.85% |
| 60 min | 99.96% | 99.99% |
| 90 min | 100.00% | 100.00% |
| Average door to airport | 8.3 min | 8.3 min |

## New airports, in build order

| # | Near | Country | People newly within an hour | Within an hour after |
|---|---|---|---|---|
| 1 | Am Timan | Chad | 405,425 | 99.98% |
| 2 | Nema | Mauritania | 200,000 | 99.99% |
| 3 | Arlit | Niger | 100,000 | 99.99% |

Still more than an hour from an airport (largest towns): Angoche (Mozambique, no road link and no airport within an air hop); Boyarka (Russia, 72 min); Luena (Angola, 62 min); Tidjikdja (Mauritania, 64 min); Faya Largeau (Chad, no road link and no airport within an air hop); Hilf (Oman, no road link and no airport within an air hop); Zambezi (Zambia, 62 min); Turgay (Kazakhstan, 60 min); Taoudenni (Mali, 74 min); Port Burwell (Canada, no road link and no airport within an air hop); Mariscal Estigarribia (Paraguay, 62 min); Severo Kurilsk (Russia, no road link and no airport within an air hop); Egvekinot (Russia, no road link and no airport within an air hop); Beringovskiy (Russia, no road link and no airport within an air hop); Novy Port (Russia, 73 min).

Populations are Natural Earth's figures for each town and its surroundings (pop_max), so a remote town can count a wide area (Am Timan: 416,754 round it, about 30,000 in the town). Where Natural Earth gives two towns of the same name the same figure, the one with more towns round it keeps it.

**For the timing model:** these hub rows sit on airports that have closed since Natural Earth's list was made; their successors are kept here: `ap_uio` (old Quito → new Mariscal Sucre (UIO)).

Sources: OurAirports (ourairports.com, public domain), Natural Earth (naturalearthdata.com, public domain). Files: `game/data/airports_2075.csv` (every airport, kept or new), `game/data/airports_2075.json` (the game's Network app).
