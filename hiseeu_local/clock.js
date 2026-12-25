'use strict';
// Macht aus den Zeitstempeln der Kamera eine streng steigende Zeitachse in Millisekunden.
// Fehlt die Kamerazeit, springt sie oder passt sie nicht zur Wanduhr, zaehlt die Wanduhr.
const MAX_DRIFT_MS = 3000;
const MAX_JUMPS = 3;

// Epochenzeit in Mikrosekunden umrechnen, Sekunden sind zu grob
function toMs(pts) {
  if (!Number.isFinite(pts) || pts <= 0) return null;
  if (pts > 1e14) return pts / 1000;
  if (pts > 1e9 && pts < 1e10) return null;
  return pts;
}

class Clock {
  constructor() {
    this.start = null;
    this.offset = null;
    this.jumps = 0;
    this.last = { video: -1, audio: -1 };
  }

  next(kind, pts, now) {
    if (this.start === null) this.start = now;
    const wall = now - this.start;
    const cam = this.jumps > MAX_JUMPS ? null : toMs(pts);
    let t = wall;
    if (cam !== null) {
      if (this.offset === null) this.offset = cam - wall;
      else if (Math.abs(cam - this.offset - wall) > MAX_DRIFT_MS) {
        this.offset = cam - wall;
        this.jumps += 1;
      }
      t = cam - this.offset;
    }
    if (t <= this.last[kind]) t = this.last[kind] + 1;
    this.last[kind] = t;
    return t;
  }
}

module.exports = { Clock };
