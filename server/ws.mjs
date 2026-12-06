// A minimal RFC 6455 WebSocket server endpoint on node:http's 'upgrade' event: the handshake, masked client frames
// (text, fragmented, 7/16/64-bit lengths), unmasked server text frames, ping/pong and the close handshake. No
// extensions, no binary messages (closed with 1003). One Conn per socket:
//   conn.on('message', (text) => ...), conn.on('close', () => ...), conn.send(text), conn.ping(), conn.close(code)
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_MESSAGE = 64 * 1024;   // a client only sends small JSON commands

// Answers the upgrade request; returns the Conn, or null after refusing it.
export function accept(req, socket) {
  const key = req.headers['sec-websocket-key'];
  if (!/websocket/i.test(req.headers.upgrade || '') || !key || req.headers['sec-websocket-version'] !== '13') {
    socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
    return null;
  }
  const acceptKey = crypto.createHash('sha1').update(key + GUID).digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
    `Sec-WebSocket-Accept: ${acceptKey}\r\n\r\n`);
  return new Conn(socket);
}

export class Conn extends EventEmitter {
  constructor(socket) {
    super();
    this.socket = socket;
    this.buf = Buffer.alloc(0);
    this.frags = null;          // Buffers of a fragmented text message, until its FIN frame
    this.closed = false;
    this.lastSeen = Date.now(); // any frame from the client (pongs included) keeps it alive
    socket.setNoDelay(true);
    socket.on('data', (d) => this.onData(d));
    socket.on('close', () => this.finish());
    socket.on('error', () => this.finish());
  }

  // Bytes queued in the socket that the network has not taken yet (a slow client backs up here).
  get backlog() { return this.socket.writableLength; }

  send(text) { if (!this.closed) this.socket.write(frame(0x1, Buffer.from(text, 'utf8'))); }
  ping() { if (!this.closed) this.socket.write(frame(0x9, Buffer.alloc(0))); }

  close(code = 1000) {
    if (this.closed) return;
    const p = Buffer.alloc(2);
    p.writeUInt16BE(code);
    this.socket.end(frame(0x8, p));
    this.finish();
  }

  finish() {
    if (this.closed) return;
    this.closed = true;
    this.socket.destroySoon();
    this.emit('close');
  }

  onData(d) {
    this.lastSeen = Date.now();
    this.buf = this.buf.length ? Buffer.concat([this.buf, d]) : d;
    for (;;) {
      const f = parseFrame(this.buf);
      if (!f) return;                      // wait for the rest of the frame
      if (f.error) { this.close(f.error); return; }
      this.buf = this.buf.subarray(f.size);
      this.onFrame(f);
      if (this.closed) return;
    }
  }

  onFrame({ fin, op, payload }) {
    if (op === 0x8) { this.close(1000); return; }
    if (op === 0x9) { this.socket.write(frame(0xA, payload)); return; }
    if (op === 0xA) return;
    if (op === 0x2) { this.close(1003); return; }
    if (op === 0x1) {
      if (this.frags) { this.close(1002); return; }
      this.frags = [payload];
    } else if (op === 0x0) {
      if (!this.frags) { this.close(1002); return; }
      this.frags.push(payload);
    } else { this.close(1002); return; }
    const size = this.frags.reduce((s, b) => s + b.length, 0);
    if (size > MAX_MESSAGE) { this.close(1009); return; }
    if (!fin) return;
    const text = Buffer.concat(this.frags).toString('utf8');
    this.frags = null;
    this.emit('message', text);
  }
}

// One frame from the head of `b`: { fin, op, payload, size } | null (incomplete) | { error: close code }.
function parseFrame(b) {
  if (b.length < 2) return null;
  const fin = !!(b[0] & 0x80), op = b[0] & 0x0f, masked = !!(b[1] & 0x80);
  if (b[0] & 0x70) return { error: 1002 };              // no extension negotiated: RSV bits must be 0
  if (!masked) return { error: 1002 };                   // clients must mask
  let len = b[1] & 0x7f, at = 2;
  if (op >= 0x8 && (len > 125 || !fin)) return { error: 1002 };   // control frames: short and whole
  if (len === 126) { if (b.length < 4) return null; len = b.readUInt16BE(2); at = 4; }
  else if (len === 127) {
    if (b.length < 10) return null;
    const big = b.readBigUInt64BE(2);
    if (big > BigInt(MAX_MESSAGE)) return { error: 1009 };
    len = Number(big); at = 10;
  }
  if (len > MAX_MESSAGE) return { error: 1009 };
  if (b.length < at + 4 + len) return null;
  const mask = b.subarray(at, at + 4), payload = Buffer.from(b.subarray(at + 4, at + 4 + len));
  for (let i = 0; i < len; i++) payload[i] ^= mask[i & 3];
  return { fin, op, payload, size: at + 4 + len };
}

// A whole unmasked server frame.
function frame(op, payload) {
  const n = payload.length;
  const head = n < 126 ? Buffer.from([0x80 | op, n])
    : n < 65536 ? Buffer.from([0x80 | op, 126, n >> 8, n & 255])
    : Buffer.concat([Buffer.from([0x80 | op, 127]), u64(n)]);
  return Buffer.concat([head, payload]);
}

function u64(n) { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(n)); return b; }
