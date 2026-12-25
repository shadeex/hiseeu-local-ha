'use strict';
// Uebersetzt den Kanalstatus der Station in Werte und beschreibt sie fuer Home Assistant (MQTT Discovery).
const BASE = 'hiseeu';
const APP_TOPIC = `${BASE}/app`;
const STATION_TOPIC = `${BASE}/station`;
const stateTopic = (name) => `${BASE}/${name}/state`;
const configTopic = (name) => `homeassistant/device/${BASE}_${name}/config`;

const num = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : undefined);
const percent = (v) => (num(v) >= 0 && num(v) <= 100 ? num(v) : undefined);
const onOff = (v) => (v === undefined || v === null ? undefined : (v === true || Number(v) > 0 || v === 'true' ? 'ON' : 'OFF'));

// { Kanal: { battery, signal, plug, motion, online } }, unbekannte Werte fehlen einfach
function parseStatus(text) {
  let response;
  try { response = JSON.parse(text); } catch { return null; }
  const list = response && response.IPCam && response.IPCam.ChannelStatus;
  if (!Array.isArray(list)) return null;
  const out = {};
  for (const c of list) {
    if (num(c.Channel) === undefined) continue;
    out[num(c.Channel)] = {
      battery: percent(c.Battery),
      signal: percent(c.Signal),
      plug: onOff(c.PowerCablePlugIn),
      motion: onOff(c.PIRStatus),
      online: onOff(c.Status),
    };
  }
  return out;
}

const COMPONENTS = {
  battery: { platform: 'sensor', device_class: 'battery', unit_of_measurement: '%', state_class: 'measurement', entity_category: 'diagnostic' },
  signal: { platform: 'sensor', name: 'Signal', icon: 'mdi:wifi', unit_of_measurement: '%', state_class: 'measurement', entity_category: 'diagnostic' },
  plug: { platform: 'binary_sensor', device_class: 'plug', entity_category: 'diagnostic' },
  motion: { platform: 'binary_sensor', device_class: 'motion' },
  online: { platform: 'binary_sensor', device_class: 'connectivity', entity_category: 'diagnostic' },
};

// Nur anlegen, was die Station fuer diese Kamera wirklich liefert
function discovery(cam, values, version) {
  const cmps = {};
  for (const [key, c] of Object.entries(COMPONENTS)) {
    if (values[key] === undefined) continue;
    cmps[key] = { ...c, unique_id: `${BASE}_${cam.name}_${key}`, value_template: `{{ value_json.${key} }}` };
  }
  return {
    device: { identifiers: [`${BASE}_${cam.name}`], name: cam.label, manufacturer: 'Hiseeu / EseeCloud' },
    origin: { name: 'Hiseeu Local Cameras', sw_version: version, support_url: 'https://github.com/shadeex/hiseeu-local-ha' },
    state_topic: stateTopic(cam.name),
    availability: [{ topic: APP_TOPIC }, { topic: STATION_TOPIC }],
    availability_mode: 'all',
    components: cmps,
  };
}

module.exports = { APP_TOPIC, STATION_TOPIC, stateTopic, configTopic, parseStatus, discovery };
