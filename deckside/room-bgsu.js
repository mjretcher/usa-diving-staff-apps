/* Deckside 3D venue: Cooper Pool, BGSU Student Recreation Center (Bowling Green, OH),
   set up for the 2027 MAC Swimming & Diving Championships.

   Known: the pool is 50 m x 25 yd, depths 4 to 17 ft, 1 m and 3 m springboards and
   5 m and 7.5 m platforms at the deep end, deck retiled and five windows added in 2001
   (bgsufalcons.com, bgsu.edu/recwell). Everything else here (deck widths, where the
   boards sit along the end wall, the balcony, scoreboard, windows) is a first draft
   to be corrected from Mike's natatorium photos and the old MAC meet program.

   Coordinates are metres, as in the COM Aquatics room: x is left/right across the
   25-yard width, z runs from the diving end (z = 0 at the deep-end wall) toward the
   shallow end (z = 50), y is height off the deck. */

export const W = 22.86;          // pool width, 25 yards
export const L = 50;             // pool length, 50 metres
const HW = W / 2;
const DECK_L = 5.2;              // team deck along the left side (x < 0)
const DECK_R = 4.2;              // deck under the balcony (x > 0)
const END_N = 4.6;               // deck behind the boards (z < 0)
const END_S = 6.4;               // shallow-end deck: awards, entrance, scoreboard wall (z > 50)
export const ROOM = { x0: -HW - DECK_L, x1: HW + DECK_R + 4.4, z0: -END_N, z1: L + END_S, h: 11.5 };

export const BGSU = { orange: '#fe5000', brown: '#4f2c1d' };

// MAC women's teams at the 2026 championships (final standings, getsomemaction.com), alphabetical.
export const TEAMS = [
  ['Akron', '#041e42', '#a89968'], ['Ball State', '#ba0c2f', '#ffffff'], ['Bowling Green', BGSU.orange, BGSU.brown],
  ['Buffalo', '#005bbb', '#ffffff'], ['Eastern Michigan', '#006633', '#ffffff'], ['Massachusetts', '#881c1c', '#ffffff'],
  ['Miami', '#c3142d', '#ffffff'], ['Ohio', '#00694e', '#ffffff'], ['Toledo', '#15397f', '#ffd200']
];

export const VIEWS = [
  ['Overview', [-40, 30, 76], [2, 0, 23]],
  ['From the balcony', [16.5, 6.2, 30], [-6, 1.5, 22]],
  ['Diving end', [0, 3.2, 22], [0, 4, -2]],
  ['Team deck', [-3, 3.2, 12], [-15, 0.8, 30]],
  ['Awards end', [0, 4.5, 34], [0, 1.6, 54]],
  ['Podium', [0, 1.6, 47.6], [0, 0.9, 54]],
  ['Walk-out', [4.5, 2.6, 43.5], [13.6, 1.2, 53.4]],
  ['From above', [1.5, 92, 26.1], [1.5, 0, 26]]
];
export const SUN = { pos: [-12, 36, 30], target: [0, 0, 25], box: 40 };
export const ADD_AT = { x: 0, z: 52, ry: Math.PI };
export const inside = (p) => p.y < ROOM.h - 0.5 && p.x > ROOM.x0 && p.x < ROOM.x1 && p.z > ROOM.z0 && p.z < ROOM.z1;
export const clampX = (x) => Math.max(ROOM.x0 + 0.3, Math.min(ROOM.x1 - 0.3, x));
export const clampZ = (z) => Math.max(ROOM.z0 + 0.3, Math.min(ROOM.z1 - 0.3, z));

/* default layout: sponsor displays plus the MAC working layout (team seating, awards, walk-out) */
export function defaultSigns() {
  const P = Math.PI, f = (id, name, w, h, x, y, z, ry, kind) => ({ id, name, w, h, x, y, z, ry: ry || 0, kind: kind || 'flat' });
  const s = [
    f('b_t75', 'Platform front, 7.5m', 2.4, 0.55, 0, 7.2, 1.25),
    f('b_t5', 'Platform front, 5m', 2.4, 0.55, 0, 4.7, 1.25),
    f('b_base', 'Tower base banner', 3.2, 1.6, 0, 1.0, 1.3),
    f('b_bd3', 'Backdrop behind 3m springboards', 6.0, 2.3, -6.6, 4.4, -3.6),
    f('b_bd1', 'Backdrop behind 1m springboards', 6.0, 2.3, 6.6, 1.6, -3.6),
    f('b_rail1', 'Balcony rail banner 1', 5.5, 0.9, HW + DECK_R + 0.05, 3.55, 12, -P / 2),
    f('b_rail2', 'Balcony rail banner 2', 5.5, 0.9, HW + DECK_R + 0.05, 3.55, 25, -P / 2),
    f('b_rail3', 'Balcony rail banner 3', 5.5, 0.9, HW + DECK_R + 0.05, 3.55, 38, -P / 2),
    f('b_tbl', 'Scoring table front', 4.2, 0.7, 13.4, 0.4, 46.2, -P / 2),
    f('b_sb', 'Scoreboard logos', 7.0, 1.0, 0, 6.6, ROOM.z1 - 0.42, P)
  ];
  // Deck frames along the balcony side, facing the team deck and the camera.
  [6, 8.2, 18, 20.2, 30, 32.2, 40.5, 42.7].forEach((z, i) => s.push(f('b_f' + (i + 1), 'Deck frame sign ' + (i + 1), 2, 1, HW + 1.2, 0.5, z, -P / 2, 'aframe')));
  // Awards at the shallow end, facing the pool, with a step-and-repeat behind.
  s.push({ id: 'b_awards', name: 'Awards backdrop', kind: 'flat', preset: 's195', w: 5.94, h: 2.29, x: 0, y: 1.15, z: L + 4.6, ry: P });
  [['b_pod1', '1st place', 0, 0.6], ['b_pod2', '2nd place', 1.0, 0.42], ['b_pod3', '3rd place', -1.0, 0.3]]
    .forEach((q) => s.push({ id: q[0], name: 'Podium front, ' + q[1], kind: 'flat', w: 0.94, h: Math.round((q[3] - 0.06) * 100) / 100, x: q[2], y: Math.round(q[3] / 2 * 100) / 100, z: L + 3.12, ry: P }));
  // Intros: athletes walk out through the arch at the entrance corner.
  s.push({ id: 'b_arch', name: 'Athlete walk-out arch', kind: 'arch', preset: 'sqarch', w: 2.4, h: 2.3, depth: 0.95, leg: 0.5, head: 0.45, x: 13.6, y: 1.15, z: L + 3.4, ry: -P / 2 });
  // Team seating: five blocks down the team deck, two either side of the awards.
  const pos = [[-HW - 2.9, 4.5, P / 2], [-HW - 2.9, 13.5, P / 2], [-HW - 2.9, 22.5, P / 2], [-HW - 2.9, 31.5, P / 2], [-HW - 2.9, 40.5, P / 2],
    [-9.6, L + 3.4, P], [-4.6, L + 3.4, P], [4.6, L + 3.4, P], [9.4, L + 3.4, P]];
  // Home team next to the awards.
  const order = [0, 1, 3, 4, 5, 6, 2, 7, 8];
  order.forEach((ti, i) => { const t = TEAMS[ti], p = pos[i]; s.push({ id: 'b_team' + (i + 1), name: 'Team seating', label: t[0], color: t[1], color2: t[2], kind: 'bleacher', w: 4.4, h: 1.25, d: 2.0, rows: 3, x: p[0], y: 0.625, z: p[1], ry: p[2] }); });
  return s;
}

/* ── the room ─────────────────────────────────────────── */
export function buildRoom(THREE, scene, canvasTex) {
  let g = new THREE.Group(); scene.add(g); const all = g;
  const M = (c, o) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.85 }, o || {}));
  const box = (w, h, d, x, y, z, m, cast) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = cast !== false; b.receiveShadow = true; g.add(b); return b; };
  const plane = (w, h, x, y, z, rx, ry, m) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); p.position.set(x, y, z); p.rotation.set(rx, ry, 0); p.receiveShadow = true; g.add(p); return p; };
  const R = ROOM, RW = R.x1 - R.x0, RL = R.z1 - R.z0, cx = (R.x0 + R.x1) / 2, cz = (R.z0 + R.z1) / 2;
  const steel = M(0x3b3f47, { roughness: 0.55, metalness: 0.35 }), white = M(0xf3f1ec), brown = M(0x4f2c1d), orange = M(0xfe5000, { roughness: 0.7 });

  // deck tile: small square ceramic tile, warm grey
  const tile = canvasTex(256, 256, (c) => {
    c.fillStyle = '#c7c2b8'; c.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const v = 196 + Math.round(Math.random() * 14); c.fillStyle = `rgb(${v},${v - 4},${v - 11})`; c.fillRect(x * 32 + 1, y * 32 + 1, 30, 30); }
  }, [RW / 2.4, RL / 2.4]);
  box(RW, 0.4, RL, cx, -0.2, cz, M(0xffffff, { map: tile, roughness: 0.6 }), false);
  // pool shell and coping
  box(W + 0.7, 0.42, L + 0.7, 0, -0.2, L / 2, M(0xf6f7f8), false);
  // water: deep end darker; lane-line tiles on the floor running across the width (25-yard course)
  const water = canvasTex(512, 1024, (c, w, h) => {
    const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#0a4f8f'); gr.addColorStop(0.42, '#0d63a8'); gr.addColorStop(1, '#2b8fd0'); c.fillStyle = gr; c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(10,25,60,0.55)'; for (let k = 0; k < 8; k++) { const z = (30 + 2.5 * k + 1.25) / L * h; c.fillRect(w * 0.06, z - 3, w * 0.88, 6); c.fillRect(w * 0.06, z - 12, 6, 24); c.fillRect(w * 0.94 - 6, z - 12, 6, 24); }
    for (let i = 0; i < 160; i++) { c.strokeStyle = `rgba(255,255,255,${0.03 + Math.random() * 0.05})`; c.lineWidth = 1 + Math.random() * 2; c.beginPath(); const x = Math.random() * w, y = Math.random() * h; c.moveTo(x, y); c.bezierCurveTo(x + 30, y - 12, x + 50, y + 14, x + 84, y); c.stroke(); }
  });
  const wm = new THREE.Mesh(new THREE.PlaneGeometry(W, L), new THREE.MeshPhysicalMaterial({ map: water, color: 0xffffff, roughness: 0.22, clearcoat: 0.1, clearcoatRoughness: 0.5, envMapIntensity: 0.4 }));
  wm.rotation.x = -Math.PI / 2; wm.position.set(0, 0.03, L / 2); wm.receiveShadow = true; g.add(wm);
  // lane ropes for the 25-yard racing course (8 lanes at the shallow end), orange and brown floats
  for (let k = 0; k <= 8; k++) {
    const z = 30 + 2.5 * k, edge = k === 0 || k === 8;
    for (let i = 0; i < 22; i++) box(W / 22 - 0.02, 0.12, 0.12, -HW + (i + 0.5) * W / 22, 0.07, z, (edge ? i % 2 : (i < 3 || i > 18)) ? orange : (edge ? brown : M(0xf2f2ee)), false);
  }
  // rope across the dive area
  for (let i = 0; i < 22; i++) box(W / 22 - 0.02, 0.12, 0.12, -HW + (i + 0.5) * W / 22, 0.07, 20, i % 2 ? M(0xe8c21a) : white, false);
  // starting blocks along the left side of the racing lanes
  for (let k = 0; k < 8; k++) { const z = 31.25 + 2.5 * k; box(0.55, 0.75, 0.55, -HW - 0.45, 0.375, z, white); box(0.58, 0.05, 0.6, -HW - 0.4, 0.78, z, M(0x2f6b3a, { roughness: 0.9 }), false); }
  // backstroke flags
  [-HW + 4.6, HW - 4.6].forEach((x) => { for (let z = 30; z <= 50; z += 0.7) box(0.25, 0.18, 0.01, x, 2.0, z, (Math.round(z / 0.7) % 2) ? orange : brown, false); box(0.02, 0.02, 20, x, 2.1, 40, M(0x222222), false); });

  // walls (inward-facing): painted block with an orange band and brown base
  const wallTex = (rx) => canvasTex(128, 128, (c, w, h) => { c.fillStyle = '#e9e4da'; c.fillRect(0, 0, w, h); c.strokeStyle = 'rgba(120,110,95,0.25)'; c.lineWidth = 2; for (let y = 0; y < h; y += 16) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); for (let x = (y / 16) % 2 ? 0 : 32; x < w; x += 64) { c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + 16); c.stroke(); } } }, [rx, R.h / 2]);
  const wmat = (rx) => new THREE.MeshStandardMaterial({ map: wallTex(rx), roughness: 0.92 });
  plane(RW, R.h, cx, R.h / 2, R.z0, 0, 0, wmat(RW / 2));
  plane(RW, R.h, cx, R.h / 2, R.z1, 0, Math.PI, wmat(RW / 2));
  plane(RL, R.h, R.x0, R.h / 2, cz, 0, Math.PI / 2, wmat(RL / 2));
  plane(RL, R.h, R.x1, R.h / 2, cz, 0, -Math.PI / 2, wmat(RL / 2));
  const band = (len, x, z, ry) => { plane(len, 0.5, x, 2.6, z, 0, ry, orange); plane(len, 1.2, x, 0.6, z, 0, ry, brown); };
  band(RW, cx, R.z0 + 0.02, 0); band(RW, cx, R.z1 - 0.02, Math.PI); band(RL, R.x0 + 0.02, cz, Math.PI / 2);
  // five windows high on the team-side wall
  for (let i = 0; i < 5; i++) { const z = 4 + i * 10.5; plane(4.2, 2.6, R.x0 + 0.03, 7.6, z, 0, Math.PI / 2, new THREE.MeshBasicMaterial({ color: 0xcfe3f3 })); box(0.08, 2.8, 0.12, R.x0 + 0.05, 7.6, z, steel, false); }
  // championship banners above the diving end, in school colours, no marks
  for (let i = 0; i < 10; i++) plane(1.4, 2.0, -9.5 + i * 2.1, 9.0, R.z0 + 0.04, 0, 0, M(i % 2 ? 0x4f2c1d : 0xfe5000));

  // spectator balcony on the right, over the deck
  const bx0 = HW + DECK_R, bw = R.x1 - bx0, rows = 7;
  box(bw, 0.3, L - 2, bx0 + bw / 2, 2.9, L / 2, M(0x5b5f68), true);
  box(0.12, 1.0, L - 2, bx0 + 0.06, 3.55, L / 2, brown, false);
  for (let i = 0; i < rows; i++) box(bw / rows, 0.4 + i * 0.4, L - 3, bx0 + (i + 0.5) * bw / rows + 0.1, 3.05 + (0.4 + i * 0.4) / 2, L / 2, i % 2 ? M(0xe0dbd2) : M(0xd2ccc1), true);
  for (let i = 0; i < rows; i++) box(bw / rows * 0.5, 0.42, L - 3.4, bx0 + (i + 0.62) * bw / rows + 0.1, 3.25 + 0.4 + i * 0.4, L / 2, orange, false);
  for (let z = 1; z < L; z += 7) box(0.3, 2.9, 0.3, bx0 + 0.3, 1.45, z, M(0xcfcac0));
  // diving end: 5 m and 7.5 m platforms in the middle, 3 m boards left, 1 m boards right
  const conc = M(0xd9d5cd, { roughness: 0.8 }), grip = M(0x8fb5cf, { roughness: 0.95 });
  box(3.0, 7.5, 2.0, 0, 3.75, -1.6, conc);
  box(2.6, 0.3, 3.6, 0, 7.35, 0.0, conc); box(2.6, 0.02, 3.6, 0, 7.51, 0.0, grip, false);
  box(2.6, 0.3, 3.4, 0, 4.85, 0.1, conc); box(2.6, 0.02, 3.4, 0, 5.01, 0.1, grip, false);
  [-1.25, 1.25].forEach((x) => { [5.0, 7.5].forEach((y) => { box(0.05, 1.0, 3.4, x, y + 0.5, -0.2, steel, false); box(0.05, 0.05, 3.4, x, y + 1.0, -0.2, steel, false); }); });
  for (let i = 0; i < 14; i++) box(0.9, 0.06, 0.28, -2.0, 0.3 + i * 0.52, -2.4 + i * 0.12, steel, false);
  const board = (x, y, z0) => { box(0.5, 0.06, 4.9, x, y, z0 + 2.45, M(0x3fc9b4, { roughness: 0.45 })); box(0.7, 0.35, 0.5, x, y - 0.2, z0 + 1.5, M(0x9aa3b2)); };
  [-8.0, -5.2].forEach((x) => { box(1.0, 2.75, 1.2, x, 1.38, -1.2, conc); box(1.2, 0.08, 2.4, x, 2.82, -0.8, steel, false); board(x, 3.0, -1.4); [-0.6, 0.6].forEach((o) => box(0.04, 1.0, 2.0, x + o, 3.4, -1.1, M(0xe8c21a), false)); });
  [5.2, 8.0].forEach((x) => { box(0.95, 0.8, 2.3, x, 0.4, -0.9, M(0x2a2420)); board(x, 1.02, -1.6); });
  // diving judges' chairs along the left deck at the dive end
  [6, 9, 12].forEach((z) => box(0.5, 1.4, 0.5, -HW - 1.2, 0.7, z, M(0x2a2420)));
  // shallow end: scoring table, sound/AV, scoreboard
  box(0.9, 0.76, 4.2, 13.4 + 0.5, 0.38, 46.2, M(0x2a2420));
  box(9.2, 3.6, 0.3, 0, 8.4, R.z1 - 0.15, M(0x1a1c22, { roughness: 0.5 }), false); box(9.6, 0.4, 0.32, 0, 10.4, R.z1 - 0.16, orange, false);
  box(7.2, 1.1, 0.32, 0, 6.6, R.z1 - 0.18, M(0xf5f4f0), false);
  // awards podium
  box(1.0, 0.6, 0.9, 0, 0.3, L + 3.6, M(0x2a2420)); box(1.0, 0.42, 0.9, 1.0, 0.21, L + 3.6, M(0x2a2420)); box(1.0, 0.3, 0.9, -1.0, 0.15, L + 3.6, M(0x2a2420));
  // entrance doors at the shallow-end corner
  plane(3.0, 2.6, R.x1 - 0.03, 1.3, L + 3.4, 0, -Math.PI / 2, M(0x3a2a20));

  // roof: steel trusses and lights, hidden when looking in from outside
  const roofG = new THREE.Group(); all.add(roofG); all.userData.roof = roofG; g = roofG;
  plane(RW, RL, cx, R.h, cz, Math.PI / 2, 0, M(0xd8d6d0, { roughness: 0.95, side: THREE.DoubleSide }));
  for (let z = R.z0 + 3; z < R.z1; z += 6) { box(RW, 0.25, 0.25, cx, R.h - 0.8, z, steel, false); box(RW, 0.15, 0.15, cx, R.h - 0.2, z, steel, false); }
  for (let z = R.z0 + 6; z < R.z1; z += 6) for (let x = R.x0 + 4; x < R.x1; x += 7) box(0.9, 0.1, 0.9, x, R.h - 0.95, z, new THREE.MeshBasicMaterial({ color: 0xffffff }), false);
  return all;
}
