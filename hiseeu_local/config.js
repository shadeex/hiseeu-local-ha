#!/usr/bin/env node
'use strict';
// Schreibt die mediamtx-Konfiguration nach stdout (JSON ist gueltiges YAML).
const { load } = require('./settings.js');

const s = load();
const local = ['127.0.0.1', '::1'];
const paths = {};
const addPath = (name, args) => {
  paths[name] = {
    runOnDemand: `node ${__dirname}/stream.js ${args}`,
    runOnDemandRestart: false,
    useAbsoluteTimestamp: s.audio, // haelt Bild und Ton zusammen, Uhr kommt aus den Sender Reports von rtsp.js
    runOnDemandStartTimeout: '15s',
    // Laenger als die 10 s, nach denen Home Assistant einen Fehlversuch wiederholt.
    // Sonst schaltet die Kamera genau dann ab, wenn der naechste Versuch kommt.
    runOnDemandCloseAfter: '25s',
  };
};
for (const cam of s.cameras) addPath(cam.name, cam.name);
// Zusaetzlich jede Kamera in HD, wird ebenfalls erst beim Zuschauen gestartet
for (const cam of s.cameras) if (!paths[`${cam.name}_hd`]) addPath(`${cam.name}_hd`, `${cam.name} hd`);

process.stdout.write(`${JSON.stringify({
  logLevel: 'info',
  readTimeout: '20s',
  writeTimeout: '20s',
  rtspAddress: `${s.lanAccess ? '' : '127.0.0.1'}:${s.rtspPort}`,
  rtspTransports: ['tcp'],
  rtmp: false,
  hls: false,
  webrtc: false,
  srt: false,
  moq: false,
  api: false,
  metrics: false,
  pprof: false,
  playback: false,
  authInternalUsers: [
    { user: 'any', ips: local, permissions: [{ action: 'publish' }, { action: 'read' }] },
    ...(s.lanAccess ? [{ user: 'any', permissions: [{ action: 'read' }] }] : []),
  ],
  paths,
}, null, 2)}\n`);
