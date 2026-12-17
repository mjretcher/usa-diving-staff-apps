/* Deckside 3D venue. A scale model of the room with every sponsor sign as a
   clickable panel tied to the same inventory as the other tabs. The room
   geometry below is COM Aquatics (Midland); the signs are data and can be
   moved, resized, added and removed in the app. Units are metres. */
import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import { RoomEnvironment } from './vendor/RoomEnvironment.js';
import * as BG from './room-bgsu.js?v=202612172000';

const D = window.DECKSIDE;
const $ = (id) => document.getElementById(id);
let R, scene, cam, controls, signs, room, roomKey = null, sun = null, built = false, visible = false, selId = null, needs = false, hoverId = null;
const texCache = new Map();

/* ── default signs for COM Aquatics ───────────────────── */
function defaultSigns() {
  const P = Math.PI, f = (id, name, w, h, x, y, z, ry, kind) => ({ id, name, w, h, x, y, z, ry: ry || 0, kind: kind || 'flat' });
  const s = [
    f('m_t10', 'Tower wrap, 10m level', 3.2, 1.0, 0, 9.34, 3.03),
    f('m_t75', 'Tower wrap, 7.5m level', 2.6, 0.95, -3.4, 6.86, 2.23),
    f('m_t5', 'Tower wrap, 5m level', 2.6, 0.95, 3.4, 4.36, 2.23),
    f('m_base', 'Tower base banner', 7.2, 2.3, 0, 1.3, -0.95),
    f('m_hang1', 'Hanging banners from tower', 1.1, 3.4, -1.05, 5.6, -1.05),
    f('m_hang2', 'Hanging banners from tower', 1.1, 3.4, 1.05, 5.6, -1.05),
    f('m_pa', 'Pillar A, dive well', 0.9, 2.4, -13.6, 1.3, -0.82),
    f('m_pb', 'Pillar B, dive well', 0.9, 2.4, -7.4, 1.3, -0.82),
    f('m_pc', 'Pillar C, dive well', 0.9, 2.4, 5.6, 1.3, -1.02),
    f('m_bd3', 'Backdrop behind 3m springboards', 7.6, 2.5, -10.5, 4.15, -3.3),
    f('m_bd1', 'Backdrop behind 1m springboards', 8.2, 3.0, 10.4, 1.55, -2.3),
    f('m_arch', 'Athlete walk-out arch', 3.2, 2.6, 17.4, 1.35, 33.5, -P / 2.5),
    f('m_curve', 'Curved backdrop by scoring table', 3.0, 2.4, -15.6, 1.25, 35.0, P / 2.8),
    f('m_tl', 'Scoring table front, left', 3.6, 0.7, -2.2, 0.4, 35.02, P),
    f('m_tr', 'Scoring table front, right', 3.6, 0.7, 2.2, 0.4, 35.02, P),
    f('m_sb', 'Scoreboard logos', 6.5, 2.8, -22.75, 9.2, 30, P / 2)
  ];
  // Deck frames stand side by side in groups, as in the 2025 photos.
  [[-14.3, 9.0], [-14.3, 11.0], [-14.3, 13.0], [-14.3, 15.0]].forEach((p, i) => s.push(f('m_f' + (i + 1), 'Deck frame sign ' + (i + 1), 1.9, 0.8, p[0], 0.4, p[1], P / 2, 'aframe')));
  [[14.3, 7.0], [14.3, 9.0], [14.3, 26.0], [14.3, 28.0]].forEach((p, i) => s.push(f('m_f' + (i + 5), 'Deck frame sign ' + (i + 5), 1.9, 0.8, p[0], 0.4, p[1], -P / 2, 'aframe')));
  return s;
}
/* ── displays USA Diving owns (Backdrop Source orders, Nov 2025 to Nov 2026) ── */
const FT = 0.3048, r2 = (n) => Math.round(n * 100) / 100;
const SKIN26 = 'A new double sided skin was ordered for the 2026 Winter Nationals.';
const DISPLAYS = [
  { key: 'glide', name: 'Glide Wave Exhibition Display', size: '16 x 8 ft', own: 1, kind: 'wall', w: r2(16 * FT), h: r2(8 * FT), plan: 'swave', d: 0.45, skin: SKIN26 },
  { key: 'cwave', name: 'Curved Wave Trade Show Display', size: '15 ft wide, 6 to 7.4 ft tall', own: 1, kind: 'wall', w: r2(15 * FT), h: r2(7.4 * FT), plan: 'arc', d: 0.5, low: 6 / 7.4, skin: SKIN26 },
  { key: 'ctmw', name: 'Curved Tension Portable Media Wall', size: '19.5 x 7.5 ft', own: 1, kind: 'wall', w: r2(19.5 * FT), h: r2(7.5 * FT), plan: 'arc', d: 0.9 },
  { key: 's164', name: 'Straight Tension Backdrop, 16.4 ft', size: '16.4 x 7.5 ft', own: 1, kind: 'flat', w: r2(16.4 * FT), h: r2(7.5 * FT), skin: SKIN26 },
  { key: 's195', name: 'Straight Tension Backdrop, 19.5 ft', size: '19.5 x 7.5 ft', own: 1, kind: 'flat', w: r2(19.5 * FT), h: r2(7.5 * FT), skin: SKIN26 },
  { key: 'sqarch', name: 'Square Fabric Arch Entrance', size: '7.87 ft wide, 7.54 ft tall, 3 ft deep', own: 3, kind: 'arch', w: r2(7.87 * FT), h: r2(7.54 * FT), depth: 0.95, leg: 0.5, head: 0.45, tunnel: 0.6 },
  { key: 'warch', name: 'Welcome Arch Stand', size: '9.7 x 8.8 ft', own: 1, kind: 'arch', w: r2(9.7 * FT), h: r2(8.8 * FT), depth: 0.25, leg: 0.6, head: 0.6, skin: SKIN26, round: [0.33, 0.8] },
  { key: 'popup', name: 'Horizontal Pop-Up Banner', size: '4 x 2.3 ft', own: 5, kind: 'aframe', w: r2(4 * FT), h: r2(2.3 * FT) },
  { key: 'fabric', name: 'Fabric banner print', size: '45 x 7 ft', own: 3, kind: 'flat', w: r2(45 * FT), h: r2(7 * FT) },
  { key: 'aframe26', name: 'Deck A-frame sign, 2026 order', size: '6.56 x 3.28 ft', own: 21, kind: 'aframe', w: 2, h: 1, skin: 'Bought new from BannerBuzz for the 2026 Winter Nationals, frames and fabric graphics.' },
  { key: 'aframe', name: 'Deck A-frame sign, earlier size', size: 'about 6 x 2.6 ft', own: null, kind: 'aframe', w: 1.9, h: 0.8 },
  { key: 'flat', name: 'Flat sign, any size', size: 'set your own', own: null, kind: 'flat', w: 2, h: 1 }
];
const displayOf = (s) => DISPLAYS.filter((d) => d.key === s.preset)[0] || null;
function applyDisplay(s, key) { const d = DISPLAYS.filter((x) => x.key === key)[0]; if (!d) return s; s.preset = d.key; s.kind = d.kind; s.w = d.w; s.h = d.h; ['plan', 'd', 'low', 'depth', 'leg', 'head'].forEach((k) => { if (d[k] != null) s[k] = d[k]; else delete s[k]; }); return s; }
// First placement of the owned displays, read from the 2025 Winter Nationals photos. Only untouched default signs are converted.
function migrate(m) {
  const from = m.v || 1; if (from >= 7) return false;
  if (from < 2) {
    const was = { m_bd1: [8.2, 3.0, 'glide', 1.22], m_bd3: [7.6, 2.5, 'cwave', 4.02], m_arch: [3.2, 2.6, 'sqarch', 1.15], m_curve: [3.0, 2.4, 'ctmw', 1.14] };
    m.signs.forEach((s) => { const w = was[s.id]; if (w && s.kind === 'flat' && s.w === w[0] && s.h === w[1]) { applyDisplay(s, w[2]); s.y = w[3]; } });
  }
  // The deck A-frames bought for the 2026 Winter Nationals are 6.56 x 3.28 ft. Untouched deck frames take that size.
  m.signs.forEach((s) => { if (s.kind === 'aframe' && !s.preset && s.w === 1.9 && s.h === 0.8) { const bottom = s.y - s.h / 2; applyDisplay(s, 'aframe26'); s.y = r2(Math.max(0, bottom) + s.h / 2); } });
  // Near end of the pool, corrected from the 2025 photo taken from the tower end: the scoreboard is on the end wall,
  // the awards podium and its backdrop sit in the middle of that end with a row of deck frames either side, and the
  // scoring tables are toward the entrance corner. Only signs still at their original spot are moved.
  if (from < 4) {
    const at = (s, x, z) => s && s.x === x && s.z === z, by = (id) => m.signs.filter((s) => s.id === id)[0];
    let s = by('m_sb'); if (at(s, -22.75, 30)) Object.assign(s, { x: 0, y: 9.6, z: 42.05, ry: Math.PI, w: 7.5, h: 3.6 });
    s = by('m_tl'); if (at(s, -2.2, 35.02)) Object.assign(s, { x: 6.3, z: 36.92 });
    s = by('m_tr'); if (at(s, 2.2, 35.02)) Object.assign(s, { x: 10.7, z: 36.92 });
    s = by('m_curve'); if (at(s, -15.6, 35)) Object.assign(s, { x: 14.6, z: 38.4, ry: Math.PI * 0.92 });
    if (by('m_arch') && !by('m_awards')) {
      const e = D.ev(), used = {}; m.signs.forEach((x) => { used[x.assetId] = 1; });
      const a = e.assets.filter((x) => x.name === 'Awards ceremony' && !used[x.id])[0];
      const aw = applyDisplay({ id: 'm_awards', name: 'Awards backdrop', x: 0, y: 0, z: 37.6, ry: Math.PI, assetId: a ? a.id : '' }, 's195'); aw.y = r2(aw.h / 2); m.signs.push(aw);
      [8.5, 6.4, 4.3, 2.2, -2.2, -4.3, -6.4, -8.5].forEach((x, i) => { const f = applyDisplay({ id: 'm_e' + (i + 1), name: 'End deck frame ' + (i + 1), x, y: 0, z: 34.9, ry: Math.PI, assetId: '' }, 'aframe26'); f.y = r2(f.h / 2); m.signs.push(f); });
    }
  }
  // The eight frames along the awards end get their own inventory rows so they can be priced and sold like the side frames.
  if (from < 5) {
    const seen = ['Frost', 'Visit Midland', 'COM Aquatics', 'a pool products sign', 'Colorado Time Systems', 'USA Diving', 'Insignia', 'Visit Midland'], v = D.venue();
    D._doc().events.filter((e) => e.venueId === v.id).forEach((e) => {
      const like = e.assets.filter((a) => /^Deck frame sign/.test(a.name))[0], tier = like ? like.tier : e.tiers[e.tiers.length - 1].name;
      m.signs.forEach((s) => {
        const k = /^m_e([1-8])$/.exec(s.id); if (!k) return;
        let a = e.assets.filter((x) => x.id === s.assetId)[0];
        if (!a) {
          if (!s.assetId) s.assetId = D.uid('a');
          a = { id: s.assetId, name: 'End deck frame sign ' + k[1], area: 'Pool deck, awards end', tier, qty: 1, status: 'Open', sponsor: '', price: '', notes: '2025 photo shows ' + seen[k[1] - 1] + ' here' };
          e.assets.push(a);
        }
      });
    });
  }
  // Square up the entrance arch and the curved wall if they are still at their first angle.
  if (from < 6) m.signs.forEach((s) => { if (s.id === 'm_arch' && s.ry === -Math.PI / 2.5) s.ry = -Math.PI / 2; if (s.id === 'm_curve' && s.ry === Math.PI * 0.92) s.ry = Math.PI; });
  // Podium fronts: first place in the middle, second on the left and third on the right as seen from the pool.
  if (from < 7 && m.signs.some((s) => s.id === 'm_awards') && !m.signs.some((s) => s.id === 'm_pod1')) {
    const v = D.venue(), pods = [['m_pod1', '1st place', 0, 0.6], ['m_pod2', '2nd place', 1.0, 0.42], ['m_pod3', '3rd place', -1.0, 0.3]];
    pods.forEach((q) => m.signs.push({ id: q[0], name: 'Podium front, ' + q[1], kind: 'flat', w: 0.94, h: r2(q[3] - 0.06), x: q[2], y: r2(q[3] / 2), z: 35.72, ry: Math.PI, assetId: D.uid('a') }));
    D._doc().events.filter((e) => e.venueId === v.id).forEach((e) => {
      const like = e.assets.filter((a) => a.name === 'Awards ceremony')[0], tier = like ? like.tier : e.tiers[0].name;
      pods.forEach((q) => { const sg = m.signs.filter((s) => s.id === q[0])[0]; e.assets.push({ id: sg.assetId, name: 'Podium front, ' + q[1], area: 'Awards', tier, qty: 1, status: 'Open', sponsor: '', price: '', notes: 'On camera in every medal photo. Size here is a placeholder until the podium is measured.' }); });
    });
  }
  m.v = 7; return true;
}
function model() {
  const v = D.venue();
  const rm = ROOMS[venueRoom()];
  if (!v.model || !v.model.signs) {
    const e = D.ev();
    v.model = { v: 1, signs: rm.signs().map((s) => { const a = e.assets.filter((x) => x.name === s.name)[0]; s.assetId = a ? a.id : ''; return s; }) };
    if (rm.migrate) rm.migrate(v.model);
    D.changed();
  } else if (rm.migrate && rm.migrate(v.model)) D.changed();
  return v.model;
}
const signById = (id) => model().signs.filter((s) => s.id === id)[0] || null;

/* ── textures ─────────────────────────────────────────── */
function canvasTex(w, h, paint, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}
const wallTex = (rx, ry) => canvasTex(64, 64, (g) => { for (let x = 0; x < 64; x++) { const v = 205 + Math.round(7 * Math.sin(x / 64 * Math.PI * 4)); g.fillStyle = `rgb(${v},${v - 2},${v - 6})`; g.fillRect(x, 0, 1, 64); } }, [rx, ry]);
const deckTex = () => canvasTex(256, 256, (g) => { g.fillStyle = '#c9ccd1'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 2600; i++) { const v = 170 + Math.random() * 60; g.fillStyle = `rgba(${v},${v},${v + 3},0.5)`; g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2); } }, [10, 12]);
const waterTex = () => canvasTex(256, 256, (g) => { g.fillStyle = '#0d6fb8'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 90; i++) { g.strokeStyle = `rgba(255,255,255,${0.03 + Math.random() * 0.05})`; g.lineWidth = 1 + Math.random() * 2; g.beginPath(); const x = Math.random() * 256, y = Math.random() * 256; g.moveTo(x, y); g.bezierCurveTo(x + 30, y - 12, x + 50, y + 14, x + 84, y); g.stroke(); } }, [5, 6]);

function labelTex(sign, asset) {
  const st = asset ? asset.status : 'Open', col = D.STATUS_COLOR[st] || '#059669';
  const k = Math.min(260, 2048 / Math.max(sign.w, sign.h));
  return canvasTex(Math.max(64, Math.round(sign.w * k)), Math.max(64, Math.round(sign.h * k)), (g, w, h) => {
    g.fillStyle = '#fbfcfe'; g.fillRect(0, 0, w, h);
    const lw = Math.max(8, Math.min(w, h) * 0.05); g.lineWidth = lw; g.strokeStyle = col; g.strokeRect(lw / 2, lw / 2, w - lw, h - lw);
    const name = (sign.label || (asset ? asset.name : sign.name) || 'Sign').toUpperCase();
    const sub = !asset ? 'NOT LINKED' : st === 'Open' ? 'OPEN' : (st.toUpperCase() + (asset.sponsor ? ' · ' + asset.sponsor.toUpperCase() : ''));
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const words = name.split(/\s+/).filter(Boolean); let best = null;
    for (let n = 1; n <= Math.min(4, words.length); n++) {
      const per = Math.ceil(words.length / n), lines = []; for (let i = 0; i < words.length; i += per) lines.push(words.slice(i, i + per).join(' '));
      g.font = '700 100px Inter, Arial, sans-serif'; const widest = Math.max(...lines.map((l) => g.measureText(l).width));
      const fs = Math.min(w * 0.86 / widest * 100, h * 0.58 / (lines.length * 1.18 + 0.9));
      if (!best || fs > best.fs) best = { fs, lines };
    }
    const fs = best.fs, lines = best.lines, block = lines.length * fs * 1.18 + fs * 0.9, top = (h - block) / 2 + fs * 0.6;
    g.font = `700 ${fs}px Inter, Arial, sans-serif`; g.fillStyle = '#171f69';
    lines.forEach((l, i) => g.fillText(l, w / 2, top + i * fs * 1.18));
    let fs2 = fs * 0.7; g.font = `700 ${fs2}px Inter, Arial, sans-serif`; const sw = g.measureText(sub).width; if (sw > w * 0.86) { fs2 *= w * 0.86 / sw; g.font = `700 ${fs2}px Inter, Arial, sans-serif`; }
    g.fillStyle = col; g.fillText(sub, w / 2, top + lines.length * fs * 1.18 + fs2 * 0.25);
  });
}
// A team seating banner: team colour, team name, nothing else (no marks).
function teamTex(s) {
  const bh = Math.min(0.6, s.h * 0.55), k = 300, w = Math.max(64, Math.round(s.w * k)), h = Math.max(32, Math.round(bh * k));
  return canvasTex(w, h, (g) => {
    g.fillStyle = s.color || '#4f2c1d'; g.fillRect(0, 0, w, h);
    g.fillStyle = s.color2 || '#ffffff'; g.fillRect(0, h - h * 0.08, w, h * 0.08);
    const name = (s.label || 'Team').toUpperCase(); g.textAlign = 'center'; g.textBaseline = 'middle';
    let fs = h * 0.62; g.font = `800 ${fs}px "Barlow Condensed", Inter, Arial, sans-serif`; const tw = g.measureText(name).width; if (tw > w * 0.9) { fs *= w * 0.9 / tw; g.font = `800 ${fs}px "Barlow Condensed", Inter, Arial, sans-serif`; }
    g.fillStyle = s.color2 || '#ffffff'; g.fillText(name, w / 2, h * 0.47);
  });
}
async function artTex(fileId) {
  if (texCache.has(fileId)) return texCache.get(fileId);
  const img = await D.getImg(fileId); if (!img) return null;
  const t = new THREE.Texture(img); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.needsUpdate = true;
  texCache.set(fileId, t); return t;
}

/* ── the room ─────────────────────────────────────────── */
function buildRoom() {
  let g = new THREE.Group(); scene.add(g); room = g;
  const M = (c, o) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.85 }, o || {}));
  const box = (w, h, d, x, y, z, m, cast) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = cast !== false; b.receiveShadow = true; g.add(b); return b; };
  const plane = (w, h, x, y, z, rx, ry, m) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); p.position.set(x, y, z); p.rotation.set(rx, ry, 0); p.receiveShadow = true; g.add(p); return p; };
  const steel = M(0x232a45, { roughness: 0.55, metalness: 0.3 }), white = M(0xf2f4f7), dark = M(0x15171f), navy = M(0x1b2350);
  // deck, pool, water
  box(46, 0.4, 49, 0, -0.2, 18, M(0xffffff, { map: deckTex() }), false);
  box(25.7, 0.42, 30.7, 0, -0.2, 18, M(0xf5f7fa), false);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(25, 30), new THREE.MeshPhysicalMaterial({ map: waterTex(), color: 0xffffff, roughness: 0.12, metalness: 0, clearcoat: 0.15, clearcoatRoughness: 0.4, envMapIntensity: 0.35 }));
  water.rotation.x = -Math.PI / 2; water.position.set(0, 0.03, 18); water.receiveShadow = true; g.add(water);
  [23.5, 26, 28.5].forEach((z) => { box(17, 0.13, 0.13, -4, 0.07, z, M(0xf0c020, { roughness: 0.6 }), false); box(8, 0.13, 0.13, 8.5, 0.07, z, M(0x111318, { roughness: 0.6 }), false); });
  // walls and roof face inward only, so the room opens up when you look in from outside
  const wm = (rx, ry) => new THREE.MeshStandardMaterial({ map: wallTex(rx, ry), roughness: 0.9 });
  plane(46, 15, 0, 7.5, -6.5, 0, 0, wm(46, 1));
  plane(49, 15, -23, 7.5, 18, 0, Math.PI / 2, wm(49, 1));
  plane(49, 15, 23, 7.5, 18, 0, -Math.PI / 2, wm(49, 1));
  plane(46, 15, 0, 7.5, 42.5, 0, Math.PI, wm(46, 1));
  const roofG = new THREE.Group(); g.add(roofG); g.userData.roof = roofG; const gAll = g; g = roofG;
  const roofM = M(0xeef3f8, { roughness: 0.95 }), slope = Math.atan2(4, 23), len = Math.hypot(23, 4);
  [-1, 1].forEach((sd) => { const r = plane(len, 49, sd * 11.5, 17, 18, Math.PI / 2, 0, roofM); r.rotation.set(Math.PI / 2, sd * slope, 0); });
  for (let z = -3; z <= 40; z += 6.2) [-1, 1].forEach((sd) => { const b = box(len, 0.35, 0.25, sd * 11.5, 16.8, z, white, false); b.rotation.z = -sd * slope; });
  for (let z = 0; z <= 36; z += 9) [-12, 0, 12].forEach((x) => { const y = 16.4 - Math.abs(x) * 4 / 23; box(1.6, 0.12, 0.9, x, y, z, new THREE.MeshBasicMaterial({ color: 0xffffff }), false); });
  g = gAll;
  // college-style banners on the far wall (plain colours, no marks)
  ['#c2410c', '#7f1d1d', '#1e3a8a', '#991b1b', '#111827', '#b91c1c', '#ea580c', '#1d4ed8', '#6d28d9', '#7c2d12', '#111827', '#dc2626'].forEach((c, i) => plane(1.5, 2.1, -19.5 + (i % 6) * 1.75, 11.2 - Math.floor(i / 6) * 2.4, -6.42, 0, 0, M(c)));
  // 10m tower
  [[-1.6, -4.8], [1.6, -4.8], [-1.6, -1.2], [1.6, -1.2]].forEach((p) => box(0.3, 10, 0.3, p[0], 5, p[1], steel));
  [3, 5, 7.5, 10].forEach((y) => { box(3.5, 0.16, 0.2, 0, y - 0.14, -4.8, steel); box(3.5, 0.16, 0.2, 0, y - 0.14, -1.2, steel); box(0.2, 0.16, 3.8, -1.6, y - 0.14, -3, steel); box(0.2, 0.16, 3.8, 1.6, y - 0.14, -3, steel); });
  for (let lv = 0; lv < 4; lv++) { const y0 = lv * 2.5, dir = lv % 2 ? -1 : 1; for (let i = 0; i < 10; i++) box(1.1, 0.06, 0.3, dir * 0.75, y0 + 0.25 + i * 0.25, -4.3 + dir * (-1.35 + i * 0.3), steel, false); box(2.9, 0.08, 0.9, 0, y0 + 2.5, -4.3 + dir * 1.6, steel, false); }
  const pt = M(0xe9eef4, { roughness: 0.7 });
  const platform = (w, d, x, y, z) => {
    box(w, 0.3, d, x, y - 0.15, z, pt); box(w, 0.02, d, x, y + 0.01, z, M(0x9fc4dc, { roughness: 0.9 }), false);
    const rl = d * 0.6, rz = z - d / 2 + rl / 2;
    [-1, 1].forEach((sd) => { const rx = x + sd * (w / 2 - 0.04); [1.0, 0.55].forEach((h) => box(0.05, 0.05, rl, rx, y + h, rz, steel, false)); for (let k = 0; k <= 3; k++) box(0.05, 1.0, 0.05, rx, y + 0.5, z - d / 2 + k * rl / 3, steel, false); });
    [1.0, 0.55].forEach((h) => box(w, 0.05, 0.05, x, y + h, z - d / 2 + 0.03, steel, false));
  };
  platform(3.2, 7.2, 0, 10, -0.6); platform(2.6, 6.2, -3.4, 7.5, -0.9); platform(2.6, 6.2, 3.4, 5, -0.9); platform(2.4, 5.4, -3.4, 3, -1.3);
  [[-4.5, 7.5], [-2.3, 7.5], [4.5, 5], [2.3, 5]].forEach((p) => box(0.26, p[1], 0.26, p[0], p[1] / 2, -3.4, steel));
  box(0.9, 2.6, 0.9, 5.6, 1.3, -1.5, M(0xcfd4dc));
  // 3m springboard stand
  box(8.2, 0.34, 4.6, -10.5, 2.72, -1.3, M(0xd9dde3)); [-13.6, -7.4].forEach((x) => box(0.9, 2.55, 0.9, x, 1.28, -1.3, M(0xcfd4dc)));
  box(8.2, 0.06, 0.06, -10.5, 3.95, -3.5, M(0xe8c21a), false); [-14.5, -10.5, -6.5].forEach((x) => box(0.06, 1.05, 0.06, x, 3.42, -3.5, M(0xe8c21a), false));
  const board = (x, y, z0) => { box(0.5, 0.06, 4.9, x, y, z0 + 2.45, M(0x3fc9b4, { roughness: 0.45 })); box(0.7, 0.35, 0.5, x, y - 0.2, z0 + 1.5, M(0x9aa3b2)); };
  board(-12.6, 3.02, -0.9); board(-8.4, 3.02, -0.9);
  // 1m springboards at the tower end and along both sides
  [9.3, 11.5].forEach((x) => { box(0.95, 0.8, 2.3, x, 0.4, 0.3, dark); board(x, 1.02, -0.8); });
  const sideBoard = (sd, z) => { box(2.3, 0.8, 0.95, sd * 14.6, 0.4, z, M(0xd9c7a3)); const b = box(4.9, 0.06, 0.5, sd * 12.4, 1.02, z, M(0x3fc9b4, { roughness: 0.45 })); return b; };
  [18.5, 21].forEach((z) => { sideBoard(-1, z); sideBoard(1, z); });
  // mezzanine seating
  const mezz = (sd, z0, z1, rows) => { const zl = z1 - z0, zc = (z0 + z1) / 2; box(5.5, 0.3, zl, sd * 20.25, 3.2, zc, M(0x3a4160)); box(0.18, 1.0, zl, sd * 17.5, 3.0, zc, navy); for (let i = 0; i < rows; i++) box(0.85, 0.42, zl - 0.6, sd * (18.4 + i * 0.9), 3.56 + i * 0.42, zc, white); for (let z = z0 + 1; z < z1; z += 6) box(0.3, 3.05, 0.3, sd * 17.7, 1.52, z, M(0xc9ced6)); };
  mezz(-1, 0, 36, 5); mezz(1, -3, 13, 4);
  // scoring tables and drape at the near end
  [6.3, 10.7].forEach((x) => box(4.2, 0.76, 0.9, x, 0.38, 37.4, dark));
  box(36, 2.4, 0.12, 0, 1.2, 39.4, M(0x0e0f14, { roughness: 1 }));
  // awards podium
  box(1.0, 0.6, 0.9, 0, 0.3, 36.2, dark); box(1.0, 0.42, 0.9, 1.0, 0.21, 36.2, dark); box(1.0, 0.3, 0.9, -1.0, 0.15, 36.2, dark);
  // scoreboard and the facility's own sponsor boards on the end wall (not USA Diving inventory)
  box(9.4, 6.4, 0.3, 0, 9.6, 42.3, M(0xf2c318, { roughness: 0.6 }), false); box(8.2, 4.2, 0.32, 0, 9.6, 42.28, M(0x1a1c22, { roughness: 0.5 }), false);
  [-6.6, 6.6].forEach((x) => box(3.3, 1.5, 0.15, x, 7.3, 42.3, M(0xf7f8fa), false));
  for (let i = 0; i < 11; i++) box(2.25, 1.3, 0.15, -12.5 + i * 2.5, 5.6, 42.3, M(i === 8 ? 0xf2a23a : i === 9 ? 0xf2d21a : 0xf7f8fa), false);
  return g;
}

/* ── signs ────────────────────────────────────────────── */
// A fabric wall that can curve in plan (arc or S-wave) and slope along its top edge.
function wallShape(s) {
  const N = 40, pos = [], uv = [], idx = [], edge = [], low = s.low || 1, d = s.d || 0;
  const zAt = (u) => s.plan === 'arc' ? d * (2 * u - 1) * (2 * u - 1) - d / 2 : s.plan === 'swave' ? d / 2 * Math.sin(2 * Math.PI * u) : 0;
  for (let k = 0; k <= N; k++) {
    const u = k / N, x = (u - 0.5) * s.w, z = zAt(u), top = s.h * (low + (1 - low) * u) - s.h / 2;
    pos.push(x, -s.h / 2, z, x, top, z); uv.push(u, 0, u, (top + s.h / 2) / s.h);
    if (k < N) { const a = k * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  for (let k = 0; k <= N; k++) edge.push(new THREE.Vector3(pos[k * 6], pos[k * 6 + 1], pos[k * 6 + 2]));
  for (let k = N; k >= 0; k--) edge.push(new THREE.Vector3(pos[k * 6 + 3], pos[k * 6 + 4], pos[k * 6 + 5]));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return { g, edge };
}
// Lays artwork out on an arch. A design drawn to the arch's own shape is used as one skin.
// Anything else (a logo, a wide backdrop design) goes whole on the header and whole on each leg.
const archPick = new Map();
function archLayout(s, img) {
  if (s.archFit === 'skin' || s.archFit === 'logo') return s.archFit;
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, sa = s.w / s.h, key = (img.src || '').slice(-80) + '|' + iw + 'x' + ih + '|' + sa.toFixed(2);
  if (archPick.has(key)) return archPick.get(key);
  // One skin only when the picture is the arch's shape, solid, and blank where the opening is.
  let pick = 'logo';
  if (Math.abs(iw / ih - sa) / sa < 0.12) try {
    const c = document.createElement('canvas'); c.width = c.height = 24; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, 24, 24);
    const d = g.getImageData(0, 0, 24, 24).data; let lo = [255, 255, 255], hi = [0, 0, 0], solid = true;
    for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) { const i = (y * 24 + x) * 4; if (d[i + 3] < 250) solid = false; if (x > 7 && x < 16 && y > 9 && y < 22) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], d[i + k]); hi[k] = Math.max(hi[k], d[i + k]); } }
    if (solid && Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) < 28) pick = 'skin';
  } catch (e) { /* keep logo */ }
  archPick.set(key, pick); return pick;
}
function archTex(s, img, leg, head, headOnly) {
  const k = Math.min(420, 2048 / Math.max(s.w, s.h)), W = Math.round(s.w * k), H = Math.round(s.h * k), c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height; let bg = '#ffffff';
  if (headOnly) { g.fillStyle = '#fbfcfe'; g.fillRect(0, 0, W, H); g.drawImage(img, 0, 0, W, head * k); g.lineWidth = Math.max(6, leg * k * 0.12); g.strokeStyle = headOnly; g.strokeRect(g.lineWidth / 2, g.lineWidth / 2, W - g.lineWidth, H - g.lineWidth); bg = '#fbfcfe'; }
  else if (archLayout(s, img) === 'skin') { g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H); g.drawImage(img, 0, 0, W, H); }
  else {
    try { const t = document.createElement('canvas'); t.width = 4; t.height = 1; const tg = t.getContext('2d'), e = Math.max(1, Math.min(6, iw >> 4, ih >> 4));
      [[0, 0], [iw - e, 0], [0, ih - e], [iw - e, ih - e]].forEach((q, i) => tg.drawImage(img, q[0], q[1], e, e, i, 0, 1, 1));
      const d = tg.getImageData(0, 0, 4, 1).data, px = [0, 1, 2, 3].map((i) => [d[i * 4], d[i * 4 + 1], d[i * 4 + 2], d[i * 4 + 3]]);
      const same = px.every((q) => q[3] > 240 && Math.abs(q[0] - px[0][0]) + Math.abs(q[1] - px[0][1]) + Math.abs(q[2] - px[0][2]) < 36);
      if (same) bg = 'rgb(' + [0, 1, 2].map((k) => Math.round(px.reduce((n, q) => n + q[k], 0) / 4)).join(',') + ')'; } catch (e) { /* keep white */ }
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    const fit = (x, y, w, h, pad) => { const aw = w * (1 - pad), ah = h * (1 - pad), sc = Math.min(aw / iw, ah / ih); g.drawImage(img, x + (w - iw * sc) / 2, y + (h - ih * sc) / 2, iw * sc, ih * sc); };
    const hp = head * k, lp = leg * k; fit(lp * 0.3, 0, W - lp * 0.6, hp, 0.16);
    [0, W - lp].forEach((x) => {
      const lh = H - hp;
      if (iw / ih > 1.5) { const zone = lh * 0.72; g.save(); g.translate(x + lp / 2, hp + lh * 0.46); g.rotate(-Math.PI / 2); const sc = Math.min(zone / iw, lp * 0.8 / ih); g.drawImage(img, -iw * sc / 2, -ih * sc / 2, iw * sc, ih * sc); g.restore(); }
      else fit(x, hp + lh * 0.08, lp, lh * 0.5, 0.14);
    });
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return { tex: t, bg: new THREE.Color(bg) };
}
// The Square Fabric Arch is a 3 ft deep walk-through: a header across the top and a side panel down each side.
// Its print file is one long strip (leg, header, leg). A strip is cut into those three parts; a logo goes on the
// header and repeats down the side panels, the way the 2025 skin does.
function tunnelTex(s, img, head, dp, labelCol) {
  const k = 300, iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k); return c; };
  const hc = mk(s.w, head), a = mk(dp, s.h), b = mk(dp, s.h), hg = hc.getContext('2d'), ag = a.getContext('2d'), bgx = b.getContext('2d'); let bg = '#ffffff';
  const strip = !labelCol && ih / iw > 4;
  if (labelCol) { bg = '#fbfcfe'; hg.drawImage(img, 0, 0, hc.width, hc.height); [ag, bgx].forEach((g) => { const c = g.canvas, lw = 14; g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height); g.lineWidth = lw; g.strokeStyle = labelCol; g.strokeRect(lw / 2, lw / 2, c.width - lw, c.height - lw); }); }
  else if (strip) {
    const f = s.h / (2 * s.h + s.w), legPx = ih * f, midPx = ih - 2 * legPx;
    ag.drawImage(img, 0, ih - legPx, iw, legPx, 0, 0, a.width, a.height);
    bgx.save(); bgx.translate(b.width, b.height); bgx.rotate(Math.PI); bgx.drawImage(img, 0, 0, iw, legPx, 0, 0, b.width, b.height); bgx.restore();
    // the header runs up the strip; turn it upright, keep the logo's shape and crop to the header band
    hg.fillStyle = '#e4e5e9'; try { const t = document.createElement('canvas'); t.width = t.height = 1; const tg = t.getContext('2d'); tg.drawImage(img, 2, ih / 2, 2, 2, 0, 0, 1, 1); const d = tg.getImageData(0, 0, 1, 1).data; hg.fillStyle = bg = 'rgb(' + d[0] + ',' + d[1] + ',' + d[2] + ')'; } catch (e) { /* grey */ }
    hg.fillRect(0, 0, hc.width, hc.height);
    const sc = Math.min(hc.width / midPx, hc.height / iw) * 1.0, sc2 = Math.max(sc, hc.width / midPx * 0.86);
    hg.save(); hg.translate(hc.width / 2, hc.height / 2); hg.rotate(Math.PI / 2); hg.drawImage(img, 0, legPx, iw, midPx, -iw * sc2 / 2, -midPx * sc2 / 2, iw * sc2, midPx * sc2); hg.restore();
  } else {
    try { const t = document.createElement('canvas'); t.width = 4; t.height = 1; const tg = t.getContext('2d'), e = Math.max(1, Math.min(6, iw >> 4, ih >> 4));
      [[0, 0], [iw - e, 0], [0, ih - e], [iw - e, ih - e]].forEach((q, i) => tg.drawImage(img, q[0], q[1], e, e, i, 0, 1, 1));
      const d = tg.getImageData(0, 0, 4, 1).data, px = [0, 1, 2, 3].map((i) => [d[i * 4], d[i * 4 + 1], d[i * 4 + 2], d[i * 4 + 3]]);
      if (px.every((q) => q[3] > 240 && Math.abs(q[0] - px[0][0]) + Math.abs(q[1] - px[0][1]) + Math.abs(q[2] - px[0][2]) < 36)) bg = 'rgb(' + [0, 1, 2].map((n) => Math.round(px.reduce((m, q) => m + q[n], 0) / 4)).join(',') + ')'; } catch (e) { /* white */ }
    hg.fillStyle = bg; hg.fillRect(0, 0, hc.width, hc.height);
    const sc = Math.min(hc.width * 0.8 / iw, hc.height * 0.76 / ih); hg.drawImage(img, (hc.width - iw * sc) / 2, (hc.height - ih * sc) / 2, iw * sc, ih * sc);
    [ag, bgx].forEach((g) => { const c = g.canvas; g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
      const lw = Math.min(c.width * 0.4, c.width * 0.2 * iw / ih), lh = lw * ih / iw, rowH = Math.max(lh * 1.7, c.width * 0.2), colW = c.width * 0.5;
      for (let r = 0, y = rowH * 0.5; y < c.height + rowH; r++, y += rowH) for (let x = (r % 2 ? 0 : colW / 2); x < c.width + colW; x += colW) g.drawImage(img, x - lw / 2, y - lh / 2, lw, lh); });
  }
  const T = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  return { head: T(hc), a: T(a), b: T(b), bg: new THREE.Color(bg), strip };
}
// The Welcome Arch is one flat skin with a round-topped doorway cut out of it. A print file drawn with the doorway
// left blank is used as it is; anything else goes above the doorway and on each side of it.
function roundTex(s, img, ow, oh, labelCol) {
  const k = Math.min(420, 2048 / Math.max(s.w, s.h)), W = Math.round(s.w * k), H = Math.round(s.h * k), c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height; let skin = false, bg = '#ffffff';
  const band = H * (1 - oh) * 0.82, side = W * (1 - ow) / 2;
  if (labelCol) { g.fillStyle = '#fbfcfe'; g.fillRect(0, 0, W, H); g.drawImage(img, 0, 0, W, band); g.lineWidth = Math.max(8, W * 0.012); g.strokeStyle = labelCol; g.strokeRect(g.lineWidth / 2, g.lineWidth / 2, W - g.lineWidth, H - g.lineWidth); }
  else {
    try { const t = document.createElement('canvas'); t.width = t.height = 24; const tg = t.getContext('2d'); tg.drawImage(img, 0, 0, 24, 24); const d = tg.getImageData(0, 0, 24, 24).data; let lo = [255, 255, 255], hi = [0, 0, 0], solid = true;
      for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) { const i = (y * 24 + x) * 4; if (d[i + 3] < 250) solid = false; if (x > 9 && x < 14 && y > 11 && y < 23) for (let n = 0; n < 3; n++) { lo[n] = Math.min(lo[n], d[i + n]); hi[n] = Math.max(hi[n], d[i + n]); } }
      skin = s.archFit === 'skin' || (s.archFit !== 'logo' && solid && iw / ih > 0.8 && iw / ih < 2 && Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) < 28);
      if (!skin && d[3] > 240 && Math.abs(d[0] - d[92]) + Math.abs(d[1] - d[93]) + Math.abs(d[2] - d[94]) < 36) bg = 'rgb(' + d[0] + ',' + d[1] + ',' + d[2] + ')'; } catch (e) { /* logo on white */ }
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    if (skin) g.drawImage(img, 0, 0, W, H);
    else { const fit = (x, y, w, h) => { const sc = Math.min(w * 0.8 / iw, h * 0.8 / ih); g.drawImage(img, x + (w - iw * sc) / 2, y + (h - ih * sc) / 2, iw * sc, ih * sc); };
      fit(0, 0, W, band); fit(0, H * 0.34, side, H * 0.4); fit(W - side, H * 0.34, side, H * 0.4); }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return { tex: t, skin };
}
function roundArchGeo(w, h, ow, oh) {
  const r = w * ow / 2, top = -h / 2 + h * oh, sh = new THREE.Shape();
  sh.moveTo(-w / 2, -h / 2); sh.lineTo(-r, -h / 2); sh.lineTo(-r, top - r); sh.absarc(0, top - r, r, Math.PI, 0, true); sh.lineTo(r, -h / 2); sh.lineTo(w / 2, -h / 2); sh.lineTo(w / 2, h / 2); sh.lineTo(-w / 2, h / 2); sh.closePath();
  const g = new THREE.ShapeGeometry(sh, 24), pos = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / w + 0.5, pos.getY(i) / h + 0.5);
  return g;
}
async function buildSigns() {
  const old = signs; signs = new THREE.Group(); signs.userData.trash = []; scene.add(signs);
  if (old) { scene.remove(old); (old.userData.trash || []).forEach((t) => t.dispose()); old.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) [].concat(o.material).forEach((m) => m.dispose()); }); }
  const showLabels = $('m3Labels').checked, mine = signs, trash = signs.userData.trash;
  for (const s of model().signs) {
    const a = D.assetById(s.assetId), fid = D.creativeOf(s), art = fid ? await artTex(fid) : null;
    if (mine !== signs) return;
    const st = a ? a.status : 'Open', col = new THREE.Color(D.STATUS_COLOR[st] || '#059669');
    const tex = art || (showLabels ? labelTex(s, a) : null); if (tex && !art) trash.push(tex);
    const faceMat = (t, side) => new THREE.MeshStandardMaterial({ map: t, color: 0xffffff, roughness: 1, envMapIntensity: 0.2, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: t ? 0.42 : 0.25, side: side || THREE.FrontSide });
    const part = (ox, oy, rx, ry) => { if (!tex) return null; const c = tex.clone(); c.offset.set(ox, oy); c.repeat.set(rx, ry); c.needsUpdate = true; trash.push(c); return c; };
    const edge = new THREE.MeshStandardMaterial({ color: 0xf2f4f7, roughness: 0.9, emissive: 0xffffff, emissiveIntensity: 0.3 });
    const grp = new THREE.Group(); grp.position.set(s.x, s.y, s.z); grp.rotation.y = s.ry || 0; grp.userData.sid = s.id;
    const tag = (m) => { m.castShadow = true; m.receiveShadow = true; m.userData.sid = s.id; return m; };
    const box = (w, h, dp, t) => tag(new THREE.Mesh(new THREE.BoxGeometry(w, h, dp), [edge, edge, edge, edge, faceMat(t), dp > 0.1 ? faceMat(t) : edge]));
    const lines = (geo, color) => new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color }));
    const marks = (m, w, h, dp) => { if (art && showLabels) m.add(lines(new THREE.EdgesGeometry(new THREE.BoxGeometry(w + 0.06, h + 0.06, dp + 0.02)), col)); if (s.id === selId) m.add(lines(new THREE.EdgesGeometry(new THREE.BoxGeometry(w + 0.16, h + 0.16, dp + 0.04)), 0x009ac7)); };
    if (s.kind === 'aframe') {
      const tilt = 0.26, off = Math.sin(tilt) * s.h / 2 + 0.03;
      const b1 = box(s.w, s.h, 0.05, tex); b1.rotation.x = -tilt; b1.position.z = off;
      const b2 = box(s.w, s.h, 0.05, tex); b2.rotation.y = Math.PI; b2.rotation.x = tilt; b2.position.z = -off;
      [b1, b2].forEach((b) => { marks(b, s.w, s.h, 0.05); grp.add(b); });
    } else if (s.kind === 'wall') {
      const sh = wallShape(s), m = tag(new THREE.Mesh(sh.g, faceMat(tex, THREE.DoubleSide)));
      const loop = (color, lift) => { const l = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(sh.edge), new THREE.LineBasicMaterial({ color })); l.scale.setScalar(lift); m.add(l); };
      if (art && showLabels) loop(col, 1.005); if (s.id === selId) loop(0x009ac7, 1.03);
      grp.add(m);
    } else if (s.kind === 'arch' && (displayOf(s) || {}).round) {
      const rr = displayOf(s).round; let lt = null;
      const rt = art ? roundTex(s, art.image, rr[0], rr[1]) : showLabels ? roundTex(s, (lt = labelTex({ w: s.w, h: s.h * (1 - rr[1]) * 0.82, label: s.label, name: s.name }, a)).image, rr[0], rr[1], '#' + col.getHexString()) : null; if (lt) lt.dispose();
      if (rt) trash.push(rt.tex);
      [0, Math.PI].forEach((ry) => { const m = tag(new THREE.Mesh(roundArchGeo(s.w, s.h, rr[0], rr[1]), rt ? faceMat(rt.tex) : edge)); m.rotation.y = ry; m.position.z = ry ? -0.03 : 0.03; grp.add(m); });
      const hitBox = new THREE.Mesh(new THREE.BoxGeometry(s.w, s.h, 0.1), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })); hitBox.userData.sid = s.id; marks(hitBox, s.w, s.h, 0.1); grp.add(hitBox);
    } else if (s.kind === 'arch' && (displayOf(s) || {}).tunnel) {
      const head = Math.min(displayOf(s).tunnel, s.h / 2), dp = s.depth || 0.95, th = 0.05;
      let lt = null; const tt = art ? tunnelTex(s, art.image, head, dp) : showLabels ? tunnelTex(s, (lt = labelTex({ w: s.w, h: head, label: s.label, name: s.name }, a)).image, head, dp, '#' + col.getHexString()) : null; if (lt) lt.dispose();
      if (tt) trash.push(tt.head, tt.a, tt.b);
      const sideMat = tt ? new THREE.MeshStandardMaterial({ color: tt.bg, roughness: 0.9, emissive: tt.bg, emissiveIntensity: 0.3 }) : edge, fm = (t) => t ? faceMat(t) : edge;
      const pa = tag(new THREE.Mesh(new THREE.BoxGeometry(th, s.h, dp), [fm(tt && tt.a), fm(tt && tt.a), sideMat, sideMat, sideMat, sideMat])); pa.position.x = -(s.w / 2 - th / 2);
      const pb = tag(new THREE.Mesh(new THREE.BoxGeometry(th, s.h, dp), [fm(tt && tt.b), fm(tt && tt.b), sideMat, sideMat, sideMat, sideMat])); pb.position.x = s.w / 2 - th / 2;
      grp.add(pa, pb);
      [dp / 2 - th / 2, -(dp / 2 - th / 2)].forEach((z) => { const hd = tag(new THREE.Mesh(new THREE.BoxGeometry(s.w, head, th), [sideMat, sideMat, sideMat, sideMat, fm(tt && tt.head), fm(tt && tt.head)])); hd.position.set(0, s.h / 2 - head / 2, z); grp.add(hd); });
      const hitBox = new THREE.Mesh(new THREE.BoxGeometry(s.w, s.h, dp), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })); hitBox.userData.sid = s.id; marks(hitBox, s.w, s.h, dp); grp.add(hitBox);
    } else if (s.kind === 'arch') {
      const leg = Math.min(s.leg || 0.5, s.w / 3), head = Math.min(s.head || 0.45, s.h / 2), dp = s.depth || 0.3, lu = leg / s.w, hv = head / s.h;
      // Artwork is laid out for the arch, not stretched over the opening.
      let laid = art ? archTex(s, art.image, leg, head) : null;
      if (!art && showLabels) { const lt = labelTex({ w: s.w, h: head, label: s.label, name: s.name }, a); laid = archTex(s, lt.image, leg, head, '#' + col.getHexString()); lt.dispose(); }
      if (laid) trash.push(laid.tex);
      const src = laid ? laid.tex : tex, sideMat = laid ? new THREE.MeshStandardMaterial({ color: laid.bg, roughness: 0.9, emissive: laid.bg, emissiveIntensity: 0.3 }) : edge;
      const cut = (ox, oy, rx, ry) => { if (!src) return null; const c = src.clone(); c.offset.set(ox, oy); c.repeat.set(rx, ry); c.needsUpdate = true; trash.push(c); return c; };
      const abox = (w, h, t) => tag(new THREE.Mesh(new THREE.BoxGeometry(w, h, dp), [sideMat, sideMat, sideMat, sideMat, faceMat(t), faceMat(t)]));
      const L = abox(leg, s.h - head, cut(0, 0, lu, 1 - hv)); L.position.set(-(s.w / 2 - leg / 2), -head / 2, 0);
      const Rr = abox(leg, s.h - head, cut(1 - lu, 0, lu, 1 - hv)); Rr.position.set(s.w / 2 - leg / 2, -head / 2, 0);
      const T = abox(s.w, head, cut(0, 1 - hv, 1, hv)); T.position.y = s.h / 2 - head / 2;
      [L, Rr, T].forEach((b) => grp.add(b));
      const hitBox = new THREE.Mesh(new THREE.BoxGeometry(s.w, s.h, dp), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })); hitBox.userData.sid = s.id; marks(hitBox, s.w, s.h, dp); grp.add(hitBox);
    } else if (s.kind === 'bleacher') {
      // Team seating: aluminium rows stepping up away from the pool, with the team's banner on the front rail.
      const n = Math.max(1, s.rows || 3), dp = s.d || 2, rh = s.h / n, seat = new THREE.MeshStandardMaterial({ color: 0xc9ccd2, roughness: 0.45, metalness: 0.55 });
      for (let i = 0; i < n; i++) { const st = tag(new THREE.Mesh(new THREE.BoxGeometry(s.w, rh * (i + 1), dp / n), seat)); st.position.set(0, -s.h / 2 + rh * (i + 1) / 2, dp / 2 - (i + 0.5) * dp / n); grp.add(st); }
      const bt = art || teamTex(s); if (!art) trash.push(bt);
      const bh = Math.min(0.6, s.h * 0.55), ban = tag(new THREE.Mesh(new THREE.PlaneGeometry(s.w, bh), faceMat(bt))); ban.position.set(0, -s.h / 2 + bh / 2 + 0.05, dp / 2 + 0.03); grp.add(ban);
      const hitBox = new THREE.Mesh(new THREE.BoxGeometry(s.w, s.h, dp), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })); hitBox.userData.sid = s.id; marks(hitBox, s.w, s.h, dp); grp.add(hitBox);
    } else { const b = box(s.w, s.h, 0.05, tex); marks(b, s.w, s.h, 0.05); grp.add(b); }
    signs.add(grp);
  }
  draw();
}

/* ── rendering and picking ────────────────────────────── */
function inside() { return ROOMS[roomKey || 'com'].inside(cam.position); }
function draw() { if (!visible || needs) return; needs = true; requestAnimationFrame(() => { needs = false; if (!R) return; room.userData.roof.visible = inside(); R.render(scene, cam); }); }
const TOUCH = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
const PHONE = () => window.innerWidth <= 700;
function resize() { const st = $('m3Stage'), full = st.classList.contains('dk-full'), h = full ? window.innerHeight : PHONE() ? Math.max(320, Math.round(window.innerHeight * 0.66)) : Math.max(420, Math.min(window.innerHeight - 210, 900)); st.style.height = full ? '' : h + 'px'; if (window.innerWidth > 1000) $('m3Panel').style.height = (h + st.previousElementSibling.offsetHeight) + 'px'; else $('m3Panel').style.height = ''; const w = st.clientWidth; R.setSize(w, h, false); cam.aspect = w / h; cam.fov = fovFor(cam.aspect); cam.updateProjectionMatrix(); draw(); }
// The views are framed for a wide screen. On a tall phone screen, open the lens up so the sides of each view stay in the picture.
function fovFor(a) { const t = Math.tan(20 * Math.PI / 180) * 1.35 / a; return a >= 1.35 ? 40 : Math.min(78, 2 * Math.atan(t) * 180 / Math.PI); }
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
function pick(e) {
  const r = R.domElement.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, cam); const hit = ray.intersectObjects(signs ? signs.children : [], true).filter((h) => h.object.isMesh)[0];
  return hit ? hit.object.userData.sid : null;
}
const COM_VIEWS = [
  ['Overview', [-33, 24, 50], [0, 2, 13]], ['Broadcast side', [-19.5, 6.2, 24], [1, 4, -1]], ['Deck level', [0, 1.7, 34], [0, 4.2, 0]],
  ['1m end', [14, 2.2, 11], [10, 1.5, -2]], ['Left deck', [-9, 1.8, 20], [-14.5, 0.6, 11]], ['Entrance', [9, 2.0, 27], [17.4, 1.3, 33.5]], ['Awards end', [0, 5.5, 14], [0, 3.2, 40]], ['Podium', [0.6, 1.5, 30.6], [0, 0.7, 36.4]], ['From above', [0, 62, 18.1], [0, 0, 18]]
];
/* ── venues: each room has its own geometry, starting signs, camera views and limits ── */
const ROOMS = {
  com: { build: () => buildRoom(), signs: defaultSigns, migrate, views: COM_VIEWS, sun: { pos: [-10, 34, 24], target: [0, 0, 14], box: 34 }, addAt: { x: 0, z: 37, ry: Math.PI },
    inside: (p) => p.y < 13 && Math.abs(p.x) < 23 && p.z > -6.5 && p.z < 42.5, clampX: (x) => Math.max(-22, Math.min(22, x)), clampZ: (z) => Math.max(-6, Math.min(42, z)), addNote: 'Added at the near end of the pool.' },
  bgsu: { build: () => BG.buildRoom(THREE, scene, canvasTex), signs: BG.defaultSigns, migrate: BG.migrate, views: BG.VIEWS, sun: BG.SUN, addAt: BG.ADD_AT,
    inside: BG.inside, clampX: BG.clampX, clampZ: BG.clampZ, addNote: 'Added in front of the awards end.' }
};
const venueRoom = () => { const k = D.venue().room; return ROOMS[k] ? k : 'com'; };
const VIEWS_NOW = () => ROOMS[roomKey || 'com'].views;
function setRoom() {
  const k = venueRoom(); if (k === roomKey) return false;
  if (room) { scene.remove(room); room.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) [].concat(o.material).forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); }); }); }
  roomKey = k; const rm = ROOMS[k]; room = rm.build();
  if (sun) { sun.position.set(...rm.sun.pos); sun.target.position.set(...rm.sun.target); const b = rm.sun.box; Object.assign(sun.shadow.camera, { left: -b, right: b, top: b, bottom: -b, far: 120 }); sun.shadow.camera.updateProjectionMatrix(); }
  $('m3ViewSel').innerHTML = VIEWS_NOW().map((v, i) => '<option value="' + i + '">' + v[0] + '</option>').join('');
  $('m3Views').innerHTML = VIEWS_NOW().map((v, i) => '<button class="dk-btn small" data-view="' + i + '">' + v[0] + '</button>').join('');
  selId = null; return true;
}
function zoomBy(f) {
  const off = new THREE.Vector3().subVectors(cam.position, controls.target), len = off.length();
  off.setLength(Math.max(controls.minDistance, Math.min(controls.maxDistance, len * f))); cam.position.copy(controls.target).add(off); controls.update(); draw();
}
// Slide the camera and its target together by a screen-space drag, so the spot under the fingers stays under them.
function panBy(dx, dy) {
  const h = R.domElement.clientHeight || 1, k = 2 * cam.position.distanceTo(controls.target) * Math.tan(cam.fov * Math.PI / 360) / h;
  cam.updateMatrix(); const right = new THREE.Vector3().setFromMatrixColumn(cam.matrix, 0), up = new THREE.Vector3().setFromMatrixColumn(cam.matrix, 1);
  const off = right.multiplyScalar(-dx * k).add(up.multiplyScalar(dy * k)); cam.position.add(off); controls.target.add(off); controls.update(); draw();
}
function goView(i) { const VIEWS = VIEWS_NOW(); cam.position.set(...VIEWS[i][1]); controls.target.set(...VIEWS[i][2]); controls.update(); document.querySelectorAll('#m3Views .dk-btn').forEach((b, k) => { b.classList.toggle('on', k === i); if (k === i && PHONE() && b.scrollIntoView) b.scrollIntoView({ block: 'nearest', inline: 'center' }); }); $('m3ViewSel').value = i; draw(); }

/* ── side panel ───────────────────────────────────────── */
function renderPanel() {
  const box = $('m3Panel'), e = D.ev(), s = signById(selId), esc = D.esc;
  if (!s) {
    box.innerHTML = '<h3>Signs in this venue</h3><p>Drag any sign to move it. Click it to edit it, and use the turn buttons that appear over the model. Drop a picture onto a sign to see the artwork in place. ' + (TOUCH ? 'On a phone, drag with one finger to turn the room, pinch to zoom, and drag with two fingers to slide. Tap a sign to pick it, then drag it to move it.' : 'Drag empty space to turn the room, scroll or pinch to zoom.') + '</p><div class="dk-zlist">' +
      model().signs.map((x) => { const a = D.assetById(x.assetId); if (x.kind === 'bleacher') return '<button data-sid="' + x.id + '"><span>' + esc((x.label || 'Team') + ' seating') + '</span><span class="dk-pill Comped">Team</span></button>'; return '<button data-sid="' + x.id + '"><span>' + esc(x.label || (a ? a.name : x.name)) + '</span><span class="dk-pill ' + (a ? a.status : 'Open') + '">' + (a ? a.status : 'Not linked') + '</span></button>'; }).join('') + '</div>';
    return;
  }
  const a = D.assetById(s.assetId), fid = D.creativeOf(s), deg = Math.round((s.ry || 0) * 180 / Math.PI);
  if (s.kind === 'bleacher') {
    box.innerHTML = '<h3>Team seating</h3><p>A deck bleacher for one team. Drag it to where the team sits. Arrow keys nudge, Q and E turn it.</p>' +
      '<label>Team<input id="m3Team" value="' + esc(s.label || '') + '"></label>' +
      '<div class="dk-adjust"><label>Banner colour<input id="m3C1" type="color" value="' + esc(s.color || '#4f2c1d') + '"></label><label>Lettering<input id="m3C2" type="color" value="' + esc(s.color2 || '#ffffff') + '"></label></div>' +
      '<label>Placement, in metres</label><div class="dk-adjust">' +
      [['x', 'Left / right', s.x], ['z', 'Diving end / shallow end', s.z], ['deg', 'Turn, degrees', deg], ['w', 'Length', s.w], ['d', 'Depth', s.d || 2], ['rows', 'Rows', s.rows || 3]].map((f) => '<label>' + f[1] + '<input data-adj="' + f[0] + '" type="number" step="' + (f[0] === 'deg' ? 5 : f[0] === 'rows' ? 1 : 0.1) + '" value="' + (Math.round(f[2] * 100) / 100) + '"></label>').join('') + '</div>' +
      '<div class="row" style="margin-top:auto"><button class="dk-btn" id="m3Done">Done</button><button class="dk-btn" id="m3Copy">Copy</button><button class="dk-btn danger" id="m3Del">Remove</button></div>';
    return;
  }
  const disp = displayOf(s);
  box.innerHTML = '<h3>Sign</h3>' + (disp && disp.own != null ? '<p><b>' + esc(disp.name) + '</b><br>' + esc(disp.size) + '. USA Diving owns ' + disp.own + '.' + (disp.skin ? '<br>' + esc(disp.skin) : '') + '</p>' : '') +
    '<label>Display type<select id="m3Type"><option value="">Keep as it is</option>' + DISPLAYS.map((d) => '<option value="' + d.key + '"' + (d.key === s.preset ? ' selected' : '') + '>' + esc(d.name) + '</option>').join('') + '</select></label>' +
    '<label>Inventory asset<select id="m3Asset"><option value="">Not linked</option>' + e.assets.map((x) => '<option value="' + x.id + '"' + (x.id === s.assetId ? ' selected' : '') + '>' + esc(x.name) + '</option>').join('') + '</select></label>' +
    (a ? '<label>Status<select id="m3Status" class="st-' + a.status + '">' + D.STATUSES.map((x) => '<option' + (x === a.status ? ' selected' : '') + '>' + x + '</option>').join('') + '</select></label>' +
      '<label>Sponsor<input id="m3Sponsor" value="' + esc(a.sponsor) + '"></label><label>Agreed price each<input id="m3Price" inputmode="decimal" value="' + esc(a.price) + '" placeholder="Uses the ' + esc(a.tier) + ' tier"></label>' : '<p>Link this sign to an inventory asset to track its status and price.</p>') +
    '<label>Sponsor artwork for this event<div class="dk-drop" id="m3Drop">' + (fid ? '<img id="m3Prev" alt="">Click or drop to replace' : 'Drop or paste a picture here, or click to choose') + '</div><input type="file" id="m3File" accept="image/*,.heic,.heif" hidden></label>' +
    D.artChoicesHtml(fid) +
    (s.kind === 'arch' && fid && !(disp && (disp.tunnel || disp.round)) ? '<label>Artwork layout<select id="m3ArchFit">' + [['', 'Automatic'], ['logo', 'Logo on the header and each leg'], ['skin', 'One design across the whole arch']].map((o) => '<option value="' + o[0] + '"' + ((s.archFit || '') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select></label>' : '') +
    '<div class="row">' + (fid ? '<button class="dk-btn small" id="m3CopyArt">Copy artwork</button>' : '') + (D.clip() && D.clip() !== fid ? '<button class="dk-btn small" id="m3PasteArt">Paste artwork</button>' : '') +
    (fid && !(disp && disp.own != null) ? '<button class="dk-btn small" id="m3Fit">Match sign shape to artwork</button>' : '') + (fid ? '<button class="dk-btn small" id="m3Clear">Remove artwork</button>' : '') + '</div><p id="m3FitNote" hidden></p>' +
    '<label>Placement, in metres</label><div class="dk-adjust">' +
    [['x', 'Left / right', s.x], ['z', 'Tower end / near end', s.z], ['y', 'Height off deck', s.y], ['deg', 'Turn, degrees', deg], ['w', 'Width', s.w], ['h', 'Height', s.h]].map((f) => '<label>' + f[1] + '<input data-adj="' + f[0] + '" type="number" step="' + (f[0] === 'deg' ? 5 : 0.1) + '" value="' + (Math.round(f[2] * 100) / 100) + '"></label>').join('') + '</div>' +
    '<div class="row" style="margin-top:auto"><button class="dk-btn" id="m3Done">Done</button><button class="dk-btn" id="m3Copy">Copy sign</button><button class="dk-btn danger" id="m3Del">Remove sign</button></div>';
  if (fid) D.fileUrl(fid).then((u) => { const im = $('m3Prev'); if (im && u) im.src = u; });
  if (fid) D.getImg(fid).then((im) => {
    const n = $('m3FitNote'); if (!n || !im || selId !== s.id) return;
    if (s.kind === 'arch' && disp && disp.round) { n.hidden = false; n.textContent = 'A print file drawn with the doorway left blank is shown as printed. A logo goes above the doorway and on each side of it.'; return; }
    if (s.kind === 'arch' && disp && disp.tunnel) { n.hidden = false; n.textContent = im.naturalHeight / im.naturalWidth > 4 ? 'Read as the Backdrop Source print strip: one side panel, the header, then the other side panel.' : 'Shown on the header and repeated down both side panels, like the 2025 skin. Drop in the Backdrop Source print strip to see it exactly as printed.'; return; }
    if (s.kind === 'arch') { n.hidden = false; n.textContent = archLayout(s, im) === 'skin' ? 'Used as one design across the whole arch. The opening cuts out the middle.' : 'Shown whole on the header and on each leg, on its own background colour. Nothing is stretched or cut by the opening.'; return; }
    const sa = s.w / s.h, ia = im.naturalWidth / im.naturalHeight; if (Math.abs(sa - ia) / sa < 0.04) return;
    n.hidden = false; n.textContent = 'This sign is ' + sa.toFixed(2) + ' to 1 and the artwork is ' + ia.toFixed(2) + ' to 1, so it is ' + (ia > sa ? 'squeezed' : 'stretched') + ' sideways here. For print, design it at ' + (s.w / FT).toFixed(1) + ' x ' + (s.h / FT).toFixed(1) + ' ft.';
  });
}
function renderAddSel() {
  const placed = {}; model().signs.forEach((x) => { if (x.preset) placed[x.preset] = (placed[x.preset] || 0) + 1; });
  $('m3AddSel').innerHTML = '<option value="">Add a sign or display</option>' + DISPLAYS.map((d) => '<option value="' + d.key + '">' + D.esc(d.name) + ' (' + D.esc(d.size) + ')' + (d.own != null ? ': own ' + d.own + ', ' + (placed[d.key] || 0) + ' placed' : '') + '</option>').join('') + '<option value="team">Team seating block (deck bleacher)</option>';
}
const norm = (a) => { a = a % (2 * Math.PI); if (a > Math.PI) a -= 2 * Math.PI; if (a <= -Math.PI) a += 2 * Math.PI; return a; };
function turn(deg, square) {
  const s = signById(selId); if (!s) return;
  const step = Math.PI / 4; s.ry = square ? norm(Math.round((s.ry || 0) / (Math.PI / 2)) * (Math.PI / 2)) : Math.abs(deg) === 45 ? norm((deg > 0 ? Math.floor((s.ry || 0) / step + 1.0001) : Math.ceil((s.ry || 0) / step - 1.0001)) * step) : norm((s.ry || 0) + deg * Math.PI / 180);
  D.changed(); renderPanel(); buildSigns();
}
function nudge(dx, dz) {
  const s = signById(selId); if (!s) return;
  const f = new THREE.Vector3().subVectors(controls.target, cam.position); f.y = 0; f.normalize();
  s.x = r2(s.x + f.x * dz - f.z * dx); s.z = r2(s.z + f.z * dz + f.x * dx); D.changed(); renderPanel(); buildSigns();
}
function select(id) { const x = window.scrollX, y = window.scrollY; selId = id; $('m3Tools').hidden = !id; renderPanel(); renderAddSel(); $('m3Panel').scrollTop = 0; buildSigns(); window.scrollTo(x, y); }
async function setArt(id, file) {
  const s = signById(id); if (!s || !file) return;
  try { const f = await D.importImage(file, 1600); D.libAdd(f); D.setCreativeFor(s, f.id); D.changed(); selId = id; renderPanel(); buildSigns(); }
  catch (err) { D.toast('That file could not be read as a picture.', 'error'); }
}

function wire() {
  const el = R.domElement; let down = null; const tp = new Map(); let multi = false;
  let dragS = null; const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3(), grab = new THREE.Vector3();
  const floorPt = (e, y) => { const r = el.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, cam); plane.constant = -y; return ray.ray.intersectPlane(plane, hit); };
  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch' && tp.size > 1) return;   // a second finger is a pinch or slide, never a sign drag
    down = [e.clientX, e.clientY];
    const id = pick(e); if (!id) return;
    if (id !== selId) { if (e.pointerType === 'touch') return; select(id); }   // on touch a tap (on finger up) picks a sign
    const s = signById(id);
    if (e.shiftKey) { dragS = { s, moved: false, rot: true, ry0: s.ry || 0 }; controls.enabled = false; el.setPointerCapture(e.pointerId); }
    else if (floorPt(e, s.y)) { dragS = { s, moved: false }; grab.set(hit.x - s.x, 0, hit.z - s.z); controls.enabled = false; el.setPointerCapture(e.pointerId); }
  });
  el.addEventListener('pointerup', (e) => {
    if (dragS) { controls.enabled = true; const mv = dragS.moved; dragS = null; if (mv) { D.changed(); renderPanel(); } return; }
    if (!down || multi || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > (e.pointerType === 'touch' ? 10 : 5)) return; const id = pick(e); if (id !== selId) select(id);
  });
  el.addEventListener('pointermove', (e) => {
    if (dragS) {
      if (!dragS.moved && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 5) return;
      if (dragS.rot) { dragS.moved = true; dragS.s.ry = norm(dragS.ry0 + (e.clientX - down[0]) * 0.012); const gr = signs.children.filter((c) => c.userData.sid === dragS.s.id)[0]; if (gr) gr.rotation.y = dragS.s.ry; draw(); return; }
      if (!floorPt(e, dragS.s.y)) return; dragS.moved = true;
      const rm = ROOMS[roomKey]; dragS.s.x = r2(rm.clampX(hit.x - grab.x)); dragS.s.z = r2(rm.clampZ(hit.z - grab.z));
      const g = signs.children.filter((c) => c.userData.sid === dragS.s.id)[0]; if (g) g.position.set(dragS.s.x, dragS.s.y, dragS.s.z); draw(); return;
    }
    if (e.buttons) return; const id = pick(e); if (id !== hoverId) { hoverId = id; el.style.cursor = id ? (id === selId ? 'move' : 'pointer') : 'grab'; } });
  // Zoom that works on a laptop trackpad: two-finger scroll and pinch (which browsers send as a ctrl-wheel) both dolly
  // smoothly, a mouse wheel still steps, and the + / − buttons and the + / − keys zoom too.
  el.addEventListener('wheel', (e) => {
    e.preventDefault(); e.stopImmediatePropagation();
    let d = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
    const k = e.ctrlKey ? 0.012 : 0.003; zoomBy(Math.min(1.35, Math.max(0.74, Math.exp(d * k))));
  }, { passive: false, capture: true });
  ['gesturestart', 'gesturechange', 'gestureend'].forEach((t) => el.addEventListener(t, (e) => e.preventDefault()));
  // Two fingers on a touch screen: spread or close to zoom, move together to slide the view. This is done here
  // rather than by the orbit controls (their two-finger mode is off), so it works the same wherever the fingers land.
  let pinch0 = 0, mid0 = null;
  const two = () => { const [a, b] = [...tp.values()]; return { d: Math.hypot(a[0] - b[0], a[1] - b[1]), m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }; };
  const startTwo = () => { const g = two(); pinch0 = g.d; mid0 = g.m; multi = true;
    if (dragS) { const mv = dragS.moved; dragS = null; controls.enabled = true; if (mv) { D.changed(); renderPanel(); } } };
  el.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'touch') return; if (!tp.size) multi = false; tp.set(e.pointerId, [e.clientX, e.clientY]); if (tp.size === 2) startTwo(); }, true);
  el.addEventListener('pointermove', (e) => {
    if (!tp.has(e.pointerId)) return; tp.set(e.pointerId, [e.clientX, e.clientY]);
    if (tp.size !== 2 || !mid0) return; const g = two();
    if (g.d > 0 && pinch0 > 0) zoomBy(pinch0 / g.d);
    panBy(g.m[0] - mid0[0], g.m[1] - mid0[1]); pinch0 = g.d; mid0 = g.m;
  }, true);
  const lift = (e) => { if (!tp.delete(e.pointerId)) return; if (tp.size === 2) startTwo(); else mid0 = null; };
  ['pointerup', 'pointercancel'].forEach((t) => el.addEventListener(t, lift, true));
  $('m3Zoom').addEventListener('click', (e) => { const b = e.target.closest('[data-zoom]'); if (b) zoomBy(+b.dataset.zoom); });
  $('m3Full').addEventListener('click', () => { const st = $('m3Stage'), on = st.classList.toggle('dk-full'); document.body.classList.toggle('dk-noscroll', on); $('m3Full').textContent = on ? '✕' : '⤢'; $('m3Full').title = on ? 'Close full screen' : 'Full screen'; resize(); });
  $('m3ViewSel').addEventListener('change', (e) => goView(+e.target.value));
  $('m3Views').addEventListener('click', (e) => { const b = e.target.closest('[data-view]'); if (b) goView(+b.dataset.view); });
  $('m3Labels').addEventListener('change', buildSigns);
  $('m3AddSel').addEventListener('change', (e) => {
    const key = e.target.value; if (!key) return; const d = DISPLAYS.filter((x) => x.key === key)[0] || {};
    const at = ROOMS[roomKey].addAt;
    const s = key === 'team' ? { id: D.uid('m'), name: 'Team seating', label: 'Team name', color: '#4f2c1d', color2: '#ffffff', kind: 'bleacher', w: 4.4, h: 1.25, d: 2.0, rows: 3, x: at.x, y: 0.625, z: at.z - 3, ry: at.ry, assetId: '' }
      : applyDisplay({ id: D.uid('m'), name: d.name, x: at.x, y: 0, z: at.z, ry: at.ry, assetId: '' }, key); if (key !== 'team') s.y = r2(s.h / 2);
    e.target.value = ''; model().signs.push(s); D.changed(); select(s.id); D.toast(ROOMS[roomKey].addNote + ' Drag it to where it goes.');
  });
  $('m3Export').addEventListener('click', async () => { const keep = selId; selId = null; await buildSigns(); room.userData.roof.visible = inside(); R.render(scene, cam); const a = document.createElement('a'); a.href = R.domElement.toDataURL('image/jpeg', 0.92); a.download = (D.venue().name || 'venue') + '-3d.jpg'; document.body.appendChild(a); a.click(); a.remove(); selId = keep; buildSigns(); });
  const P = $('m3Panel');
  $('m3Tools').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.square) turn(0, true); else turn(+b.dataset.turn); });
  document.addEventListener('keydown', (e) => {
    if (visible && !e.metaKey && !e.ctrlKey && !e.altKey && !(e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) && (e.key === '+' || e.key === '=' || e.key === '-' || e.key === '_')) { zoomBy(e.key === '-' || e.key === '_' ? 1.2 : 0.83); e.preventDefault(); return; }
    if (!visible || !selId || e.metaKey || e.ctrlKey || e.altKey || (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName))) return;
    const k = e.key, big = e.shiftKey ? 1 : 0.1;
    if (k === 'q' || k === 'Q' || k === '[') turn(e.shiftKey ? 5 : 45); else if (k === 'e' || k === 'E' || k === ']') turn(e.shiftKey ? -5 : -45);
    else if (k === 'ArrowUp') nudge(0, big); else if (k === 'ArrowDown') nudge(0, -big); else if (k === 'ArrowLeft') nudge(-big, 0); else if (k === 'ArrowRight') nudge(big, 0);
    else if (k === 'Escape') select(null); else return;
    e.preventDefault();
  });
  P.addEventListener('click', (e) => {
    const t = e.target, sb = t.closest('[data-sid]'); if (sb) { select(sb.dataset.sid); return; }
    const s = signById(selId); if (!s) return;
    if (t.id === 'm3Done') select(null);
    else if (t.id === 'm3Clear') { D.clearCreativeFor(s); D.changed(); renderPanel(); buildSigns(); }
    else if (t.closest('[data-art]')) D.pasteArt(s, t.closest('[data-art]').dataset.art);
    else if (t.id === 'm3CopyArt') D.copyArt(s);
    else if (t.id === 'm3PasteArt') D.pasteArt(s);
    else if (t.id === 'm3Fit') { D.getImg(D.creativeOf(s)).then((im) => { if (!im) return; s.w = Math.round(s.h * im.naturalWidth / im.naturalHeight * 100) / 100; D.changed(); renderPanel(); buildSigns(); }); }
    else if (t.id === 'm3Copy') { const c = Object.assign({}, s, { id: D.uid('m'), z: s.z + (s.kind === 'aframe' ? s.w + 0.1 : 0), x: s.x + (s.kind === 'aframe' ? 0 : s.w + 0.2), assetId: '' }); model().signs.push(c); D.changed(); select(c.id); }
    else if (t.id === 'm3Del') { const m = model(); m.signs = m.signs.filter((x) => x.id !== s.id); D.changed(); select(null); }
  });
  P.addEventListener('change', (e) => {
    const t = e.target, s = signById(selId); if (!s) return; const a = D.assetById(s.assetId);
    if (t.id === 'm3Asset') s.assetId = t.value;
    else if (t.id === 'm3Type') { if (!t.value) return; const bottom = s.y - s.h / 2; applyDisplay(s, t.value); s.y = r2(bottom + s.h / 2); }
    else if (t.id === 'm3ArchFit') { if (t.value) s.archFit = t.value; else delete s.archFit; }
    else if (t.id === 'm3Status' && a) { a.status = t.value; if (a.status === 'Open') a.sponsor = ''; }
    else if (t.id === 'm3Sponsor' && a) a.sponsor = t.value;
    else if (t.id === 'm3Price' && a) a.price = String(t.value).trim() === '' ? '' : (parseFloat(t.value) || 0);
    else if (t.id === 'm3File') { setArt(s.id, t.files[0]); return; }
    else if (t.dataset.adj) { const v = parseFloat(t.value); if (!isFinite(v)) return; const k = t.dataset.adj; if (k === 'deg') s.ry = v * Math.PI / 180; else if (k === 'rows') { s.rows = Math.max(1, Math.min(8, Math.round(v))); s.h = r2(s.rows * 0.42); s.y = r2(s.h / 2); } else s[k] = (k === 'w' || k === 'h' || k === 'd') ? Math.max(0.2, v) : v; D.changed(); buildSigns(); return; }
    else if (t.id === 'm3Team') { s.label = t.value; D.changed(); buildSigns(); renderPanel(); return; }
    else if (t.id === 'm3C1' || t.id === 'm3C2') { s[t.id === 'm3C1' ? 'color' : 'color2'] = t.value; D.changed(); buildSigns(); return; }
    else return;
    D.changed(); renderPanel(); buildSigns();
  });
  new ResizeObserver(() => { if (visible) resize(); }).observe($('m3Stage'));
}

function build() {
  try { R = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); }
  catch (e) { $('m3Msg').textContent = 'This browser could not start the 3D view.'; return false; }
  R.setPixelRatio(Math.min(TOUCH ? 1.75 : 2, window.devicePixelRatio || 1)); R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap; R.outputColorSpace = THREE.SRGBColorSpace; R.toneMapping = THREE.NoToneMapping;
  $('m3Msg').remove(); $('m3Stage').appendChild(R.domElement);
  scene = new THREE.Scene(); scene.background = new THREE.Color(0xdfe5ef);
  const pm = new THREE.PMREMGenerator(R); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose();
  cam = new THREE.PerspectiveCamera(40, 1.6, 0.2, 400);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd5dbe6, 0.55));
  sun = new THREE.DirectionalLight(0xffffff, 1.0); sun.position.set(-10, 34, 24); sun.target.position.set(0, 0, 14); sun.castShadow = true; sun.shadow.mapSize.set(TOUCH ? 2048 : 4096, TOUCH ? 2048 : 4096);
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 34, bottom: -34, near: 1, far: 90 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; scene.add(sun); scene.add(sun.target);
  const fill = new THREE.DirectionalLight(0xffffff, 0.75); fill.position.set(6, 18, -4); fill.target.position.set(0, 4, 42); scene.add(fill); scene.add(fill.target);
  controls = new OrbitControls(cam, R.domElement); controls.maxPolarAngle = Math.PI / 2 - 0.02; controls.minDistance = 2; controls.maxDistance = 110; controls.enableZoom = false; controls.touches.TWO = -1; controls.addEventListener('change', draw);
  wire(); setRoom(); built = true; return true;
}

window.DECKSIDE3D = {
  selected() { return signById(selId); },
  show() { visible = true; document.body.classList.add('dk-on-model'); if (!built && !build()) return; if (setRoom()) this._viewed = false; resize(); renderAddSel(); if (!this._viewed) { goView(0); this._viewed = true; } if (selId && !signById(selId)) selId = null; renderPanel(); buildSigns(); },
  hide() { visible = false; document.body.classList.remove('dk-on-model'); },
  drop(e, file) { const id = e.target === (R && R.domElement) ? pick(e) : (e.target.closest && e.target.closest('#m3Drop') ? selId : null); if (id) setArt(id, file); else D.toast('Drop the picture onto a sign in the model.'); },
  paste(file) { if (selId) setArt(selId, file); else D.toast('Click a sign first, then paste.'); },
  _screen(id) { const s = signById(id), v = new THREE.Vector3(s.x, s.y, s.z).project(cam), r = R.domElement.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; },
  _state: () => ({ selId, signs: model().signs.length, cam: cam && cam.position.toArray() })
};
if (D.isReady) { if (D.tab() === 'model') window.DECKSIDE3D.show(); }
else document.addEventListener('deckside-ready', () => { if (D.tab() === 'model') window.DECKSIDE3D.show(); });
