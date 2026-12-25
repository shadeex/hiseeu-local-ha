#!/usr/bin/env node
'use strict';
// Fragt die Basisstation einmalig ab, was sie ueber sich und ihre Kameras verraet (Akku, Signal,
// Aufnahme, Faehigkeiten). Nur lesend und ohne Video, damit keine Kamera aufwacht.
const http = require('http');
const { startClient } = require('./kp2p.js');
const { load } = require('./settings.js');

const s = load();
const log = (msg) => process.stdout.write(`[diagnose] ${msg}\n`);

// Kennungen und Zugangsdaten gehoeren nicht ins Log
const SECRET = /pass|pwd|auth|verify|secret|token|(^|_)key$|ssid|mac|uid|hwid|serial|^sn$|esee|p2p|^ip|ipaddr|gateway|dns|user/i;
function clean(v, key = '') {
  if (Array.isArray(v)) return v.map((x) => clean(x, key));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clean(x, k)]));
  if (SECRET.test(key)) return v === '' || v === null ? v : '***';
  if (/^id$/i.test(key) && String(v).length > 3) return '***';
  if (typeof v === 'string') {
    if (v === s.loginHash) return '***';
    return v.replace(/\b\d{1,3}(\.\d{1,3}){3}\b/g, 'x.x.x.x').replace(/\b([0-9a-f]{2}[:-]){5}[0-9a-f]{2}\b/gi, '***').replace(/\b\d{9,}\b/g, '***');
  }
  return v;
}
const show = (text) => {
  try { return JSON.stringify(clean(JSON.parse(text))).slice(0, 6000); } catch { return `kein JSON (${String(text).length} Zeichen)`; }
};

const get = (port, path) => new Promise((resolve) => {
  const req = http.get({
    host: s.host, port, path, timeout: 4000, headers: { Authorization: `Basic ${Buffer.from(`${s.user}:${s.loginHash}`).toString('base64')}` },
  }, (res) => {
    let body = '';
    res.setEncoding('utf8');
    res.on('data', (c) => { if (body.length < 200000) body += c; });
    res.on('end', () => resolve({ status: res.statusCode, body }));
  });
  req.on('timeout', () => req.destroy(new Error('keine Antwort')));
  req.on('error', (err) => resolve({ error: err.message }));
});

async function overHttp() {
  for (const port of [80, s.nvrPort]) {
    for (const path of ['Stat/DeviceInfo', 'Stat/IPC', 'Channel/IPCamInfo', 'Stream/Encode']) {
      const r = await get(port, `/netsdk/${path}`);
      log(`HTTP ${port} ${path}: ${r.error || `Status ${r.status}${r.status === 200 ? ` ${show(r.body)}` : ''}`}`);
      if (r.error || r.status !== 200) break; // nicht weiter anklopfen, sonst sperrt die Station evtl. den Zugang
    }
  }
}

const NODES = {
  Faehigkeiten: { CapabilitySet: {} },
  Geraet: { IPCam: { DeviceInfo: {} } },
  Kanalstatus: { IPCam: { ChannelStatus: [] } },
  Zustand: { IPCam: { V2: { Stat: {} } } },
  System: { IPCam: { V2: { System: {} } } },
  Alarm: { IPCam: { AlarmSetting: {} } },
  Modus: { IPCam: { ModeSetting: {} } },
};

function overKp2p() {
  return new Promise((resolve) => {
    let client = null;
    startClient({ host: s.host, port: s.nvrPort, user: s.user, ch: 0, stream: 1 }, {
      log: () => {},
      password: s.loginHash,
      sink: { on() {}, write() {}, end() {} },
      exit: (code) => resolve(code),
      onLogin: async ({ request }) => {
        log('Anmeldung an der Station klappt');
        for (const [name, node] of Object.entries(NODES)) {
          const r = await request({ Version: '2.1.0', Method: 'get', ...node, Authorization: { Verify: '', username: s.user, password: s.loginHash } });
          log(`kp2p ${name}: ${r.ok ? show(r.response) : (r.error === 'CONTROL_TIMEOUT' ? 'keine Antwort' : `nicht unterstuetzt (${r.error || r.result})`)}`);
        }
        client.shutdown(0);
      },
    }).then((c) => { client = c; });
  });
}

(async () => {
  log('Start, nur lesend');
  const code = await overKp2p();
  if (code !== 0) log(`kp2p beendet mit Code ${code}${code === 2 ? ' (Login-Hash falsch?)' : ''}`);
  await overHttp();
  log('fertig');
  process.exit(0);
})().catch((err) => { log(`Fehler: ${err.message}`); process.exit(1); });
