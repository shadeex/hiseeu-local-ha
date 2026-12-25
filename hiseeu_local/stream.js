#!/usr/bin/env node
'use strict';
// Wird von mediamtx gestartet, sobald jemand eine Kamera ansieht: holt den Stream von der
// Basisstation, reicht ihn unveraendert an ffmpeg (RTSP) weiter und achtet auf die Akku-Bremse.
const fs = require('fs');
const { spawn } = require('child_process');
const { startClient } = require('./kp2p.js');
const brake = require('./brake.js');
const { load, DATA_DIR } = require('./settings.js');

const PRIME_MS = 600; // so lange haben die Zuschauer Zeit, sich zu verbinden, bevor es live weitergeht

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

const stateFile = `${DATA_DIR}/bremse_${name}.json`;
const readState = () => {
  try { return { ...brake.empty(), ...JSON.parse(fs.readFileSync(stateFile, 'utf8')) }; } catch { return brake.empty(); }
};
const writeState = (state) => {
  try { fs.writeFileSync(stateFile, JSON.stringify(state)); } catch (err) { log(`Zustand nicht gespeichert: ${err.message}`); }
};

const before = readState();
const check = s.maxMinutes > 0 ? brake.request(before, Date.now()) : { allow: true, state: before };
if (check.state !== before) writeState(check.state);
if (!check.allow) {
  log(`Akku-Bremse aktiv: erst nach ${check.quietMinutes} min ohne Abruf wieder frei`);
  process.exit(0);
}

const url = `rtsp://127.0.0.1:${s.rtspPort}/${name}`;
const ffmpeg = spawn('ffmpeg', [
  '-hide_banner', '-loglevel', 'error',
  '-use_wallclock_as_timestamps', '1',
  '-analyzeduration', '1000', '-fpsprobesize', '0',
  '-f', 'hevc', '-i', 'pipe:0',
  '-c:v', 'copy', '-pkt_size', '1300',
  '-rtsp_transport', 'tcp', '-f', 'rtsp', url,
], { stdio: ['pipe', 'ignore', 'inherit'] });

let client = null;
let ending = false;
let exitCode = 0;

const finish = (code, reason) => {
  if (ending) return;
  ending = true;
  exitCode = code;
  if (client) client.shutdown(code, reason);
  else if (reason) log(reason);
  setTimeout(() => ffmpeg.kill('SIGKILL'), 2000).unref();
  setTimeout(() => process.exit(exitCode), 2500).unref();
  if (!client) ffmpeg.stdin.end();
};

ffmpeg.on('error', (err) => finish(1, `ffmpeg startet nicht: ${err.message}`));
ffmpeg.on('exit', () => {
  if (ending) process.exit(exitCode);
  finish(1, 'ffmpeg wurde beendet');
});
process.on('SIGINT', () => finish(0));
process.on('SIGTERM', () => finish(0));

startClient({
  host: s.host, port: s.nvrPort, user: s.user, ch: cam.channel, stream: hd ? 0 : s.stream, 'prime-ms': PRIME_MS,
}, {
  log,
  password: s.loginHash,
  sink: ffmpeg.stdin,
  exit: (code) => {
    // Die Station hat beendet oder wir selbst: ffmpeg hat jetzt EOF und meldet sich sauber ab.
    ending = true;
    exitCode = code;
    setTimeout(() => { ffmpeg.kill('SIGKILL'); process.exit(code); }, 2000).unref();
    if (ffmpeg.exitCode !== null) process.exit(code);
  },
}).then((c) => {
  client = c;
  if (ending) c.shutdown(exitCode);
}).catch((err) => finish(1, `Fehler: ${err.message}`));

if (s.maxMinutes > 0) {
  setTimeout(() => {
    const state = brake.fire(readState(), Date.now());
    writeState(state);
    finish(0, `Akku-Bremse: ${s.maxMinutes} min am Stück, Kamera darf schlafen (frei nach ${brake.quietMs(state) / 60000} min ohne Abruf)`);
  }, s.maxMinutes * 60000).unref();
}
