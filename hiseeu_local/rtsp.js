'use strict';
// Kleiner RTSP-Sender: verpackt fertige H.265-Bilder und AAC-Ton in RTP und schickt sie an mediamtx.
// Ersetzt ffmpeg, weil hier die Zeitstempel der Kamera erhalten bleiben.
const net = require('net');
const crypto = require('crypto');

const MAX_RTP = 1400;

// Annex-B in einzelne NAL-Einheiten zerlegen (ohne Startcodes)
function splitNals(buf) {
  const starts = [];
  for (let i = 0; i + 2 < buf.length; i++) {
    if (buf[i + 2] > 1) { i += 2; continue; }
    if (buf[i] === 0 && buf[i + 1] === 0 && buf[i + 2] === 1) { starts.push(i); i += 2; }
  }
  return starts.map((s, n) => {
    let end = n + 1 < starts.length ? starts[n + 1] : buf.length;
    while (end > s + 3 && buf[end - 1] === 0) end -= 1; // Fuellnullen und die 0 vor 00 00 01
    return buf.subarray(s + 3, end);
  }).filter((nal) => nal.length > 2);
}

const nalType = (nal) => (nal[0] >> 1) & 0x3f;

// RFC 7798: kleine NALs einzeln, grosse als Fragmentation Units (Typ 49)
function packetizeH265(nal, max = MAX_RTP) {
  if (nal.length <= max) return [nal];
  const out = [];
  const h0 = (nal[0] & 0x81) | (49 << 1);
  const type = nalType(nal);
  for (let pos = 2; pos < nal.length; pos += max - 3) {
    const part = nal.subarray(pos, pos + max - 3);
    const last = pos + part.length >= nal.length;
    out.push(Buffer.concat([Buffer.from([h0, nal[1], (pos === 2 ? 0x80 : 0) | (last ? 0x40 : 0) | type]), part]));
  }
  return out;
}

const RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];

// ADTS-Frames (AAC mit eigenem Kopf) auspacken
function splitAdts(buf) {
  const frames = [];
  for (let off = 0; off + 7 <= buf.length && buf[off] === 0xff && (buf[off + 1] & 0xf0) === 0xf0;) {
    const len = ((buf[off + 3] & 3) << 11) | (buf[off + 4] << 3) | (buf[off + 5] >> 5);
    const head = buf[off + 1] & 1 ? 7 : 9;
    if (len <= head || off + len > buf.length) break;
    frames.push({
      objectType: ((buf[off + 2] >> 6) & 3) + 1,
      rateIndex: (buf[off + 2] >> 2) & 0x0f,
      channels: ((buf[off + 2] & 1) << 2) | (buf[off + 3] >> 6),
      data: buf.subarray(off + head, off + len),
    });
    off += len;
  }
  return frames;
}

function buildSdp(params, audio) {
  const b64 = (n) => n.toString('base64');
  const lines = ['v=0', 'o=- 0 0 IN IP4 127.0.0.1', 's=hiseeu', 'c=IN IP4 127.0.0.1', 't=0 0',
    'm=video 0 RTP/AVP 96', 'a=rtpmap:96 H265/90000',
    `a=fmtp:96 sprop-vps=${b64(params.vps)}; sprop-sps=${b64(params.sps)}; sprop-pps=${b64(params.pps)}`,
    'a=control:trackID=0'];
  if (audio) {
    const cfg = ((audio.objectType << 11) | (audio.rateIndex << 7) | (audio.channels << 3)).toString(16).padStart(4, '0');
    lines.push('m=audio 0 RTP/AVP 97', `a=rtpmap:97 MPEG4-GENERIC/${RATES[audio.rateIndex]}/${audio.channels}`,
      `a=fmtp:97 streamtype=5; profile-level-id=1; mode=AAC-hbr; sizelength=13; indexlength=3; indexdeltalength=3; config=${cfg}`,
      'a=control:trackID=1');
  }
  return `${lines.join('\r\n')}\r\n`;
}

class RtspPublisher {
  constructor({ port, path, onClose }) {
    this.url = `rtsp://127.0.0.1:${port}/${path}`;
    this.port = port;
    this.onClose = onClose;
    this.cseq = 0;
    this.rx = Buffer.alloc(0);
    this.waiting = null;
    this.ready = false;
    this.closed = false;
    this.tracks = [96, 97].map((pt) => ({ pt, seq: crypto.randomInt(65536), ssrc: crypto.randomBytes(4), base: crypto.randomInt(2 ** 31), packets: 0, octets: 0 }));
  }

  _request(method, url, headers = {}, body = '') {
    return new Promise((resolve, reject) => {
      this.waiting = { resolve, reject, method };
      this.cseq += 1;
      const h = { CSeq: this.cseq, 'User-Agent': 'hiseeu-local-ha', ...headers };
      if (this.session) h.Session = this.session;
      if (body) h['Content-Length'] = Buffer.byteLength(body);
      this.socket.write(`${method} ${url} RTSP/1.0\r\n${Object.entries(h).map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\n\r\n${body}`);
    });
  }

  _onData(chunk) {
    this.rx = Buffer.concat([this.rx, chunk]);
    for (;;) {
      if (this.rx.length >= 4 && this.rx[0] === 0x24) { // RTCP von mediamtx, wird nicht gebraucht
        const len = 4 + this.rx.readUInt16BE(2);
        if (this.rx.length < len) return;
        this.rx = this.rx.subarray(len);
        continue;
      }
      const end = this.rx.indexOf('\r\n\r\n');
      if (end < 0) return;
      const head = this.rx.subarray(0, end).toString('latin1');
      const len = Number((/^content-length:\s*(\d+)/im.exec(head) || [])[1] || 0);
      if (this.rx.length < end + 4 + len) return;
      this.rx = this.rx.subarray(end + 4 + len);
      const session = (/^session:\s*([^;\r\n]+)/im.exec(head) || [])[1];
      if (session) this.session = session;
      const w = this.waiting;
      this.waiting = null;
      if (!w) continue;
      if (/^RTSP\/1\.0 200/.test(head)) w.resolve();
      else w.reject(new Error(`${w.method}: ${head.split('\r\n')[0]}`));
    }
  }

  async start(params, audio, epoch) {
    this.audio = audio;
    await new Promise((resolve, reject) => {
      this.socket = net.createConnection({ host: '127.0.0.1', port: this.port }, resolve);
      this.socket.setNoDelay(true);
      this.socket.on('data', (c) => this._onData(c));
      this.socket.on('error', reject);
      this.socket.on('close', () => {
        if (this.waiting) this.waiting.reject(new Error('Verbindung beendet'));
        this.ready = false;
        clearInterval(this.timer);
        if (!this.closed) { this.closed = true; this.onClose(); }
      });
    });
    await this._request('ANNOUNCE', this.url, { 'Content-Type': 'application/sdp' }, buildSdp(params, audio));
    for (let i = 0; i < (audio ? 2 : 1); i++) {
      await this._request('SETUP', `${this.url}/trackID=${i}`, { Transport: `RTP/AVP/TCP;unicast;interleaved=${i * 2}-${i * 2 + 1};mode=record` });
    }
    await this._request('RECORD', this.url, { Range: 'npt=0.000-' });
    this.epoch = epoch; // Uhrzeit zur Zeit 0 der Zeitachse
    this.ready = true;
    // mediamtx nimmt einen Sender Report erst nach dem ersten RTP-Paket an: ein leerer Bildtrenner (AUD) macht den Anfang
    this._rtp(0, Buffer.from([0x46, 0x01, 0x50]), 0, false);
    this.timer = setInterval(() => this.tracks.forEach((t, i) => t.packets && this._report(i)), 5000);
  }

  // RTCP Sender Report: ordnet der RTP-Zeit beider Spuren dieselbe Uhr zu, damit Bild und Ton
  // auch nach einem Funk-Haenger zusammenpassen
  _report(i) {
    const t = this.tracks[i];
    const now = Date.now();
    const rate = i === 0 ? 90000 : RATES[this.audio.rateIndex];
    const b = Buffer.alloc(32);
    b[0] = 0x24;
    b[1] = i * 2 + 1;
    b.writeUInt16BE(28, 2);
    b[4] = 0x80;
    b[5] = 200;
    b.writeUInt16BE(6, 6);
    t.ssrc.copy(b, 8);
    b.writeUInt32BE(Math.floor(now / 1000) + 2208988800, 12);
    b.writeUInt32BE(Math.floor(((now % 1000) / 1000) * 2 ** 32), 16);
    b.writeUInt32BE((t.base + Math.round(((now - this.epoch) * rate) / 1000)) % 2 ** 32, 20);
    b.writeUInt32BE(t.packets, 24);
    b.writeUInt32BE(t.octets % 2 ** 32, 28);
    this.socket.write(b);
  }

  _rtp(track, payload, ts, marker) {
    const t = this.tracks[track];
    const h = Buffer.alloc(16);
    h[0] = 0x24;
    h[1] = track * 2;
    h.writeUInt16BE(12 + payload.length, 2);
    h[4] = 0x80;
    h[5] = (marker ? 0x80 : 0) | t.pt;
    h.writeUInt16BE(t.seq, 6);
    t.seq = (t.seq + 1) & 0xffff;
    t.packets += 1;
    t.octets += payload.length;
    h.writeUInt32BE((t.base + Math.round(ts)) % 2 ** 32, 8);
    t.ssrc.copy(h, 12);
    this.socket.write(h);
    this.socket.write(payload);
    if (t.packets === 1) this._report(track);
  }

  video(nals, ms) {
    if (!this.ready) return;
    this.socket.cork();
    nals.forEach((nal, n) => {
      const parts = packetizeH265(nal);
      parts.forEach((p, i) => this._rtp(0, p, ms * 90, n === nals.length - 1 && i === parts.length - 1));
    });
    this.socket.uncork();
  }

  audioFrame(data, ms) {
    if (!this.ready || !this.audio) return;
    const head = Buffer.alloc(4);
    head.writeUInt16BE(16, 0);
    head.writeUInt16BE(data.length << 3, 2);
    this._rtp(1, Buffer.concat([head, data]), (ms * RATES[this.audio.rateIndex]) / 1000, true);
  }

  close() {
    clearInterval(this.timer);
    if (this.closed) return;
    this.closed = true;
    this.ready = false;
    if (this.socket && !this.socket.destroyed) {
      if (this.session) this.socket.write(`TEARDOWN ${this.url} RTSP/1.0\r\nCSeq: ${this.cseq + 1}\r\nSession: ${this.session}\r\n\r\n`);
      this.socket.end();
    }
  }
}

module.exports = { RtspPublisher, splitNals, splitAdts, packetizeH265, nalType, buildSdp, RATES };
