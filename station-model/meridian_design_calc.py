"""Daedalus-class cylinder station, design v7 in low Earth orbit.
Single source for every number in the dossier and Paper 4. (The file keeps its old name; "Meridian" is retired.)
Run: python meridian_design_calc.py

User directions (24 Nov 2026): only the cylinder design; at least six stations round the Earth, reached straight up
from a Gate; the outside almost all solar skin; a few rows and columns of tiny light tunnels.
v7: 48 light tunnels of 4 m (4 rows x 12 columns) carry real sunbeams; the main light is an electric sky light on
the spine, fed by the solar skin, with storage for the eclipse.
Orbit: one equatorial ring at 500 km is recommended (see compare()); the 58 degree option is kept for comparison.
Earlier versions: renders/_archive_old_meridian/scripts_widgets/ (v6 = 7 collector bands, rejected by the user).

Tags: [F] fact from a source, [C] calculated here, [P] projection for 2075, [S] assumption or speculation."""
import math

# ---------- constants ----------
MU = 3.986004e14          # m3/s2 [F]
RE = 6378.137e3           # m, equatorial radius [F]
J2 = 1.08263e-3           # [F]
S = 1361.0                # W/m2 solar irradiance at 1 AU [F: NASA Earth fact sheet]
SUN_LUX = 128000.0        # lux above the atmosphere [F] -> 94 lm per W of sunlight
SUN_HALF = 0.267          # deg, half-angle of the Sun's disc [F]
OBLIQ = 23.44             # deg [F]

# ---------- station (user's shape) ----------
R, L = 830.0, 1660.0      # m; diameter = length; 1 rpm limit for living quarters [F: SP-413 ch.4]
RPM = 1.0
P_AIR = 70e3              # Pa total, 21 kPa oxygen [S]
PEOPLE = 10000
ALT = 500e3               # m [game/bible]
SIG_AL, RHO_AL = 200e6, 2700.0
SOIL = 350.0              # kg/m2 on the land [S]
PV_KG = 5.0               # kg/m2 solar skin with its frame; it is also the outer debris bumper [P]
ROCK_ARMOUR = 1.0         # t/m2 of lunar rock outside the hull: debris armour, not a radiation shield [S]
EARTH_CARGO = 2.1e6       # t per station from Earth: nitrogen, carbon, hydrogen, electronics [bible]

# ---------- 2075 technology ----------
ETA_PV = 0.40             # one-sun cells [P]. Today: 39.5% one-sun record, 47.6% under concentration [F]
PV_DERATE = 0.90          # packing, glancing light, wear [S]
LED_LMW = 250.0           # lm/W, sun-spectrum white [P]. Today: 303 lm/W lab (2014), products about 180-200;
#                           US DOE limits 255 (phosphor) and 325 (colour-mixed) [F]
STORE_RT = 0.90           # storage round trip [P]
PPE = 3.7                 # micromol per joule, crop lamps [F: best 2022 products 3.69; calculated limit 4.1]
LUX_PPFD = 0.0165         # micromol/m2/s per lux for sun-white LED light [S]
MIRROR = 0.95             # one mirror bounce [P]; today's protected silver is about 0.95-0.97

# ---------- v7 light ----------
E_PEAK = 10000.0          # lux on the land at midday [S: design choice; old target 5,900]
DAY_EQUIV_H = 15.0        # 16 h day with dawn and dusk ramps = 15 h at full light [S]
F_LAND = 0.90             # share of the sky light aimed at the land (the rest lights the end walls) [S]
BOUNCE = 1.05             # one diffuse bounce [S]
N_ROWS, N_COLS = 4, 12    # light tunnels: rows along the axis x columns round the drum (user: few rows, few columns)
D_TUN = 4.0               # m, tunnel diameter [S: producer's range 3-5 m]
D_COL = 12.0              # m, sun-tracking collector outside = 3 x the tunnel [S]
TUN_PER_SQUARE = 3        # three tunnels 120 degrees apart feed one sun square by turns
D_SQUARE = 12.0           # m, sun square on the land [S]
SPINE_D = 70.0            # m, light spine

# ---------- loads ----------
TOWN = 100e6
YARD = 300e6              # yard and metal works; can throttle [S]
CROP_HA = 62.0
DLI_CROP = 30.0           # mol/m2/day for staple crops [S]
MISC_EL = 10e6            # pumps, LED cooling, tunnel drives [S]
VFARM = 49e6              # vertical-farm lamps [C: daedalus_operations_calc.py]

w = RPM * 2 * math.pi / 60
g_land = w * w * R
side = 2 * math.pi * R * L
end1 = math.pi * R * R
vol = end1 * L
circ = 2 * math.pi * R
A_SKIN = side + 2 * end1


# ---------- orbit ----------
def orbit(inc_deg):
    a = RE + ALT
    n = math.sqrt(MU / a ** 3)
    v = math.sqrt(MU / a)
    T = 2 * math.pi / n
    node = -1.5 * n * J2 * (RE / a) ** 2 * math.cos(math.radians(inc_deg))     # rad/s
    cosr = math.sqrt(1 - (RE / a) ** 2)
    sky_blocked = (1 - cosr) / 2                                                 # share of the sky the Earth hides
    return dict(a=a, n=n, v=v, T=T, node=node, cosr=cosr, sky_blocked=sky_blocked,
                beta_max=min(90.0, inc_deg + OBLIQ))


def sunlit(beta_deg, cosr):
    cb = math.cos(math.radians(beta_deg))
    if cb <= cosr:
        return 1.0
    return 1 - math.acos(cosr / cb) / math.pi


def pv_orbit_avg(beta_deg, cosr):
    """Orbit-average electric power: solar skin on the drum and on both end caps; the spin axis lies on the orbit
    normal, so the Sun stands beta above the drum's equator. Flat-cell cosine law -> projected area."""
    b = math.radians(abs(beta_deg))
    area = 2 * R * L * math.cos(b) + end1 * math.sin(b)
    return S * area * ETA_PV * PV_DERATE * sunlit(beta_deg, cosr), area


# ---------- radiation [F: Globus & Strout 2017, NASA OLTARIS, solar minimum] ----------
EQ500_POLY = {0.0: 17.7, 0.25: 11.7, 0.5: 11.9, 1.0: 13.3, 1.5: 13.8, 2.0: 13.5}       # mSv/yr, Table 4
EQ500_POLY_MGY = {0.0: 10.2, 0.25: 4.3, 1.0: 4.9, 2.0: 4.7}                             # mGy/yr, Table 4
W600_60 = {0.25: 345.0, 0.5: 164.0, 1: 90.3, 2: 58.9, 3: 42.4, 4: 29.4, 5: 19.6, 6: 12.7}   # water, 600 km, 60 deg, T.5
FREE_ROCK = {4: 194.0, 5: 149.0, 10: 22.8, 11: 14.5}                                    # lunar regolith, free space, T.2
FREE_WATER = {6: 26.5, 7: 16.1}
LIMIT = 20.0              # mSv/yr: limit for radiation workers, used by Globus & Strout for adults [F]


def loglin(tab, x):
    ks = sorted(tab)
    for a, b in zip(ks, ks[1:]):
        if a <= x <= b:
            f = (x - a) / (b - a)
            return math.exp(math.log(tab[a]) * (1 - f) + math.log(tab[b]) * f)
    a, b = ks[-2], ks[-1]
    f = (x - a) / (b - a)
    return math.exp(math.log(tab[a]) * (1 - f) + math.log(tab[b]) * f)


def solve_thickness(tab, target):
    lo, hi = min(tab), max(tab) + 6
    for _ in range(60):
        mid = (lo + hi) / 2
        if loglin(tab, mid) > target:
            lo = mid
        else:
            hi = mid
    return hi


ROCK_PER_WATER = solve_thickness(FREE_ROCK, LIMIT) / solve_thickness(FREE_WATER, LIMIT)   # about 1.56 [C from F]


# ---------- structure and mass ----------
TAPER = 0.3               # armour is 0.7 t/m2 at the drum ends and 1.3 at the waist (mean 1.0): mass near the waist
#                           steadies the spin, and the waist is the widest target [S]
CAP_KG = 60.0             # kg/m2, end caps: layered bumper under the solar skin, 1 m off the domes; they turn with
#                           the drum [S]. No rock: no radiation shield is needed and an end hit harms no one below
HUB = 0.2e9               # kg, non-spinning hub on the axis at each end: dock, yard and metal works [S]


def build(rock, cap_rock=None):
    """rock = mean t/m2 of lunar rock outside the pressure hull (armour, or shield in the 58 degree options).
    cap_rock = None: light end caps that spin (v7). cap_rock = t/m2: heavy non-spinning rock end caps (old layout)."""
    taper = TAPER if cap_rock is None else 0.0
    other = rock * (1 + taper) * 1e3 + SOIL + PV_KG + 0.6e9 / side     # kg/m2 on the hull at the waist, besides itself
    t_hull = (P_AIR + other * g_land) * R / SIG_AL / (1 - RHO_AL * g_land * R / SIG_AL)
    wall = t_hull * RHO_AL + rock * 1e3                                 # kg/m2, hull + rock (mean)
    m_u = side * (t_hull * RHO_AL + rock * (1 - taper) * 1e3 + SOIL + PV_KG) + 0.6e9
    m_t = side * rock * taper * 1e3                                     # the extra armour toward the waist
    ms = m_u + m_t
    F_end = P_AIR * end1
    A_tie = 0.5 * F_end / 700e6
    m_spine = A_tie * L * 7850 + 0.04e9
    t_dome = 0.5 * P_AIR * 2 * R / (2 * SIG_AL)
    m_dome = t_dome * RHO_AL * end1 * 1.02
    m_air = vol * P_AIR * 0.02896 / (8.314 * 293)
    disc_z, disc_x = R * R / 2, R * R / 4 + L * L / 4                   # a disc at one end of the drum
    Iz = ms * R * R + 2 * m_dome * disc_z + m_air * R * R / 2
    Ix = (m_u * (R * R / 2 + L * L / 12) + m_t * (R * R / 2 + L * L / 24) + 2 * m_dome * disc_x
          + m_air * (R * R / 4 + L * L / 12) + m_spine * L * L / 12)
    if cap_rock is None:
        m_cap = (CAP_KG + PV_KG) * end1                                 # spins with the drum
        Iz += 2 * m_cap * disc_z
        Ix += 2 * m_cap * disc_x
        m_spin = ms + 2 * m_dome + m_air + m_spine + 2 * m_cap
        m_despun = 2 * HUB
        Iz_all, Ix_all = Iz, Ix + 2 * HUB * L * L / 4
    else:
        m_cap = (cap_rock * 1e3 * 1.1 + PV_KG) * end1                   # non-spinning rock end cap
        m_spin = ms + 2 * m_dome + m_air + m_spine
        m_despun = 2 * m_cap
        Iz_all, Ix_all = Iz + 2 * m_cap * disc_z, Ix + 2 * m_cap * disc_x
    return dict(rock=rock, t_hull=t_hull, wall=wall, ms=ms, m_dome=m_dome, m_cap=m_cap, m_air=m_air,
                m_spine=m_spine, Iz=Iz, Ix=Ix, Iz_all=Iz_all, Ix_all=Ix_all, m_spin=m_spin, m_despun=m_despun,
                m_total=m_spin + m_despun, load=(P_AIR + (other + t_hull * RHO_AL) * g_land), t_dome=t_dome)


def leak(b, hole_d=0.10):
    """A hole in the hull: choked flow of air to vacuum. Days to lose 1% of the air."""
    rho = b['m_air'] / vol
    flow = 0.685 * math.sqrt(P_AIR * rho) * math.pi * hole_d ** 2 / 4    # kg/s
    return flow, 0.01 * b['m_air'] / flow / 86400


# ---------- attitude ----------
def attitude(b, o, inc_deg):
    """Spin axis near the orbit normal. Gravity-gradient torque on the whole body turns the axis about the orbit
    normal at k*cos(theta); the orbit plane itself turns about the pole at the nodal rate. The axis settles where
    the two keep step (a Cassini state): theta is its lean from the orbit normal."""
    H = b['Iz'] * w
    k = 1.5 * o['n'] ** 2 * (b['Iz_all'] - b['Ix_all']) / H                # rad/s, signed
    si, ci = math.sin(math.radians(inc_deg)), math.cos(math.radians(inc_deg))
    f = lambda th: math.sin(th) * (k * math.cos(th) + o['node'] * ci) - math.cos(th) * o['node'] * si
    best = None
    N = 3600
    for j in range(-N // 2, N // 2):
        t1, t2 = math.radians(j * 0.05), math.radians((j + 1) * 0.05)
        if f(t1) == 0 or f(t1) * f(t2) < 0:
            th = (t1 + t2) / 2
            if best is None or abs(th) < abs(best):
                best = th
    torque_if_forced = H * abs(o['node']) * si                              # N m to drag the axis round by thrusters
    return dict(k=k, lean=math.degrees(best or 0.0), H=H, torque_forced=torque_if_forced,
                thrust_forced=torque_if_forced / R)


# ---------- light ----------
def sky_light(E_lux):
    lm = E_lux * side / (F_LAND * BOUNCE)
    p_peak = lm / LED_LMW
    return lm, p_peak, p_peak * DAY_EQUIV_H / 24


def tunnels():
    n = N_ROWS * N_COLS
    a_tun = math.pi * D_TUN ** 2 / 4
    a_col = math.pi * D_COL ** 2 / 4
    conc = (D_COL / D_TUN) ** 2
    half = SUN_HALF * D_COL / D_TUN + 0.1                                  # deg, beam half-angle after the 3:1 squeeze
    # chain: collector 2 mirrors, 2 fold mirrors, 2 trap mirrors, window, spine mirror; 0.90 for tracking and shading
    eta_to_floor = 0.90 * MIRROR ** 6 * 0.92
    eta = eta_to_floor * MIRROR
    p_floor = S * a_col * eta_to_floor
    p_sq = S * a_col * eta
    d_spine = R - SPINE_D / 2
    spot_spine = D_TUN + 2 * d_spine * math.tan(math.radians(half))        # m, beam width at the spine mirror
    a_sq = math.pi * D_SQUARE ** 2 / 4
    etendue = a_col * math.pi * math.radians(SUN_HALF) ** 2                # m2 sr
    omega_facet = math.pi * (spot_spine / 2) ** 2 / d_spine ** 2
    min_spot = etendue / omega_facet                                       # smallest spot physics allows, m2
    direct_w = S * eta_to_floor * (D_TUN / (2 * R * math.tan(math.radians(SUN_HALF)) * 2)) ** 2   # no spine mirror
    return dict(n=n, a_tun=a_tun, a_col=a_col, conc=conc, half=half, eta=eta, p_floor=p_floor, p_sq=p_sq,
                spot_spine=spot_spine, squares=n // TUN_PER_SQUARE, e_sq=p_sq / a_sq, a_sq=a_sq,
                floor_flux=p_floor / a_tun, share_in=n * a_tun / side, share_out=n * a_col / side,
                keepout_in=n * math.pi * 4.0 ** 2 / side, min_spot=min_spot, direct_w=direct_w,
                total=p_sq * (n // TUN_PER_SQUARE))


# ---------- power, heat ----------
def power(o, beta_list):
    lm, sky_peak, sky_avg = sky_light(E_PEAK)
    ppfd = E_PEAK * LUX_PPFD
    dli = ppfd * DAY_EQUIV_H * 3600 / 1e6
    crop = max(0.0, DLI_CROP - dli) * CROP_HA * 1e4 / 86400 / (PPE * 1e-6)
    reb = drag(o, RHO_HIGH)['power']
    steady = TOWN + sky_avg + crop + VFARM + MISC_EL + reb                # loads that must run through the eclipse
    ecl = 1 - sunlit(0.0, o['cosr'])
    store_loss = steady * ecl * (1 / STORE_RT - 1)
    total = steady + YARD + store_loss
    pv = {b: pv_orbit_avg(b, o['cosr'])[0] for b in beta_list}
    ecl_s = ecl * o['T']
    e_store = (TOWN + sky_peak + crop + MISC_EL + reb) * ecl_s / 3.6e9      # MWh for the longest eclipse at midday
    batt_t = e_store / 0.30 / 0.300                                         # 30% depth of discharge, 300 Wh/kg [P]
    heat = TOWN + sky_avg + crop + VFARM + MISC_EL + store_loss             # heat set free inside the drum, daily mean
    #                                                                         (the yard's 300 MW and the thrusters shed their heat at the hubs)
    return dict(lm=lm, sky_peak=sky_peak, sky_avg=sky_avg, ppfd=ppfd, dli=dli, crop=crop, reboost=reb,
                store_loss=store_loss, total=total, pv=pv, e_store=e_store, batt_t=batt_t, heat=heat,
                e_end=lm * (1 - F_LAND) / (2 * end1))


def radiator(o, heat, beta_max):
    """Two rings at the drum ends, in the plane of the orbit, so they stand edge-on to the Earth."""
    q = 2 * 0.9 * 5.67e-8 * 290 ** 4                                      # both faces at 290 K
    H = o['a'] / RE
    F = 0.5 - math.asin(math.sqrt(H * H - 1) / H) / math.pi - math.sqrt(H * H - 1) / (math.pi * H * H)
    earth_ir = 2 * 0.9 * 237.0 * F
    albedo = 2 * 0.15 * 0.30 * S * F * 0.25
    sun = 0.15 * S * math.sin(math.radians(beta_max)) * sunlit(beta_max, o['cosr'])
    net = q - earth_ir - albedo - sun
    A = 1.2 * heat / net
    return dict(q=q, F=F, net=net, A=A, width=math.sqrt(R * R + A / 2 / math.pi) - R)


# ---------- drag [F: ECSS-E-ST-10-04C Table G-4, JB-2006, 500 km] ----------
RHO_LOW, RHO_MOD, RHO_HIGH, RHO_PEAK = 5.44e-14, 8.60e-13, 3.04e-12, 4.95e-12
ISP = 5000.0


def drag(o, rho, mass=None):
    cda = 2.2 * 2 * R * L                                                 # drum flies side-on
    F = 0.5 * rho * o['v'] ** 2 * cda
    ve = ISP * 9.80665
    out = dict(F=F, prop_t_yr=F / ve * 3.156e7 / 1e3, power=F * ve / 2 / 0.7)
    if mass:
        out['decay_km_yr'] = rho * cda / mass * o['v'] * o['a'] * 3.156e7 / 1e3
    return out


# ---------- debris [F: ECSS-E-ST-10-04C Annex J, MASTER-2005; impacts per m2 per year on a random plate] ----------
FLUX_400 = {'1 mm': 2.44e-4, '1 cm': 1.42e-6, '10 cm': 1.29e-7}            # 400 km, 51.6 deg (epoch 2005)
FLUX_800 = {'1 mm': 1.51e-3, '1 cm': 3.53e-5, '10 cm': 3.19e-6}            # 800 km, 98 deg


def debris(o):
    hits = {k: (FLUX_400[k] * A_SKIN, FLUX_800[k] * A_SKIN) for k in FLUX_400}
    lane = 20e3                                                           # m, reserved lane 490-510 km
    v_rel = 10e3
    sweep = (A_SKIN / 4) * v_rel * 3.156e7 / (4 * math.pi * o['a'] ** 2 * lane)
    crater = lambda d_cm: 5.24 * d_cm ** (19 / 18) * 95 ** -0.25 * (10.0 / 5.1) ** (2 / 3)   # cm in aluminium
    return dict(hits=hits, sweep=sweep, p1=crater(1), p3=crater(3), p10=crater(10))


# ---------- six planes at 58 degrees: can two stations meet? ----------
def six_plane_min_sep(o, inc_deg=58.0, phases=(0, 140, 280, 60, 200, 340)):
    inc = math.radians(inc_deg)
    def pos(k, t):
        O = math.radians(60 * k)
        u = math.radians(phases[k]) + o['n'] * t
        x, y = math.cos(u), math.sin(u) * math.cos(inc)
        return (o['a'] * (x * math.cos(O) - y * math.sin(O)), o['a'] * (x * math.sin(O) + y * math.cos(O)),
                o['a'] * math.sin(u) * math.sin(inc))
    best = 1e12
    steps = int(o['T'] / 0.5)
    for s in range(steps):
        P = [pos(k, s * 0.5) for k in range(6)]
        for i in range(6):
            for j in range(i + 1, 6):
                d = math.dist(P[i], P[j])
                if d < best:
                    best = d
    a = o['a']
    di = -3.5 * (5e3 / a) / math.tan(inc)                                  # inclination trim per 5 km lane, rad
    return best / 1e3, math.degrees(di)


# ---------- rock from the Moon to low orbit ----------
def lunar_delivery(o, rate_t_yr=7e6, unit_t=100.0, dish_d=30.0):
    rp = RE + 67e3
    a_t = (rp + 384400e3) / 2
    v_in = math.sqrt(MU * (2 / rp - 1 / a_t))
    a_c = (rp + o['a']) / 2
    v_out = math.sqrt(MU * (2 / rp - 1 / a_c))
    v_apo = v_out * rp / o['a']
    dv_raise = o['v'] - v_apo
    e_kg = 0.5 * (v_in ** 2 - v_out ** 2)
    beta = unit_t * 1e3 / (1.5 * math.pi * dish_d ** 2 / 4)
    rho_p = math.log(v_in / v_out) * 2 * beta / math.sqrt(2 * math.pi * rp * 6500.0)
    q = 1.74e-4 * math.sqrt(rho_p / dish_d) * ((v_in + v_out) / 2) ** 3     # W/m2, Sutton-Graves, nose radius = dish
    T = (q / (0.85 * 5.67e-8)) ** 0.25
    gload = rho_p * v_in ** 2 / (2 * beta) / 9.81
    chem = 1 - math.exp(-dv_raise / (450 * 9.80665))
    ve = ISP * 9.80665
    k = math.exp(7000.0 / ve) - 1
    tug_prop = (0.1 + 1 + 0.1 * k) * k + 0.1 * k
    tug_power = rate_t_yr * 1e3 / 3.156e7 * tug_prop * ve ** 2 / 2 / 0.7
    return dict(v_in=v_in, v_out=v_out, dv_air=v_in - v_out, dv_raise=dv_raise, e_kg=e_kg, beta=beta, rho_p=rho_p,
                q=q, T=T, g=gload, units_day=rate_t_yr / unit_t / 365.25, chem=chem,
                h2_t_yr=rate_t_yr * chem / 9.0, tug_prop=tug_prop, tug_power=tug_power)


# ---------- build schedule ----------
def schedule(m_station_t, n=6, first=2046, full=7e6, ramp_years=6):
    """Lunar catapults come on line one a year from 2046 (1 Mt/yr each) to seven in 2052 [paper's timeline]."""
    lunar = m_station_t - EARTH_CARGO
    done, cum, y = [], 0.0, first
    while len(done) < n and y < 2300:
        rate = min(full, full / (ramp_years + 1) * (y - first + 1))
        cum += rate
        y += 1
        while len(done) < n and cum >= lunar * (len(done) + 1):
            done.append(y)
    return done


def eddy(b, B=3e-5):
    """Aluminium drum turning in the Earth's field: eddy-current brake, thin-shell sphere estimate."""
    sig = 3.5e7
    t = b['t_hull']
    T_low = 2 * math.pi / 3 * sig * w * B * B * R ** 4 * t
    tau = 4e-7 * math.pi * sig * R * t / 3
    T = T_low / (1 + (w * tau) ** 2)
    return T, b['Iz'] * w / T / 3.156e7


def brightness(o, albedo=0.10, phase=0.5, slant=700e3):
    """How bright a station looks from the ground at dusk: sunlight scattered by the dark solar skin [C, rough]."""
    frac = albedo * 2 * R * L * phase / (math.pi * slant ** 2)
    return -26.74 - 2.5 * math.log10(frac)


def hop_between_stations(o, laps=6):
    """Shuttle to the next station, 60 degrees ahead: a lower, faster orbit for a whole number of laps."""
    Tp = o['T'] * (1 - 60.0 / 360.0 / laps)
    ap = (MU * (Tp / (2 * math.pi)) ** 2) ** (1 / 3)
    peri_alt = (2 * ap - o['a'] - RE) / 1e3
    dv = 2 * abs(o['v'] - math.sqrt(MU * (2 / o['a'] - 1 / ap)))
    return laps * Tp / 3600, peri_alt, dv


def metal_works(b, hull_dates=(2053, 2057, 2061, 2065, 2068, 2072), first=2050, kwh_per_kg=15.0):
    """Aluminium for the hull and domes, and the power to smelt it. 15 kWh/kg is today's Earth smelting figure
    [S for lunar ore]. Also the heat that braking rock puts into the upper air."""
    al = side * b['t_hull'] * RHO_AL + 2 * b['m_dome']                    # kg of aluminium in one station
    years = (hull_dates[-1] - first)
    rate = 6 * al / years                                                 # kg a year, average
    power = rate * kwh_per_kg * 3.6e6 / 3.156e7                           # W, continuous
    ld = lunar_delivery(orbit(0.0))
    brake_heat = 7e9 * ld['e_kg'] / 3.156e7                               # W at 7 Mt a year
    return dict(al=al, rate=rate, power=power, brake_heat=brake_heat)


def hull_stress(b):
    """Where the 200 MPa goes (r7 review): air, hull's own weight under spin, rock at the waist, interior."""
    k = R / b['t_hull'] / 1e6
    interior = SOIL + PV_KG + 0.6e9 / side
    return dict(air=P_AIR * k, hull=b['t_hull'] * RHO_AL * g_land * k, rock=b['rock'] * (1 + TAPER) * 1e3 * g_land * k,
                interior=interior * g_land * k, interior_kg=interior)


def commons_budget(sats_per_year=4000, deposit=2e5, hold_years=5, forfeit=0.05, interest=0.03, active=11000, lane_fee=15000,
                   removal=6.5e6):
    """The commons core pays for itself [S]: deposits (USD 200,000, the level of a 2026 bond study [F]) are held for
    five years and earn interest, a share is forfeited, and each active satellite pays a lane fee (USD 15,000, the
    opening fee of Rao et al. 2020 [F]). Launch and satellite counts: ESA [F]."""
    pool = sats_per_year * deposit * hold_years
    income = pool * interest + sats_per_year * deposit * forfeit + active * lane_fee
    return dict(pool=pool, income=income, removals=income / removal, per_device=income / 5.8e9)


def export_ladder():
    """Lunar export from NASA's planned cargo rate to the plan's 7 Mt a year [F/S], and the doublings it takes."""
    steps = [(2032, 38.0), (2042, 3.0e4), (2047, 6.0e5), (2052, 7.0e6)]
    doublings = math.log(steps[-1][1] / steps[0][1], 2)
    return steps, doublings, (steps[-1][0] - steps[0][0]) / doublings


def ladder_cumulative(b, year):
    """Lunar material delivered by the end of `year` if the export rate grows smoothly along the ladder
    (exponential between the steps, then flat at 7 Mt a year) [C on S]. Answers the round-8 judges: is a 2053 hull
    possible? The hull shell is the aluminium only; the finished station needs all its lunar mass."""
    steps, _, _ = export_ladder()
    total = 0.0
    for (y0, r0), (y1, r1) in zip(steps[:-1], steps[1:]):
        k = math.log(r1 / r0) / (y1 - y0)
        t = max(0.0, min(year, y1) - y0)
        total += r0 * (math.exp(k * t) - 1) / k
    if year > steps[-1][0]:
        total += steps[-1][1] * (year - steps[-1][0])
    return total


def money(b, pop=10.0e9, usd_per_eur=1.1):
    """Round-8 answers on money [S]: what the commons income buys at today's contract price and at the target price;
    the cost for each person; the first phase against the US space-station budget; upkeep; cost for each kilogram."""
    cb = commons_budget()
    first = 300e9
    ring_lo, ring_hi = 1.7e12, 6.0e12
    six_mass = 6 * b['m_total']
    return dict(removals_today=cb['income'] / (86e6 * usd_per_eur), removals_target=cb['removals'],
                cents_per_person=cb['income'] / pop * 100,
                first_per_year=first / (2056.5 - 2040), first_vs_iss=first / (2056.5 - 2040) / 3e9,
                upkeep_first=0.02 * first, upkeep_lo=0.02 * ring_lo, upkeep_hi=0.02 * ring_hi,
                upkeep_pp=(0.02 * ring_lo / pop, 0.02 * ring_hi / pop),
                build_pp=(ring_lo * 0.75 / 40 / pop, ring_hi * 0.9 / 40 / pop),
                usd_per_kg=(ring_lo / six_mass, ring_hi / six_mass),
                lunar_usd_per_kg=270e9 / (six_mass * 0.93), launch_usd_per_kg=50.0)


def sidestep(b, o, shift_m=2000.0, warn_days=5.0):
    """Avoiding a tracked object: a small change of speed along the orbit moves the station 3 * dv * t along its path.
    Also the first-phase cost (speculation) used in Paper 4."""
    t = warn_days * 86400
    dv = shift_m / (3 * t)
    impulse = b['m_total'] * dv
    ve = ISP * 9.80665
    al_equiv = (b['rock'] * 1e3 + b['t_hull'] * RHO_AL) / RHO_AL          # m of aluminium-equivalent wall
    phase1 = dict(station=900 / 6, catapults=100, gate_and_planes=50)       # USD billion [S]
    return dict(dv=dv, prop_t=impulse / ve / 1e3, thrust_1day=impulse / 86400, al_equiv=al_equiv,
                phase1=sum(phase1.values()))


def report(inc_deg, rock, label, cap_rock=None):
    o = orbit(inc_deg)
    b = build(rock, cap_rock)
    return o, b, attitude(b, o, inc_deg)


def show():
    p = print
    o, b, at = report(0.0, ROCK_ARMOUR, 'ring')
    lm_sun = SUN_LUX / S
    p("=== DAEDALUS CLASS v7, equatorial ring at 500 km ===")
    p(f"Geometry: R {R:.0f} m, L {L:.0f} m, {RPM} rpm -> {g_land/9.81:.2f} g; side {side/1e6:.2f} km2; each end {end1/1e6:.2f} km2; skin {A_SKIN/1e6:.1f} km2; volume {vol/1e9:.2f} bn m3")
    p(f"Orbit: speed {o['v']/1e3:.2f} km/s; period {o['T']/60:.1f} min; {86400/o['T']:.1f} orbits a day; longest eclipse {(1-sunlit(0,o['cosr']))*o['T']/60:.1f} min ({(1-sunlit(0,o['cosr']))*100:.0f}%); shortest {(1-sunlit(OBLIQ,o['cosr']))*o['T']/60:.1f} min; Earth hides {o['sky_blocked']*100:.0f}% of the sky")
    syn = 1 / (1 / o['T'] - 1 / 86164.0)
    p(f"Ring of six: 60 deg apart = {2*o['a']*math.sin(math.radians(30))/1e3:,.0f} km between neighbours; a station passes over an equatorial Gate every {syn/6/60:.0f} min")
    p(f"Radiation [F Globus & Strout]: equatorial 500 km, no shield {EQ500_POLY[0.0]} mSv/yr; behind 1-2 t/m2 polyethylene {EQ500_POLY[1.0]}-{EQ500_POLY[1.5]} mSv/yr, {EQ500_POLY_MGY[1.0]} mGy/yr; limit {LIMIT:.0f} mSv/yr")
    p(f"Wall: aluminium hull {b['t_hull']:.2f} m ({b['t_hull']*RHO_AL/1e3:.2f} t/m2) + rock armour {b['rock']*(1-TAPER):.1f} to {b['rock']*(1+TAPER):.1f} t/m2, mean {b['rock']:.1f} ({b['rock']/2.7:.2f} m) = {b['wall']/1e3:.2f} t/m2 (was 4.5); hoop load at the waist {b['load']/1e3:.0f} kPa; end domes {b['t_dome']:.3f} m")
    p(f"Mass: side wall with soil {b['ms']/1e9:.1f} Mt; domes 2 x {b['m_dome']/1e9:.2f}; light end caps 2 x {b['m_cap']/1e9:.2f}; air {b['m_air']/1e9:.2f}; spine {b['m_spine']/1e9:.2f}; despun hubs 2 x {HUB/1e9:.1f}; TOTAL {b['m_total']/1e9:.1f} Mt (v6 at L5: 69.0), {b['m_spin']/1e9:.1f} Mt spins")
    p(f"Spin stability, axial / transverse inertia: spinning part {b['Iz']/b['Ix']:.2f}; whole station with its despun hubs {b['Iz']/b['Ix_all']:.2f} (must stay above 1)")
    fl, days = leak(b)
    p(f"A 10 cm hole leaks {fl:.1f} kg/s: {days:,.0f} days to lose 1% of the air")
    p(f"Attitude: axis on the orbit normal = parallel to the Earth's axis; lean {at['lean']:.1f} deg; gravity-gradient turning rate {math.degrees(at['k'])*86400:.1f} deg/day x cos(lean); no propellant")
    T, yrs = eddy(b)
    p(f"Eddy-current brake on the spin: {T:,.0f} N m; spin-down time {yrs:,.0f} years")

    pw = power(o, [0.0, OBLIQ])
    p("--- light ---")
    p(f"Sky light: {E_PEAK:,.0f} lux at midday needs {pw['lm']/1e9:.0f} bn lm = {pw['sky_peak']/1e6:.0f} MW at {LED_LMW:.0f} lm/W; daily mean {pw['sky_avg']/1e6:.0f} MW; end walls get {pw['e_end']:,.0f} lux")
    l59 = sky_light(5900.0)
    p(f"  (the old 5,900 lux would need {l59[1]/1e6:.0f} MW at midday, {l59[2]/1e6:.0f} MW mean)")
    p(f"Plant light from the sky light: {pw['ppfd']:.0f} micromol/m2/s, {pw['dli']:.1f} mol/m2/day; crop lamps on {CROP_HA:.0f} ha add {pw['crop']/1e6:.0f} MW")
    v6 = 0.38 * lm_sun
    v7 = ETA_PV * PV_DERATE * LED_LMW * (1 - 0.378 * (1 - STORE_RT))
    p(f"Light per watt of sunlight on the skin: v6 mirrors 38% x {lm_sun:.0f} lm/W = {v6:.0f} lm; v7 cells and LEDs = {v7:.0f} lm ({v7/v6:.1f} x); on the land {v6*0.70:.0f} against {v7*F_LAND:.0f} lm ({v7*F_LAND/(v6*0.70):.1f} x)")
    t = tunnels()
    p(f"Light tunnels: {t['n']} ({N_ROWS} rows x {N_COLS} columns), {D_TUN:.0f} m across; collectors {D_COL:.0f} m; {t['share_in']*100:.4f}% of the living wall ({t['keepout_in']*100:.3f}% with fenced mouths); collectors {t['share_out']*100:.3f}% of the outside")
    p(f"  beam half-angle {t['half']:.2f} deg; {t['spot_spine']:.0f} m wide at the spine mirror; chain {t['eta']*100:.0f}%; {t['p_sq']/1e3:.0f} kW per tunnel; mouth flux {t['floor_flux']/1e3:.1f} kW/m2 ({t['floor_flux']/S:.1f} suns)")
    p(f"  sun squares: {t['squares']} of {D_SQUARE:.0f} m, {t['e_sq']:.0f} W/m2 = {t['e_sq']*lm_sun:,.0f} lux; smallest spot physics allows {t['min_spot']:.0f} m2 against {t['a_sq']:.0f}; all sunbeams {t['total']/1e6:.1f} MW = {t['total']*lm_sun/pw['lm']*100:.1f}% of the light")
    p(f"  without the spine mirror a bare 4 m beam would give only {t['direct_w']:.0f} W/m2 on the far land")
    p("--- power ---")
    for bdeg, v in pw['pv'].items():
        p(f"Solar skin, orbit average, Sun {bdeg:.1f} deg off the drum's equator: {v/1e6:.0f} MW (in sunlight {v/sunlit(bdeg,o['cosr'])/1e6:.0f} MW)")
    p(f"Loads, mean: town {TOWN/1e6:.0f}, yard {YARD/1e6:.0f}, sky light {pw['sky_avg']/1e6:.0f}, crop lamps {pw['crop']/1e6:.0f}, vertical farms {VFARM/1e6:.0f}, pumps and drives {MISC_EL/1e6:.0f}, reboost {pw['reboost']/1e6:.0f}, storage loss {pw['store_loss']/1e6:.0f} = {pw['total']/1e6:.0f} MW; margin at equinox {(pw['pv'][0.0]-pw['total'])/1e6:.0f} MW ({(pw['pv'][0.0]/pw['total']-1)*100:.0f}%)")
    p(f"Storage for the longest eclipse at midday: {pw['e_store']:.0f} MWh; batteries {pw['batt_t']:,.0f} t at 30% depth, {86400/o['T']*365:,.0f} cycles a year")
    rd = radiator(o, pw['heat'], OBLIQ)
    p(f"Heat set free inside {pw['heat']/1e6:.0f} MW; radiator net {rd['net']:.0f} W/m2 of plate (Earth view factor {rd['F']:.2f}); plate {rd['A']/1e6:.2f} km2; two rings {rd['width']:.0f} m wide")
    p("--- low orbit ---")
    for name, rho in (('low', RHO_LOW), ('moderate', RHO_MOD), ('high', RHO_HIGH), ('peak', RHO_PEAK)):
        d = drag(o, rho, b['m_total'])
        p(f"Drag, {name} solar activity ({rho:.2e} kg/m3): {d['F']:.0f} N; sinks {d['decay_km_yr']:.2f} km a year; reboost {d['prop_t_yr']:.0f} t a year at {ISP:.0f} s, {d['power']/1e6:.1f} MW")
    db = debris(o)
    for k, (lo, hi) in db['hits'].items():
        p(f"Debris larger than {k}: {lo:,.1f} hits a year at the 400 km flux, {hi:,.0f} at the 800 km flux (2005 environment)")
    p(f"  one station sweeps {db['sweep']*100:.1f}% of a 20 km lane a year, six sweep {db['sweep']*600:.0f}%; crater in aluminium: 1 cm ball {db['p1']:.0f} cm, 3 cm {db['p3']:.0f} cm, 10 cm {db['p10']:.0f} cm; hull {b['t_hull']*100:.0f} cm")
    ld = lunar_delivery(o)
    p(f"Rock from the Moon: arrives at {ld['v_in']/1e3:.2f} km/s, leaves the air at {ld['v_out']/1e3:.2f}; the air takes {ld['dv_air']/1e3:.2f} km/s = {ld['e_kg']/1e6:.0f} MJ/kg; tug push at the top {ld['dv_raise']:.0f} m/s")
    p(f"  100 t on a 30 m dish: {ld['beta']:.0f} kg/m2; perigee air {ld['rho_p']:.2e} kg/m3 (about 67 km); heating {ld['q']/1e4:.0f} W/cm2 -> {ld['T']:.0f} K; {ld['g']:.0f} g; {ld['units_day']:.0f} dishes a day; push propellant {ld['chem']*100:.1f}% of cargo, hydrogen {ld['h2_t_yr']:,.0f} t a year")
    p(f"  electric tugs all the way instead: propellant {ld['tug_prop']*100:.0f}% of cargo and {ld['tug_power']/1e9:.0f} GW of solar-electric power -> rejected")
    p(f"Earth cargo straight to low orbit: {EARTH_CARGO/100:,.0f} heavy launches a station (v6 at L5 with tugs: 24,916); six stations {6*EARTH_CARGO/100:,.0f}; all-Earth build of one {b['m_total']/1e3/100:,.0f}")
    sc = schedule(b['m_total'] / 1e3)
    p(f"Schedule at the paper's lunar rate (1 Mt/yr more each year from 2046, 7 Mt/yr from 2052): hulls complete {sc}; launches {6*EARTH_CARGO/100/(sc[-1]-2050):,.0f} a year from 2050")

    hh, pa, dv = hop_between_stations(o)
    p(f"Station to station: {hh:.1f} h on a lower orbit (lowest point {pa:.0f} km), {dv:.0f} m/s in all; brightness from the ground at dusk about magnitude {brightness(o):.1f} (Venus -4.6, half Moon about -10)")
    mw = metal_works(b)
    p(f"Metal: {mw['al']/1e9:.1f} Mt of aluminium in one station; six in 22 years = {mw['rate']/1e9:.1f} Mt a year; smelting at 15 kWh/kg needs {mw['power']/1e9:.1f} GW; braking 7 Mt of rock a year puts {mw['brake_heat']/1e9:.1f} GW of heat into the upper air")
    ss = sidestep(b, o)
    p(f"Sidestep: {ss['dv']*1000:.1f} mm/s five days ahead moves the station 2 km along its path; {ss['prop_t']:.1f} t of propellant; {ss['thrust_1day']:.0f} N if spread over a day. Wall = {ss['al_equiv']*100:.0f} cm of aluminium-equivalent against a {debris(o)['p10']:.0f} cm crater from a 10 cm ball (no hole if the wall is about twice the crater). First phase (one station, first catapults, one Gate): about USD {ss['phase1']:.0f} billion [S]")
    hs = hull_stress(b)
    p(f"Hull stress at the waist: air {hs['air']:.0f} + hull's own weight {hs['hull']:.0f} + rock {hs['rock']:.0f} + interior {hs['interior']:.0f} = {hs['air']+hs['hull']+hs['rock']+hs['interior']:.0f} MPa; interior load {hs['interior_kg']/1e3:.2f} t/m2")
    cb = commons_budget()
    p(f"Commons core: deposits held USD {cb['pool']/1e9:.0f} bn; income USD {cb['income']/1e9:.2f} bn a year = {cb['removals']:.0f} removals at USD 6.5 m each (the Aerospace Corporation estimate at 100 a year, in NASA 2023); USD {cb['per_device']:.2f} a year for each of 5.8 bn navigation devices")
    st, dbl, per = export_ladder()
    p(f"Lunar export ladder: {st}; {dbl:.1f} doublings, one every {per:.2f} years; lunar launch 2.83 MJ/kg against about 33 MJ/kg from Earth = {33/2.83:.0f} times less")
    lc52, lc53, lc56, lc72 = (ladder_cumulative(b, y) for y in (2052, 2053, 2056, 2072.9))
    p(f"Ladder, delivered in total: {lc52/1e6:.1f} Mt by the end of 2052, {lc53/1e6:.1f} by 2053, {lc56/1e6:.1f} by 2056, {lc72/1e6:.0f} by 2073; "
      f"one hull shell needs 11.0 Mt of aluminium, one finished station {b['m_total']*0.93/1e9:.1f} Mt of lunar material, six need {6*b['m_total']*0.93/1e9:.0f} Mt")
    y52 = ladder_cumulative(b, 2052) - ladder_cumulative(b, 2051)      # t delivered in 2052
    peak_gw = y52 * 1e3 * 15.0 / 8766 / 1e6                             # 15 kWh/kg, all of it smelted aluminium
    p(f"First-hull smelting peak: {y52/1e6:.1f} Mt delivered in 2052; if all of it is aluminium smelted at 15 kWh/kg that is {peak_gw:.1f} GW "
      f"(the 5.1 GW above is the 22-year average for six hulls); Kisumu trip by the game's rule: 20 min to the airport + 45 + {11/8700*60:.1f} cruise + 90 + 30 = {20+45+11/8700*60+90+30:.0f} min")
    mo = money(b)
    p(f"Money: income buys {mo['removals_today']:.1f} removals a year at EUR 86 m each, {mo["removals_target"]:.0f} at USD 6.5 m; "
      f"{mo['cents_per_person']:.1f} US cents a person a year; first phase USD {mo['first_per_year']/1e9:.0f} bn a year over 2040-2056 = "
      f"{mo['first_vs_iss']:.1f} times the US space-station budget; upkeep at 2%: USD {mo['upkeep_first']/1e9:.0f} bn a year for the first phase, "
      f"{mo['upkeep_lo']/1e9:.0f} to {mo['upkeep_hi']/1e9:.0f} bn for the ring = USD {mo['upkeep_pp'][0]:.1f} to {mo['upkeep_pp'][1]:.1f} a person; "
      f"build USD {mo['build_pp'][0]:.1f} to {mo['build_pp'][1]:.1f} a person a year; ring cost USD {mo['usd_per_kg'][0]:.0f} to {mo['usd_per_kg'][1]:.0f} a kg of station; "
      f"low case assumes launch at USD {mo['launch_usd_per_kg']:.0f} a kg and lunar material at USD {mo['lunar_usd_per_kg']:.1f} a kg")
    p(f"Launch footprint: {6*EARTH_CARGO/100/22:,.0f} heavy launches a year = {6*EARTH_CARGO/100/22/365:.0f} a day; at about 3,500 t of propellant each [S] {6*EARTH_CARGO/100/22*3500/1e6:.0f} Mt of propellant a year")
    p("=== ORBIT COMPARISON ===")
    rock58 = solve_thickness(W600_60, LIMIT) * ROCK_PER_WATER
    p(f"Lunar rock against water for the same dose (free space, 20 mSv/yr): {solve_thickness(FREE_ROCK, LIMIT):.1f} against {solve_thickness(FREE_WATER, LIMIT):.1f} t/m2 = {ROCK_PER_WATER:.2f} x")
    p(f"Old claim check: 4.5 t/m2 of lunar rock in free space gives {loglin(FREE_ROCK, 4.5):.0f} mSv/yr [F], not 5")
    for lab, inc, rk in (('A equatorial ring, armour only', 0.0, ROCK_ARMOUR), ('B 58 deg, old 4.5 t/m2 wall', 58.0, None),
                         ('C 58 deg, shield for 20 mSv/yr', 58.0, None)):
        if lab.startswith('B'):
            bb0 = build(3.4, 3.4)
            rk = 4.5 - bb0['t_hull'] * RHO_AL / 1e3
            oo, bb, aa = report(inc, rk, lab, rk)
            dose = loglin(W600_60, (rk + bb['t_hull'] * RHO_AL / 1e3) / ROCK_PER_WATER)
        elif lab.startswith('C'):
            rk = rock58
            for _ in range(5):
                bb = build(rk, rk)
                rk = rock58 - bb['t_hull'] * RHO_AL / 1e3
            oo, bb, aa = report(inc, rk, lab, rk)
            dose = LIMIT
        else:
            oo, bb, aa = report(inc, rk, lab)
            dose = EQ500_POLY[1.5]
        sc = schedule(bb['m_total'] / 1e3)
        p(f"{lab}: wall {bb['wall']/1e3:.1f} t/m2, hull {bb['t_hull']:.2f} m; mass {bb['m_total']/1e9:.0f} Mt; dose about {dose:.0f} mSv/yr; hulls complete {sc[:3]}...{sc[-1]}; axis lean {aa['lean']:.0f} deg; forcing the axis by thrusters would take {aa['thrust_forced']/1e3:,.0f} kN")
    o58 = orbit(58.0)
    sep, di = six_plane_min_sep(o58)
    p(f"58 deg: orbit plane turns {math.degrees(o58['node'])*86400:.2f} deg/day; Sun up to {o58['beta_max']:.0f} deg off the plane; six planes at one height with the game's phases come within {sep:,.0f} km; lanes 5 km apart need {di:+.3f} deg of inclination each")


if __name__ == "__main__":
    show()
