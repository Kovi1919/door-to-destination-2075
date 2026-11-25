import type { SimResult, TelemetryRecord, Params } from '../types';

const CSV_COLUMNS: (keyof TelemetryRecord)[] = [
  'timeS',
  'mode',
  'legIndex',
  'surface',
  'positionM',
  'speedMps',
  'accelMps2',
  'dragN',
  'tractionPowerKW',
  'onboardPowerKW',
  'waysidePowerKW',
  'batterySOC',
  'batteryNetKWh',
  'waysideGridKWh',
  'recoveredKWh',
  'dissipatedKWh',
  'altitudeM',
  'verticalSpeedMps',
  'liftFraction',
  'gapMm',
  'wheelLoad',
  'wheelRetract',
  'onGuideway',
  'platoonSize',
  'laneOffset',
  'platoonGapM',
  'skidPadContact',
  'trackChargeKWh',
  'rotorDeploy',
  'rotorTilt',
  'rotorsOnline',
  'armsOnline',
  'parachute',
];

const HEADER_NOTE = 'SIMULATED, assumption-dependent, NOT certified. Door to Destination 2075: AERO X-75 three-mode digital twin, a concept demonstrator.';

export function toCSV(r: SimResult): string {
  const lines: string[] = [];
  lines.push(`# ${HEADER_NOTE}`);
  lines.push(`# scenarioId=${r.scenarioId}; paramSetVersion=${r.paramSetVersion}; stepSeconds=${r.stepSeconds}; seed=${r.seed}; valid=${r.valid}; outcome=${r.outcome}`);
  lines.push(CSV_COLUMNS.join(',') + ',kmh');
  for (const rec of r.records) {
    lines.push(CSV_COLUMNS.map((c) => String(rec[c])).join(',') + ',' + (rec.speedMps * 3.6).toFixed(2));
  }
  return lines.join('\n');
}

export function eventsToCSV(r: SimResult): string {
  const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const lines = ['timeS,positionM,type,from,to,mode,message'];
  for (const e of r.events) lines.push([e.timeS, e.positionM, e.type, e.from ?? '', e.to ?? '', e.mode, esc(e.message)].join(','));
  return lines.join('\n');
}

export function toJSON(r: SimResult, params: Params): string {
  return JSON.stringify(
    {
      caveat: HEADER_NOTE,
      scenarioId: r.scenarioId,
      paramSetVersion: r.paramSetVersion,
      params,
      summary: {
        outcome: r.outcome,
        finalMode: r.finalMode,
        valid: r.valid,
        warnings: r.warnings,
        totalTimeS: r.totalTimeS,
        totalDistanceM: r.totalDistanceM,
        energy: r.energy,
        legs: r.legs,
        invariantViolations: r.invariantViolations,
      },
      events: r.events,
      telemetry: r.records,
    },
    null,
    1,
  );
}

export function download(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
