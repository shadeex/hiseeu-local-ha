'use strict';
// Minimaler MQTT-3.1.1-Sender (nur CONNECT, PUBLISH QoS 0, PING), damit die App ohne npm-Pakete auskommt.
const net = require('net');

const str = (s) => {
  const b = Buffer.from(String(s), 'utf8');
  const l = Buffer.alloc(2);
  l.writeUInt16BE(b.length);
  return Buffer.concat([l, b]);
};

function packet(type, body) {
  const len = [];
  let n = body.length;
  do {
    len.push((n % 128) | (n >= 128 ? 0x80 : 0));
    n = Math.floor(n / 128);
  } while (n > 0);
  return Buffer.concat([Buffer.from([type, ...len]), body]);
}

const connectPacket = ({ clientId, username, password, will, keepalive }) => {
  let flags = 0x02; // Clean Session
  const parts = [str(clientId)];
  if (will) { flags |= 0x04 | 0x20; parts.push(str(will.topic), str(will.payload)); }
  if (username) { flags |= 0x80; parts.push(str(username)); }
  if (username && password) { flags |= 0x40; parts.push(str(password)); }
  return packet(0x10, Buffer.concat([str('MQTT'), Buffer.from([4, flags, keepalive >> 8, keepalive & 0xff]), ...parts]));
};

const publishPacket = (topic, payload, retain) => packet(0x30 | (retain ? 1 : 0), Buffer.concat([str(topic), Buffer.from(payload)]));

class MqttPublisher {
  constructor(opts) {
    this.opts = { port: 1883, keepalive: 30, ...opts };
    this.connected = false;
    this.stopped = false;
    this.lastError = '';
  }

  start() {
    const o = this.opts;
    const socket = net.createConnection({ host: o.host, port: Number(o.port) }, () => socket.write(connectPacket(o)));
    this.socket = socket;
    socket.setNoDelay(true);
    socket.setTimeout(o.keepalive * 2000, () => socket.destroy());
    let rx = Buffer.alloc(0);
    socket.on('data', (d) => {
      if (this.connected) return; // danach kommen nur noch Antworten auf PING
      rx = Buffer.concat([rx, d]);
      if (rx.length < 4) return;
      if (rx[0] !== 0x20 || rx[3] !== 0) {
        this._error(`Broker lehnt ab (Code ${rx[3]})`);
        socket.destroy();
        return;
      }
      this.connected = true;
      this.lastError = '';
      this.ping = setInterval(() => socket.write(Buffer.from([0xc0, 0])), o.keepalive * 1000);
      o.onConnect();
    });
    socket.on('error', (err) => this._error(err.message || err.code));
    socket.on('close', () => {
      clearInterval(this.ping);
      this.connected = false;
      if (!this.stopped) setTimeout(() => this.start(), 10000);
    });
  }

  _error(msg) {
    if (msg !== this.lastError) this.opts.log(`MQTT: ${msg}, neuer Versuch alle 10 s`);
    this.lastError = msg;
  }

  publish(topic, payload, retain = true) {
    if (!this.connected) return false;
    this.socket.write(publishPacket(topic, typeof payload === 'string' ? payload : JSON.stringify(payload), retain));
    return true;
  }

  stop() {
    this.stopped = true;
    if (this.connected) this.socket.end(Buffer.from([0xe0, 0]));
    else if (this.socket) this.socket.destroy();
  }
}

module.exports = { MqttPublisher, packet, connectPacket, publishPacket };
