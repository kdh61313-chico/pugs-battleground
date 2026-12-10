// Locker: crate opening (roulette reveal), wardrobe with live character preview, career stats.
import * as THREE from 'three';
import { Character } from './models.js?v=1796876081';
import { RARITY, SKIN_LIST, SKINS_BY_ID, CRATES, openCrate, saveProfile, parseOutfit, outfitCode } from './skins.js?v=1796876081';
import { PLAYER_COLORS } from './data.js?v=1796876081';
import { escapeHtml } from './util.js?v=1796876081';

const $ = (id) => document.getElementById(id);
const hex = (c) => '#' + c.toString(16).padStart(6, '0');
const TYPE_NAME = { top: '상의', pants: '하의', hat: '모자', gun: '총기 스킨' };

export class Locker {
  constructor(game) {
    this.g = game; this.tab = 'crate'; this.busy = false;
    const el = document.createElement('div'); el.id = 'locker'; el.className = 'ov';
    el.innerHTML = `<div class="box lk">
      <div class="lkHead"><h2>보관함</h2><div class="coins"><i></i><b id="lkCoins">0</b> 코인</div><button class="btn" id="lkClose">닫기 ✕</button></div>
      <div class="lkTabs"><button data-t="crate">상자 열기</button><button data-t="ward">옷장</button><button data-t="stats">전적</button></div>
      <div id="lkBody"></div></div>`;
    document.body.appendChild(el); this.el = el;
    $('lkClose').onclick = () => this.close();
    el.querySelectorAll('.lkTabs button').forEach((b) => (b.onclick = () => { if (!this.busy) { this.tab = b.dataset.t; this.render(); } }));
  }
  get p() { return this.g.profile; }
  open(tab) { if (tab) this.tab = tab; this.el.classList.add('on'); this.render(); }
  close() { if (this.busy) return; this.el.classList.remove('on'); }
  render() {
    $('lkCoins').textContent = this.p.coins.toLocaleString();
    this.el.querySelectorAll('.lkTabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === this.tab));
    const B = $('lkBody');
    if (this.tab === 'crate') {
      B.innerHTML = `<div class="crates">${CRATES.map((c) => `<div class="crate"><div class="cimg ${c.id}"></div><b>${c.name}</b><span>${c.id === 'premium' ? '희귀 이상 확률 대폭 상승' : '모든 등급 등장'}</span><button class="btn pri" data-c="${c.id}" ${this.p.coins < c.price ? 'disabled' : ''}>열기 · ${c.price} 코인</button></div>`).join('')}</div>
        <div id="reelWrap"><div id="reel"></div><div class="reelMark"></div></div><div id="reveal"></div>
        <div class="odds">${Object.values(RARITY).map((r) => `<span style="color:${r.color}">■ ${r.name}</span>`).join(' ')} · 중복 아이템은 코인으로 일부 돌려받습니다 · 코인은 경기를 하면 쌓입니다 (순위·처치·피해량)</div>`;
      B.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => this.spin(b.dataset.c)));
    } else if (this.tab === 'ward') {
      const owned = SKIN_LIST.filter((s) => this.p.owned[s.id]);
      B.innerHTML = `<div class="ward"><div class="prev"><img id="lkPrev" alt=""><div class="hint">장착한 옷은 다른 플레이어에게도 보입니다</div></div><div class="wlist">${['top', 'pants', 'hat', 'gun'].map((t) => {
        const L = owned.filter((s) => s.type === t);
        return `<h4>${TYPE_NAME[t]}</h4><div class="wgrid">${L.length ? L.map((s) => `<div class="wit ${this.p.equip[t] === s.id ? 'on' : ''}" data-id="${s.id}" style="--rc:${RARITY[s.rarity].color}"><i style="background:${hex(s.color)}"></i><b>${escapeHtml(s.name)}</b><span>${RARITY[s.rarity].name}${this.p.owned[s.id] > 1 ? ' ×' + this.p.owned[s.id] : ''}</span></div>`).join('') : '<div class="hint">아직 없습니다 · 상자에서 획득</div>'}</div>`;
      }).join('')}</div></div>`;
      B.querySelectorAll('.wit').forEach((d) => (d.onclick = () => { const s = SKINS_BY_ID[d.dataset.id]; this.p.equip[s.type] = this.p.equip[s.type] === s.id ? '' : s.id; saveProfile(this.p); this.g.sendSoon && this.g.sendSoon(); this.render(); }));
      this.preview();
    } else {
      const S = this.p.stats; const deaths = Math.max(1, S.matches - S.wins);
      const cell = (v, n) => `<div class="stat"><b class="num">${v}</b><span>${n}</span></div>`;
      B.innerHTML = `<div class="stats lkStats">${cell(S.matches, '경기')}${cell(S.wins, '최후의 생존')}${cell(S.matches ? ((S.wins / S.matches) * 100).toFixed(1) + '%' : '-', '승률')}${cell(S.top10, '상위 10위')}${cell(S.kills, '처치')}${cell((S.kills / deaths).toFixed(2), 'K/D')}${cell(S.matches ? Math.round(S.damage / S.matches) : 0, '평균 피해량')}${cell(S.bestKills, '최다 처치')}${cell(Math.round(S.timeSec / 60) + '분', '생존 시간')}</div>
        <h4 style="margin:16px 0 8px">최근 경기</h4><div class="hist">${this.p.history.length ? this.p.history.map((h) => `<div class="${h.won ? 'won' : ''}"><b>#${h.rank}</b><span>${h.kills}킬 · 피해 ${h.dmg}</span><span>+${h.coins} 코인</span><span class="hint">${new Date(h.t).toLocaleDateString()}</span></div>`).join('') : '<div class="hint">아직 기록이 없습니다</div>'}</div>`;
    }
  }
  spin(crateId) {
    if (this.busy) return;
    const res = openCrate(this.p, crateId); if (!res) return;
    this.busy = true; $('lkCoins').textContent = this.p.coins.toLocaleString();
    this.el.querySelectorAll('[data-c]').forEach((b) => (b.disabled = true));
    const reel = $('reel'); const N = 46, WIN = 40, TW = 112;
    const tiles = []; for (let i = 0; i < N; i++) { const s = i === WIN ? res.item : SKIN_LIST[Math.floor(Math.random() * SKIN_LIST.length)]; tiles.push(`<div class="rt" style="--rc:${RARITY[s.rarity].color}"><i style="background:${hex(s.color)}"></i><span>${escapeHtml(s.name)}</span></div>`); }
    reel.innerHTML = tiles.join(''); reel.style.transition = 'none'; reel.style.transform = 'translateX(0)'; $('reveal').innerHTML = '';
    const wrapW = $('reelWrap').clientWidth || 600; const off = WIN * TW + TW / 2 - wrapW / 2 + (Math.random() - 0.5) * (TW * 0.6);
    const audio = this.g.audio; let last = 0; const t0 = performance.now();
    requestAnimationFrame(() => { reel.style.transition = 'transform 4.6s cubic-bezier(.12,.62,.08,1)'; reel.style.transform = `translateX(${-off}px)`; });
    const tick = () => { const m = new DOMMatrix(getComputedStyle(reel).transform); const idx = Math.floor(-m.m41 / TW); if (idx !== last) { last = idx; audio.ui && audio.ui('click'); } if (performance.now() - t0 < 4700) requestAnimationFrame(tick); };
    tick();
    setTimeout(() => {
      const s = res.item, R = RARITY[s.rarity];
      $('reveal').innerHTML = `<div class="rv" style="--rc:${R.color}"><i style="background:${hex(s.color)}"></i><div><span style="color:${R.color}">${R.name} · ${TYPE_NAME[s.type]}</span><b>${escapeHtml(s.name)}</b>${res.dup ? `<em>중복 · ${res.refund} 코인 환급</em>` : '<em>새 아이템! 옷장에서 장착하세요</em>'}</div><button class="btn pri" id="rvEquip">바로 장착</button></div>`;
      $('rvEquip').onclick = () => { this.p.equip[s.type] = s.id; saveProfile(this.p); this.tab = 'ward'; this.render(); };
      if (audio.ui) audio.ui(s.rarity === 'common' ? 'click' : 'hit');
      this.busy = false; $('lkCoins').textContent = this.p.coins.toLocaleString();
      this.el.querySelectorAll('[data-c]').forEach((b) => { const C = CRATES.find((c) => c.id === b.dataset.c); b.disabled = this.p.coins < C.price; });
    }, 4800);
  }
  // renders the character in the equipped outfit with the game's own renderer
  preview() {
    const r = this.g.renderer; if (!r) return;
    const o = parseOutfit(outfitCode(this.p)), top = SKINS_BY_ID[o.top], pants = SKINS_BY_ID[o.pants], S = this.g.settings;
    const ch = new Character({ shirt: top ? top.color : PLAYER_COLORS[S.color % PLAYER_COLORS.length], pants: pants ? pants.color : undefined, skin: S.color % 5, hair: S.color % 4 });
    ch.setHat(o.hat); ch.setGun('kv47', { k: o.gun || null });
    for (let i = 0; i < 6; i++) ch.animate(0.05, { st: 'ground', speed: 0, vx: 0, vz: 0, crouch: false, prone: false, sprint: false, pitch: 0, armed: true, ads: false, reload: -1 });
    const sc = new THREE.Scene(); sc.add(new THREE.HemisphereLight(0xffffff, 0x556070, 1.5)); const d = new THREE.DirectionalLight(0xffffff, 2.4); d.position.set(2, 4, 3); sc.add(d);
    ch.group.rotation.y = -0.5; sc.add(ch.group);
    const W = 300, H = 420; const cam = new THREE.PerspectiveCamera(30, W / H, 0.1, 20); cam.position.set(0, 1.15, 4.1); cam.lookAt(0, 0.95, 0);
    const rt = new THREE.WebGLRenderTarget(W, H, { samples: 4 }); rt.texture.colorSpace = THREE.SRGBColorSpace;
    const prevT = r.getRenderTarget(), prevC = r.getClearColor(new THREE.Color()), prevA = r.getClearAlpha();
    sc.updateMatrixWorld(true);
    r.setRenderTarget(rt); r.setClearColor(0, 0); r.clear(); r.render(sc, cam);
    const buf = new Uint8Array(W * H * 4); r.readRenderTargetPixels(rt, 0, 0, W, H, buf); r.setRenderTarget(prevT); r.setClearColor(prevC, prevA); rt.dispose();
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const ctx = cv.getContext('2d'); const img = ctx.createImageData(W, H);
    for (let y = 0; y < H; y++) img.data.set(buf.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
    ctx.putImageData(img, 0, 0); const el = $('lkPrev'); if (el) el.src = cv.toDataURL('image/png');
  }
}
