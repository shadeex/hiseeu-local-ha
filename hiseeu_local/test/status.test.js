'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { parseStatus, discovery } = require('../entities.js');
const { publishPacket } = require('../mqtt.js');

const real = JSON.stringify({ IPCam: { ChannelStatus: [
  { Channel: 0, Signal: 43, Status: 1, Battery: 100, BatteryStatus: 'ok', PowerCablePlugIn: true, PIRStatus: 0 },
  { Channel: 3, Signal: 28, Status: 0, Battery: 7, PowerCablePlugIn: false, PIRStatus: 1 },
] } });

test('Kanalstatus der Station lesen', () => {
  const v = parseStatus(real);
  assert.deepEqual(v[0], { battery: 100, signal: 43, plug: 'ON', motion: 'OFF', online: 'ON' });
  assert.deepEqual(v[3], { battery: 7, signal: 28, plug: 'OFF', motion: 'ON', online: 'OFF' });
});

test('Muell und fehlende Werte werfen nichts um', () => {
  for (const t of [null, '', '{', '{}', '{"IPCam":{"ChannelStatus":"x"}}']) assert.equal(parseStatus(t), null);
  const v = parseStatus('{"IPCam":{"ChannelStatus":[{"Channel":1,"Battery":255,"Signal":null},{"Battery":5}]}}');
  assert.deepEqual(Object.keys(v), ['1']);
  assert.equal(v[1].battery, undefined);
  assert.equal(v[1].signal, undefined);
});

test('Nur gelieferte Werte werden angemeldet', () => {
  const d = discovery({ name: 'garten', label: 'Garten' }, { battery: 50 }, '1');
  assert.deepEqual(Object.keys(d.components), ['battery']);
  assert.equal(d.components.battery.unique_id, 'hiseeu_garten_battery');
});

test('MQTT-Laengenfeld bei grossen Paketen', () => {
  const p = publishPacket('a', 'x'.repeat(200), true);
  assert.equal(p[0], 0x31);
  assert.deepEqual([...p.subarray(1, 3)], [(203 % 128) | 0x80, 1]);
  assert.equal(p.length, 3 + 203);
});
