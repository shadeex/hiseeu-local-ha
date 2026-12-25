'use strict';
// Akku-Bremse: laeuft ein Stream zu lange am Stueck, wird er beendet und der Pfad gesperrt.
// Die Sperre endet erst, wenn eine Weile niemand mehr anfragt. So weckt ein vergessenes,
// noch offenes Dashboard die Kamera nicht immer wieder. Reine Logik, ohne Dateizugriff.

const QUIET_MIN = [1, 5, 15, 60]; // noetige Ruhe nach der 1., 2., 3. und jeder weiteren Bremsung
const FORGET_MS = 6 * 3600 * 1000; // danach faengt die Zaehlung wieder bei 1 an

const empty = () => ({ strikes: 0, brakedAt: 0, lastRequest: 0, locked: false });

const quietMs = (state) => QUIET_MIN[Math.min(Math.max(state.strikes, 1), QUIET_MIN.length) - 1] * 60000;

function request(state, now) {
  if (!state.locked) return { allow: true, state };
  const idle = now - state.lastRequest;
  // idle < 0: Uhr wurde zurueckgestellt, dann lieber freigeben als ewig sperren
  if (idle < 0 || idle >= quietMs(state)) return { allow: true, state: { ...state, locked: false, lastRequest: now } };
  return { allow: false, quietMinutes: quietMs(state) / 60000, state: { ...state, lastRequest: now } };
}

function fire(state, now) {
  const forget = !state.brakedAt || now - state.brakedAt > FORGET_MS || now < state.brakedAt;
  return { strikes: (forget ? 0 : state.strikes) + 1, brakedAt: now, lastRequest: now, locked: true };
}

module.exports = { empty, request, fire, quietMs, QUIET_MIN, FORGET_MS };
