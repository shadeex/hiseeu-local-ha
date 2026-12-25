'use strict';
const fs = require('fs');

const DATA_DIR = process.env.HISEEU_DATA || '/data';

// haustuer_vorne -> Haustuer Vorne
const title = (name) => String(name).split(/[_-]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');

function load() {
  const o = JSON.parse(fs.readFileSync(`${DATA_DIR}/options.json`, 'utf8'));
  return {
    host: String(o.nvr_host || ''),
    nvrPort: Number(o.nvr_port || 10000),
    user: String(o.user || 'admin'),
    loginHash: String(o.login_hash || '').trim(),
    rtspPort: Number(o.rtsp_port || 8556),
    stream: o.substream === false ? 0 : 1,
    maxMinutes: o.max_minutes === undefined || o.max_minutes === null ? 5 : Number(o.max_minutes),
    lanAccess: o.lan_access === true,
    audio: o.audio === true,
    statusInterval: o.status_interval === undefined || o.status_interval === null ? 5 : Number(o.status_interval),
    cameras: (o.cameras || []).map((c) => ({ name: String(c.name), channel: Number(c.channel), label: c.label ? String(c.label) : title(c.name) })),
  };
}

module.exports = { load, DATA_DIR };
