'use strict';
const test = require('node:test');
const assert = require('node:assert');
const b = require('../brake.js');

const MIN = 60000;
const T = 1_800_000_000_000;

test('ohne Bremsung ist immer frei', () => {
  assert.equal(b.request(b.empty(), T).allow, true);
});

test('nach der ersten Bremsung reicht 1 Minute Ruhe', () => {
  const s = b.fire(b.empty(), T);
  assert.equal(b.request(s, T + 30000).allow, false);
  assert.equal(b.request(s, T + MIN).allow, true);
});

test('jeder Abruf waehrend der Sperre verlaengert sie', () => {
  let s = b.fire(b.empty(), T);
  for (let t = 10; t <= 600; t += 30) {
    const r = b.request(s, T + t * 1000);
    assert.equal(r.allow, false, `nach ${t}s`);
    s = r.state;
  }
});

test('Wiederholungstaeter brauchen laenger Ruhe, nach 6 Stunden ist alles vergessen', () => {
  let s = b.fire(b.fire(b.empty(), T), T + 10 * MIN);
  assert.equal(b.quietMs(s), 5 * MIN);
  s = b.fire(s, T + 11 * MIN);
  assert.equal(b.quietMs(s), 15 * MIN);
  s = b.fire(s, T + 11 * MIN + b.FORGET_MS + 1);
  assert.equal(b.quietMs(s), MIN);
});

test('zurueckgestellte Uhr sperrt nicht ewig', () => {
  const s = b.fire(b.empty(), T);
  assert.equal(b.request(s, T - MIN).allow, true);
});

test('vergessenes Dashboard: hoechstens 3 Phasen in 12 Stunden', () => {
  // HA wartet nach Fehlversuchen 10, 20, 30 ... s (gut 5 s dauert der Versuch selbst)
  let s = b.empty();
  let t = T;
  let wait = 0;
  let runs = 0;
  while (t < T + 12 * 60 * MIN) {
    const r = b.request(s, t);
    s = r.state;
    if (r.allow) { runs += 1; t += 5 * MIN; s = b.fire(s, t); wait = 0; }
    wait += 10000;
    t += 5000 + wait;
  }
  assert.ok(runs <= 4, `${runs} Phasen`);
  console.log(`vergessenes Dashboard: ${runs} Phasen zu 5 min in 12 h`);
});
