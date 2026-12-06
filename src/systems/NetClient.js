// The browser's line to the co-op server (server/server.mjs, message shapes at its top): one WebSocket at
// ws(s)://<this page's host>/ws. Messages are parsed into `inbox` as they arrive and taken once a frame by whatever
// drives the screen (LobbyScene, then NetWorld), so nothing is lost while LoadingScene runs in between. A dropped
// connection arrives as the message { t: 'closed' }. The seat (room code and rejoin token) is kept in this tab's
// sessionStorage, so a reload can take it back (rejoin).

const SEAT_KEY = 'cd_seat';

class NetClient {
  // Online play needs the page served over http(s) by the co-op server: a file:// page has no host to connect to.
  static available() { return typeof location !== 'undefined' && /^https?:$/.test(location.protocol); }
  static url() { return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws'; }

  static savedSeat() { try { return JSON.parse(sessionStorage.getItem(SEAT_KEY) || 'null'); } catch (e) { return null; } }
  static clearSeat() { try { sessionStorage.removeItem(SEAT_KEY); } catch (e) { /* ignore */ } }

  constructor() {
    this.ws = null;
    this.state = 'closed';   // 'connecting' | 'open' | 'closed'
    this.inbox = [];
    this.rtt = null;         // smoothed round trip, ms
    this.pings = new Map();  // ping number → send time
    this.pingN = 0; this.pingT = 0;
  }

  // Opens a fresh socket (dropping any old one) and sends `hello` (create / join / rejoin) once it is open.
  connect(hello) {
    this.close();
    const ws = this.ws = new WebSocket(NetClient.url());
    this.state = 'connecting';
    ws.onopen = () => { this.state = 'open'; this.send(hello); };
    ws.onmessage = (e) => {
      let m;
      try { m = JSON.parse(e.data); } catch (err) { return; }
      if (m.t === 'pong') { this.pong(m.n); return; }
      if (m.t === 'joined') { try { sessionStorage.setItem(SEAT_KEY, JSON.stringify({ code: m.code, token: m.token })); } catch (err) { /* ignore */ } }
      this.inbox.push(m);
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;   // replaced by a newer connect()
      this.ws = null; this.state = 'closed';
      this.inbox.push({ t: 'closed' });
    };
  }

  // Takes back the saved seat on a new connection (after a drop or a reload).
  rejoin() {
    const seat = NetClient.savedSeat();
    if (seat) this.connect({ t: 'rejoin', code: seat.code, token: seat.token });
    return !!seat;
  }

  send(m) { if (this.ws && this.state === 'open') this.ws.send(JSON.stringify(m)); }

  // Every message that arrived since the last call, in order.
  take() { const out = this.inbox; this.inbox = []; return out; }

  // Gives the seat up (the server frees it at once) and closes; the saved seat is forgotten.
  leave() {
    this.send({ t: 'leave' });
    this.close();
    NetClient.clearSeat();
  }

  // Closes without a { t: 'closed' } message (the seat stays saved).
  close() {
    const ws = this.ws;
    this.ws = null; this.state = 'closed';
    if (ws) { ws.onclose = null; ws.close(); }
  }

  // Once a frame: a round-trip ping every CONFIG.net.pingEvery s while connected.
  update(dt) {
    if (this.state !== 'open' || (this.pingT -= dt) > 0) return;
    this.pingT = CONFIG.net.pingEvery;
    this.pings.set(++this.pingN, performance.now());
    this.send({ t: 'ping', n: this.pingN });
  }

  pong(n) {
    const t0 = this.pings.get(n);
    if (t0 == null) return;
    this.pings.clear();   // older ones were lost or overtaken
    const ms = performance.now() - t0;
    this.rtt = this.rtt == null ? ms : this.rtt * 0.7 + ms * 0.3;
  }
}
