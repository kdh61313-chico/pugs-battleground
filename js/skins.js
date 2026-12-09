// Cosmetics: outfits, hats and weapon finishes won from crates bought with in-game coins (no real money).
// Coins are earned by playing (kills, placement, damage). Profile lives in localStorage.
export const RARITY = {
  common: { name: '일반', color: '#9aa3ad', w: 58 },
  rare: { name: '고급', color: '#4aa3ff', w: 26 },
  epic: { name: '희귀', color: '#b36bff', w: 11 },
  legend: { name: '영웅', color: '#ff9b2f', w: 4 },
  myth: { name: '전설', color: '#ff4a5a', w: 1 },
};
// type: top | pants | hat | gun
export const SKIN_LIST = [
  // tops
  ['t_white', 'top', '흰 티셔츠', 'common', 0xe6e6e2], ['t_black', 'top', '검은 후드', 'common', 0x2a2b2e], ['t_navy', 'top', '남색 재킷', 'common', 0x2c3a5a],
  ['t_olive', 'top', '올리브 셔츠', 'common', 0x5a6040], ['t_grey', 'top', '회색 스웨터', 'common', 0x77797c],
  ['t_red', 'top', '빨간 트랙탑', 'rare', 0xc8302a], ['t_yellow', 'top', '노란 우비', 'rare', 0xe8c23a], ['t_sky', 'top', '하늘색 셔츠', 'rare', 0x7ab6e6],
  ['t_desert', 'top', '사막 위장 재킷', 'epic', 0xb39a6a], ['t_snow', 'top', '설원 위장 재킷', 'epic', 0xd4dadf], ['t_purple', 'top', '보라 가죽 재킷', 'epic', 0x5a2f7a],
  ['t_pink', 'top', '네온 핑크 후드', 'legend', 0xff4fa8], ['t_gold', 'top', '황금 재킷', 'myth', 0xd8a62a],
  // pants
  ['p_jeans', 'pants', '청바지', 'common', 0x3a4f78], ['p_black', 'pants', '검은 바지', 'common', 0x26272a], ['p_khaki', 'pants', '카키 카고 바지', 'common', 0x7a6e4e],
  ['p_grey', 'pants', '회색 트레이닝 바지', 'common', 0x6a6c70],
  ['p_white', 'pants', '흰 바지', 'rare', 0xdcdcd6], ['p_camo', 'pants', '숲 위장 바지', 'rare', 0x4a5a32],
  ['p_red', 'pants', '빨간 바지', 'epic', 0xa8282a], ['p_snow', 'pants', '설원 위장 바지', 'epic', 0xc4cad0],
  ['p_gold', 'pants', '황금 바지', 'myth', 0xc8962a],
  // hats
  ['h_beanie', 'hat', '비니', 'common', 0x3a3d42], ['h_cap', 'hat', '야구 모자', 'common', 0x2c4a7a], ['h_bandana', 'hat', '두건', 'rare', 0x9a2a2a],
  ['h_beret', 'hat', '베레모', 'rare', 0x2a3a2a], ['h_cowboy', 'hat', '카우보이 모자', 'epic', 0x7a5a3a], ['h_cat', 'hat', '고양이 귀', 'legend', 0xf2f2f2],
  ['h_crown', 'hat', '왕관', 'myth', 0xe8b83a],
  // weapon finishes
  ['g_jungle', 'gun', '정글 위장 (총기)', 'common', 0x4a5a32], ['g_sand', 'gun', '사막 도장 (총기)', 'common', 0xa89068],
  ['g_arctic', 'gun', '설원 도장 (총기)', 'rare', 0xd0d6dc], ['g_blue', 'gun', '네온 블루 (총기)', 'epic', 0x2f8cff],
  ['g_dragon', 'gun', '붉은 용 (총기)', 'legend', 0xc8282a], ['g_gold', 'gun', '황금 (총기)', 'myth', 0xe0b040],
].map(([id, type, name, rarity, color]) => ({ id, type, name, rarity, color }));
export const SKINS_BY_ID = Object.fromEntries(SKIN_LIST.map((s) => [s.id, s]));
export const CRATES = [
  { id: 'basic', name: '보급 상자', price: 100, boost: 1 },
  { id: 'premium', name: '고급 보급 상자', price: 280, boost: 3.2 }, // much better odds for rare items
];

const KEY = 'lastcircle.profile';
export function loadProfile() {
  let p = null; try { p = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {}
  if (!p || typeof p !== 'object') p = {};
  p.coins = Number.isFinite(p.coins) ? p.coins : 300; // welcome coins: enough for a couple of crates
  p.owned = p.owned || {}; p.equip = p.equip || {};
  p.stats = Object.assign({ matches: 0, wins: 0, top10: 0, kills: 0, damage: 0, bestKills: 0, timeSec: 0, headshots: 0 }, p.stats || {});
  p.history = p.history || [];
  return p;
}
export function saveProfile(p) { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) {} }

export function openCrate(p, crateId) {
  const C = CRATES.find((c) => c.id === crateId); if (!C || p.coins < C.price) return null;
  p.coins -= C.price;
  const weights = Object.entries(RARITY).map(([k, r]) => [k, r.w * (k === 'common' ? 1 : Math.pow(C.boost, Object.keys(RARITY).indexOf(k) * 0.5))]);
  let tot = weights.reduce((s, w) => s + w[1], 0), r = Math.random() * tot, rar = 'common';
  for (const [k, w] of weights) { if ((r -= w) <= 0) { rar = k; break; } }
  const pool = SKIN_LIST.filter((s) => s.rarity === rar);
  const item = pool[Math.floor(Math.random() * pool.length)];
  const dup = !!p.owned[item.id];
  p.owned[item.id] = (p.owned[item.id] || 0) + 1;
  let refund = 0; if (dup) { refund = { common: 15, rare: 35, epic: 80, legend: 200, myth: 500 }[rar]; p.coins += refund; }
  saveProfile(p);
  return { item, dup, refund };
}
// coins for a finished match (PUBG-style rewards: placement + kills + damage + survival)
export function matchReward(r, total) {
  const place = r.won ? 200 : r.rank <= 3 ? 110 : r.rank <= 10 ? 60 : r.rank <= Math.max(10, total / 2) ? 25 : 10;
  return Math.round(place + r.kills * 25 + r.dmg / 10 + Math.min(60, (r.time || 0) / 20));
}
export function recordMatch(p, r, total) {
  const coins = matchReward(r, total);
  const S = p.stats; S.matches++; if (r.won) S.wins++; if (r.rank <= 10) S.top10++; S.kills += r.kills; S.damage += r.dmg; S.bestKills = Math.max(S.bestKills, r.kills); S.timeSec += Math.round(r.time || 0);
  p.coins += coins; p.history.unshift({ t: Date.now(), rank: r.rank, kills: r.kills, dmg: r.dmg, won: !!r.won, coins }); p.history = p.history.slice(0, 20);
  saveProfile(p); return coins;
}
// outfit as sent over the network: "top,pants,hat,gun"
export function outfitCode(p) { const e = p.equip; return [e.top || '', e.pants || '', e.hat || '', e.gun || ''].join(','); }
export function parseOutfit(code) {
  const [top, pants, hat, gun] = String(code || '').split(',');
  const ok = (id, t) => (SKINS_BY_ID[id] && SKINS_BY_ID[id].type === t ? id : '');
  return { top: ok(top, 'top'), pants: ok(pants, 'pants'), hat: ok(hat, 'hat'), gun: ok(gun, 'gun') };
}
// bots wear random common/rare clothes so the island looks like it is full of real players
export function randomOutfit(rng) {
  const pick = (t) => { const L = SKIN_LIST.filter((s) => s.type === t && (s.rarity === 'common' || s.rarity === 'rare')); return L[Math.floor(rng() * L.length)].id; };
  return { top: pick('top'), pants: pick('pants'), hat: rng() < 0.4 ? pick('hat') : '', gun: '' };
}
