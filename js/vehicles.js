// Vehicles: drivable cars parked along the roads. The driver simulates the car and shares it through presence;
// everyone else just shows it. Passengers ride in the other seats. Bullets damage cars, wrecks explode.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, clamp, damp, dampAngle, angDiff } from './util.js?v=1796876081';

export const VTYPES = {
  sedan: { name: '세단', seats: 4, max: 27, acc: 8.5, hp: 380, len: 4.3, wid: 1.8, hgt: 1.45, colors: [0x8a1e1e, 0x1e3a6a, 0xc8c8c4, 0x2a2c2e, 0x4a5a3a] },
  buggy: { name: '버기', seats: 2, max: 25, acc: 11, hp: 260, len: 3.0, wid: 1.7, hgt: 1.3, colors: [0xd8a028, 0xc84a1e, 0x3a6a2a] },
  pickup: { name: '픽업트럭', seats: 4, max: 24, acc: 7.5, hp: 480, len: 4.9, wid: 1.95, hgt: 1.75, colors: [0x5a4a32, 0x2a3a4a, 0x7a7a74, 0x6a1e1e] },
};
const SEATS = [[-0.42, 0.15], [0.42, 0.15], [-0.42, -0.85], [0.42, -0.85]]; // local x, z (driver = 0, left-hand drive)
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ');

function box(w, h, d, x, y, z, color, r = 0.06) {
  const g = new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3)); g.translate(x, y, z);
  const c = new THREE.Color(color); const n = g.attributes.position.count; const a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g.index ? g.toNonIndexed() : g;
}
const bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.35 });
const glassMat = new THREE.MeshStandardMaterial({ color: 0x1a232c, roughness: 0.08, metalness: 0.8, transparent: true, opacity: 0.78 });
const wheelGeo = (() => { const g = new THREE.CylinderGeometry(0.36, 0.36, 0.26, 16); g.rotateZ(Math.PI / 2); return g; })();
const hubGeo = (() => { const g = new THREE.CylinderGeometry(0.17, 0.17, 0.27, 10); g.rotateZ(Math.PI / 2); return g; })();
const wheelMat = new THREE.MeshStandardMaterial({ color: 0x18181a, roughness: 0.9 });
const hubMat = new THREE.MeshStandardMaterial({ color: 0x9a9ea4, roughness: 0.35, metalness: 0.8 });

export function vehicleModel(type, color) {
  const T = VTYPES[type], L = T.len, W = T.wid; const dark = new THREE.Color(color).multiplyScalar(0.55).getHex();
  const parts = []; const glass = [];
  if (type === 'sedan') {
    parts.push(box(W, 0.55, L, 0, 0.62, 0, color, 0.12), box(W - 0.12, 0.5, L * 0.48, 0, 1.12, -0.25, color, 0.14));
    glass.push(box(W - 0.1, 0.42, 0.06, 0, 1.12, L * 0.24 - 0.22 + 0.03, 0), box(W - 0.1, 0.4, 0.06, 0, 1.12, -0.25 - L * 0.24 + 0.02, 0), box(0.04, 0.36, L * 0.44, -W / 2 + 0.05, 1.13, -0.25, 0), box(0.04, 0.36, L * 0.44, W / 2 - 0.05, 1.13, -0.25, 0));
    parts.push(box(W - 0.2, 0.12, 0.08, 0, 0.55, L / 2, 0x1a1a1a), box(W - 0.2, 0.12, 0.08, 0, 0.55, -L / 2, 0x1a1a1a));
    for (const s of [-1, 1]) { parts.push(box(0.3, 0.1, 0.05, s * (W / 2 - 0.25), 0.72, L / 2 + 0.01, 0xf2f2e0, 0.03), box(0.3, 0.1, 0.05, s * (W / 2 - 0.25), 0.72, -L / 2 - 0.01, 0xc81e1e, 0.03)); }
  } else if (type === 'buggy') {
    parts.push(box(W * 0.8, 0.3, L, 0, 0.55, 0, dark, 0.08), box(W * 0.75, 0.35, 0.8, 0, 0.8, L / 2 - 0.45, color, 0.1));
    for (const s of [-1, 1]) { parts.push(box(0.06, 1.0, 0.06, s * W * 0.36, 1.15, 0.25, 0x222222, 0.02), box(0.06, 1.0, 0.06, s * W * 0.36, 1.15, -0.9, 0x222222, 0.02)); }
    parts.push(box(W * 0.78, 0.06, 1.3, 0, 1.65, -0.32, 0x222222, 0.02), box(W * 0.6, 0.35, 0.6, 0, 0.85, -L / 2 + 0.35, 0x2a2a2a, 0.08));
    for (const s of [-1, 1]) parts.push(box(0.5, 0.25, 0.4, s * 0.38, 0.78, -0.3, 0x1e1e1e, 0.08));
  } else {
    parts.push(box(W, 0.6, L, 0, 0.72, 0, color, 0.1), box(W - 0.1, 0.62, L * 0.36, 0, 1.33, L * 0.08, color, 0.12));
    glass.push(box(W - 0.1, 0.48, 0.06, 0, 1.36, L * 0.08 + L * 0.18 + 0.02, 0), box(0.04, 0.42, L * 0.32, -W / 2 + 0.05, 1.36, L * 0.08, 0), box(0.04, 0.42, L * 0.32, W / 2 - 0.05, 1.36, L * 0.08, 0));
    for (const s of [-1, 1]) parts.push(box(0.08, 0.35, L * 0.42, s * (W / 2 - 0.04), 1.2, -L * 0.28, dark, 0.03));
    parts.push(box(W - 0.2, 0.12, 0.08, 0, 0.6, L / 2, 0x1a1a1a), box(W, 0.35, 0.08, 0, 1.2, -L / 2 + 0.04, dark, 0.03));
    for (const s of [-1, 1]) parts.push(box(0.3, 0.1, 0.05, s * (W / 2 - 0.25), 0.86, L / 2 + 0.01, 0xf2f2e0, 0.03));
  }
  const g = new THREE.Group();
  const body = new THREE.Mesh(mergeGeometries(parts), bodyMat); body.castShadow = true; body.receiveShadow = true; g.add(body);
  if (glass.length) { const gm = new THREE.Mesh(mergeGeometries(glass.map((x) => { x.deleteAttribute('color'); return x; })), glassMat); g.add(gm); }
  const wheels = [];
  const wx = W / 2 - (type === 'buggy' ? -0.05 : 0.1), wz = L / 2 - (type === 'buggy' ? 0.45 : 0.72);
  for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
    const piv = new THREE.Group(); piv.position.set(sx * wx, 0.36, sz * wz);
    const w = new THREE.Mesh(wheelGeo, wheelMat); w.castShadow = true; const h = new THREE.Mesh(hubGeo, hubMat); w.add(h);
    piv.add(w); g.add(piv); wheels.push({ piv, w, front: sz > 0 });
  }
  return { group: g, wheels };
}

export class Vehicles {
  constructor(game) { this.g = game; this.list = []; }
  clear() { for (const v of this.list) this.g.scene.remove(v.group); this.list = []; }
  // deterministic spawns along roads (and a few in towns), same on every client
  spawn(seed) {
    this.clear();
    const W = this.g.world, rng = mulberry32((seed | 0) ^ 0x51ab);
    const roads = W.roads; let tries = 0;
    while (this.list.length < 34 && tries++ < 900) {
      const r = roads[Math.floor(rng() * roads.length)]; if (!r || r.length < 2) continue;
      const i = Math.floor(rng() * (r.length - 1)); const a = r[i], b = r[i + 1];
      const t = rng(); let x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
      const dx = b[0] - a[0], dz = b[1] - a[1], dl = Math.hypot(dx, dz) || 1; const side = rng() < 0.5 ? -1 : 1;
      x += (-dz / dl) * side * 4.2; z += (dx / dl) * side * 4.2;
      if (W.heightAt(x, z) < 0.8) continue;
      if (this.list.some((v) => Math.hypot(v.x - x, v.z - z) < 60)) continue;
      const p = new THREE.Vector3(x, W.groundAt(x, z, 999, 1.5), z); const q = p.clone(); q.y += 0.3; W.collide(q, 1.6, 1.4); if (q.distanceTo(new THREE.Vector3(x, q.y, z)) > 0.05) continue;
      const types = ['sedan', 'sedan', 'pickup', 'buggy']; const type = types[Math.floor(rng() * types.length)]; const T = VTYPES[type];
      const yaw = Math.atan2(dx, dz) + (rng() < 0.5 ? Math.PI : 0) + (rng() - 0.5) * 0.25;
      this.add(type, T.colors[Math.floor(rng() * T.colors.length)], x, p.y, z, yaw);
    }
  }
  add(type, color, x, y, z, yaw) {
    const T = VTYPES[type]; const m = vehicleModel(type, color);
    const v = { id: this.list.length, type, T, group: m.group, wheels: m.wheels, x, y, z, yaw, pitch: 0, roll: 0, spd: 0, vy: 0, steer: 0, hp: T.hp, fuel: 60 + (this.list.length * 37) % 40, seats: new Array(T.seats).fill(null), dead: false, tgt: null, lastNet: 0, spin: 0 };
    this.g.scene.add(m.group); this.list.push(v); this.place(v); return v;
  }
  place(v) {
    _e.set(v.pitch, v.yaw, v.roll); v.group.quaternion.setFromEuler(_e); v.group.position.set(v.x, v.y, v.z);
    for (const w of v.wheels) { if (w.front) w.piv.rotation.y = v.steer * 0.5; w.w.rotation.x = v.spin; }
  }
  seatPos(v, s, out) {
    const [lx, lz] = SEATS[s] || SEATS[0]; _v.set(lx, 0.35, lz); _e.set(v.pitch, v.yaw, v.roll); _q.setFromEuler(_e); _v.applyQuaternion(_q);
    return out.set(v.x + _v.x, v.y + _v.y, v.z + _v.z);
  }
  nearest(p, r = 3.2) { let best = null, bd = r; for (const v of this.list) { if (v.dead) continue; const d = Math.hypot(v.x - p.x, v.z - p.z); if (d < bd && Math.abs(v.y - p.y) < 2.5) { bd = d; best = v; } } return best; }
  freeSeat(v, myId) { const now = performance.now(); for (let s = 0; s < v.seats.length; s++) { const o = v.seats[s]; if (!o || o.id === myId || now - o.t > 1500) return s; } return -1; }
  occupy(v, s, id) { v.seats[s] = { id, t: performance.now() }; }

  // ---- driver physics (runs on the driver's machine) ----
  drive(v, dt, inp) {
    const W = this.g.world, T = v.T;
    const thr = inp.fwd, steerIn = inp.side, hb = inp.brake, boost = inp.boost && v.fuel > 0;
    const onRoad = W.roadDist2 ? W.roadDist2(v.x, v.z) < 36 : true;
    const vmax = T.max * (onRoad ? 1 : 0.78) * (boost ? 1.18 : 1);
    if (v.fuel <= 0 || v.dead) { v.spd = damp(v.spd, 0, 1.2, dt); }
    else if (thr > 0) v.spd += (v.spd < 0 ? 16 : T.acc * (boost ? 1.35 : 1) * (1 - Math.max(0, v.spd) / vmax)) * dt;
    else if (thr < 0) v.spd -= (v.spd > 0.5 ? 18 : 5) * dt;
    else v.spd -= Math.sign(v.spd) * Math.min(Math.abs(v.spd), (1.5 + 0.012 * v.spd * v.spd) * dt);
    if (hb) v.spd = damp(v.spd, 0, 1.6, dt);
    v.spd = clamp(v.spd, -9, vmax);
    v.fuel = Math.max(0, v.fuel - Math.abs(v.spd) * dt * 0.0045 * (boost ? 1.8 : 1));
    v.steer = damp(v.steer, steerIn, 5, dt);
    const delta = v.steer * 0.55 * (1 - Math.min(0.72, Math.abs(v.spd) / 34)); // less wheel angle at speed
    const turn = (v.spd * Math.tan(delta)) / (T.len * 0.62) * (hb ? 1.45 : 1);
    v.yaw += turn * dt * (v.airT > 0.15 ? 0.2 : 1);
    // move + collide with buildings/props
    const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
    let nx = v.x + fx * v.spd * dt, nz = v.z + fz * v.spd * dt;
    let hit = 0;
    for (const off of [T.len * 0.32, -T.len * 0.32]) {
      const p = _v.set(nx + fx * off, v.y + 0.5, nz + fz * off); const ox = p.x, oz = p.z; W.collide(p, T.wid * 0.55, 1.2);
      const ddx = p.x - ox, ddz = p.z - oz; if (ddx || ddz) { nx += ddx; nz += ddz; hit = Math.max(hit, Math.hypot(ddx, ddz)); }
    }
    if (hit > 0.02) { const imp = Math.abs(v.spd); if (imp > 7) this.damage(v, (imp - 7) * 9, null, true); v.spd *= -0.25; }
    v.x = nx; v.z = nz;
    // suspension: sample ground at the 4 corners
    const L2 = T.len * 0.38, W2 = T.wid * 0.42; const rx = Math.cos(v.yaw), rz = -Math.sin(v.yaw);
    const gh = (a, b) => { const x = v.x + fx * a + rx * b, z = v.z + fz * a + rz * b; return Math.max(W.groundAt(x, z, v.y + 1.4, 0.3), W.heightAt(x, z) < -1 ? -1.4 : -99); };
    const hf = (gh(L2, -W2) + gh(L2, W2)) / 2, hbk = (gh(-L2, -W2) + gh(-L2, W2)) / 2, hl = (gh(L2, -W2) + gh(-L2, -W2)) / 2, hr = (gh(L2, W2) + gh(-L2, W2)) / 2;
    const gy = (hf + hbk) / 2;
    if (v.y > gy + 0.25) { v.vy -= 18 * dt; v.y += v.vy * dt; v.airT = (v.airT || 0) + dt; if (v.y < gy) { if (v.vy < -9) this.damage(v, (-v.vy - 9) * 10, null, true); v.y = gy; v.vy = 0; } }
    else { const ny = damp(v.y, gy, 14, dt); v.vy = (ny - v.y) / Math.max(dt, 1e-3); if (v.vy > 0) v.vy *= 0.9; v.y = ny; v.airT = 0; v.pitch = dampAngle(v.pitch, -Math.atan2(hf - hbk, L2 * 2), 10, dt); v.roll = dampAngle(v.roll, Math.atan2(hl - hr, W2 * 2) * -1, 10, dt); }
    v.spin += (v.spd / 0.36) * dt;
    // water: engine floods
    if (W.heightAt(v.x, v.z) < -1.2) { v.spd *= Math.pow(0.15, dt); if (W.heightAt(v.x, v.z) < -2.2) { v.y = Math.max(v.y - dt * 0.6, -3.2); v.fuel = 0; } }
    this.place(v);
  }
  // damage from bullets/crashes; the wreck explosion is announced by whoever finishes it
  damage(v, dmg, from, local) {
    if (v.dead) return; v.hp -= dmg;
    if (v.hp <= 0) { v.hp = 0; this.g.emit('vb', v.id, from || ''); this.boom(v, from); }
    else if (!local) this.g.emit('vd', v.id, Math.round(dmg));
  }
  boom(v, from) {
    if (v.dead) return; v.dead = true; v.spd = 0;
    v.group.traverse((o) => { if (o.material && o.material === bodyMat) { o.material = bodyMat.clone(); o.material.color = new THREE.Color(0x2a2522); o.material.vertexColors = false; } });
    this.g.explode(v.x, v.y + 0.8, v.z, from || 'vehicle');
    this.g.fx.smokeGrenade(v.x, v.y + 1, v.z, 12);
  }
  // remote driver's state from presence: [id, x, y, z, yaw, pitch, roll, spd, hp, fuel, steer]
  remote(arr, peer) {
    const v = this.list[arr[0] | 0]; if (!v || v.mine) return;
    v.tgt = { x: arr[1] / 10, y: arr[2] / 10, z: arr[3] / 10, yaw: arr[4] / 100, pitch: arr[5] / 100, roll: arr[6] / 100 };
    v.spd = arr[7] / 10; if (arr[8] < v.hp) v.hp = arr[8]; v.fuel = arr[9]; v.steer = (arr[10] || 0) / 100; v.lastNet = performance.now(); v.driverPeer = peer;
  }
  pack(v) { return [v.id, Math.round(v.x * 10), Math.round(v.y * 10), Math.round(v.z * 10), Math.round(v.yaw * 100), Math.round(v.pitch * 100), Math.round(v.roll * 100), Math.round(v.spd * 10), Math.round(v.hp), Math.round(v.fuel), Math.round(v.steer * 100)]; }
  update(dt) {
    for (const v of this.list) {
      if (v.mine) continue;
      if (v.tgt) {
        const k = Math.min(1, dt * 12); const lead = v.spd * dt; // small extrapolation
        v.x += (v.tgt.x + Math.sin(v.tgt.yaw) * lead - v.x) * k; v.y += (v.tgt.y - v.y) * k; v.z += (v.tgt.z + Math.cos(v.tgt.yaw) * lead - v.z) * k;
        v.yaw = v.yaw + angDiff(v.yaw, v.tgt.yaw) * k; v.pitch += (v.tgt.pitch - v.pitch) * k; v.roll += (v.tgt.roll - v.roll) * k;
        v.spin += (v.spd / 0.36) * dt; this.place(v);
        if (performance.now() - v.lastNet > 1500) { v.tgt = null; v.spd = 0; v.driverPeer = null; }
      }
    }
  }
  // bullet ray vs car boxes (oriented); returns { t (0..1 of segment), v }
  rayHit(ax, ay, az, bx, by, bz) {
    let best = null;
    for (const v of this.list) {
      if (v.dead) continue;
      if (Math.min(Math.abs(v.x - ax), Math.abs(v.x - bx)) > 6 && Math.sign(v.x - ax) === Math.sign(v.x - bx)) continue;
      if (Math.min(Math.abs(v.z - az), Math.abs(v.z - bz)) > 6 && Math.sign(v.z - az) === Math.sign(v.z - bz)) continue;
      const c = Math.cos(-v.yaw), s = Math.sin(-v.yaw);
      const loc = (x, y, z) => { const dx = x - v.x, dz = z - v.z; return [dx * c + dz * s, y - v.y, -dx * s + dz * c]; };
      const A = loc(ax, ay, az), B = loc(bx, by, bz); const hw = v.T.wid / 2, hl = v.T.len / 2;
      let t0 = 0, t1 = 1; const lo = [-hw, 0.2, -hl], hi = [hw, v.T.hgt * 0.82, hl]; let ok = true;
      for (let k = 0; k < 3 && ok; k++) { const d = B[k] - A[k]; if (Math.abs(d) < 1e-9) { if (A[k] < lo[k] || A[k] > hi[k]) ok = false; continue; } let u0 = (lo[k] - A[k]) / d, u1 = (hi[k] - A[k]) / d; if (u0 > u1) [u0, u1] = [u1, u0]; t0 = Math.max(t0, u0); t1 = Math.min(t1, u1); if (t0 > t1) ok = false; }
      if (ok && (!best || t0 < best.t)) best = { t: t0, v };
    }
    return best;
  }
}
