"""Daedalus class: how a station runs. Operating loops for one station (power, water, air, food, waste, imports).
Run: python daedalus_operations_calc.py
Station numbers come from meridian_design_calc.py (v7). Job J54, 25 Nov 2026.
Tags: [F] fact from a source opened and read, [C] calculated here, [P] projection for 2075, [S] assumption."""
import math
import meridian_design_calc as D

# ---------- people ----------
RESIDENTS = 10000
VISITORS = 2000            # visitor beds, taken as full [S]
HEADS = RESIDENTS + VISITORS

# ---------- water ----------
W_STOCK = 300000.0         # t of water in lakes, soil, tanks and pipes [S: parts list of the habitats tab]
W_HOME = 130.0             # litres a person a day at home [F: Netherlands 129 in 2021 (CBS); NASA's 'mature base' allows only 9]
W_TOWN = 50.0              # litres a person a day for kitchens, clinics, workshops, street cleaning [S]
FIELD_HA = 62.0
TRANSP = 4.0               # litres per m2 a day given off by crops [F: NASA BVAD Table 4-20 design value]
MACHINE_RECOVERY_ISS = 0.98     # ISS, 2023 [F]
MACHINE_RECOVERY_2075 = 0.995   # direct recovery by the water machines [P]
W_ALLOW = 0.005            # design allowance for true loss: 0.5% of the stock a year [S]
LCROSS_WATER = 0.056       # water by mass in the Cabeus ejecta, LCROSS 2009 [F]
H_IN_WATER = 2.016 / 18.015
SOLAR_WIND_H_PPM = 46.0    # hydrogen in lunar soil, ppm by mass [F: 46 +/- 16, Crawford 2015]
O2_KWH_PER_KG = 24.3       # kWh per kg of oxygen from ilmenite by hydrogen, end to end [F: Leger et al. 2025; range 17.5 to 35]
CI_WATER = 0.10            # water by mass in carbonaceous chondrites [F: CM 3 to 14%, CI 18 to 20%]

# ---------- air ----------
O2_USE = 0.84              # kg a person a day [habitats tab; NASA BVAD gives 0.895 for an 82 kg crew member]
CO2_OUT = 1.00             # kg a person a day [habitats tab; NASA BVAD 1.085]
LEAK_T_DAY = 1.0           # design leak budget for the whole hull, t of air a day [S]
ISS_LEAK_KG_DAY = 0.27     # normal leak of the space station, 1,005 m3 [F: NASA OIG IG-22-005]
DOCKINGS_YEAR = 1100       # SP-1/O dockings a year at one station [C: 660,000 seats a year over six stations]
LOCK_LOSS_KG = 15.0        # air lost each time a dock or cargo lock is cycled [S]
CARGO_LOCKS_YEAR = 2000    # [S]
N2_SHARE = 49 * 28.0 / (49 * 28.0 + 21 * 32.0)     # by mass, 70 kPa air with 21 kPa oxygen

# ---------- food ----------
KCAL = 2450.0              # per person a day [habitats tab]
FIELD_DLI = 30.0           # mol of plant light per m2 a day on the fields [design]
WHEAT_G_PER_MOL = 0.4      # g of grain per mol of plant light [F: record 60 g/m2/day at 150 mol, Bugbee and Salisbury 1988]
KCAL_PER_G = 3.4
MIX = 0.6                  # a mixed diet (vegetables, pulses, oil crops) yields less than wheat alone [S]
IMPORT_FOOD = 0.05         # share of calories imported: spices, coffee, treats, variety [S]
DRY_FOOD_KG = 0.80         # kg of food solids a person a day [F: NASA BVAD Table 3-31]
B2_M2_PER_PERSON = 2500.0 / 8      # Biosphere 2: 2,500 m2 of farm for 8 people [F]
BIOS3_M2_PER_PERSON = 63.0 / 3     # BIOS-3: 63 m2 of crops for 3 people; all air and water, much of the food [F]
B2_DIET_SHARE = 0.83               # share of the diet grown inside in the first two-year mission [F]

# ---------- imports ----------
EARTH_GOODS_KG = 0.10      # kg a person a day of medicines, electronics, spares, seeds [S]
STRUCT_SPARES = 1e-4       # share of the station's mass replaced a year from lunar stock [S]
LAUNCH_T = 100.0
DISH_T = 100.0


def water():
    home = HEADS * (W_HOME + W_TOWN) / 1000.0                 # t/day
    crops = FIELD_HA * 1e4 * TRANSP / 1000.0                  # t/day, caught by condensers
    cycled = home + crops
    vap = 0.0087 / (D.P_AIR * 0.02896 / (8.314 * 293))        # kg of vapour per kg of air at 20 C, 50% humidity
    out = dict(home=home, crops=crops, cycled=cycled, turnover_days=W_STOCK / cycled,
               iss_loss=home * (1 - MACHINE_RECOVERY_ISS) * 365, loss_2075=home * (1 - MACHINE_RECOVERY_2075) * 365,
               allow=W_STOCK * W_ALLOW, vapour_frac=vap)
    out['hull_closure'] = 1 - out['allow'] / (cycled * 365)
    return out


def water_sources(t_water=1.0):
    """Per tonne of water delivered to the station. Energy in MWh, Earth launch mass in t."""
    catapult = 0.5 * 2400.0 ** 2 / 0.7 / 3.6e9 * 1000         # MWh per t thrown off the Moon (2.4 km/s, 70% efficient)
    ice_rock = 1 / LCROSS_WATER                               # t of icy soil per t of water
    ice_heat = (ice_rock * 1000 * 0.8 * 200 + 1000 * 2800) / 3.6e6       # warm the soil 200 K, sublimate the ice
    h2 = H_IN_WATER
    o2 = 1 - H_IN_WATER
    o2_energy = o2 * 1000 * O2_KWH_PER_KG / 1000
    sw_rock = h2 / (SOLAR_WIND_H_PPM * 1e-6)                  # t of soil to bake for the hydrogen
    sw_heat = sw_rock * 1000 * 0.8 * 700 / 3.6e6              # MWh to heat it by 700 K
    return dict(
        ice=dict(rock=ice_rock, energy=ice_heat + catapult, earth_t=0.0),
        lunar_o2_earth_h2=dict(rock=o2 / 0.42, energy=o2_energy + o2 * catapult, earth_t=h2 * 1.2),      # 20% tank mass
        lunar_o2_solar_wind_h=dict(rock=sw_rock, energy=sw_heat + o2_energy + catapult, earth_t=0.0),
        earth_water=dict(rock=0.0, energy=0.0, earth_t=1.0),
        asteroid=dict(rock=1 / CI_WATER, energy=None, earth_t=0.0),
        catapult=catapult)


def air():
    o2 = HEADS * O2_USE / 1000.0
    co2 = HEADS * CO2_OUT / 1000.0
    leak = LEAK_T_DAY * 365
    locks = (DOCKINGS_YEAR + CARGO_LOCKS_YEAR) * LOCK_LOSS_KG / 1000.0
    lost = leak + locks
    b = D.build(D.ROCK_ARMOUR)
    hole_d = 2 * math.sqrt(LEAK_T_DAY * 1000 / 86400 / (0.685 * math.sqrt(D.P_AIR * b['m_air'] / D.vol)) / math.pi)
    flow10, days10 = D.leak(b)
    electrolysis_water = o2 * 18.015 / 15.999                 # t of water split a day if machines made all the oxygen
    sabatier_loss = electrolysis_water * 0.5 * 365            # t of water a year lost if half the hydrogen is vented as methane
    return dict(o2=o2, co2=co2, leak=leak, locks=locks, lost=lost, n2=lost * N2_SHARE, o2_makeup=lost * (1 - N2_SHARE),
                share_year=lost / (b['m_air'] / 1e3), hole_cm=hole_d * 100, hole10_t_day=flow10 * 86.4,
                o2_closure=1 - lost * (1 - N2_SHARE) / (o2 * 365), sabatier_loss=sabatier_loss, m_air=b['m_air'] / 1e3)


def food():
    need = HEADS * KCAL                                        # kcal a day
    field = FIELD_HA * 1e4 * FIELD_DLI * WHEAT_G_PER_MOL * KCAL_PER_G * MIX
    share_field = field / need
    share_vertical = max(0.0, 1 - IMPORT_FOOD - share_field)
    mol = share_vertical * need / (WHEAT_G_PER_MOL * KCAL_PER_G * MIX)        # mol of plant light a day
    power = mol / 86400 / (D.PPE * 1e-6)                       # W of lamps
    area = mol / FIELD_DLI                                     # m2 of trays
    eff = WHEAT_G_PER_MOL * KCAL_PER_G * 4.184 / 217.0         # share of plant-light energy that ends up as wheat food
    imports = HEADS * DRY_FOOD_KG * 365 / 1000.0
    return dict(need=need, share_field=share_field, share_vertical=share_vertical, power=power, area=area, eff=eff,
                m2_per_person=(FIELD_HA * 1e4 + area) / HEADS, import_t=imports * IMPORT_FOOD, full_import_t=imports,
                waste_t_day=HEADS * (0.15 + DRY_FOOD_KG) / 1000.0)


def power_tiers(extra_load=0.0):
    o = D.orbit(0.0)
    pw = D.power(o, [0.0, D.OBLIQ])
    supply_min, supply_max = pw['pv'][0.0], pw['pv'][D.OBLIQ]
    total = pw['total'] + extra_load
    sky59 = D.sky_light(5900.0)[2]
    sky20 = D.sky_light(2000.0)[2]
    tiers = [
        ('normal', total),
        ('yard and metal works off', total - D.YARD),
        ('and the sky light dimmed to 5,900 lux', total - D.YARD - (pw['sky_avg'] - sky59)),
        ('and crop lamps and vertical farms off for a few days', total - D.YARD - (pw['sky_avg'] - sky59) - pw['crop'] - D.VFARM),
        ('survival: town, life support, sky light at 2,000 lux', D.TOWN + D.MISC_EL + sky20 + pw['store_loss']),
    ]
    return dict(supply_min=supply_min, supply_max=supply_max, total=total, tiers=tiers, e_store=pw['e_store'],
                skin_needed=tiers[-1][1] / supply_min, sat_share=tiers[-1][1] / 2e9)


def imports(w, a, f):
    b = D.build(D.ROCK_ARMOUR)
    o = D.orbit(0.0)
    reboost = D.drag(o, D.RHO_MOD)['prop_t_yr'], D.drag(o, D.RHO_PEAK)['prop_t_yr']
    earth = dict(nitrogen=a['n2'], food=f['import_t'], goods=HEADS * EARTH_GOODS_KG * 365 / 1000.0)
    moon = dict(water=w['allow'], oxygen_for_air=a['o2_makeup'], reboost_oxygen=reboost[1],
                metal_glass_rock=b['m_total'] / 1e3 * STRUCT_SPARES)
    belly = DOCKINGS_YEAR * 0.8                                # t a year if each passenger flight carries 0.8 t of freight [S]
    return dict(earth=earth, moon=moon, earth_t=sum(earth.values()), moon_t=sum(moon.values()), belly=belly, reboost=reboost,
                mass=b['m_total'] / 1e3)


def show():
    p = print
    w, a, f = water(), air(), food()
    pt = power_tiers()
    im = imports(w, a, f)
    p(f"=== HOW ONE STATION RUNS: {RESIDENTS:,} residents + {VISITORS:,} visitors = {HEADS:,} people ===")
    p("--- power ---")
    p(f"Solar skin {pt['supply_min']/1e6:.0f} to {pt['supply_max']/1e6:.0f} MW (orbit average, equinox to solstice); loads with the vertical farms {pt['total']/1e6:.0f} MW; margin {(pt['supply_min']-pt['total'])/1e6:.0f} MW ({(pt['supply_min']/pt['total']-1)*100:.0f}%)")
    for name, v in pt['tiers']:
        p(f"  {name}: {v/1e6:.0f} MW = {v/pt['supply_min']*100:.0f}% of the smallest supply")
    p(f"  survival needs {pt['skin_needed']*100:.0f}% of the solar skin, or {pt['sat_share']*100:.0f}% of one 2 GW power satellite; eclipse storage {pt['e_store']:.0f} MWh")
    p("--- water ---")
    p(f"Cycled a day: homes and town {w['home']:,.0f} t ({W_HOME+W_TOWN:.0f} L a person) + crops {w['crops']:,.0f} t ({TRANSP:.0f} L/m2) = {w['cycled']:,.0f} t; stock {W_STOCK:,.0f} t turns over every {w['turnover_days']:.0f} days")
    p(f"If the machines' leftovers were dumped: {w['iss_loss']:,.0f} t a year at the ISS's 98%, {w['loss_2075']:,.0f} t at 99.5%. They are not dumped: brine is dried and the vapour condensed inside the hull")
    p(f"True losses allowed for: {W_ALLOW*100:.1f}% of the stock a year = {w['allow']:,.0f} t a year; closure at the hull {w['hull_closure']*100:.2f}% of the water cycled; six stations {6*w['allow']:,.0f} t a year")
    p(f"  (vapour in leaked air is only {a['lost']*w['vapour_frac']:.0f} t a year)")
    ws = water_sources()
    p(f"Making or fetching 1 t of water (catapult energy {ws['catapult']:.2f} MWh a tonne thrown):")
    p(f"  (a) lunar polar ice: {ws['ice']['rock']:.0f} t of icy soil, {ws['ice']['energy']:.1f} MWh, nothing from Earth")
    p(f"  (b) lunar oxygen + Earth hydrogen: {ws['lunar_o2_earth_h2']['rock']:.1f} t of rock, {ws['lunar_o2_earth_h2']['energy']:.1f} MWh, {ws['lunar_o2_earth_h2']['earth_t']*1000:.0f} kg from Earth ({H_IN_WATER*100:.1f}% of water is hydrogen)")
    p(f"  (b2) lunar oxygen + solar-wind hydrogen: {ws['lunar_o2_solar_wind_h']['rock']:,.0f} t of soil baked, {ws['lunar_o2_solar_wind_h']['energy']:.0f} MWh (only as a by-product of smelting)")
    p(f"  (e) carbonaceous asteroid: {ws['asteroid']['rock']:.0f} t of rock; later")
    p(f"  all from Earth: 1 t launched")
    need = w['allow']
    p(f"Yearly makeup of {need:,.0f} t: (a) {need*ws['ice']['rock']:,.0f} t of icy soil and {need*ws['ice']['energy']/1e3:.1f} GWh; (b) {need*ws['lunar_o2_earth_h2']['earth_t']:.0f} t from Earth = {need*ws['lunar_o2_earth_h2']['earth_t']/LAUNCH_T:.1f} launches; all from Earth {need/LAUNCH_T:.0f} launches")
    p(f"First fill of {W_STOCK:,.0f} t: {W_STOCK*ws['ice']['rock']/1e6:.1f} Mt of icy soil, or {W_STOCK*H_IN_WATER:,.0f} t of Earth hydrogen = {W_STOCK*H_IN_WATER*1.2/LAUNCH_T:,.0f} launches")
    p("--- air ---")
    p(f"Oxygen breathed {a['o2']:.1f} t a day, CO2 breathed out {a['co2']:.1f} t a day; air stock {a['m_air']:,.0f} t")
    p(f"  (the budget equals the normal leak of {LEAK_T_DAY*1000/ISS_LEAK_KG_DAY:,.0f} space stations; ours has {D.vol/1005:,.0f} times the volume)")
    p(f"Leak budget {LEAK_T_DAY:.1f} t a day (one hole {a['hole_cm']:.1f} cm across; a 10 cm hole leaks {a['hole10_t_day']:.0f} t a day) + locks {a['locks']:.0f} t a year = {a['lost']:.0f} t a year = {a['share_year']*100:.3f}% of the air")
    p(f"Makeup: nitrogen {a['n2']:.0f} t a year from Earth ({a['n2']/LAUNCH_T:.1f} launches), oxygen {a['o2_makeup']:.0f} t a year from lunar rock; oxygen loop {a['o2_closure']*100:.1f}% closed")
    p(f"If machines made all the oxygen and vented methane as the ISS does, {a['sabatier_loss']:,.0f} t of water a year would be lost; the Bosch route loses none")
    p("--- food ---")
    p(f"Need {f['need']/1e6:.1f} million kcal a day. Fields ({FIELD_HA:.0f} ha at {FIELD_DLI:.0f} mol): {f['share_field']*100:.0f}%; vertical farms, algae and ponds: {f['share_vertical']*100:.0f}% on {f['area']/1e4:.0f} ha of trays with {f['power']/1e6:.0f} MW of lamps; imports {IMPORT_FOOD*100:.0f}% = {f['import_t']:.0f} t a year")
    p(f"Growing area {f['m2_per_person']:.0f} m2 a person (BIOS-3: {BIOS3_M2_PER_PERSON:.0f}; Biosphere 2: {B2_M2_PER_PERSON:.0f} m2 a person in daylight gave {B2_DIET_SHARE*100:.0f}% of the diet); wheat turns {f['eff']*100:.1f}% of plant light into food energy")
    p(f"If every crop failed, food for everyone is {f['full_import_t']:,.0f} t a year = {f['full_import_t']/LAUNCH_T:.0f} launches; Earth is 90 minutes away")
    p(f"Organic waste to the digesters: {f['waste_t_day']:.1f} t of dry matter a day; nothing leaves the hull")
    p("--- yearly imports, one station ---")
    p("From Earth: " + ", ".join(f"{k} {v:.0f} t" for k, v in im['earth'].items()) + f" = {im['earth_t']:.0f} t = {im['earth_t']/LAUNCH_T:.0f} launches (belly freight of the {DOCKINGS_YEAR:,} passenger flights: {im['belly']:.0f} t)")
    p("From the Moon: " + ", ".join(f"{k} {v:.0f} t" for k, v in im['moon'].items()) + f" = {im['moon_t']:,.0f} t = {im['moon_t']/DISH_T:.0f} dishes")
    p(f"All six: Earth {6*im['earth_t']:,.0f} t ({6*im['earth_t']/LAUNCH_T:.0f} launches), Moon {6*im['moon_t']:,.0f} t ({6*im['moon_t']/7e6*100:.1f}% of the catapults' 7 Mt a year)")
    p(f"Yearly imports are {(im['earth_t']+im['moon_t'])/im['mass']*100:.3f}% of the station's mass; {(im['earth_t']+im['moon_t'])/HEADS*1000/365:.2f} kg a person a day")
    p("--- closure scorecard ---")
    goods_use = HEADS * 2.0 * 365 / 1000.0
    goods_closed = 1 - (im['earth']['goods'] + im['moon']['metal_glass_rock']) / goods_use
    goods_earth = im['earth']['goods'] / goods_use
    p(f"Water {w['hull_closure']*100:.2f}% | oxygen {a['o2_closure']*100:.1f}% | nitrogen: {a['n2']:.0f} t a year lost of {a['m_air']*N2_SHARE:,.0f} t ({a['n2']/(a['m_air']*N2_SHARE)*100:.3f}%) | food {100-IMPORT_FOOD*100:.0f}% | goods and materials: {goods_closed*100:.0f}% recycled on board, {goods_earth*100:.0f}% from Earth, the rest lunar (2 kg of goods a person a day [S]) | power 100% own")


if __name__ == "__main__":
    show()
