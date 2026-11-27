import DATA from '../data/journeys.json';
const SP = DATA.speeds || {};
// Leg modes from the timing model (and the game's orbital legs): label, colour, scene and playback length.
export const MODE = {
  DOOR:    { name: 'At the door',            short: 'Door',     color: '#FFB347', scene: 'street', secs: 9,  family: 'road' },
  STREETS: { name: 'Road mode · city streets', short: 'Road',   color: '#FFB347', scene: 'street', secs: 13, family: 'road' },
  R:       { name: 'Road mode · streets',    short: 'Road',     color: '#FFB347', scene: 'street', secs: 13, family: 'road' },
  T:       { name: `Road mode · grid trunk ${SP.trunk_kmh || 250} km/h`, short: 'Trunk', color: '#FFD166', scene: 'trunk', secs: 10, family: 'road' },
  A:       { name: 'Air mode · pod air hop', short: 'Air',      color: '#38D6FF', scene: 'air',    secs: 26, family: 'air' },
  H:       { name: `High-speed mode · built-in maglev ${SP.hs_kmh || 550} km/h`, short: 'Highway', color: '#9B8CFF', scene: 'maglev', secs: 32, family: 'hs' },
  DEP:     { name: 'Departure',              short: 'Dep',      color: '#8AA0B6', scene: 'hub',    secs: 21,  family: 'hub' },
  ARR:     { name: 'Arrival',                short: 'Arr',      color: '#8AA0B6', scene: 'hub',    secs: 19,  family: 'hub' },
  QSA:     { name: 'QSA-2075 supersonic airliner', short: 'QSA', color: '#5BE3B0', scene: 'globe',  secs: 16, family: 'flight' },
  HX5:     { name: 'HX-5 hypersonic airliner · Mach 5', short: 'HX-5', color: '#FF6B5B', scene: 'globe', secs: 18, family: 'flight' },
  SP1:     { name: 'SP-1 spaceplane · suborbital', short: 'SP-1', color: '#FFC93C', scene: 'globe', secs: 18, family: 'flight' },
  SP1O:    { name: 'SP-1/O spaceplane · one flight to the station', short: 'SP-1/O', color: '#FFC93C', scene: 'globe', secs: 16, family: 'space' },
  INSIDE:  { name: 'Arrival · inside the station', short: 'Town', color: '#9FE870', scene: 'inside', secs: 20, family: 'space' },
  DOCK:    { name: 'Docking at the station',                short: 'Dock',     color: '#E8EEF5', scene: 'dock',   secs: 14, family: 'space' },
  // emergencies (concept 2075, simulated)
  SOS:     { name: 'Emergency · the implant raises the alarm', short: 'Alarm', color: '#FF5B5B', scene: 'air', secs: 11, family: 'med' },
  CARE:    { name: 'On scene · care and pick-up',  short: 'Pick-up',  color: '#FF8A6B', scene: 'air',    secs: 17, family: 'med' },
  HAND:    { name: 'Hospital · handover to treatment', short: 'Hospital', color: '#FFB3A8', scene: 'air', secs: 11, family: 'med' },
};
export const SCENE_TITLES = {
  street: 'Road mode', trunk: 'Grid trunk', air: 'Air mode', sled: 'High-speed mode', hub: 'Gate / airport',
  globe: 'Long-haul flight', wheel: 'Transfer Wheel', orchard: 'Orchard Ring', cislunar: 'Earth–Moon space', dock: 'Docking',
};
