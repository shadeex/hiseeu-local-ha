'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { splitNals, splitAdts, packetizeH265 } = require('../rtsp.js');
const { Clock } = require('../clock.js');

test('NALs mit 3- und 4-Byte-Startcode trennen', () => {
  const b = Buffer.from('0000000140010c00000142010101000000014401c172', 'hex');
  assert.deepEqual(splitNals(b).map((n) => n.toString('hex')), ['40010c', '42010101', '4401c172']);
});

test('grosse NAL wird zerlegt und laesst sich wieder zusammensetzen', () => {
  const nal = Buffer.concat([Buffer.from([0x26, 0x01]), Buffer.from(Array.from({ length: 5000 }, (_, i) => i % 251))]);
  const p = packetizeH265(nal, 1400);
  assert.ok(p.every((x) => x.length <= 1400));
  assert.equal(p[0][2] & 0x80, 0x80);
  assert.equal(p.at(-1)[2] & 0x40, 0x40);
  const back = Buffer.concat([Buffer.from([(p[0][0] & 0x81) | ((p[0][2] & 0x3f) << 1), p[0][1]]), ...p.map((x) => x.subarray(3))]);
  assert.deepEqual(back, nal);
});

test('ADTS auspacken', () => {
  const f = splitAdts(Buffer.from('fff16c4001 7ffc 01402007'.replace(/ /g, ''), 'hex'));
  assert.equal(f.length, 1);
  assert.equal(f[0].rateIndex, 11);
  assert.equal(f[0].channels, 1);
  assert.equal(f[0].data.length, 4);
});

test('Zeitachse steigt immer, auch bei Spruengen, Luecken und doppelten Zeiten', () => {
  const c = new Clock();
  const cam = 1_798_000_000_000;
  const seq = [[cam, 0], [cam + 66, 66], [cam + 66, 70], [0, 200], [cam + 266, 266], [cam - 9e9, 333], [cam + 9e9, 400], [NaN, 466]];
  let last = -1;
  for (const [pts, now] of seq) { const t = c.next('video', pts, 5000 + now); assert.ok(t > last, `${t} > ${last}`); last = t; }
  assert.ok(last < 1000);
});

for (const [unit, f] of [['ms', (t) => 1.798e12 + t], ['Laufzeit in ms', (t) => 5000 + t], ['Mikrosekunden', (t) => 1.798e15 + t * 1000],
  ['Sekunden', (t) => Math.floor(1.798e9 + t / 1000)], ['Laufzeit in Mikrosekunden', (t) => 5000 + t * 1000], ['ohne', () => 0]]) {
  test(`Zeitachse laeuft im Takt der Wanduhr, Kamerazeit: ${unit}`, () => {
    const c = new Clock();
    let last = -1;
    for (let i = 0; i < 1500; i++) {
      const now = Math.round(i * 66.67);
      const t = c.next('video', f(now), 9000 + now);
      assert.ok(t > last && Math.abs(t - now) < 70, `${i}: ${t} statt ${now}`);
      last = t;
    }
  });
}
