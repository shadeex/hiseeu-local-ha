#!/usr/bin/env node
'use strict';
// Wird von mediamtx gestartet, sobald jemand eine Kamera ansieht: holt den Stream von der
// Basisstation, reicht ihn unveraendert per RTSP weiter und achtet auf die Akku-Bremse.
const fs = require('fs');
const { startClient } = require('./kp2p.js');
const { RtspPublisher, splitNals, splitAdts, nalType } = require('./rtsp.js');
const { Clock } = require('./clock.js');
const brake = require('./brake.js');
const { load, DATA_DIR } = require('./settings.js');

const PRIME_MS = 500; // so lange haben die Zuschauer Zeit, sich zu verbinden, bevor es live weitergeht
const AUDIO_WAIT_MS = 250; // so lange auf den ersten Ton warten, bevor ohne Tonspur gestartet wird
const STALL_MS = 5000; // kommt so lange kein Bild, wird die Verbindung zur Station neu aufgebaut
const MAX_RETRIES = 5;

const camName = process.argv[2];
const hd = process.argv[3] === 'hd';
const name = hd ? `${camName}_hd` : camName; // RTSP-Pfad
const log = (msg) => process.stderr.write(`[${name}] ${msg}\n`);

const s = load();
const cam = s.cameras.find((c) => c.name === camName);
if (!cam) {
  log('Kamera ist in den Optionen nicht eingetragen');
  process.exit(1);
}

// --- Akku-Bremse -----------------------------------------------------------
const stateFile = `${DATA_DIR}/bremse_${name}.json`;
const readState = () => {
  try { return { ...brake.empty(), ...JSON.parse(fs.readFileSync(stateFile, 'utf8')) }; } catch { return brake.empty(); }
};
const writeState = (state) => {
  try { fs.writeFileSync(stateFile, JSON.stringify(state)); } catch (err) { log(`Zustand nicht gespeichert: ${err.message}`); }
};

if (s.maxMinutes > 0) {
  const before = readState();
  const check = brake.request(before, Date.now());
  if (check.state !== before) writeState(check.state);
  if (!check.allow) {
    log(`Akku-Bremse aktiv: erst nach ${check.quietMinutes} min ohne Abruf wieder frei`);
    process.exit(0);
  }
  setTimeout(() => {
    const state = brake.fire(readState(), Date.now());
    writeState(state);
    finish(0, `Akku-Bremse: ${s.maxMinutes} min am Stück, Kamera darf schlafen (frei nach ${brake.quietMs(state) / 60000} min ohne Abruf)`);
  }, s.maxMinutes * 60000).unref();
}

// --- Ausgabe ---------------------------------------------------------------
const clock = new Clock();
let publisher = null;
let live = false; // ab hier geht jedes Bild direkt durch
let waiting = []; // Bilder seit dem ersten Schluesselbild, bis die Zuschauer da sind
let audioFormat = null;
let ending = false;

async function open(first) {
  const find = (type) => first.nals.find((n) => nalType(n) === type);
  const params = { vps: find(32), sps: find(33), pps: find(34) };
  if (!params.vps || !params.sps || !params.pps) throw new Error('Schluesselbild ohne Parametersaetze');
  if (s.audio && !audioFormat) await new Promise((r) => setTimeout(r, AUDIO_WAIT_MS));
  publisher = new RtspPublisher({ port: s.rtspPort, path: name, onClose: () => finish(1, 'mediamtx hat die Verbindung beendet') });
  await publisher.start(params, s.audio ? audioFormat : null, clock.start);
  publisher.video(first.nals, first.t);
  await new Promise((r) => setTimeout(r, PRIME_MS));
  // Das Schluesselbild ging evtl. raus, bevor der erste Zuschauer verbunden war: noch einmal, dann alles seither
  if (waiting[0] === first) waiting[0] = { ...first, t: first.t + 0.5 };
  for (const f of waiting) publisher.video(f.nals, f.t);
  waiting = [];
  live = true;
}

let opening = false;
function onFrame(f) {
  if (ending) return;
  if (f.type === 'audio') {
    if (!s.audio) return;
    const frames = splitAdts(f.data);
    if (!frames.length) return;
    if (!audioFormat) audioFormat = frames[0];
    if (!live) return;
    frames.forEach((a) => publisher.audioFrame(a.data, clock.next('audio', f.ptsMs, Date.now())));
    return;
  }
  if (f.codec !== 'H265') return finish(1, `Codec ${f.codec} wird nicht unterstuetzt`);
  const frame = { key: f.key, nals: splitNals(f.data), t: clock.next('video', f.ptsMs, Date.now()) };
  if (live) return publisher.video(frame.nals, frame.t);
  if (f.key) waiting = [];
  waiting.push(frame);
  if (!opening) {
    opening = true;
    open(frame).catch((err) => finish(1, `RTSP: ${err.message}`));
  }
}

// --- Verbindung zur Station ------------------------------------------------
let client = null;
let retries = 0;
let quality = hd ? 0 : s.stream; // 0 = HD, 1 = SD
let connectedAt = 0;

function finish(code, reason) {
  if (ending) return;
  ending = true;
  if (reason) log(reason);
  if (publisher) publisher.close();
  if (client) client.shutdown(code);
  setTimeout(() => process.exit(code), client ? 1000 : 50);
}

function onEnd(code) {
  client = null;
  if (ending) return process.exit(process.exitCode || 0);
  // Die Station gibt nur wenige HD-Bilder gleichzeitig ab. Lieber SD zeigen als gar nichts.
  if (code === 7 && quality === 0 && !opening) {
    log('Station hat keinen HD-Platz frei, zeige SD');
    quality = 1;
    setTimeout(connect, 200);
    return;
  }
  if (Date.now() - connectedAt > 20000) retries = 0;
  retries += 1;
  if (code === 2) return finish(1, 'Anmeldung abgelehnt, bitte den Login-Hash pruefen');
  if (retries > MAX_RETRIES) return finish(1, 'Station liefert kein Bild, gebe auf');
  log(`Verbindung zur Station wird neu aufgebaut (Versuch ${retries})`);
  setTimeout(connect, retries === 1 ? 200 : 2000);
}

function connect() {
  if (ending) return;
  connectedAt = Date.now();
  startClient({
    host: s.host, port: s.nvrPort, user: s.user, ch: cam.channel, stream: quality, 'stall-ms': STALL_MS, 'refuse-ms': 200,
  }, {
    log, password: s.loginHash, onFrame, exit: onEnd,
  }).then((c) => {
    client = c;
    if (ending) c.shutdown(0);
  }).catch((err) => finish(1, `Fehler: ${err.message}`));
}

process.on('SIGINT', () => finish(0));
process.on('SIGTERM', () => finish(0));
connect();
