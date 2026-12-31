// Turns whatever Home Assistant knows about a home into rooms, lights, doors and so on.
export const dom = (id) => id.slice(0, id.indexOf('.'));
const SHOWN = new Set('light switch fan cover lock climate media_player camera alarm_control_panel vacuum valve humidifier water_heater scene script button input_button input_boolean binary_sensor sensor weather automation siren lawn_mower select input_select number input_number person'.split(' '));
export const OPENINGS = ['door', 'window', 'garage_door', 'opening'];
// These keep seeing a person who sits still. Plain motion sensors don't.
const HEADS = /\b(people|persons?|occupants?|presence target|target) (count|counter|number)\b|\bnumber of (people|persons|occupants)\b|\b(people|occupants) (in|detected)\b/i, NOT_HEADS = /\b(still|static|moving|active|zone|mm ?wave|today|daily|total|max|entered|exited|in out)\b/i;
export const PRESENCE = ['occupancy', 'presence'];
export const MOTION = ['motion', 'occupancy', 'presence', 'moving'];
export const DANGER = { moisture: 'Water leak', smoke: 'Smoke', gas: 'Gas', carbon_monoxide: 'Carbon monoxide' };
const ROOF = /roof ?line|\beaves?\b|permanent|jellyfish|trimlight|everlights|gemstone|\boelo\b|holiday lights|soffit track/i;
const OUT = /outdoor|outside|exterior|porch|patio|deck|yard|garden|landscape|path(way)?\b|driveway|walkway|soffit|front ?door light|garage ?(sconce|exterior)|tree|pool|balcony|terrace/i;
const LIGHTISH = /light|lamp|sconce|chandelier|pendant|\bled\b|lantern/i;

export const nameOf = (hass, st) => st?.attributes?.friendly_name || hass.entities?.[st?.entity_id]?.name || (st ? st.entity_id.split('.')[1].replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()) : '');
export const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

export function build(hass, cfg) {
  const hide = new Set(cfg.hidden || []), H = { ents: [], areas: [], by: {}, area: {} };
  const areaOf = (id) => { const e = hass.entities?.[id]; return e?.area_id || (e?.device_id && hass.devices?.[e.device_id]?.area_id) || null; };
  for (const id in hass.states) {
    const d = dom(id); if (!SHOWN.has(d)) continue;
    const r = hass.entities?.[id]; if (r?.hidden || r?.entity_category || hide.has(id)) continue;
    const a = areaOf(id); H.ents.push(id); H.area[id] = a; (H.by[d] ??= []).push(id);
  }
  const nm = (id) => nameOf(hass, hass.states[id]);
  for (const d in H.by) H.by[d].sort((a, b) => nm(a).localeCompare(nm(b), undefined, { numeric: true }));
  const dc = (id) => hass.states[id].attributes.device_class, L = (d) => H.by[d] || [];
  const areaName = (id) => hass.areas?.[H.area[id]]?.name || '';
  H.isGroup = (id) => Array.isArray(hass.states[id]?.attributes.entity_id);
  const labels = (id) => (hass.entities?.[id]?.labels || []).join(' ');
  const lightSwitches = L('switch').filter((id) => dc(id) !== 'outlet' && LIGHTISH.test(nm(id)));
  H.lights = [...L('light'), ...lightSwitches];
  H.roof = cfg.roofline?.length ? cfg.roofline.filter((i) => hass.states[i]) : H.lights.filter((id) => ROOF.test(`${nm(id)} ${id.replace(/_/g, ' ')} ${labels(id)}`));
  const roof = new Set(H.roof);
  H.outdoor = H.lights.filter((id) => !roof.has(id) && OUT.test(`${nm(id)} ${areaName(id)}`));
  const out = new Set(H.outdoor); H.indoor = H.lights.filter((id) => !roof.has(id) && !out.has(id));
  H.switches = L('switch').filter((id) => !lightSwitches.includes(id));
  H.locks = L('lock'); H.garage = L('cover').filter((id) => ['garage', 'gate'].includes(dc(id)) || (!dc(id) && /garage|gate/i.test(nm(id))));
  H.shades = L('cover').filter((id) => !H.garage.includes(id));
  H.climate = L('climate'); H.fans = L('fan'); H.media = L('media_player').filter((id) => dc(id) !== 'remote_control'); H.cameras = [...L('camera')].sort((a, b) => /door ?bell|front/i.test(nm(b)) - /door ?bell|front/i.test(nm(a)));
  H.alarm = L('alarm_control_panel')[0]; H.weather = L('weather')[0]; H.scenes = L('scene'); H.scripts = L('script'); H.vacuums = [...L('vacuum'), ...L('lawn_mower')]; H.valves = L('valve');
  H.people = L('person'); H.automations = L('automation'); H.buttons = [...L('button'), ...L('input_button')].filter((id) => !['restart', 'update', 'identify'].includes(dc(id)));
  const bs = L('binary_sensor'), gset = H.garage.map(nm);
  H.openings = bs.filter((id) => OPENINGS.includes(dc(id))); H.motion = bs.filter((id) => MOTION.includes(dc(id))); H.presence = bs.filter((id) => PRESENCE.includes(dc(id)));
  H.danger = bs.filter((id) => DANGER[dc(id)]); H.garageNames = gset;
  H.leaks = bs.filter((id) => dc(id) === 'moisture');
  H.batteries = Object.keys(hass.states).filter((id) => { const s = hass.states[id]; return s.attributes.device_class === 'battery' && !hide.has(id) && (dom(id) === 'binary_sensor' ? s.state === 'on' : dom(id) === 'sensor' && s.attributes.unit_of_measurement === '%' && +s.state <= 12 && s.state !== ''); });
  const sens = L('sensor');
  H.power = sens.filter((id) => dc(id) === 'power'); H.temps = sens.filter((id) => dc(id) === 'temperature'); H.humid = sens.filter((id) => dc(id) === 'humidity');
  // Sensors that count heads. Some radars also count "targets" that are only moving parts of one person (the "mmWave Target Count" kind), and those are left out, like counts for one zone or a whole day.
  H.heads = sens.filter((id) => { const t = `${nm(id)} ${id.replace(/_/g, ' ')}`; return HEADS.test(t) && !NOT_HEADS.test(t); });
  H.sensors = sens;
  const byArea = {}; for (const id of H.ents) if (H.area[id]) (byArea[H.area[id]] ??= []).push(id);
  H.calendars = Object.keys(hass.states).filter((id) => dom(id) === 'calendar' && !hide.has(id) && !hass.entities?.[id]?.hidden).sort((a, b) => nm(a).localeCompare(nm(b)));
  H.areas = Object.values(hass.areas || {}).filter((a) => byArea[a.area_id]?.some((id) => !['automation', 'scene', 'script', 'person', 'weather'].includes(dom(id))))
    .map((a) => ({ id: a.area_id, name: a.name, floor: a.floor_id, ents: byArea[a.area_id], temp: a.temperature_entity_id, hum: a.humidity_entity_id, icon: roomIcon(a.name) }));
  const fl = (a) => hass.floors?.[a.floor]?.level ?? 0; const order = cfg.roomOrder || [];
  const pos = (a) => { const i = order.indexOf(a.id); return i < 0 ? 999 : i; };
  H.areas.sort((a, b) => pos(a) - pos(b) || roomRank(a.name) - roomRank(b.name) || fl(a) - fl(b) || a.name.localeCompare(b.name));
  // Inside a room: the order somebody chose, then everything else by name.
  const saved = cfg.deviceOrder || {}, spot = {};
  for (const a of H.areas) { const o = new Map((saved[a.id] || []).map((id, i) => [id, i])); a.arranged = o.size > 0; a.ents = a.ents.slice().sort((x, y) => (o.get(x) ?? 1e9) - (o.get(y) ?? 1e9) || nm(x).localeCompare(nm(y), undefined, { numeric: true })); a.ents.forEach((id) => { spot[id] = Object.keys(spot).length; }); }
  if (H.areas.some((a) => a.arranged)) H.outdoor.sort((x, y) => (spot[x] ?? 1e9) - (spot[y] ?? 1e9));
  H.unplaced = H.ents.filter((id) => !H.area[id] && !['automation', 'scene', 'script', 'person', 'weather', 'sensor', 'select', 'number', 'input_select', 'input_number'].includes(dom(id)));
  return H;
}

const RANK = [/living|family|great|lounge/i, /kitchen/i, /dining|breakfast/i, /primary|master/i, /bed|nursery|guest|suite/i, /office|study|den\b/i, /theat|media|game|golf|play|gym|basement/i, /entry|foyer|hall|stair/i, /bath|powder/i, /laundry|mud|utility|closet|pantry/i, /garage/i, /yard|patio|deck|outdoor|garden|porch|outside|exterior|front|back/i];
const roomRank = (n) => { const i = RANK.findIndex((r) => r.test(n)); return i < 0 ? 6.5 : i; };
export function roomIcon(n) {
  const T = [[/kitchen|pantry/i, 'cooking-pot'], [/dining|breakfast/i, 'fork-knife'], [/golf|sim/i, 'golf'], [/theat|media|tv|cinema/i, 'television'], [/living|family|great|lounge|den\b/i, 'couch'], [/nursery|baby/i, 'baby-carriage'], [/bath|powder|shower/i, 'bathtub'], [/bed|guest|suite|primary|master/i, 'bed'], [/office|study/i, 'desk'], [/garage/i, 'garage'], [/laundry|mud|utility/i, 'washing-machine'], [/gym|exercise|fitness/i, 'barbell'], [/basement|stair|lower/i, 'stairs'], [/yard|patio|deck|outdoor|garden|porch|outside|exterior/i, 'tree'], [/play|game|rec/i, 'game-controller'], [/library/i, 'books'], [/entry|foyer|hall|front/i, 'door']];
  return T.find(([r]) => r.test(n))?.[1] || 'house-line';
}

export function entIcon(st) {
  const d = dom(st.entity_id), c = st.attributes.device_class, on = isOn(st), n = `${st.attributes.friendly_name || ''} ${st.entity_id}`;
  switch (d) {
    case 'light': return /pendant|chandelier|ceiling/i.test(n) ? 'lamp-pendant' : /lamp/i.test(n) ? 'lamp' : ROOF.test(n.replace(/_/g, ' ')) ? 'house-line' : 'lightbulb';
    case 'switch': case 'input_boolean': return c === 'outlet' ? 'plug' : LIGHTISH.test(n) ? 'lightbulb' : /coffee/i.test(n) ? 'coffee' : /pump|water|sprink|irrig/i.test(n) ? 'drop' : /tree|christmas/i.test(n) ? 'tree-evergreen' : /tv/i.test(n) ? 'television-simple' : /ac\b|air/i.test(n) ? 'snowflake' : /decor/i.test(n) ? 'sparkle' : 'toggle-right';
    case 'fan': return 'fan'; case 'lock': return st.state === 'locked' || st.state === 'locking' ? 'lock-key' : 'lock-key-open';
    case 'cover': return c === 'garage' || /garage/i.test(n) ? 'garage' : c === 'door' || c === 'gate' ? (on ? 'door-open' : 'door') : 'shade';
    case 'climate': case 'water_heater': return 'thermometer-simple'; case 'humidifier': return 'drop'; case 'media_player': return c === 'tv' || /\btv\b|television/i.test(n) ? 'television-simple' : 'speaker-hifi';
    case 'camera': return 'video-camera'; case 'alarm_control_panel': return st.state === 'disarmed' ? 'shield-slash' : st.state === 'triggered' ? 'shield-warning' : 'shield-check';
    case 'vacuum': return 'robot'; case 'lawn_mower': return 'plant'; case 'valve': return 'drop'; case 'siren': return 'siren'; case 'scene': case 'script': return sceneIcon(n); case 'button': case 'input_button': return 'hand-tap'; case 'person': return 'user'; case 'automation': return 'path';
    case 'binary_sensor': return { door: on ? 'door-open' : 'door', opening: on ? 'door-open' : 'door', window: 'squares-four', garage_door: 'garage', motion: 'person-simple-walk', occupancy: 'person-simple-walk', presence: 'person-simple-walk', moisture: 'drop', smoke: 'fire', gas: 'flame', carbon_monoxide: 'warning', battery: 'battery-warning' }[c] || 'info';
    case 'sensor': return { temperature: 'thermometer-simple', humidity: 'drop', power: 'lightning', energy: 'lightning', battery: 'battery-low', illuminance: 'sun', wind_speed: 'wind', water: 'waves' }[c] || 'info';
  }
  return 'info';
}
export function sceneIcon(n) {
  const T = [[/morning|wake|sunrise/i, 'sun-horizon'], [/good ?night|bed ?time|sleep/i, 'moon-stars'], [/away|leav|goodbye|vacation|travel/i, 'door-open'], [/welcome|arriv|home\b.*back|i'?m home|\bhome$/i, 'house'], [/movie|film|cinema/i, 'film-slate'], [/dinner|dining|supper/i, 'fork-knife'], [/party|celebrat|entertain/i, 'confetti'], [/relax|cozy|calm|evening/i, 'flame'], [/read|focus|work/i, 'lamp'], [/christmas|holiday/i, 'tree-evergreen'], [/golf/i, 'golf'], [/game/i, 'football'], [/off/i, 'power'], [/bright|clean/i, 'sun'], [/night|dim/i, 'moon']];
  return T.find(([r]) => r.test(n.replace(/_/g, ' ')))?.[1] || 'sparkle';
}
export function isOn(st) {
  if (!st) return false; const s = st.state;
  switch (dom(st.entity_id)) {
    case 'cover': case 'valve': return s !== 'closed' && s !== 'unavailable' && s !== 'unknown'; case 'lock': return s !== 'locked' && s !== 'locking' && s !== 'unavailable' && s !== 'unknown';
    case 'climate': case 'water_heater': return !['off', 'unavailable', 'unknown'].includes(s); case 'media_player': return ['playing', 'paused', 'on', 'buffering', 'idle'].includes(s); case 'vacuum': return ['cleaning', 'returning'].includes(s); case 'lawn_mower': return s === 'mowing';
    case 'alarm_control_panel': return s !== 'disarmed'; default: return s === 'on' || s === 'open';
  }
}
export const dead = (st) => !st || st.state === 'unavailable' || st.state === 'unknown' && !['button', 'input_button', 'scene'].includes(dom(st.entity_id));

export const WX = { 'clear-night': ['moon-stars', 'clear'], cloudy: ['cloud', 'cloudy'], fog: ['cloud-fog', 'foggy'], hail: ['cloud-snow', 'hail'], lightning: ['cloud-lightning', 'storms'], 'lightning-rainy': ['cloud-lightning', 'storms'], partlycloudy: ['cloud-sun', 'partly cloudy'], pouring: ['cloud-rain', 'heavy rain'], rainy: ['cloud-rain', 'rain'], snowy: ['cloud-snow', 'snow'], 'snowy-rainy': ['cloud-snow', 'sleet'], sunny: ['sun', 'sunny'], windy: ['wind', 'windy'], 'windy-variant': ['wind', 'windy'], exceptional: ['warning-circle', 'severe weather'] };

export function kelvin(k) { const t = k / 100; let r, g, b; if (t <= 66) { r = 255; g = 99.47 * Math.log(t) - 161.12; b = t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04; } else { r = 329.7 * (t - 60) ** -.1332; g = 288.12 * (t - 60) ** -.0755; b = 255; } return [r, g, b].map((v) => Math.max(0, Math.min(255, v)) / 255); }
export function lightRGB(st) { const a = st?.attributes || {}; if (a.color_mode === 'color_temp' && a.color_temp_kelvin) return kelvin(a.color_temp_kelvin); if (a.rgb_color) return a.rgb_color.map((v) => v / 255); if (a.color_temp_kelvin) return kelvin(a.color_temp_kelvin); return [1, .80, .55]; }
export const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export const canColor = (st) => (st?.attributes.supported_color_modes || []).some((m) => ['hs', 'rgb', 'rgbw', 'rgbww', 'xy'].includes(m));
export const canDim = (st) => (st?.attributes.supported_color_modes || []).some((m) => m !== 'onoff');
export const canTemp = (st) => (st?.attributes.supported_color_modes || []).includes('color_temp');

// Looks for the permanent roofline lights live in looks.json, which the hub reads too.
import LOOK_DATA from './looks.json';
export const LOOKS = LOOK_DATA.map((l) => ({ ...l, alt: l.alt && new RegExp(l.alt, 'i') }));
export function inSeason(l, d = new Date()) { if (!l.season) return false; const v = (d.getMonth() + 1) * 100 + d.getDate(), [a, b] = l.season.map(([m, x]) => m * 100 + x); return a <= b ? v >= a && v <= b : v >= a || v <= b; }
const span = (l) => { const [a, b] = l.season.map(([m, d]) => new Date(2001, m - 1, d) / 864e5); return b >= a ? b - a : b - a + 365; };
export function lookFor(s, d = new Date()) { if (s.look === 'keep') return null; if (s.look && s.look !== 'auto') return LOOKS.find((l) => l.id === s.look); const f = LOOKS.filter((l) => l.season && (s.days?.[l.id] ?? !!l.auto) && inSeason(l, d)).sort((a, b) => span(a) - span(b)); return f[0] || LOOKS.find((l) => l.id === (s.base || 'warm')); }
