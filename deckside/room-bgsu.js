/* Deckside 3D venue: Samuel M. Cooper Natatorium (Cooper Pool), BGSU Student Recreation
   Center, Bowling Green, OH, set up for the 2027 MAC Swimming & Diving Championships.

   From bgsufalcons.com: 50 m x 25 yd, 22 lanes, 4 to 17 ft deep, 1 m and 3 m springboards,
   5 m and 7.5 m platforms. From Mike's photos (Dec 2026): the diving tower and boards stand
   on one long side wall (3 m stand, then the tower, then the 1 m stand), short-course lanes
   run across the 25-yard width with the blocks on the opposite side under the spectator
   balcony, the scoreboard end has the big orange "Bowling Green State University" banner over
   the scoreboard and flag, and the other end has an orange lower wall with school banners and
   the large Rec Center stands above it. White steel trusses, round ducts and catwalks overhead,
   small white deck tile, orange and black lane ropes, orange and white pennant strings.
   Measurements other than the pool are estimated from the photos.

   Meet layout from the DRAFT 2027 participant guide (pool deck map, spectator seating layout)
   and Mike: a bulkhead splits the 50 m into the competition pool (10 lanes across the width,
   lane 1 at the stands end, blocks under the balcony, turn end on the tower wall) and the
   warm-up pool toward the scoreboard. Scoring table and the coaches and athletes area are on
   the stands-end deck, the awards podium is under the main scoreboard, team sections 1-4 line
   the turn-end deck of the warm-up pool and 9, 8, 6 (7 behind it), 5 the block side. Spectator
   sections 1-5 and cameras are in the stands, 6-9 on the balcony over the competition pool,
   BGSU alumni and open seating on the balcony over the warm-up pool. Finalists parade from the
   deck corner next to the warm-up pool. USA Diving's own backdrops carry the MAC artwork.

   Coordinates are metres: z along the 50 m length (z = 0 at the stands end, z = 50 at the
   scoreboard end), y up, x across the 25-yard width. Looking toward the scoreboard, the tower
   wall is on the left (+x) and the balcony on the right (-x), as in the photos. The geometry
   below is written with the tower at negative x and mirrored once (MX) on the way out. */

export const W = 22.86;          // pool width, 25 yards
export const L = 50;             // pool length, 50 metres
const HW = W / 2;
const TDECK = 4.8;               // deck along the tower wall
const BDECK = 6.5;               // deck under the balcony (blocks, team seating)
const SDECK = 5.0;               // stands-end deck
const EDECK = 4.6;               // scoreboard-end deck
const X0 = -HW - TDECK, XB = HW + BDECK, X1 = XB + 5.2, Z0 = -SDECK, ZR = Z0 - 9.5, Z1 = L + EDECK, H = 13.5;
const MX = -1;                   // mirror across the pool's long axis (see above)
export const ROOM = { x0: -X1, x1: -X0, z0: ZR, z1: Z1, h: H };
const LANE = L / 22;             // short-course lane width along the 50 m

export const BGSU = { orange: '#fe5000', brown: '#4f2c1d' };

// MAC women's teams at the 2026 championships (final standings, getsomemaction.com), alphabetical.
export const TEAMS = [
  ['Akron', '#041e42', '#a89968'], ['Ball State', '#ba0c2f', '#ffffff'], ['Bowling Green', BGSU.orange, BGSU.brown],
  ['Buffalo', '#005bbb', '#ffffff'], ['Eastern Michigan', '#006633', '#ffffff'], ['Massachusetts', '#881c1c', '#ffffff'],
  ['Miami', '#c3142d', '#ffffff'], ['Ohio', '#00694e', '#ffffff'], ['Toledo', '#15397f', '#ffd200']
];

const VIEWS_RAW = [
  ['Overview', [33, 27, 66], [-3, 1, 21]],
  ['Down the pool', [-3, 2.4, -3.5], [0, 4.6, 54]],
  ['Diving wall', [7, 3.2, 30], [-16, 5.2, 12]],
  ['From the balcony', [19.5, 6.6, 33], [-6, 2.5, 16]],
  ['Team deck', [6, 3.4, 50], [16, 1, 18]],
  ['Stands end', [10, 5.5, 42], [-1, 5, -7]],
  ['Stands-end deck', [-3, 3.2, 13], [1, 1.6, -5]],
  ['Awards end', [0, 4.6, 33], [0, 3.2, 54]],
  ['Podium', [0, 2.3, 43.2], [0, 1.5, 54]],
  ['Walk-out', [7.5, 2.4, 43], [15.8, 1.3, 51.6]],
  ['Main entrance', [2, 6, 20], [22.5, 5.5, 3]],
  ['Operations stage', [5.0, 5.4, 9.5], [5.6, 0.9, -4.0]],
  ['From above', [1.5, 100, 20.6], [1.5, 0, 20.5]]
];
export const VIEWS = VIEWS_RAW.map((v) => [v[0], [MX * v[1][0], v[1][1], v[1][2]], [MX * v[2][0], v[2][1], v[2][2]]]);
export const SUN = { pos: [14, 42, 22], target: [0, 0, 22], box: 44 };
export const ADD_AT = { x: 0, z: 51, ry: Math.PI };
export const inside = (p) => p.y < H - 0.5 && p.x > ROOM.x0 && p.x < ROOM.x1 && p.z > ZR && p.z < Z1;
export const clampX = (x) => Math.max(ROOM.x0 + 0.3, Math.min(ROOM.x1 - 0.3, x));
export const clampZ = (z) => Math.max(Z0 + 0.3, Math.min(Z1 - 0.3, z));

// Diving equipment along the tower wall (z positions read from the photos).
const Z3 = 4.6, ZT = 11.8, Z1M = 19.4;
const ZB0 = 10 * LANE, ZB1 = ZB0 + 1.2;     // bulkhead between the competition and warm-up pools
// Operations stage (pre-mirror x range) and its worker spots, right to left as seen from the pool.
const STAGE = [-1.6, 12.8];
const STATIONS = [['ANNOUNCER', 'mic'], ['ANNOUNCER', 'mic'], ['DJ', 'dj'], ['SCOREBOARD 1', 'pc'], ['SCOREBOARD 2', 'pc'], ['DIVEMEETS 1', 'pc'], ['DIVEMEETS 2', 'pc'],
  ['MEET MANAGER 1', 'pc'], ['MEET MANAGER 2', 'pc'], ['GEN 7 TIMING', 'gen7'], ['OPEN SEAT', 'pc'], ['OPEN SEAT', 'pc']];
// Podium places 1-8: [world x (+x is the left side seen from the pool), width, height]. 2nd is left of 1st, 3rd right.
const PODIUM = [[0, 1.2, 0.75], [1.1, 1.0, 0.56], [-1.1, 1.0, 0.56], [2.1, 1.0, 0.42], [-2.1, 1.0, 0.42], [3.1, 1.0, 0.28], [-3.1, 1.0, 0.28], [4.1, 1.0, 0.16]];

/* default layout: sponsor displays plus the MAC working layout (team seating, awards, walk-out) */
export function defaultSigns() {
  const P = Math.PI, r2 = (n) => Math.round(n * 100) / 100, f = (id, name, w, h, x, y, z, ry, kind) => ({ id, name, w, h, x, y, z, ry: ry || 0, kind: kind || 'flat' });
  const s = [
    f('b_t75', 'Platform front, 7.5m', 2.4, 0.42, -HW + 1.55, 7.28, ZT - 1.25, P / 2),
    f('b_t5', 'Platform front, 5m', 2.4, 0.42, -HW + 1.35, 4.78, ZT + 1.25, P / 2),
    f('b_rail1', 'Balcony rail banner 1', 6, 0.9, HW + 3.42, 3.95, 6, -P / 2),
    f('b_rail2', 'Balcony rail banner 2', 6, 0.9, HW + 3.42, 3.95, 17, -P / 2),
    f('b_rail3', 'Balcony rail banner 3', 6, 0.9, HW + 3.42, 3.95, 37, -P / 2),
    f('b_end1', 'Stands-end wall banner 1', 3.6, 1.4, -8.0, 2.75, Z0 + 0.06, 0),
    f('b_end2', 'Stands-end wall banner 2', 3.6, 1.4, 9.5, 2.75, Z0 + 0.06, 0),
    f('b_tbl', 'Scoring table front', 4.2, 0.62, 5.6, 0.85, Z0 + 2.45, 0),
    f('b_sb', 'Scoreboard logos', 4.4, 0.6, 0, 5.6, Z1 - 0.2, P)
  ];
  // USA Diving's own displays, dressed with the MAC artwork (sizes from the Backdrop Source orders).
  s.push({ id: 'b_bd3', name: 'Backdrop behind 3m springboards', kind: 'wall', preset: 'cwave', w: 4.57, h: 2.26, plan: 'arc', d: 0.5, low: 0.81, x: -HW - 2.75, y: 4.05, z: Z3, ry: P / 2 });   // up on the 3 m stand behind the boards, as at Midland
  s.push({ id: 'b_bd1', name: 'Backdrop behind 1m springboards', kind: 'wall', preset: 'glide', w: 4.88, h: 2.44, plan: 'swave', d: 0.45, x: X0 + 0.7, y: 1.22, z: Z1M, ry: P / 2 });
  // Awards: a big MAC shield drape under the scoreboard (as at the last two MACs),
  // and an eight-place tiered podium. Seen from the pool, left to right: 8, 6, 4, 2, 1, 3, 5, 7.
  s.push({ id: 'b_awards', name: 'Awards backdrop', kind: 'flat', w: 5.4, h: 2.7, x: 0, y: 1.35, z: Z1 - 0.7, ry: P });
  [['b_pod1', '1st place', 1], ['b_pod2', '2nd place', 2], ['b_pod3', '3rd place', 3]].forEach((q) => {
    const t = PODIUM[q[2] - 1]; s.push({ id: q[0], name: 'Podium front, ' + q[1], kind: 'flat', w: r2(t[1] - 0.1), h: r2(t[2] * 0.62), x: MX * t[0], y: r2(t[2] * 0.36), z: Z1 - 2.43, ry: P }); });
  // Parade of finalists: out of the deck corner next to the warm-up pool, through the arch tunnel, down the block side.
  s.push({ id: 'b_arch', name: 'Athlete walk-out arch', kind: 'arch', preset: 'sqarch', w: 2.4, h: 2.3, depth: 0.95, leg: 0.5, head: 0.45, x: HW + 3.0, y: 1.15, z: L + 1.6, ry: P });
  s.push({ id: 'b_welcome', name: 'Welcome arch at the team entrance', kind: 'arch', preset: 'warch', w: 2.96, h: 2.68, depth: 0.25, leg: 0.6, head: 0.6, x: HW + 5.2, y: 1.34, z: L + 3.2, ry: P });
  // Deck frames: four along the pool edge of the open coaching deck at the stands end, four along the scoreboard end.
  [-10.5, -7.6, -4.7, -1.8].forEach((x, i) => s.push(f('b_f' + (i + 1), 'Deck frame sign ' + (i + 1), 2, 1, x, 0.5, -1.25, 0, 'aframe')));
  [-8.6, -6.4, 6.4, 8.6].forEach((x, i) => s.push(f('b_f' + (i + 5), 'Deck frame sign ' + (i + 5), 2, 1, x, 0.5, Z1 - 1.3, P, 'aframe')));
  // Team seating sections from the pool deck map. Teams pick sections at the coaches meeting (2026 finish order),
  // so the blocks carry section numbers; type a team name on any block once the draw is done.
  const zs = [ZB1 + 3.6, ZB1 + 9.0, ZB1 + 14.4, ZB1 + 19.8];
  // Block side: sections 9-5 in one line against the back wall under the balcony, leaving a walkway along the pool
  // (stanchions at the pool edge) for the introductions and the main traffic from the doors at the scoreboard end.
  const sec = [[1, -HW - 2.4, zs[0], P / 2, 4.8], [2, -HW - 2.4, zs[1], P / 2, 4.8], [3, -HW - 2.4, zs[2], P / 2, 4.8], [4, -HW - 2.4, zs[3], P / 2, 4.8]]
    .concat([9, 8, 7, 6, 5].map((n, i) => [n, XB - 1.15, ZB1 + 2.55 + i * 4.7, -P / 2, 4.5]));
  sec.forEach((q) => s.push({ id: 'b_team' + q[0], name: 'Team seating', label: 'Section ' + q[0], color: BGSU.brown, color2: '#ffffff', kind: 'bleacher', w: q[4], h: 1.26, d: 2.0, rows: 3, x: q[1], y: 0.63, z: q[2], ry: q[3] }));
  s.forEach((o) => { o.x = r2(MX * o.x); if (o.ry && Math.abs(Math.abs(o.ry) - P) > 1e-6) o.ry = MX * o.ry; });
  return s;
}

/* Models saved before Dec 17 2026: move the signs whose spots changed, if they are still where the first layout put them. */
export function migrate(m) {
  if ((m.bgv || 1) >= 4) return false;
  const r2 = (n) => Math.round(n * 100) / 100, near = (a, b) => Math.abs(a - b) < 0.02;
  const was = { b_bd3: [X0 + 0.7, Z3], b_media: [[-6.5, Z0 + 1.1], [3.0, Z0 + 1.1]], b_end1: [[-6.5, Z0 + 0.06], [-7.6, Z0 + 0.06]], b_end2: [6.5, Z0 + 0.06], b_tbl: [[4.5, Z0 + 1.9], [9.5, Z0 + 2.0]],
    b_f1: [-10.6, Z0 + 1.0], b_f2: [-8.4, Z0 + 1.0], b_f3: [8.6, Z0 + 1.0], b_f4: [10.8, Z0 + 1.0],
    b_awards: [0, Z1 - 0.9], b_sb: [0, Z1 - 0.3], b_pod1: [0, Z1 - 2.38], b_pod2: [1.0, Z1 - 2.38], b_pod3: [-1.0, Z1 - 2.38],
    b_team9: [HW + 2.6, ZB1 + 3.6], b_team8: [HW + 2.6, ZB1 + 9.0], b_team6: [HW + 2.6, ZB1 + 14.4], b_team5: [HW + 2.6, ZB1 + 19.8], b_team7: [HW + 5.0, ZB1 + 14.4] };
  const now = {}; defaultSigns().forEach((d) => { now[d.id] = d; });
  m.signs.forEach((s) => {
    const w0 = was[s.id], d = now[s.id]; if (!w0 || !d) return;
    const ws = Array.isArray(w0[0]) ? w0 : [w0];
    if (!ws.some((w) => near(s.x, r2(MX * w[0])) && near(s.z, w[1]))) return;
    s.x = d.x; s.z = d.z; if (s.kind !== 'aframe' && s.kind !== 'bleacher') s.y = d.y; if (s.kind === 'bleacher') s.w = d.w;
    if (/^b_(pod|awards|sb|tbl)/.test(s.id)) { s.w = d.w; s.h = d.h; s.y = d.y; delete s.preset; }
  });
  // Mike asked for these outright (Dec 17), so they apply wherever the sign sits now.
  const bd3 = m.signs.find((s) => s.id === 'b_bd3'); if (bd3 && now.b_bd3) Object.assign(bd3, { x: now.b_bd3.x, y: now.b_bd3.y, z: now.b_bd3.z, ry: now.b_bd3.ry });
  const tb = m.signs.find((s) => s.id === 'b_tbl'); if (tb && now.b_tbl) Object.assign(tb, { x: now.b_tbl.x, y: now.b_tbl.y, z: now.b_tbl.z, w: now.b_tbl.w, h: now.b_tbl.h });
  m.signs = m.signs.filter((s) => s.id !== 'b_media');
  m.bgv = 4; return true;
}

/* ── the room ─────────────────────────────────────────── */
export function buildRoom(THREE, scene, canvasTex) {
  let g = new THREE.Group(); scene.add(g); const all = g;
  const M = (c, o) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.85 }, o || {}));
  const B = (c) => new THREE.MeshBasicMaterial({ color: c });
  const box = (w, h, d, x, y, z, m, cast) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(MX * x, y, z); b.castShadow = cast !== false; b.receiveShadow = true; g.add(b); return b; };
  const plane = (w, h, x, y, z, rx, ry, m) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); p.position.set(MX * x, y, z); p.rotation.set(rx, MX * ry, 0); p.receiveShadow = true; g.add(p); return p; };
  const cyl = (r, len, x, y, z, m, axis) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 20), m); c.position.set(MX * x, y, z); if (axis === 'z') c.rotation.x = Math.PI / 2; if (axis === 'x') c.rotation.z = Math.PI / 2; g.add(c); return c; };
  const pic = (w, h, paint, o) => { const t = canvasTex(w, h, paint); return new THREE.MeshStandardMaterial(Object.assign({ map: t, roughness: 0.8, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.18 }, o || {})); };
  const RW = X1 - X0, cx = (X0 + X1) / 2;
  const orange = M(0xf05a12, { roughness: 0.75 }), black = M(0x16171a), white = M(0xf4f4f1), steelW = M(0xeef0f2, { roughness: 0.5, metalness: 0.25 });
  const rail = M(0x8a9099, { roughness: 0.4, metalness: 0.6 });
  const cream = (rx, ry) => M(0xffffff, { map: canvasTex(128, 128, (c, w, h) => { c.fillStyle = '#ecebe2'; c.fillRect(0, 0, w, h); c.strokeStyle = 'rgba(150,145,130,0.28)'; c.lineWidth = 2; for (let y = 0; y < h; y += 16) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); for (let x = (y / 16) % 2 ? 0 : 32; x < w; x += 64) { c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + 16); c.stroke(); } } }, [rx, ry]), roughness: 0.92 });

  // ── deck: small white square tile, dark blue tile gutter at the pool edge
  const tile = canvasTex(256, 256, (c) => { c.fillStyle = '#c9cbc8'; c.fillRect(0, 0, 256, 256); for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) { const v = 228 + Math.round(Math.random() * 12); c.fillStyle = `rgb(${v},${v},${v - 3})`; c.fillRect(x * 25.6 + 1, y * 25.6 + 1, 23.6, 23.6); } }, [RW / 1.6, (Z1 - Z0) / 1.6]);
  box(RW, 0.4, Z1 - Z0, cx, -0.2, (Z0 + Z1) / 2, M(0xffffff, { map: tile, roughness: 0.55 }), false);
  const gutter = M(0x1d2f5e, { roughness: 0.6 });
  box(W + 1.2, 0.41, 0.6, 0, -0.195, -0.3, gutter, false); box(W + 1.2, 0.41, 0.6, 0, -0.195, L + 0.3, gutter, false);
  box(0.6, 0.41, L, -HW - 0.3, -0.195, L / 2, gutter, false); box(0.6, 0.41, L, HW + 0.3, -0.195, L / 2, gutter, false);
  // ── water: bright blue, short-course lane lines across the width with T ends
  const water = canvasTex(512, 1024, (c, w, h) => {
    const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#1c86c9'); gr.addColorStop(0.5, '#2aa2dd'); gr.addColorStop(1, '#43b7e8'); c.fillStyle = gr; c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(14,30,72,0.82)';
    for (let k = 0; k < 21; k++) { const zm = k < 10 ? (k + 0.5) * LANE : ZB1 + (k - 9.5) * (L - ZB1) / 11; const z = zm / L * h, lw = 5; c.fillRect(w * 0.09, z - lw / 2, w * 0.82, lw); c.fillRect(w * 0.09, z - 14, lw + 1, 28); c.fillRect(w * 0.91 - lw - 1, z - 14, lw + 1, 28); }
    for (let i = 0; i < 220; i++) { c.strokeStyle = `rgba(255,255,255,${0.04 + Math.random() * 0.06})`; c.lineWidth = 1 + Math.random() * 2; c.beginPath(); const x = Math.random() * w, y = Math.random() * h; c.moveTo(x, y); c.bezierCurveTo(x + 24, y - 8, x + 40, y + 10, x + 66, y); c.stroke(); }
  });
  const wm = new THREE.Mesh(new THREE.PlaneGeometry(W, L), new THREE.MeshPhysicalMaterial({ map: water, color: 0xffffff, roughness: 0.2, clearcoat: 0.12, clearcoatRoughness: 0.45, envMapIntensity: 0.45, emissive: 0x0a5a8a, emissiveIntensity: 0.12 }));
  wm.rotation.x = -Math.PI / 2; wm.position.set(0, 0.03, L / 2); wm.receiveShadow = true; g.add(wm);
  // ── lane ropes across the pool, orange and black floats, on the racing half (scoreboard end)
  const floatO = M(0xf25c19, { roughness: 0.55 }), floatK = M(0x141414, { roughness: 0.55 });
  const rope = (z) => { const n = 46; for (let i = 0; i < n; i++) cyl(0.07, W / n - 0.03, -HW + (i + 0.5) * W / n, 0.07, z, (i < 4 || i >= n - 4) ? floatO : (Math.floor(i / 2) % 2 ? floatO : floatK), 'x'); };
  for (let k = 1; k <= 9; k++) rope(k * LANE);                       // competition lanes 1-10
  const wl = (L - ZB1) / 11; for (let k = 1; k <= 10; k++) rope(ZB1 + k * wl);   // warm-up pool
  // bulkhead: grey grating on a dark frame, with lane numbers facing the competition pool
  box(W + 0.4, 0.34, ZB1 - ZB0, 0, 0.12, (ZB0 + ZB1) / 2, M(0x9a9da2, { roughness: 0.6, metalness: 0.3 }));
  box(W + 0.4, 0.3, 0.06, 0, 0.1, ZB0 - 0.01, M(0x1b1d22), false);
  // starting blocks along the balcony side for lanes 1-10
  for (let k = 0; k < 10; k++) { const z = (k + 0.5) * LANE; box(0.6, 0.72, 0.55, HW + 0.55, 0.36, z, white); box(0.66, 0.06, 0.6, HW + 0.5, 0.75, z, M(0x2d6a3b, { roughness: 0.95 }), false); box(0.12, 0.42, 0.12, HW + 0.82, 0.95, z, M(0xd0d3d7, { metalness: 0.5, roughness: 0.4 }), false); }
  // two timing chairs behind each starting block, facing the pool (folding chairs: seat, back, legs)
  const chairM = M(0x1e1f22, { roughness: 0.6 }), legM = M(0xb8bcc2, { metalness: 0.6, roughness: 0.35 });
  const chair = (x, z) => {
    box(0.46, 0.05, 0.46, x, 0.46, z, chairM); box(0.05, 0.44, 0.46, x + 0.22, 0.71, z, chairM);
    [[-0.19, -0.19], [-0.19, 0.19], [0.19, -0.19], [0.19, 0.19]].forEach((d) => box(0.03, 0.46, 0.03, x + d[0], 0.23, z + d[1], legM, false));
  };
  for (let k = 0; k < 10; k++) { const z = (k + 0.5) * LANE; chair(HW + 1.55, z - 0.3); chair(HW + 1.55, z + 0.3); }
  // stanchions along the warm-up pool edge on the block side: the walkway behind them is the intro and traffic route
  { const x = HW + 0.75, z0 = ZB1 + 0.6, z1 = L - 1.0, n = Math.round((z1 - z0) / 2.2), post = M(0xc9ccd1, { metalness: 0.7, roughness: 0.3 }), belt = M(0x14284b, { roughness: 0.6 });
    for (let i = 0; i <= n; i++) { const z = z0 + (z1 - z0) * i / n; cyl(0.03, 0.95, x, 0.475, z, post); cyl(0.16, 0.03, x, 0.015, z, post); }
    box(0.02, 0.06, z1 - z0, x, 0.88, (z0 + z1) / 2, belt, false); }
  // pennant strings like the photos (orange and white triangles): backstroke flags, and one across the stands end
  const pennant = (len, x, y, z, ry, n) => {
    const t = canvasTex(1024, 64, (c, w, h) => { for (let i = 0; i < n; i++) { c.fillStyle = i % 2 ? '#ffffff' : '#f2661c'; c.beginPath(); c.moveTo(i * w / n + 2, 0); c.lineTo((i + 1) * w / n - 2, 0); c.lineTo((i + 0.5) * w / n, h); c.fill(); } });
    plane(len, 0.5, x, y, z, 0, ry, new THREE.MeshBasicMaterial({ map: t, transparent: true, alphaTest: 0.05, side: THREE.DoubleSide }));
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, len, 6), black); c.position.set(MX * x, y + 0.25, z); c.rotation.set(0, MX * ry, Math.PI / 2); g.add(c);
  };
  // backstroke flags: one line 5 yd from each turn wall of the 25-yard course, the full 50 m of the pool, 1.8 m over the water
  [HW - 4.57, -HW + 4.57].forEach((x) => pennant(L, x, 2.05, L / 2, Math.PI / 2, 90));
  pennant(W + 6, 0, 3.6, Z0 + 0.6, 0, 34);

  // ── tower wall (x = X0): cream block, windows high, MAC champion banners, wall-of-fame strips, school flags
  plane(Z1 - ZR, H, X0, H / 2, (ZR + Z1) / 2, 0, Math.PI / 2, cream((Z1 - ZR) / 2, H / 2));
  for (let i = 0; i < 9; i++) { const z = 1.5 + i * 5.6; box(0.08, 2.5, 2.7, X0 + 0.02, 9.2, z, M(0x6b7078), false); plane(2.4, 2.2, X0 + 0.07, 9.2, z, 0, Math.PI / 2, B(0xc9e4f6)); }
  const champ = pic(128, 220, (c, w, h) => { c.fillStyle = '#4a2a1b'; c.beginPath(); c.moveTo(0, 0); c.lineTo(w, 0); c.lineTo(w, h * 0.8); c.lineTo(w / 2, h); c.lineTo(0, h * 0.8); c.closePath(); c.fill(); c.strokeStyle = '#f26a24'; c.lineWidth = 5; c.stroke(); c.fillStyle = '#ffffff'; c.textAlign = 'center'; c.font = '900 30px "Barlow Condensed", Arial'; c.fillText('MAC', w / 2, h * 0.44); c.font = '700 17px "Barlow Condensed", Arial'; c.fillText('CHAMPIONS', w / 2, h * 0.56); }, { transparent: true, alphaTest: 0.1, side: THREE.DoubleSide });
  for (let i = 0; i < 12; i++) plane(1.0, 1.75, X0 + 0.25, 10.9 - i * 0.1, -2 + i * 4.5, 0, Math.PI / 2, champ);
  const fame = pic(512, 48, (c, w, h) => { c.fillStyle = '#1b1b1e'; c.fillRect(0, 0, w, h); c.fillStyle = '#c8202f'; c.fillRect(0, 0, w, 4); c.fillRect(0, h - 4, w, 4); for (let i = 0; i < 3; i++) { c.fillStyle = 'rgba(255,255,255,0.75)'; c.fillRect(30 + i * 170, 18, 110, 12); } });
  [[1, 9], [12, 6], [24, 9], [37, 10]].forEach((q) => plane(q[1], 0.75, X0 + 0.04, 4.15, q[0] + q[1] / 2, 0, Math.PI / 2, fame));
  const welcome = pic(512, 192, (c, w, h) => { c.fillStyle = '#ecebe2'; c.fillRect(0, 0, w, h); c.fillStyle = '#9b2a1e'; c.textAlign = 'center'; c.font = 'italic 38px Georgia, serif'; c.fillText('Welcome to', w / 2, 52); c.fillText('Samuel M. Cooper', w / 2, 104); c.fillText('Natatorium', w / 2, 156); });
  plane(3.4, 1.3, X0 + 0.04, 5.9, 17.6, 0, Math.PI / 2, welcome);
  ['#0b3d24', '#a71930', '#1d4f91', '#00205b', '#6a1b2d', '#0d5c3f'].forEach((col, i) => plane(0.9, 0.6, X0 + 0.04, 6.4 - (i % 2) * 0.8, 25.5 + Math.floor(i / 2) * 1.1, 0, Math.PI / 2, M(col)));
  plane(Z1 - Z0, 0.18, X0 + 0.03, 0.09, (Z0 + Z1) / 2, 0, Math.PI / 2, M(0x2a2a2a));

  // ── diving: 3 m stand, the BGSU tower (7.5 m and 5 m), then the 1 m stand; boards point across the pool (+x)
  const conc = M(0xf0f0ee, { roughness: 0.7 }), grip = M(0xb9c8d4, { roughness: 0.95 }), boardM = M(0x45c6b0, { roughness: 0.4 });
  const board = (x0, y, z) => { box(4.9, 0.06, 0.5, x0 + 2.45, y, z, boardM); box(0.5, 0.32, 0.72, x0 + 1.6, y - 0.2, z, M(0x9aa3b2)); box(0.3, 0.12, 0.6, x0 + 0.2, y - 0.08, z, M(0x9aa3b2)); };
  const ladder = (x, z, h, ang) => { const lg = new THREE.Group(); [-0.25, 0.25].forEach((o) => { const r = new THREE.Mesh(new THREE.BoxGeometry(0.05, h, 0.05), rail); r.position.set(0, h / 2, o); lg.add(r); }); for (let y = 0.3; y < h; y += 0.3) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.5), rail); r.position.set(0, y, 0); lg.add(r); } lg.position.set(MX * x, 0, z); lg.rotation.z = MX * (ang || 0); g.add(lg); };
  const rails = (x0, x1, y, z0, z1) => { [z0, z1].forEach((z) => { box(x1 - x0, 0.05, 0.05, (x0 + x1) / 2, y + 1.0, z, rail, false); box(x1 - x0, 0.04, 0.04, (x0 + x1) / 2, y + 0.55, z, rail, false); for (let x = x0; x <= x1 + 0.01; x += (x1 - x0) / 4) box(0.05, 1.0, 0.05, x, y + 0.5, z, rail, false); }); };
  // 3 m stand: one pedestal, two boards
  box(1.1, 2.7, 3.0, -HW - 1.9, 1.35, Z3, conc); box(3.0, 0.22, 3.4, -HW - 1.4, 2.8, Z3, conc); rails(-HW - 2.9, -HW - 0.2, 2.9, Z3 - 1.6, Z3 + 1.6);
  board(-HW - 2.6, 3.02, Z3 - 0.85); board(-HW - 2.6, 3.02, Z3 + 0.85);
  // tower: one column with BGSU down its pool-facing side; 7.5 m platform toward the stands end, 5 m toward the scoreboard
  const colTex = pic(64, 512, (c, w, h) => { c.fillStyle = '#f3f3f0'; c.fillRect(0, 0, w, h); c.fillStyle = '#a3241b'; c.textAlign = 'center'; c.font = '800 54px Georgia, serif'; ['B', 'G', 'S', 'U'].forEach((l, i) => c.fillText(l, w / 2, 70 + i * 112)); });
  const col = new THREE.Mesh(new THREE.BoxGeometry(1.1, 7.0, 1.1), MX > 0 ? [colTex, conc, conc, conc, conc, conc] : [conc, colTex, conc, conc, conc, conc]); col.position.set(MX * (-HW - 2.0), 3.5, ZT); col.castShadow = true; col.receiveShadow = true; g.add(col);
  box(1.6, 0.5, 1.8, -HW - 2.0, 0.25, ZT, conc);
  const platform = (y, z, len) => { const x0 = -HW - 2.8, x1 = -HW + len - 2.8; box(x1 - x0, 0.3, 2.4, (x0 + x1) / 2, y - 0.15, z, conc); box(x1 - x0, 0.02, 2.4, (x0 + x1) / 2, y + 0.01, z, grip, false); rails(x0, x1 - 0.8, y, z - 1.18, z + 1.18); const strut = box(0.4, 0.4, 2.0, -HW - 1.2, y - 0.9, z, conc); strut.rotation.z = MX * -0.6; };
  platform(7.5, ZT - 1.25, 4.3); platform(5.0, ZT + 1.25, 4.1);
  // 1 m stand: low pedestal, two boards, lift chair
  box(1.6, 0.85, 3.2, -HW - 1.8, 0.42, Z1M, conc); rails(-HW - 2.6, -HW - 1.0, 0.85, Z1M - 1.55, Z1M + 1.55);
  board(-HW - 2.4, 1.02, Z1M - 0.85); board(-HW - 2.4, 1.02, Z1M + 0.85);
  box(0.5, 2.6, 0.5, -HW - 0.8, 1.3, Z1M + 3.0, M(0x8a9099, { metalness: 0.5 }));

  // ── balcony side: deck under a spectator balcony, bleachers, upper concourse with windows and the record board
  const bx = HW + 3.4;
  box(XB - bx + 0.2, 0.35, L + 2, (bx + XB) / 2, 3.25, L / 2, M(0xe9e9e6), true);
  box(0.12, 0.12, L + 2, bx + 0.06, 4.45, L / 2, rail, false); for (let z = -1; z <= L + 1; z += 1.6) box(0.05, 1.0, 0.05, bx + 0.06, 3.95, z, rail, false);
  plane(L + 2, 0.36, bx - 0.01, 3.24, L / 2, 0, -Math.PI / 2, M(0xf4f3ee, { roughness: 0.8 }));   // white balcony face
  // no columns under the balcony: numbered circles run along the white balcony face instead (Mike's photos)
  for (let i = 0; i < 8; i++) plane(0.3, 0.3, bx - 0.03, 3.24, 2 + i * 6.6, 0, -Math.PI / 2, pic(64, 64, (c) => { c.fillStyle = '#ffffff'; c.beginPath(); c.arc(32, 32, 30, 0, 7); c.fill(); c.strokeStyle = '#f2661c'; c.lineWidth = 5; c.stroke(); c.fillStyle = '#f2661c'; c.textAlign = 'center'; c.font = '700 34px Arial'; c.fillText(String(i + 1), 32, 44); }));
  // near the stage end (about lanes 6-7): a garage door, then the "dead zone" recess with two double doors back to storage
  { const roll = pic(128, 128, (c, w, h) => { c.fillStyle = '#7d8086'; c.fillRect(0, 0, w, h); c.fillStyle = 'rgba(0,0,0,0.22)'; for (let y = 4; y < h; y += 8) c.fillRect(0, y, w, 2); });
    box(0.08, 2.75, 3.2, XB - 0.04, 1.37, 9.6, M(0x24365f), false); plane(3.0, 2.6, XB - 0.09, 1.3, 9.6, 0, -Math.PI / 2, roll);
    const z0 = 12.2, z1 = 19.4, rd = 1.6, wall = M(0xe6e4dd, { roughness: 0.9 }), dd = M(0x6b5a4a, { roughness: 0.6 });
    box(rd, 0.02, z1 - z0, XB + rd / 2, 0.01, (z0 + z1) / 2, M(0xb9b6ae), false);
    box(0.06, 3.1, z1 - z0, XB + rd, 1.55, (z0 + z1) / 2, wall, false);
    box(rd, 3.1, 0.06, XB + rd / 2, 1.55, z0, wall, false); box(rd, 3.1, 0.06, XB + rd / 2, 1.55, z1, wall, false);
    [14.3, 17.3].forEach((z) => { [-0.47, 0.47].forEach((d) => box(0.05, 2.15, 0.9, XB + rd - 0.04, 1.075, z + d, dd, false)); box(0.06, 0.08, 2.0, XB + rd - 0.05, 2.19, z, M(0x2a2a2a), false); }); }
  // painted white wall under the balcony, out to the scoreboard-end corner
  { const wm = M(0xf0efea, { roughness: 0.9 }); plane(12.2, 3.1, XB, 1.55, 6.1, 0, -Math.PI / 2, wm); plane(Z1 - 0.5 - 19.4, 3.1, XB, 1.55, (19.4 + Z1 - 0.5) / 2, 0, -Math.PI / 2, wm); }
  // entrance corner by the tunnel (scoreboard end, under the balcony): glass door, a door with orange posters, roll-up door, exit sign
  { const fr = M(0x2a2a2a), gl = M(0x22313f, { roughness: 0.15, metalness: 0.3 });
    box(0.06, 2.3, 1.3, XB - 0.03, 1.15, 47.6, fr, false); box(0.07, 2.1, 1.1, XB - 0.04, 1.1, 47.6, gl, false);
    box(0.06, 2.3, 1.6, XB - 0.03, 1.15, 49.6, M(0x3b2a22), false);
    plane(0.6, 0.8, XB - 0.08, 1.4, 49.25, 0, -Math.PI / 2, M(0xf26a24)); plane(0.6, 0.8, XB - 0.08, 1.4, 49.95, 0, -Math.PI / 2, M(0xe9d9b8));
    plane(0.45, 0.2, XB - 0.06, 2.55, 47.6, 0, -Math.PI / 2, pic(90, 40, (c, w, h) => { c.fillStyle = '#b3121b'; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; c.textAlign = 'center'; c.font = '700 26px Arial'; c.fillText('EXIT', w / 2, 30); }, { emissiveIntensity: 0.6 }));
    plane(2.8, 2.6, XB - 0.05, 1.3, 52.4, 0, -Math.PI / 2, pic(128, 128, (c, w, h) => { c.fillStyle = '#7d8086'; c.fillRect(0, 0, w, h); c.fillStyle = 'rgba(0,0,0,0.22)'; for (let y = 4; y < h; y += 8) c.fillRect(0, y, w, 2); })); }
  const rows = 6, rw = (X1 - XB) / rows;
  for (let i = 0; i < rows; i++) { const top = 3.42 + (i + 1) * 0.42; box(rw, top - 3.42, L - 1, XB + (i + 0.5) * rw, 3.42 + (top - 3.42) / 2, L / 2, M(0xb9bcc0)); box(rw * 0.55, 0.06, L - 1.4, XB + (i + 0.62) * rw, top + 0.03, L / 2, M(0xe9e2d3), false); }
  plane(Z1 - ZR, H, X1, H / 2, (ZR + Z1) / 2, 0, -Math.PI / 2, cream((Z1 - ZR) / 2, H / 2));
  // main spectator entrance: doors at the top of the balcony stands, toward the stands end
  { const top = 3.42 + rows * 0.42; box(0.08, 2.4, 2.4, X1 - 0.04, top + 1.2, 3.2, M(0x2a2a2a), false); box(0.09, 2.2, 1.0, X1 - 0.05, top + 1.1, 2.65, M(0x3b2a22), false); box(0.09, 2.2, 1.0, X1 - 0.05, top + 1.1, 3.75, M(0x3b2a22), false);
    plane(2.6, 0.36, X1 - 0.07, top + 2.7, 3.2, 0, -Math.PI / 2, pic(512, 64, (c, cw) => { c.fillStyle = '#26140b'; c.fillRect(0, 0, cw, 64); c.fillStyle = '#ffffff'; c.textAlign = 'center'; c.font = '800 40px "Barlow Condensed", Arial'; c.fillText('MAIN ENTRANCE', cw / 2, 46); })); }
  for (let i = 0; i < 8; i++) plane(2.2, 1.1, X1 - 0.03, 7.9, 4 + i * 6, 0, -Math.PI / 2, B(0x9fb7c8));
  const rec = pic(128, 320, (c, w, h) => { c.fillStyle = '#e65a1c'; c.fillRect(0, 0, w, h); c.fillStyle = '#3a2216'; c.fillRect(6, 34, w - 12, h - 40); c.fillStyle = 'rgba(255,255,255,0.8)'; for (let i = 0; i < 22; i++) c.fillRect(14, 44 + i * 12, w - 28, 3); c.fillStyle = '#fff'; c.font = '700 15px Arial'; c.textAlign = 'center'; c.fillText('RECORDS', w / 2, 22); });
  plane(1.6, 4.0, X1 - 0.04, 9.6, 30, 0, -Math.PI / 2, rec);

  // spectator sections (guide's seating layout): 6-9 over the competition pool, alumni and open seating over the warm-up pool
  const placard = (txt, w) => pic(512, 64, (c, cw, ch) => { c.fillStyle = '#26140b'; c.fillRect(0, 0, cw, ch); c.fillStyle = '#ffffff'; c.textAlign = 'center'; c.font = '800 40px "Barlow Condensed", Arial'; c.fillText(txt, cw / 2, 46); });
  [6, 7, 8, 9].forEach((n, i) => plane(2.6, 0.32, bx - 0.02, 2.88, 1.5 + i * 5.6, 0, -Math.PI / 2, placard('SECTION ' + n)));
  plane(7, 0.32, bx - 0.02, 2.88, 37, 0, -Math.PI / 2, placard('BGSU ALUMNI AND OPEN SEATING'));
  // ── scoreboard end (z = Z1): big orange banner, US flag, scoreboard, lights
  plane(RW, H, cx, H / 2, Z1, 0, Math.PI, cream(RW / 2, H / 2));
  const banner = pic(1024, 256, (c, w, h) => { c.fillStyle = '#d9461b'; c.fillRect(0, 0, w, h); const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,0.08)'); gr.addColorStop(1, 'rgba(0,0,0,0.1)'); c.fillStyle = gr; c.fillRect(0, 0, w, h); c.fillStyle = '#fff4ea'; c.textAlign = 'center'; c.font = '500 66px Georgia, "Times New Roman", serif'; c.fillText('Bowling Green', w / 2, h * 0.43); c.fillText('State University', w / 2, h * 0.78); });
  // The "Bowling Green State University" sign is on the face of a soffit that juts out over the deck along the whole scoreboard wall, with downlights underneath.
  { const sx = -6.0, sw = 19, sd = 2.6, sy = 8.4, sh = 4.4, sof = M(0xd9461b, { roughness: 0.8 }), under = M(0xf2f2ef, { roughness: 0.9 });
    box(RW, sh, sd, cx, sy, Z1 - sd / 2, [sof, sof, sof, under, sof, sof], false);
    const face = pic(256, 64, (c, w, h) => { c.fillStyle = '#d9461b'; c.fillRect(0, 0, w, h); const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,0.08)'); gr.addColorStop(1, 'rgba(0,0,0,0.1)'); c.fillStyle = gr; c.fillRect(0, 0, w, h); });
    plane(RW, sh, cx, sy, Z1 - sd - 0.005, 0, Math.PI, face);
    plane(sw, sh, sx, sy, Z1 - sd - 0.01, 0, Math.PI, banner);
    const n = Math.floor((RW - 2) / 3.1);
    for (let i = 0; i <= n; i++) for (let j = 0; j < 2; j++) plane(0.35, 0.35, X0 + 1 + i * (RW - 2) / n, sy - sh / 2 - 0.01, Z1 - 0.7 - j * 1.2, Math.PI / 2, 0, B(0xffffff)); }
  const sb = pic(512, 288, (c, w, h) => { c.fillStyle = '#0a0a0c'; c.fillRect(0, 0, w, h); c.fillStyle = '#ff3b2f'; c.textAlign = 'center'; c.font = '700 92px "JetBrains Mono", monospace'; c.fillText('2027 MAC', w / 2, h * 0.42); c.font = '600 40px "JetBrains Mono", monospace'; c.fillText('BGSU COOPER POOL', w / 2, h * 0.75); }, { emissiveIntensity: 0.9 });
  box(4.4, 2.5, 0.25, 0, 4.0, Z1 - 0.15, [black, black, black, black, sb, black]);
  const flag = pic(190, 100, (c, w, h) => { for (let i = 0; i < 13; i++) { c.fillStyle = i % 2 ? '#ffffff' : '#b22234'; c.fillRect(0, i * h / 13, w, h / 13 + 1); } c.fillStyle = '#3c3b6e'; c.fillRect(0, 0, w * 0.4, h * 7 / 13); c.fillStyle = '#fff'; for (let r = 0; r < 5; r++) for (let k = 0; k < 6; k++) c.fillRect(5 + k * 12, 5 + r * 10, 3, 3); });
  plane(3.4, 1.8, -4.4, 4.2, Z1 - 0.05, 0, Math.PI, flag);   // flag to the left of the scoreboard, seen from the pool
  // entrance doors at the balcony-side corner of the scoreboard end
  plane(2.6, 2.4, XB - 2.2, 1.2, Z1 - 0.04, 0, Math.PI, M(0x4a3a30));

  // ── stands end: orange lower wall with school banners, the big Rec Center stands behind and above, climbing wall
  // The orange wall under the stands is operations space (from Mike's photos): offices with doors and windows,
  // a BG sign, numbered doors, and the lifeguard office with a TV over it at the tower-side corner.
  plane(RW, 3.4, cx, 1.7, Z0, 0, 0, orange);
  const doorM = M(0x3b2a22, { roughness: 0.6 }), glass = M(0x1b2f45, { roughness: 0.15, metalness: 0.3 }), frameM = M(0x2a2a2a);
  const door = (x) => { box(1.1, 2.15, 0.06, x, 1.075, Z0 + 0.03, doorM, false); box(1.25, 0.08, 0.07, x, 2.19, Z0 + 0.035, frameM, false); };
  const win = (x, w) => { box(w + 0.12, 1.3, 0.05, x, 1.65, Z0 + 0.02, frameM, false); box(w, 1.18, 0.06, x, 1.65, Z0 + 0.03, glass, false); };
  const num = (x, n) => plane(0.34, 0.34, x, 2.75, Z0 + 0.04, 0, 0, pic(64, 64, (c) => { c.fillStyle = '#ffffff'; c.beginPath(); c.arc(32, 32, 30, 0, 7); c.fill(); c.fillStyle = '#4f2c1d'; c.textAlign = 'center'; c.font = '700 34px Arial'; c.fillText(String(n), 32, 44); }));
  win(-12.6, 1.8); door(-10.6); num(-10.6, 8);          // lifeguard office
  plane(0.42, 0.42, -12.6, 2.6, Z0 + 0.04, 0, 0, pic(64, 64, (c) => { c.fillStyle = '#fff'; c.fillRect(0, 0, 64, 64); c.fillStyle = '#d11'; c.fillRect(24, 8, 16, 48); c.fillRect(8, 24, 48, 16); }));
  box(1.5, 0.88, 0.08, -12.6, 3.0, Z0 + 0.05, black, false); plane(1.4, 0.78, -12.6, 3.0, Z0 + 0.095, 0, 0, M(0x2b5d8f, { emissive: 0x1d4a7a, emissiveIntensity: 0.5 }));
  door(-5.6); num(-5.6, 7);
  plane(0.85, 1.0, 5.6, 2.85, Z0 + 0.04, 0, 0, pic(110, 130, (c, w, h) => { c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h); c.fillStyle = '#fe5000'; c.textAlign = 'center'; c.font = '900 64px Georgia, serif'; c.fillText('BG', w / 2, 74); c.fillStyle = '#4f2c1d'; c.font = '700 11px Arial'; c.fillText('SWIMMING & DIVING', w / 2, 110); }));
  // operations stage at the balcony-side corner: four 8-ft tables with a chair and a computer at every worker spot.
  // Seen from the pool, right (pool-centre end) to left (corner), as Mike lays it out.
  { const sx0 = STAGE[0], sx1 = STAGE[1], sc = (sx0 + sx1) / 2, sw = sx1 - sx0, tz = Z0 + 2.05, cz = Z0 + 1.25;
    box(sw, 0.45, 2.7, sc, 0.225, Z0 + 1.38, M(0x1d1d1f, { roughness: 0.7 }));
    box(sw + 0.2, 0.05, 2.9, sc, 0.47, Z0 + 1.38, M(0x2c2c2e), false);
    box(0.4, 0.3, 1.2, sx0 - 0.2, 0.15, Z0 + 2.0, M(0x1d1d1f)); box(0.4, 0.15, 1.2, sx0 - 0.6, 0.075, Z0 + 2.0, M(0x1d1d1f));   // steps
    const top = M(0x6b6158, { roughness: 0.6 }), skirt = M(0x101012, { roughness: 0.9 }), dark = M(0x151618, { roughness: 0.5 }), screen = M(0x24486e, { emissive: 0x2a5f99, emissiveIntensity: 0.55 });
    const NT = 5, T = 2.44, gap = (sw - NT * T) / (NT + 1);
    for (let k = 0; k < NT; k++) { const x = sx0 + gap + T / 2 + k * (T + gap); box(T, 0.04, 0.76, x, 1.21, tz, top); box(T, 0.66, 0.02, x, 0.87, tz + 0.37, skirt, false); }
    const seat = (x) => { const cm = M(0x1e1f22, { roughness: 0.6 }), lm = M(0xb8bcc2, { metalness: 0.6, roughness: 0.35 });
      box(0.46, 0.05, 0.46, x, 0.93, cz, cm); box(0.46, 0.44, 0.05, x, 1.18, cz - 0.22, cm);
      [[-0.19, -0.19], [-0.19, 0.19], [0.19, -0.19], [0.19, 0.19]].forEach((d) => box(0.03, 0.46, 0.03, x + d[0], 0.7, cz + d[1], lm, false)); };
    const laptop = (x) => { box(0.34, 0.02, 0.24, x, 1.24, tz + 0.05, dark, false); const l = box(0.34, 0.23, 0.015, x, 1.36, tz - 0.08, dark, false); l.rotation.x = -0.25; plane(0.31, 0.2, x, 1.36, tz - 0.07, -0.25, Math.PI, screen); };
    const monitor = (x) => { box(0.5, 0.32, 0.03, x, 1.5, tz - 0.12, dark, false); box(0.04, 0.2, 0.04, x, 1.32, tz - 0.12, dark, false); plane(0.46, 0.28, x, 1.5, tz - 0.135, 0, Math.PI, screen); };
    const tent = (x, txt) => plane(0.84, 0.17, x, 1.31, tz + 0.34, -0.35, 0, pic(256, 54, (c, w, h) => { c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h); c.fillStyle = '#2b170e'; c.textAlign = 'center'; c.font = 'bold 27px Arial'; c.fillText(txt, w / 2, 37); c.fillStyle = '#fe5000'; c.fillRect(0, h - 6, w, 6); }));
    STATIONS.forEach((st, i) => {
      const x = sx0 + gap + 0.5 + i * ((sw - 2 * gap - 1.0) / (STATIONS.length - 1));
      seat(x); tent(x, st[0]);
      if (st[1] === 'mic') { laptop(x); box(0.03, 0.3, 0.03, x + 0.22, 1.38, tz + 0.12, dark, false); cyl(0.04, 0.09, x + 0.22, 1.55, tz + 0.12, dark); }
      else if (st[1] === 'dj') { box(0.6, 0.06, 0.34, x, 1.26, tz + 0.02, dark, false); [-0.16, 0.16].forEach((d) => cyl(0.1, 0.012, x + d, 1.3, tz + 0.02, M(0x333336))); laptop(x + 0.35); box(0.3, 0.55, 0.3, sx0 + 0.25, 0.75, Z0 + 0.45, dark); }
      else if (st[1] === 'gen7') { box(0.55, 0.16, 0.36, x, 1.31, tz, M(0x2a2d33, { roughness: 0.5 })); plane(0.4, 0.08, x, 1.36, tz + 0.185, 0, 0, M(0x0a0a0a, { emissive: 0xff3b2f, emissiveIntensity: 0.6 })); monitor(x); }
      else monitor(x);
    });
  }
  // open deck along the wall where coaches stand to coach (no seating), with a pace clock and blue folding mats
  box(0.9, 0.36, 0.12, -8.3, 1.05, Z0 + 2.4, M(0x111111)); plane(0.8, 0.26, -8.3, 1.05, Z0 + 2.47, 0, 0, pic(128, 40, (c, w, h) => { c.fillStyle = '#111'; c.fillRect(0, 0, w, h); c.fillStyle = '#ff2a1a'; c.font = '700 32px monospace'; c.textAlign = 'center'; c.fillText('15:23', w / 2, 32); }));
  box(0.05, 0.85, 0.05, -8.3, 0.43, Z0 + 2.4, rail, false);
  const steps = 12, sd = (Z0 - ZR) / steps;
  for (let i = 0; i < steps; i++) { const y0 = 3.4 + i * 0.5; box(RW - 10, 0.5 + i * 0.5, sd, cx - 1, 3.4 + (0.5 + i * 0.5) / 2 - 0.25, Z0 - (i + 0.5) * sd, M(i % 2 ? 0x8c6a33 : 0x9a7638, { roughness: 0.55 })); box(RW - 10.4, 0.06, sd * 0.5, cx - 1, y0 + 0.28, Z0 - (i + 0.38) * sd, M(0xc99a4a, { roughness: 0.45 }), false); }
  box(RW - 9.6, 1.05, 0.08, cx - 1, 3.95, Z0 + 0.04, rail, false);
  [['SECTION 1', 7.5], ['CAMERAS', 3], ['SECTION 2', -1.5], ['SECTION 3', -6], ['SECTION 4', -10.5]].forEach((q, i) => plane(2.6, 0.32, MX * q[1], 4.7, Z0 + 0.05, 0, 0, placard(q[0])));
  plane(RW, H, cx, H / 2, ZR, 0, 0, M(0xf05a12, { roughness: 0.8 }));
  [X0 + 2.5, X1 - 2.5].forEach((x) => plane(4.9, H - 3.4, x, 3.4 + (H - 3.4) / 2, Z0 - 0.02, 0, 0, M(0xf05a12)));

  // ── awards: eight-place tiered podium in MAC blue with white number cards, the shield drape on a pipe frame behind
  { const blue = M(0x1f4fae, { roughness: 0.7 }), zc = Z1 - 1.95;
    PODIUM.forEach((t, k) => {
      box(t[1], t[2], 0.95, MX * t[0], t[2] / 2, zc, blue);
      if (k > 2) plane(0.36, 0.26, MX * t[0], Math.max(0.09, t[2] * 0.55), zc - 0.48, 0, Math.PI, pic(72, 52, (c, w, h) => { c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h); c.strokeStyle = '#111'; c.lineWidth = 3; c.strokeRect(2, 2, w - 4, h - 4); c.fillStyle = '#111'; c.textAlign = 'center'; c.font = '800 38px Arial'; c.fillText(String(k + 1), w / 2, 40); }));
    });
    const pipe = M(0xb8bcc2, { metalness: 0.6, roughness: 0.35 });
    box(0.05, 2.75, 0.05, 2.72, 1.37, Z1 - 0.72, pipe, false); box(0.05, 2.75, 0.05, -2.72, 1.37, Z1 - 0.72, pipe, false); box(5.5, 0.05, 0.05, 0, 2.74, Z1 - 0.72, pipe, false); }


  // ── roof: white trusses across the room, two big round ducts down its length, catwalks on both sides
  const roofG = new THREE.Group(); all.add(roofG); all.userData.roof = roofG; g = roofG;
  plane(RW, Z1 - ZR, cx, H, (ZR + Z1) / 2, Math.PI / 2, 0, M(0xe9ecef, { roughness: 0.95, side: THREE.DoubleSide }));
  for (let z = ZR + 3; z < Z1; z += 6.2) {
    box(RW, 0.22, 0.22, cx, H - 0.3, z, steelW, false); box(RW, 0.18, 0.18, cx, H - 2.0, z, steelW, false);
    let k = 0; for (let x = X0 + 1; x < X1 - 1; x += 2.4, k++) { const d = box(0.08, 2.0, 0.08, x + 0.6, H - 1.15, z, steelW, false); d.rotation.z = MX * (k % 2 ? 1 : -1) * 0.55; }
  }
  for (let x = X0 + 3; x < X1; x += 7.4) box(0.16, 0.16, Z1 - ZR, x, H - 0.4, (ZR + Z1) / 2, steelW, false);
  [-5.5, 6.5].forEach((x) => cyl(0.75, Z1 - ZR - 1, x, H - 2.9, (ZR + Z1) / 2, M(0xf2f3f4, { roughness: 0.35, metalness: 0.4 }), 'z'));
  [X0 + 1.4, X1 - 1.6].forEach((x) => { box(1.3, 0.08, Z1 - ZR - 2, x, H - 2.6, (ZR + Z1) / 2, steelW, false); box(0.05, 0.05, Z1 - ZR - 2, x + (x < 0 ? 0.65 : -0.65), H - 1.55, (ZR + Z1) / 2, steelW, false); });
  for (let z = ZR + 4; z < Z1; z += 6.2) for (let x = X0 + 4.5; x < X1 - 2; x += 6.8) cyl(0.35, 0.18, x, H - 2.25, z + 3.1, new THREE.MeshBasicMaterial({ color: 0xffffff }));
  return all;
}
