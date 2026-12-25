#!/usr/bin/env node
'use strict';
// Fragt die Station regelmaessig nach Akku, Signal, Ladekabel und Bewegungsmelder und gibt die Werte per
// MQTT an Home Assistant. Es ist eine Sitzung ohne Video: Die Station antwortet selbst, keine Kamera wird geweckt.
const fs = require('fs');
const { startClient } = require('./kp2p.js');
const { MqttPublisher } = require('./mqtt.js');
const { APP_TOPIC, STATION_TOPIC, stateTopic, configTopic, parseStatus, discovery } = require('./entities.js');
const { load, DATA_DIR } = require('./settings.js');

const RETRY_S = [5, 15, 60, 300];
const LOGIN_RETRY_S = 1800; // falscher Hash: selten versuchen, sonst sperrt die Station evtl. den Zugang

const s = load();
const version = process.env.APP_VERSION || '';
const log = (msg) => process.stderr.write(`[status] ${msg}\n`);
const namesFile = `${DATA_DIR}/mqtt_kameras.json`;

if (!process.env.MQTT_HOST) {
  log('Kein MQTT-Broker gefunden, Akku- und Bewegungssensoren bleiben aus');
  process.exit(0);
}

const state = {}; // letzter Stand je Kamera
const announced = {}; // welche Werte je Kamera schon angemeldet sind
let stationUp = false;

const mqtt = new MqttPublisher({
  host: process.env.MQTT_HOST,
  port: process.env.MQTT_PORT || 1883,
  username: process.env.MQTT_USER,
  password: process.env.MQTT_PASSWORD,
  clientId: `hiseeu_local_${process.pid}`,
  will: { topic: APP_TOPIC, payload: 'offline' },
  log,
  onConnect: () => {
    log('MQTT verbunden');
    dropRemoved();
    for (const cam of s.cameras) if (state[cam.name]) announce(cam, true);
    mqtt.publish(APP_TOPIC, 'online');
    mqtt.publish(STATION_TOPIC, stationUp ? 'online' : 'offline');
  },
});

// Kameras, die nicht mehr eingetragen sind, auch in Home Assistant abmelden
function dropRemoved() {
  let old = [];
  try { old = JSON.parse(fs.readFileSync(namesFile, 'utf8')); } catch { /* erster Start */ }
  const now = s.cameras.map((c) => c.name);
  for (const name of old.filter((n) => !now.includes(n))) {
    mqtt.publish(configTopic(name), '');
    mqtt.publish(stateTopic(name), '');
  }
  try { fs.writeFileSync(namesFile, JSON.stringify(now)); } catch (err) { log(`Kameraliste nicht gespeichert: ${err.message}`); }
}

function announce(cam, force) {
  const keys = Object.keys(state[cam.name]).filter((k) => state[cam.name][k] !== undefined).join();
  if (force || announced[cam.name] !== keys) {
    if (mqtt.publish(configTopic(cam.name), discovery(cam, state[cam.name], version))) announced[cam.name] = keys;
  }
  mqtt.publish(stateTopic(cam.name), state[cam.name]);
}

function setStation(up) {
  if (up === stationUp) return;
  stationUp = up;
  log(up ? 'Station antwortet' : 'Station antwortet nicht');
  mqtt.publish(STATION_TOPIC, up ? 'online' : 'offline');
}

function update(values) {
  for (const cam of s.cameras) {
    const v = values[cam.channel];
    if (!v) continue;
    // Fehlt ein Wert mal, gilt der letzte weiter
    const next = { ...state[cam.name], ...Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined)) };
    if (JSON.stringify(next) === JSON.stringify(state[cam.name])) continue;
    state[cam.name] = next;
    announce(cam, false);
  }
  setStation(true);
}

const QUERY = {
  Version: '2.1.0', Method: 'get', IPCam: { ChannelStatus: [] }, Authorization: { Verify: '', username: s.user, password: s.loginHash },
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function session() {
  return new Promise((resolve) => {
    let client = null;
    let open = true;
    let good = false;
    startClient({ host: s.host, port: s.nvrPort, user: s.user, ch: 0, stream: 1 }, {
      log: () => {},
      password: s.loginHash,
      onFrame: () => {},
      exit: (code) => { open = false; resolve({ code, good }); },
      onLogin: async ({ request }) => {
        let misses = 0;
        while (open) {
          const t0 = Date.now();
          const r = await request(QUERY);
          const values = r.ok ? parseStatus(r.response) : null;
          if (values) {
            if (!good) log(`Abfrage laeuft, alle ${s.statusInterval} s (Antwort nach ${Date.now() - t0} ms)`);
            good = true;
            misses = 0;
            update(values);
          } else {
            misses += 1;
            if (misses >= 3) { client.shutdown(1); return; }
          }
          await sleep(Math.max(200, s.statusInterval * 1000 - (Date.now() - t0)));
        }
      },
    }).then((c) => { client = c; }).catch(() => { open = false; resolve({ code: 1, good }); });
  });
}

(async () => {
  mqtt.start();
  let fails = 0;
  for (;;) {
    const { code, good } = await session();
    fails = good ? 0 : fails + 1;
    if (!good) setStation(false);
    if (code === 2) log('Anmeldung abgelehnt, bitte den Login-Hash pruefen');
    await sleep((code === 2 ? LOGIN_RETRY_S : RETRY_S[Math.min(fails, RETRY_S.length - 1)]) * 1000);
  }
})();

for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => {
    mqtt.publish(APP_TOPIC, 'offline');
    mqtt.stop();
    setTimeout(() => process.exit(0), 200);
  });
}
