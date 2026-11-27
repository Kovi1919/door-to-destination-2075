"""Emergencies for the Globe Journey game (concept 2075, simulated).

Writes game/data/emergency.json: a few emergency situations, each a chain of steps from the moment the person
falls ill to the start of treatment at the hospital. The pod's air hops are timed with the timing model's own
air-hop rule (timing_model.leg_air: the fixed steps of the roof-rotor sequence plus the cruise at 250 km/h), and
their energy is the model's. The other steps are this game's proposals, each tagged:
  [F] fact with a source   [P] proposal   [S] speculative assumption   [C] calculated
The 2026 comparison uses published figures where they exist (NHS England ambulance statistics) and is marked
"estimate" where it does not.

Run from the repository root or anywhere:  python game/tools/export_emergency.py
"""
import json
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)
REPO = os.path.dirname(GAME)
sys.path.insert(0, os.path.join(REPO, "timing-model"))
import timing_model as tm  # noqa: E402

P = tm.load_params()
# Emergency sprint (user, 27 Nov 2026: "we can go max speed in emergency situation ... 2075, better batteries and better
# technology"). A medical pod in its cleared priority corridor flies at 450 km/h [P], about what today's fastest compound
# rotorcraft have flown (Eurocopter X3 472 km/h in 2013; Sikorsky X2 463 km/h in 2010). It waits on hot standby with its
# rotors out, and the Hive clears the corridor before it lifts. Energy per km scales with the square of the speed [C].
SPRINT_KMH = 450
EP = dict(P, air_cruise_kmh=SPRINT_KMH, air_clearance_s=2, air_deploy_s=0,
          air_fast_min_km=None, air_fast_max_km=None,           # one speed for the sprint: the model's two-speed bands (J105) do not apply
          air_cruise_kwh_per_km=P["air_cruise_kwh_per_km"] * (SPRINT_KMH / P["air_cruise_kmh"]) ** 2)

# ---- fixed steps, minutes (proposals and assumptions; sources where they exist)
STEP = {
    "detect_rhythm": (10 / 60, "[F/P]", "Implanted defibrillators detect ventricular fibrillation in about 9-12 s as programmed today "
                      "(review of ICD programming, PMC4237300); the UII uses the same rule"),
    "detect_ischaemia": (15 / 60, "[P]", "The 2075 implant reads a continuous ECG together with blood markers (troponin, potassium): "
                         "ST elevation with the chest-pain pattern of heart rate and blood pressure is confirmed in about 15 s, "
                         "and the alarm goes out at once"),
    "detect_shock": (15 / 60, "[P]", "Heart rate rising and blood pressure falling together, with blood lactate: the implant flags shock in about 15 s"),
    "detect_sepsis": (0.5, "[P]", "Fever, a fast heart rate, falling blood pressure and rising lactate: the implant flags sepsis in about 30 s"),
    "dispatch": (2 / 60, "[P]", "The Hive picks the nearest suitable pod and clears its corridor in about 2 s: other pods hold or step aside"),
    "crew_ready": (5 / 60, "[P]", "Medical pods wait on hot standby: paramedic aboard, doors shut, rotors out and turning; it lifts in about 5 s"),
    "pod_divert": (0.1, "[P]", "The nearest empty passenger pod is taken off its job; it is already in the air"),
}

def air(km, label):
    leg = tm.leg_air(km, EP, label)
    return {"mode": "A", "label": label, "min": round(leg.minutes, 3), "km": round(km, 1), "pod_kwh": round(leg.pod_kwh, 2)}

def fixed(mode, key, label, minutes=None, tag=None, source=None):
    m, t, s = STEP[key] if key else (minutes, tag, source)
    return {"mode": mode, "label": label, "min": round(m, 3), "km": 0, "pod_kwh": 0, "tag": t, "source": s}

def gc(a, b):
    return tm.gc_km(a[0], a[1], b[0], b[1])

# ---- the pick-up at the house, built from today's measured on-scene parts (user, 26 Nov 2026: "7 min for pick up could
# be much quicker, re-calculate based on real data"). Today a crew spends a median 14-16 min on scene with a heart attack:
# reaching the patient (median 1.25 min at ground level), the first 12-lead ECG (median 4-6 min after arrival), treatment,
# then the stretcher and loading. In 2075 the implant has already taken the ECG and made the diagnosis before the pod
# lands, the pod stops a few metres from the patient, and drugs and drips are given on the way.
DRIVE_M = 37.7                                    # the game's drive from the garden pad to the door, metres
PART = {
    "drive_up": (DRIVE_M / (9 / 3.6) / 60, "[C]", f"{DRIVE_M:.0f} m up the drive from the garden pad at 9 km/h"),
    "drive_back": (DRIVE_M / (9 / 3.6) / 60, "[C]", f"{DRIVE_M:.0f} m back to the pad at 9 km/h"),
    "reach": (0.3, "[C/F]", "Out of the pod and about 10 m to the patient. Today: median 1.25 min from the ambulance stopping to the crew "
              "reaching a patient below the third floor (patient access interval, PubMed 16036822)"),
    "no_ecg": (0.0, "[P]", "No ECG on scene: the implant sent it 3 min ago. Today the first 12-lead ECG takes a median 4-6 min after arrival "
               "(rural US, PMC10830062; Queensland Ambulance STEMI report 2019-20)"),
    "aspirin": (1.0, "[S]", "Check, aspirin, oxygen; the drip and the other drugs are given in the pod on the way"),
    "shock_cpr": (2.0, "[S]", "The rhythm is still fibrillation after the drone's shock: a second shock and adrenaline, the airway, then the "
                  "chest-compression machine goes on and the crew loads and goes with CPR running, as programmes that take shock-resistant "
                  "cardiac arrest to the cath lab under machine CPR do today. The usual alternative is to stay and resuscitate: median 13-15 "
                  "min on scene (Korea nationwide, PMC11464506; Miami, PMC6289556)"),
    "tourniquet": (1.0, "[S]", "Tourniquet and a haemostatic dressing; the transfusion starts in the pod. Today's trauma target is 5 min on scene "
                   "(STAB-5) or 10 min ('platinum ten minutes')"),
    "stretcher": (1.5, "[S]", "On to the stretcher, about 10 m to the pod, locked into the ambulance module. For scale: taking a patient out of an "
                  "ambulance at hospital averages 59 s (time-motion study, Prehospital and Disaster Medicine)"),
    "carry_in": (0.5, "[S]", "Her mother carries Sofía in and straps in beside her; no stretcher"),
}
def care(label, keys, today, today_short):
    parts = [{"step": k, "min": round(PART[k][0], 3), "tag": PART[k][1], "source": PART[k][2]} for k in keys]
    return {"mode": "CARE", "label": label, "min": round(sum(x["min"] for x in parts), 3), "km": 0, "pod_kwh": 0, "tag": "[C]",
            "source": "the sum of the parts below, from today's measured on-scene times", "parts": parts, "today": today, "today_short": today_short}
TODAY_STEMI = "median 14-16 min on scene for a suspected heart attack today (US statewide, PMC8475668; rural US, PMC10830062); goal 15 min"
TODAY_OHCA = "median 13-15 min on scene for a cardiac arrest today (Korea nationwide, PMC11464506; Miami, PMC6289556)"
TODAY_TRAUMA = "target 5-10 min on scene for bleeding trauma today (STAB-5; 'platinum ten minutes')"

SCEN = []

# 1. Heart attack in Csorvás (a small town of about 4,900 in Békés County, Hungary) -----------------------
# Nearest cath lab: the invasive cardiology unit of the Békés County Central Hospital, Pándy Kálmán site, Gyula
# (Semmelweis utca 1), which takes heart attacks for stenting around the clock (the hospital's own cardiology paper,
# core.ac.uk/download/154885554.pdf; a second cath lab opened there in April 2025, infostart.hu). 33.5 km in a
# straight line (the pod's air hop), 36 km by road via Békéscsaba (Natural Earth roads, tools/road_network.py).
home, hosp = (46.6348, 20.8336), (46.6432, 21.2717)
d_out = gc(home, hosp)
SCEN.append({
    "id": "heart_csorvas", "title": "Heart attack in Csorvás", "person": "Ilona, 74", "condition": "heart attack (STEMI)",
    "place": {"name": "Csorvás, Hungary", "lat": home[0], "lon": home[1], "where": "in her garden"},
    "hospital": {"name": "Gyula heart centre", "lat": hosp[0], "lon": hosp[1], "what": "Békés County Central Hospital · the cath lab team is waiting",
                 "source": "Invasive cardiology unit, Pándy Kálmán site, Gyula: round-the-clock stenting for heart attacks (core.ac.uk/download/154885554.pdf); second cath lab April 2025 (infostart.hu)",
                 "road_km": 36},
    "vitals": {"hr": 112, "bp": "92/60", "spo2": 93, "temp": 36.6, "flag": "ST elevation · heart attack"},
    "responder": "medical pod", "standby": "district medical pad", "drone": False,
    "steps": [
        fixed("SOS", "detect_ischaemia", "Ilona feels a crushing chest pain in the garden. Her implant reads the heart attack and calls for help"),
        fixed("SOS", "dispatch", "The Hive sends the nearest medical pod and clears its way"),
        fixed("SOS", "crew_ready", "The medical pod at the district pad lifts with its paramedic aboard"),
        air(6.0, "Medical pod air hop, 6 km from the district medical pad to the garden pad, in a cleared priority corridor"),
        care("Garden pad to the door; the paramedic gives aspirin, the implant's ECG is already at the hospital; stretcher into the ambulance module",
             ["drive_up", "reach", "no_ecg", "aspirin", "stretcher", "drive_back"], TODAY_STEMI, "14-16 min (median)"),
        air(d_out, f"Air hop to the Gyula heart centre, {d_out:.0f} km (36 km by road), straight on to the hospital pad"),
        fixed("HAND", None, "Hospital pad to the cath lab: the team has her ECG and records from the implant and is ready",
              10.0, "[S]", "Pad to catheter with the team pre-alerted by the implant 30 minutes earlier"),
    ],
    "end": "catheter in the artery",
    "y2026": {
        "min": 143, "estimate": False, "who": "patient",
        "route": "999 call to catheter insertion for a heart attack, England mean, July 2025 (NHS England Ambulance Quality Indicators)",
        "parts": [["waiting for the ambulance", 35.2], ["on scene, the drive to hospital, into the cath lab", 107.8]],
        "note": "Category 2 mean response 35 min 11 s (England, April 2024-March 2025); the clock starts at the 999 call, not at the first symptom",
    },
})

# 2. Cardiac arrest in a city garden ----------------------------------------------------------------
home, hosp = (51.585, -0.019), (51.556, -0.035)
d_out = gc(home, hosp)
SCEN.append({
    "id": "arrest_london", "title": "Cardiac arrest in a London garden", "person": "David, 52", "condition": "cardiac arrest (ventricular fibrillation)",
    "place": {"name": "London, back garden", "lat": home[0], "lon": home[1], "where": "gardening behind his house"},
    "hospital": {"name": "London heart attack centre", "lat": hosp[0], "lon": hosp[1], "what": "the cardiac arrest team is waiting"},
    "vitals": {"hr": 0, "bp": "—", "spo2": 0, "temp": 36.8, "flag": "ventricular fibrillation · no pulse"},
    "responder": "medical pod", "standby": "district medical pad", "drone": True,
    "drone_note": "An AED drone lands beside him about 2 min after the collapse and a first-aider nearby, called by her implant, gives the first shock; his heart restarts in the pod after the third. "
                  "In western Sweden today, AED drones beat the ambulance in 67% of cases, by a median 3 min 14 s (Schierbeck et al., Lancet Digital Health 2023)",
    "steps": [
        fixed("SOS", "detect_rhythm", "David collapses. His implant sees ventricular fibrillation and no pulse"),
        fixed("SOS", "dispatch", "The Hive sends an AED drone, the nearest medical pod and the two first-aiders closest to him"),
        fixed("SOS", "crew_ready", "The medical pod lifts from the district pad with its paramedic aboard"),
        air(3.0, "Medical pod air hop, 3 km, in a cleared priority corridor; the AED drone is already there"),
        care("Garden pad to the door; a second shock and adrenaline, the chest-compression machine goes on; stretcher into the ambulance module, CPR still running",
             ["drive_up", "reach", "shock_cpr", "stretcher", "drive_back"], TODAY_OHCA, "13-15 min (median)"),
        air(d_out, f"Air hop to the heart attack centre, {d_out:.1f} km; the machine keeps up CPR and a third shock in the pod restarts his heart"),
        fixed("HAND", None, "Hospital pad to the cath lab with the arrest team", 5.0, "[S]", "Team waiting at the pad"),
    ],
    "end": "in the cath lab",
    "first_shock_min": round(STEP["detect_rhythm"][0] + STEP["dispatch"][0] + 2.0, 1),
    "y2026": {
        "min": 36, "estimate": True, "who": "patient",
        "route": "estimate: first ambulance 6 min 57 s after the 999 call (London mean, 2025/26), 14 min on scene (the measured median for cardiac arrests) and about 15 min to hospital",
        "parts": [["waiting for the ambulance", 6.95], ["resuscitation on scene", 14], ["the drive to hospital", 15.05]],
        "note": "The response time and the scene time are measured figures; the drive is this game's estimate",
    },
})

# 3. Heavy bleeding after a farm accident, outback -------------------------------------------------
home, hosp = (-31.8847, 141.2234), (-31.9539, 141.4539)
d = gc(home, hosp)
SCEN.append({
    "id": "bleed_silverton", "title": "Farm accident in the outback", "person": "Jack, 41", "condition": "heavy bleeding (haemorrhagic shock)",
    "place": {"name": "Silverton, outback New South Wales", "lat": home[0], "lon": home[1], "where": "in the machine shed"},
    "hospital": {"name": "Broken Hill hospital", "lat": hosp[0], "lon": hosp[1], "what": "the trauma team and blood are ready"},
    "vitals": {"hr": 128, "bp": "84/52", "spo2": 95, "temp": 36.1, "flag": "heart rate up, pressure falling · shock"},
    "responder": "medical pod", "standby": "hospital pad, Broken Hill", "drone": False,
    "steps": [
        fixed("SOS", "detect_shock", "A cutting blade slips. Jack's implant sees his pressure fall and his pulse race"),
        fixed("SOS", "dispatch", "The Hive sends the medical pod from the hospital pad at Broken Hill"),
        fixed("SOS", "crew_ready", "Paramedic aboard, blood from the hospital's fridge in the module"),
        air(d, f"Medical pod air hop, {d:.0f} km over the outback"),
        care("Pad to the shed door; tourniquet and a dressing stop the bleeding; stretcher into the ambulance module, blood runs in on the way",
             ["drive_up", "reach", "tourniquet", "stretcher", "drive_back"], TODAY_TRAUMA, "5-10 min (target)"),
        air(d, f"Air hop back to Broken Hill hospital, {d:.0f} km"),
        fixed("HAND", None, "Hospital pad to the trauma bay", 3.0, "[S]", "Team at the pad"),
    ],
    "end": "in the trauma bay",
    "y2026": {
        "min": 62, "estimate": True, "who": "patient",
        "route": "estimate: a road ambulance from Broken Hill, 25 km each way, and 20 min on scene (London stabbings today: median 19 min on scene with an enhanced care team, 30 min without; Cowley et al. 2019)",
        "parts": [["waiting for the ambulance", 22], ["on scene", 20], ["the drive to hospital", 20]],
        "note": "For remote places far from any town, retrieval today can take many hours (Western Australia audit, rrh.org.au 5979)",
    },
})

# 4. A child with sepsis; the nearest free pod is diverted -----------------------------------------
home, hosp = (-13.2588, -72.2633), (-13.532, -71.9675)
d_out = gc(home, hosp)
SCEN.append({
    "id": "sepsis_ollantaytambo", "title": "A child with sepsis", "person": "Sofía, 6, with her mother", "condition": "sepsis (septic shock)",
    "place": {"name": "Ollantaytambo, Sacred Valley, Peru", "lat": home[0], "lon": home[1], "where": "in the family's house"},
    "hospital": {"name": "Cusco children's hospital", "lat": hosp[0], "lon": hosp[1], "what": "the children's intensive care team is waiting"},
    "vitals": {"hr": 152, "bp": "78/44", "spo2": 94, "temp": 40.1, "flag": "fever, fast pulse, falling pressure · sepsis"},
    "responder": "nearest free pod", "standby": "in the air, 2 km away", "drone": False,
    "steps": [
        fixed("SOS", "detect_sepsis", "Sofía's fever climbs and her pressure falls. Her implant raises the sepsis alarm"),
        fixed("SOS", "dispatch", "The nearest pod is an empty passenger pod 2 km away; the Hive diverts it, a children's doctor joins by video"),
        fixed("SOS", "pod_divert", "The pod leaves its job and turns towards the village"),
        air(2.0, "Diverted pod air hop, 2 km, to the family's garden pad"),
        care("Garden pad to the door; her mother carries Sofía in; the doctor watches her implant readings on the way",
             ["drive_up", "carry_in", "drive_back"], "no ambulance comes today: the family finds transport", "no ambulance"),
        air(d_out, f"Air hop to Cusco children's hospital, {d_out:.0f} km"),
        fixed("HAND", None, "Hospital pad to the children's intensive care unit: antibiotics and fluids", 3.0, "[S]", "Team at the pad"),
    ],
    "end": "antibiotics started",
    "y2026": {
        "min": 135, "estimate": True, "who": "patient",
        "route": "estimate: about 30 min for an ambulance, then about 1 h 45 by road to Cusco",
        "parts": [["waiting for transport", 30], ["the road to Cusco", 105]],
        "note": "The road time is from a map; there is no published response figure for the valley",
    },
})

for s in SCEN:
    s["total_min"] = round(sum(x["min"] for x in s["steps"]), 2)
    s["pod_kwh"] = round(sum(x["pod_kwh"] for x in s["steps"]), 1)

out = {
    "_about": "Emergencies (concept 2075, simulated). Air hops timed by timing_model.leg_air with the emergency sprint (450 km/h in a cleared corridor, hot standby) [P]; other steps tagged [F]/[P]/[S]. 2026 figures sourced where marked, else estimates.",
    "air_overhead_min": round(tm.air_overhead_min(EP, SPRINT_KMH), 3), "sprint_kmh": SPRINT_KMH, "normal_kmh": P["air_cruise_kmh"],
    "sprint_source": "Assumption [P]: a medical pod in its cleared priority corridor flies at 450 km/h, about what today's fastest compound rotorcraft have flown (Eurocopter X3 472 km/h, 2013; Sikorsky X2 463 km/h, 2010). Ordinary pod hops stay at 250 km/h (timing model).",
    "pickup_note": "Pick-up times are built from today's measured on-scene parts; see each CARE step's parts and today's figure",
    "sources": {
        "nhs_aqi": "NHS England, Ambulance Quality Indicators statistical notes 2025 (england.nhs.uk/statistics)",
        "las": "London Ambulance Service, response times 1 April 2025 - 31 March 2026",
        "aed_drones": "Schierbeck S. et al., Lancet Digital Health 2023: AED drones in western Sweden (Karolinska Institutet press release, 23 Nov 2023)",
        "icd": "ICD programming review, PMC4237300: VF detection usually set at 9-12 s",
        "esc_stemi": "ESC 2017 STEMI guideline: open the artery within 90 min of first medical contact (120 min at most)",
    },
    "scenarios": SCEN,
}
with open(os.path.join(GAME, "data", "emergency.json"), "w", encoding="utf-8") as f:
    json.dump(out, f, ensure_ascii=False, indent=1)
for s in SCEN:
    c = next(x for x in s["steps"] if x["mode"] == "CARE")
    print(f"  pick-up {s['id']}: {c['min']:.2f} min = " + " + ".join(f"{x['step']} {x['min']:.2f}" for x in c["parts"]) + f"   (today: {c['today']})")
    print(f"{s['id']:22s} {s['total_min']:6.1f} min  (2026 {s['y2026']['min']} min{' est.' if s['y2026']['estimate'] else ''})  pod {s['pod_kwh']} kWh")
