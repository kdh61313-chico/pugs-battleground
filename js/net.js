// ===== LAST CIRCLE · networking over the artifact `room` capability =====
// Everything travels in presence (allowed for every admitted viewer):
// each client publishes its own absolute state + a short ring of recent events.
export class Net {
  constructor() {
    this.api = null; this.room = null; this.available = false; this.connected = false;
    this.onPeers = () => {}; this.onStatus = () => {};
    this.myPeer = null; this.unsub = [];
    this.pending = null; this.sending = false; this.lastSize = 0;
  }
  async init() {
    try {
      if (!window.claude || typeof window.claude.use !== 'function') { this.onStatus('offline'); return false; }
      const api = await Promise.race([window.claude.use('room'), new Promise((r) => setTimeout(() => r(null), 12000))]);
      if (!api) { this.onStatus('offline'); return false; }
      this.api = api; this.available = true;
      this.onStatus('ready');
      return true;
    } catch (e) { this.onStatus('offline'); return false; }
  }
  async join(code) {
    if (!this.api) throw new Error('no-room');
    await this.leave();
    const name = 'lc3-' + code.toLowerCase();
    const room = await this.api.join(name);
    this.room = room; this.code = code;
    this.unsub.push(room.onPeers((ch) => {
      for (const p of ch.peers) if (p.sameTab) this.myPeer = p.peer;
      this.onPeers(ch);
    }, (e) => this.onStatus('error:' + e.code)));
    this.unsub.push(room.onConnection((c) => { this.connected = c; this.onStatus(c ? 'connected' : 'reconnecting'); }));
    return room;
  }
  async leave() {
    for (const u of this.unsub) { try { u(); } catch (e) {} }
    this.unsub = [];
    if (this.room) { try { await this.room.leave(); } catch (e) {} }
    this.room = null; this.myPeer = null;
  }
  peers() { return this.room ? this.room.peers() : []; }
  // send whole state object; coalesce while a send is in flight
  send(obj) {
    if (!this.room) return;
    this.pending = obj;
    if (this.sending) return;
    this.flush();
  }
  flush() {
    const obj = this.pending; if (!obj) return;
    this.pending = null; this.sending = true;
    let json = JSON.stringify(obj);
    // keep under 4 KiB: trim event ring, then bots precision
    let guard = 0;
    while (json.length > 3900 && guard++ < 40) {
      if (obj.ev && obj.ev.length > 1) obj.ev.shift();
      else if (obj.b && obj.b.length) obj.b = obj.b.slice(0, obj.b.length - 1);
      else break;
      json = JSON.stringify(obj);
    }
    this.lastSize = json.length;
    const patch = {};
    for (const k in obj) patch[k] = obj[k];
    if (this.prevKeys) for (const k of this.prevKeys) if (!(k in obj)) patch[k] = null;
    this.prevKeys = Object.keys(obj);
    this.room.presence(patch).catch(() => {}).finally(() => { this.sending = false; if (this.pending) this.flush(); });
  }
}

// simple local stand-in (single player practice)
export class LocalNet {
  constructor() { this.available = false; this.myPeer = 'local'; this.onPeers = () => {}; this.onStatus = () => {}; this.state = {}; }
  async join() {}
  async leave() {}
  peers() { return [{ peer: 'local', isMe: true, sameTab: true, presence: this.state, kind: 'viewer', guest: false, updatedAt: Date.now() }]; }
  send(obj) { this.state = obj; }
}

const ALPH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function makeCode() { let s = ''; for (let i = 0; i < 5; i++) s += ALPH[Math.floor(Math.random() * ALPH.length)]; return s; }
export function cleanCode(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8); }

// ===== Peer-to-peer networking for when the page runs outside claude.ai (GitHub Pages, any static host) =====
// Uses Trystero: browsers find each other through free public Nostr relays, then talk directly over WebRTC.
// Same interface as Net: join(code) / leave() / peers() / send(obj) / onPeers(change) / myPeer.
const TRYSTERO_URL = 'https://cdn.jsdelivr.net/npm/trystero@0.27.0/+esm';
const APP_ID = 'last-circle-br.kdh61313-chico.v3';
// Relay fallback: when two browsers can't open a direct WebRTC link (strict NAT, mobile data, company Wi-Fi),
// game state also flows through public MQTT-over-WebSocket brokers. Direct links win whenever they exist.
const MQTT_URL = 'https://cdn.jsdelivr.net/npm/mqtt@5.17.0/dist/mqtt.esm.js';
// Port 443 brokers first: school/office/mobile networks often block the unusual ports (8084, 8884, 8081).
const BROKERS = [
  ['wss://mqtt.eclipseprojects.io:443/mqtt', {}],
  ['wss://public.cloud.shiftr.io:443', { username: 'public', password: 'public' }],
  ['wss://broker.hivemq.com:8884/mqtt', {}],
  ['wss://test.mosquitto.org:8081', {}],
  ['wss://broker.emqx.io:8084/mqtt', {}],
];
export class P2PNet {
  constructor() {
    this.lib = null; this.room = null; this.available = false; this.connected = false; this.p2p = true;
    this.onPeers = () => {}; this.onStatus = () => {};
    this.myPeer = null; this.others = new Map(); this.mine = {};
    this.sending = false; this.pending = null; this.lastSize = 0; this.fireQueued = false; this.joined = []; this.left = [];
  }
  async init() {
    try {
      if (typeof RTCPeerConnection === 'undefined') { this.onStatus('offline'); return false; }
      this.mqLib = import(/* @vite-ignore */ MQTT_URL).catch(() => null); // fetch the relay library in parallel so joining is instant
      this.lib = await import(/* @vite-ignore */ TRYSTERO_URL);
      this.available = true; this.onStatus('ready');
      return true;
    } catch (e) { console.warn('p2p init failed', e); this.onStatus('offline'); return false; }
  }
  async join(code) {
    await this.leave();
    const room = this.lib.joinRoom({
      appId: APP_ID, identity: 'none',
      rtcConfig: { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }, { urls: 'stun:stun.cloudflare.com:3478' },
        { urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443', 'turns:openrelay.metered.ca:443?transport=tcp'], username: 'openrelayproject', credential: 'openrelayproject' }] },
    }, 'lc3-' + code.toLowerCase());
    this.room = room; this.code = code;
    const act = room.makeAction('st');
    this.sendSt = (data, target) => act.send(data, target ? { target } : undefined);
    act.onMessage((data, ctx) => {
      const id = typeof ctx === 'string' ? ctx : ctx && ctx.peerId;
      if (!id || !data || typeof data !== 'object') return;
      this.lastRtc.set(id, Date.now());
      this.deliver(id, data);
    });
    this.lastRtc = new Map(); this.relayPeers = new Map(); this.relaySeq = 0; this.relaySeen = new Map(); this.heardBy = new Map();
    room.onPeerJoin((c) => {

      const id = typeof c === 'string' ? c : c.peerId;
      this.connected = true; this.onStatus('connected');
      if (this.mine && this.sendSt) this.sendSt(this.mine, id); // late joiner gets our state right away
    });
    room.onPeerLeave((c) => {
      const id = typeof c === 'string' ? c : c.peerId;
      const p = this.others.get(id); if (p) { this.others.delete(id); this.left.push(p); this.fire(); }
    });
    if (room.onError) room.onError((e) => { if (e && (e.code === 'relay-failed')) this.onStatus('error:relay'); });
    try { const self = await room.getSelf(); this.myPeer = self.peerId; } catch (e) { this.myPeer = 'me-' + Math.random().toString(36).slice(2, 10); }
    this.connected = true; this.onStatus('connected');
    this.fire();
    this.startRelay(code);
    return room;
  }
  deliver(id, data) {
    const known = this.others.has(id);
    const p = { peer: id, by: null, isMe: false, sameTab: false, kind: 'viewer', guest: false, presence: data, updatedAt: Date.now() };
    this.others.set(id, p);
    if (!known) { this.joined.push(p); this.connected = true; this.onStatus('connected'); }
    this.fire();
  }
  // ---- MQTT relay ----
  async startRelay(code) {
    const myRoom = this.room;
    try {
      const lib = (await this.mqLib) || await import(/* @vite-ignore */ MQTT_URL); const connect = lib.connect || (lib.default && lib.default.connect);
      if (this.room !== myRoom || !connect) return;
      this.topic = 'lastcircle/' + APP_ID + '/' + code.toLowerCase();
      this.mq = BROKERS.map(([url, auth]) => {
        const c = connect(url, { clientId: 'lc_' + Math.random().toString(36).slice(2, 12), clean: true, connectTimeout: 7000, reconnectPeriod: 3000, keepalive: 30, ...auth });
        c.on('connect', () => { c.subscribe(this.topic); this.relayHello(); });
        c.on('message', (t, buf) => this.onRelay(buf));
        c.on('error', () => {});
        return c;
      });
      this.relayTimer = setInterval(() => this.relayTick(), 1000);
    } catch (e) { console.warn('relay unavailable', e); }
  }
  relayPub(obj) {
    if (!this.mq) return; const msg = JSON.stringify(obj);
    for (const c of this.mq) if (c.connected) { try { c.publish(this.topic, msg, { qos: 0 }); } catch (e) {} }
  }
  rtcHeard() { const now = Date.now(), out = []; for (const [id, t] of this.lastRtc) if (now - t < 2500) out.push(id); return out; }
  relayHello() { this.relayPub({ f: this.myPeer, s: ++this.relaySeq, hb: 1, r: this.rtcHeard() }); }
  // relay is needed for a peer unless BOTH directions of the direct link work (they hear us and we hear them)
  relayNeeded() { const now = Date.now(); for (const [id, t] of this.relayPeers) if (now - t < 8000 && (!(now - (this.lastRtc.get(id) || 0) < 2500) || !this.heardBy.get(id))) return true; return false; }
  status() { const now = Date.now(); let direct = 0, relay = 0; for (const id of this.others.keys()) { if (now - (this.lastRtc.get(id) || 0) < 3000) direct++; else relay++; } return { brokers: this.mq ? this.mq.filter((c) => c.connected).length : 0, total: BROKERS.length, direct, relay }; }
  onRelay(buf) {
    let m; try { m = JSON.parse(typeof buf === 'string' ? buf : new TextDecoder().decode(buf)); } catch (e) { return; }
    if (!m || !m.f || m.f === this.myPeer) return;
    const last = this.relaySeen.get(m.f) || 0; if (m.s <= last && m.s > last - 1e6) return; // duplicate from another broker / old
    this.relaySeen.set(m.f, m.s);
    const isNew = !this.relayPeers.has(m.f) || Date.now() - this.relayPeers.get(m.f) > 8000;
    this.relayPeers.set(m.f, Date.now());
    if (Array.isArray(m.r)) this.heardBy.set(m.f, m.r.includes(this.myPeer));
    if (isNew) { this.relayHello(); if (this.mine) this.relayPub({ f: this.myPeer, s: ++this.relaySeq, d: this.mine }); }
    if (m.d && !(Date.now() - (this.lastRtc.get(m.f) || 0) < 1500)) { this.viaRelay = true; this.deliver(m.f, m.d); }
  }
  relayTick() {
    if (!this.room) return; const now = Date.now();
    this.relayHello();
    // peers that only existed through the relay and went quiet are gone
    for (const [id, t] of this.relayPeers) if (now - t > 12000) { this.relayPeers.delete(id); if (now - (this.lastRtc.get(id) || 0) > 12000) { const p = this.others.get(id); if (p) { this.others.delete(id); this.left.push(p); this.fire(); } } }
    if (this.relayNeeded() && this.mine && now - (this.relayLastSend || 0) > 900) { this.relayLastSend = now; this.relayPub({ f: this.myPeer, s: ++this.relaySeq, d: this.mine }); }
  }
  fire() {
    if (this.fireQueued) return; this.fireQueued = true;
    queueMicrotask(() => {
      this.fireQueued = false;
      const peers = this.peers(); const joined = this.joined, left = this.left; this.joined = []; this.left = [];
      try { this.onPeers({ peers, joined, left, updated: [] }); } catch (e) { console.error(e); }
    });
  }
  async leave() {
    if (this.relayTimer) clearInterval(this.relayTimer); this.relayTimer = null;
    if (this.mq) { for (const c of this.mq) { try { c.end(true); } catch (e) {} } this.mq = null; }
    if (this.relayPeers) this.relayPeers.clear();
    if (this.room) { try { await this.room.leave(); } catch (e) {} }
    this.room = null; this.others.clear(); this.sendSt = null;
  }
  peers() {
    if (!this.room) return [];
    const me = { peer: this.myPeer, by: null, isMe: true, sameTab: true, kind: 'viewer', guest: false, presence: this.mine, updatedAt: Date.now() };
    return [me, ...this.others.values()];
  }
  send(obj) {
    if (!this.room || !this.sendSt) return;
    this.mine = obj; this.pending = obj;
    if (this.sending) return;
    this.flush();
  }
  flush() {
    const obj = this.pending; if (!obj) return; this.pending = null;
    if (this.relayNeeded()) { const now = Date.now(); if (now - (this.relayLastSend || 0) > 80) { this.relayLastSend = now; this.relayPub({ f: this.myPeer, s: ++this.relaySeq, d: obj }); } else { this.relayDirty = obj; if (!this.relayT2) this.relayT2 = setTimeout(() => { this.relayT2 = null; const o = this.relayDirty; this.relayDirty = null; if (o && this.room) { this.relayLastSend = Date.now(); this.relayPub({ f: this.myPeer, s: ++this.relaySeq, d: o }); } }, 85); } }
    if (!this.others.size) return; // nobody to talk to yet; state is resent on join
    this.sending = true;
    let p;
    try { p = this.sendSt(obj); } catch (e) { p = null; }
    Promise.resolve(p).catch(() => {}).finally(() => { this.sending = false; if (this.pending) this.flush(); });
  }
}
