/* ============================================================
   Meet Results — one meet at a time, laid out like the HP results
   workbook: every round kept separate (place, round score, D.D.),
   then the official total as posted.

   Source of truth: core.result_phases (DiveMeets, one row per diver per
   round). Nothing here edits an official result. Staff corrections live in
   hp_results.* and are shown on top, each with who, when and why.

   Round scores: phase_score_from_dives is the score of that round's dives.
   Where a round has no dive data (result-only scrape) and its posted score
   is not cumulative, the posted score is the round score. Otherwise the
   cell stays blank; nothing is estimated.
   ============================================================ */
(function () {
'use strict';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num = (v) => (v === null || v === undefined || v === '') ? null : Number(v);
const f2 = (v) => v == null ? '' : Number(v).toFixed(2);
const f1 = (v) => v == null ? '' : Number(v).toFixed(1);
const fPlace = (v) => v == null ? '' : (Number.isInteger(+v) ? String(+v) : String(v));
const nq = (sql, p) => window.NEON.query(sql, (p || []).map(v => v == null ? null : String(v)));
const toast = (m) => (window.USAD && window.USAD.toast) ? window.USAD.toast(m) : console.log(m);
const truthy = (v) => v === true || v === 't' || v === 'true';

const ROUND_RANK = { 'Prelim': 1, 'Head-To-Head': 2, 'Quarterfinal': 3, 'Semifinal': 4, 'Final': 9 };
const FIRST_YEAR = 2023;

/* ---------- Meet categories (Mike, 13 Dec 2026: USA Diving meets, World
   Aquatics meets, NCAA zones and nationals, USA regionals, zones, E/W/C and
   Junior Nationals). Everything else is reachable behind "other meets". ---- */
const NATIONAL = ['USA Diving Nationals','USA Diving Nationals Qualifier','USA Diving Winter Nationals',
  'USA Diving Winter Nationals Qualifier','USA Diving Olympic Trials','USA Diving Olympic Trials Qualifier'];
const CATS = ['USA Diving championships','Junior Nationals','East / West / Central','Junior zones','Junior regionals',
  'NCAA Division I Championships','NCAA zones','World Aquatics','Entered by hand',
  'Other USA Diving meets','Other NCAA meets','Other meets'];
const OTHER = new Set(['Other USA Diving meets','Other NCAA meets','Other meets']);
function category(fam, g) {
  g = g || '';
  if (fam === 'World Aquatics') return 'World Aquatics';
  if (fam === 'USA Diving') {
    if (NATIONAL.includes(g)) return 'USA Diving championships';
    if (g === 'USA Diving Junior Nationals') return 'Junior Nationals';
    if (/USA Diving (East|West|Central) Championship/i.test(g)) return 'East / West / Central';
    if (/USA Diving Zone [A-F] Championships/i.test(g)) return 'Junior zones';
    if (/USA Diving Junior Region \d+ Championships/i.test(g)) return 'Junior regionals';
    return 'Other USA Diving meets';
  }
  if (fam === 'NCAA') {
    if (g === 'NCAA Division I Championships') return 'NCAA Division I Championships';
    if (/NCAA ZONE [A-E]\b/i.test(g)) return 'NCAA zones';
    return 'Other NCAA meets';
  }
  return 'Other meets';
}

const S = {
  meets: [], year: 'all', q: '', other: false,
  meet: null, events: [], cur: 0, sort: null, sel: null, drag: false, open: null,
  show: {}, status: {}, corr: [], hpReady: true, dives: {},
};
try { S.other = localStorage.getItem('mr_other') === '1'; } catch (e) {}

/* ================= Catalog ================= */
async function loadCatalog() {
  const r = await nq(`SELECT meet_id, MIN(meet_name) AS meet_name, MIN(meet_year) AS meet_year, MIN(competition_family) AS competition_family,
      string_agg(DISTINCT competition_group, '|') AS groups,
      COUNT(DISTINCT event_id) AS events, COUNT(DISTINCT diver_id) AS divers
    FROM core.result_phases WHERE meet_year >= $1
    GROUP BY meet_id ORDER BY 3 DESC, 2`, [FIRST_YEAR]);
  const by = new Map();
  for (const x of r.rows) {
    const id = String(x.meet_id);
    const name = x.meet_name || ('Meet ' + id);
    // A meet can carry more than one group label; use the first that names a known championship.
    const groups = String(x.groups || '').split('|');
    let cat = groups.map(g => category(x.competition_family, g)).find(c => !OTHER.has(c)) || category(x.competition_family, groups[0]);
    if (/junior high/i.test(name)) cat = x.competition_family === 'USA Diving' ? 'Other USA Diving meets' : 'Other meets';
    by.set(id, { id, name, year: num(x.meet_year), fam: x.competition_family,
      group: groups[0], cat, events: num(x.events), divers: num(x.divers), src: 'neon' });
  }
  // Two meets with the same name in one year (e.g. World Cup stops): add the meet number so they can be told apart.
  const seen = {};
  for (const m of by.values()) { const k = m.name + '|' + m.year; (seen[k] = seen[k] || []).push(m); }
  for (const list of Object.values(seen)) if (list.length > 1) list.forEach(m => { m.name += ' (meet ' + m.id + ')'; });
  S.meets = [...by.values()];
  try {
    const m = await nq(`SELECT meet_name, meet_year, COUNT(DISTINCT event_name) AS events, COUNT(*) AS n
      FROM hp_results.manual_results WHERE removed_at IS NULL GROUP BY 1,2 ORDER BY 2 DESC, 1`);
    for (const x of m.rows) S.meets.push({ id: 'hand:' + x.meet_year + ':' + x.meet_name, name: x.meet_name, year: num(x.meet_year),
      cat: handCategory(x.meet_name), events: num(x.events), divers: null, src: 'hand' });
  } catch (e) { S.hpReady = false; }
  S.meets.sort((a, b) => b.year - a.year);   // stable: hand-entered meets join their year, not the bottom of the list
  await loadMeetStatus();
  $('mrTopMeets').textContent = S.meets.filter(m => !OTHER.has(m.cat)).length;
  renderYears(); renderMeetList();
}

// Hand-entered meets sit with the scraped meets of the same kind; anything unrecognised stays under "Entered by hand".
function handCategory(name) {
  const n = String(name || '');
  if (/junior/i.test(n)) return /national/i.test(n) ? 'Junior Nationals' : 'Entered by hand';
  if (/USA Diving.*(National|Olympic Trials|Trials Qualifier)/i.test(n)) return 'USA Diving championships';
  if (/NCAA Div(ision)? I\b/i.test(n)) return 'NCAA Division I Championships';
  if (/World Aquatics/i.test(n)) return 'World Aquatics';
  return 'Entered by hand';
}
/* Meet status: staff can mark a meet as not complete yet (results still coming in). Keyed by name + year so it
   works for scraped and hand-entered meets alike. */
const mkey = (name, year) => String(year) + '|' + String(name);
async function loadMeetStatus() {
  S.mstatus = {};
  if (!S.hpReady) return;
  try {
    const r = await nq(`SELECT meet_name, meet_year, status, note, changed_by, changed_at FROM hp_results.meet_status`);
    for (const x of r.rows) S.mstatus[mkey(x.meet_name, x.meet_year)] = x;
  } catch (e) { /* table not there yet */ }
}
const baseName = (m) => m.src === 'hand' ? m.name : m.name.replace(/ \(meet [^)]+\)$/, '');
const statusOf = (m) => S.mstatus && S.mstatus[mkey(baseName(m), m.year)];
const inProgress = (m) => statusOf(m)?.status === 'in_progress';
function setMeetStatus(m, v) {
  askReason(v === 'in_progress' ? 'Mark not complete yet' : 'Mark complete', `${m.name}. Shown on the meet and in the Olympic Trials list.`, async (w, y) => {
    await nq(`INSERT INTO hp_results.meet_status (meet_name, meet_year, status, note, changed_by, changed_at) VALUES ($1,$2,$3,$4,$5, now())
      ON CONFLICT (meet_name, meet_year) DO UPDATE SET status = EXCLUDED.status, note = EXCLUDED.note, changed_by = EXCLUDED.changed_by, changed_at = now()`,
      [baseName(m), String(m.year), v, y || null, w]);
    await loadMeetStatus(); renderMeetList(); renderMeet(); TR = null; toast('Saved.');
  });
}

function renderYears() {
  const ys = ['all', ...[...new Set(S.meets.map(m => m.year))].sort((a, b) => b - a)];
  $('mrYears').innerHTML = ys.map(y => `<button type="button" class="mr-chip${S.year === y ? ' on' : ''}" data-y="${y}">${y === 'all' ? 'All years' : y}</button>`).join('');
}
function renderMeetList() {
  const q = S.q.toLowerCase();
  const list = S.meets.filter(m => (S.year === 'all' || m.year === +S.year) && (S.other || !OTHER.has(m.cat)) && (!q || m.name.toLowerCase().includes(q) || String(m.group || '').toLowerCase().includes(q)));
  if (!list.length) { $('mrMeetList').innerHTML = '<div class="mr-empty">No meets match.</div>'; return; }
  $('mrMeetList').innerHTML = CATS.map(c => {
    const ms = list.filter(m => m.cat === c); if (!ms.length) return '';
    return `<div class="mr-cat"><div class="mr-cat-h">${esc(c)} <span>${ms.length}</span></div>${ms.map(m =>
      `<button type="button" class="mr-meet${S.meet && S.meet.id === m.id ? ' on' : ''}" data-meet="${esc(m.id)}"><span class="mr-meet-n">${esc(m.name)}</span><span class="mr-meet-m">${m.year}${m.events ? ' · ' + m.events + ' events' : ''}${m.src === 'hand' ? ' · by hand' : ''}${inProgress(m) ? ' <span class="mr-tag">not complete</span>' : ''}</span></button>`).join('')}</div>`;
  }).join('');
}

/* ================= One meet ================= */
async function openMeet(id) {
  const m = S.meets.find(x => x.id === id); if (!m) return;
  S.meet = m; S.cur = 0; S.sort = null; S.sel = null; S.open = null; S.dives = {};
  renderMeetList();
  try { history.replaceState(null, '', '#m' + encodeURIComponent(id)); } catch (e) {}
  $('mrMeetHead').innerHTML = `<div class="mr-loading">Reading ${esc(m.name)}…</div>`; $('mrEvents').innerHTML = ''; $('mrEvent').innerHTML = '';
  let rows;
  try {
    rows = m.src === 'hand' ? await loadHandRows(m) : (await nq(`SELECT event_id, result_set_id, sheet_key, diver_id, diver_name, diver2_id, diver2_name,
        team_name, nat, place, posted_score, phase_score_from_dives, phase_dive_count, phase_dd_sum, score_is_cumulative,
        score_analysis_mode, gender, discipline, event_level, age_group, event_round, round_stage, is_synchronized
      FROM core.result_phases WHERE meet_id = $1`, [m.id])).rows;
  } catch (e) { $('mrMeetHead').innerHTML = `<div class="mr-err">Could not read this meet: ${esc(e.message)}</div>`; return; }
  await loadOverlays(m);
  S.events = buildEvents(rows);
  renderMeet();
}

async function loadHandRows(m) {
  const r = await nq(`SELECT id, event_name, round_label, round_order, place, diver_name, team_name, round_score, dd, total_score, source_note, entered_by, entered_at
    FROM hp_results.manual_results WHERE removed_at IS NULL AND meet_name = $1 AND meet_year = $2 ORDER BY event_name, round_order, id`, [m.name, m.year]);
  const notes = [...new Set(r.rows.map(x => x.source_note).filter(Boolean))];
  // Drop a note that is only the start of a longer one.
  m.note = notes.filter(n => !notes.some(o => o !== n && o.startsWith(n.replace(/\.$/, '')))).join(' · ');
  return r.rows.map(x => {
    const rs = num(x.round_score), tot = num(x.total_score);
    return { event_id: x.event_name, event_round: x.event_name, result_set_id: String(x.round_order), round_stage: x.round_label,
      diver_id: 'hand:' + x.diver_name.toLowerCase(), diver_name: x.diver_name, team_name: x.team_name, place: /^\d+(\.\d+)?$/.test(x.place || '') ? x.place : null,
      placeText: x.place, posted_score: tot ?? rs, phase_score_from_dives: rs, phase_dd_sum: x.dd, phase_dive_count: null,
      score_is_cumulative: tot != null && rs != null && Math.abs(tot - rs) > 0.004, score_analysis_mode: 'Entered by hand', is_synchronized: /synchro/i.test(x.event_name) };
  });
}

async function loadOverlays(m) {
  S.status = {}; S.corr = [];
  if (!S.hpReady) return;
  try {
    const st = await nq(`SELECT diver_id, diver_name, citizenship, note, changed_by, changed_at FROM hp_results.athlete_status`);
    for (const x of st.rows) S.status[String(x.diver_id)] = x;
    if (m && m.src === 'neon') {
      const c = await nq(`SELECT id, event_id, result_set_id, diver_id, correction, note, changed_by, changed_at
        FROM hp_results.result_corrections WHERE meet_id = $1 AND removed_at IS NULL`, [m.id]);
      S.corr = c.rows;
    }
  } catch (e) { S.hpReady = false; }
}
const corrFor = (ev, rk, did) => S.corr.find(c => String(c.event_id) === String(ev) && String(c.result_set_id) === String(rk) && String(c.diver_id) === String(did));

function eventTitle(rows) {
  const t = (rows.find(r => r.event_round) || {}).event_round || '';
  const clean = t.replace(/\s*\([^)]*\)\s*$/, '').trim();
  if (clean) return clean;
  const r = rows[0] || {};
  return [r.age_group, r.gender, r.discipline].filter(Boolean).join(' ') || ('Event ' + r.event_id);
}

function buildEvents(rows) {
  const byEv = new Map();
  for (const r of rows) { const k = String(r.event_id); if (!byEv.has(k)) byEv.set(k, []); byEv.get(k).push(r); }
  const evs = [];
  for (const [eid, rs] of byEv) {
    const rmap = new Map();
    for (const r of rs) { const k = String(r.result_set_id); if (!rmap.has(k)) rmap.set(k, { key: k, stage: r.round_stage || 'Round', rank: ROUND_RANK[r.round_stage] || 5 }); }
    const rounds = [...rmap.values()].sort((a, b) => a.rank - b.rank || (+a.key || 0) - (+b.key || 0));
    const seen = {}; for (const rd of rounds) seen[rd.stage] = (seen[rd.stage] || 0) + 1;
    const cnt = {}; for (const rd of rounds) { cnt[rd.stage] = (cnt[rd.stage] || 0) + 1; rd.label = seen[rd.stage] > 1 ? rd.stage + ' ' + cnt[rd.stage] : rd.stage; }
    const divers = new Map();
    for (const r of rs) {
      // A synchro team is the pair: the same diver can dive with two partners in one event.
      const did = String(r.diver_id) + (r.diver2_id ? '+' + r.diver2_id : '');
      let d = divers.get(did);
      if (!d) { d = { id: did, name: r.diver_name || '', name2: r.diver2_name || '', team: r.team_name || '', nat: r.nat || '', r: {} }; divers.set(did, d); }
      const k = String(r.result_set_id);
      const prev = d.r[k];
      const cum = truthy(r.score_is_cumulative);
      const phase = num(r.phase_score_from_dives), posted = num(r.posted_score);
      const cell = { place: num(r.place), placeText: r.placeText, posted, cum, dd: num(r.phase_dd_sum), nd: num(r.phase_dive_count),
        score: phase != null ? phase : (!cum ? posted : null), mode: r.score_analysis_mode || '', sheet: r.sheet_key, team: r.team_name || '' };
      // A result-only page gives the posted total but not the round's own score; after the first round that total
      // may include earlier rounds, so the round score stays blank until the carry-over rule is known.
      if (/result-only/i.test(cell.mode) && rounds.findIndex(rd => rd.key === k) > 0) { cell.score = null; cell.derivable = true; }
      if (!prev || (prev.score == null && cell.score != null)) d.r[k] = cell;
    }
    const list = [...divers.values()];
    for (const d of list) {
      const have = rounds.filter(rd => d.r[rd.key]);
      d.last = have.length ? have[have.length - 1] : null;
      d.lastIdx = d.last ? rounds.indexOf(d.last) : -1;
      const L = d.last ? d.r[d.last.key] : {};
      d.place = L.place; d.total = L.posted; d.noPlace = L.place == null && L.posted != null && (!L.placeText || /^E$/i.test(L.placeText));
      if (L.team) d.team = L.team;
      d.corrected = d.noPlace && !!corrFor(eid, d.last.key, d.id.split('+')[0]);
    }
    list.sort((a, b) => b.lastIdx - a.lastIdx || (b.total ?? -1) - (a.total ?? -1) || (a.place ?? 999) - (b.place ?? 999));
    const r0 = rs[0] || {};
    const carry = carryOver(rounds, list);
    // Fill those blanks from the rule the other divers in the event follow (shown with a * in the grid).
    for (const c of carry) {
      if (c.kind !== 'all' && c.kind !== 'prev') continue;
      const i = c.i, k = rounds[i].key;
      for (const d of list) {
        const cell = d.r[k]; if (!cell || !cell.derivable || cell.posted == null) continue;
        const before = (c.kind === 'all' ? rounds.slice(0, i) : [rounds[i - 1]]).map(rd => d.r[rd.key]);
        if (before.some(b => !b || b.score == null)) continue;
        cell.score = Math.round((cell.posted - before.reduce((t, b) => t + b.score, 0)) * 100) / 100; cell.derived = true;
      }
    }
    evs.push({ id: eid, title: eventTitle(rs), rounds, divers: list, gender: r0.gender, discipline: r0.discipline,
      level: r0.event_level, age: r0.age_group, sync: truthy(r0.is_synchronized) || /^Synchro/i.test(r0.discipline || ''), carry });
  }
  const ord = (e) => [e.sync ? 1 : 0, e.level === 'Senior' ? 0 : 1, e.age || '', e.gender || '', e.discipline || ''].join('|');
  evs.sort((a, b) => ord(a) < ord(b) ? -1 : ord(a) > ord(b) ? 1 : 0);
  return evs;
}

/* What does each later round's posted total add up to? Checked diver by diver
   against the round scores on file; reported only when every checkable diver
   agrees, otherwise reported as mixed so a reader goes to the official sheet. */
function carryOver(rounds, divers) {
  const out = [];
  rounds.forEach((rd, i) => {
    if (i === 0) return;
    let all = 0, prev = 0, none = 0, part = 0, n = 0;
    for (const d of divers) {
      const c = d.r[rd.key]; if (!c || c.posted == null || c.score == null) continue;
      const before = rounds.slice(0, i).map(x => d.r[x.key]);
      if (before.some(b => !b || b.score == null)) continue;
      n++;
      const sumAll = before.reduce((s, b) => s + b.score, 0) + c.score;
      const sumPrev = before[before.length - 1].score + c.score;
      if (Math.abs(c.posted - sumAll) < 0.06) all++;
      if (Math.abs(c.posted - sumPrev) < 0.06) prev++;
      if (Math.abs(c.posted - c.score) < 0.06) none++;
      const carried = c.posted - c.score;
      if (carried > 0.06 && carried < before[before.length - 1].score - 0.06) part++;
    }
    let kind = 'unknown';
    if (n) { if (all === n) kind = i === 1 ? 'all' : 'all'; else if (prev === n) kind = 'prev'; else if (none === n) kind = 'none'; else if (part === n) kind = 'part'; else kind = 'mixed'; }
    out.push({ round: rd.label, kind, n, prevLabel: rounds[i - 1].label, firstLabel: rounds[0].label, i });
  });
  return out;
}
function carryText(c) {
  if (c.kind === 'unknown') return `${c.round}: no dive data to check what carries over. Read the official results.`;
  if (c.kind === 'none') return `${c.round}: scores start fresh; nothing carries over (checked on ${c.n} divers).`;
  if (c.kind === 'all') return c.i === 1 ? `${c.round} total = ${c.firstLabel.toLowerCase()} + ${c.round.toLowerCase()}; the full ${c.firstLabel.toLowerCase()} carries over (checked on ${c.n} divers).`
    : `${c.round} total = every earlier round + ${c.round.toLowerCase()} (checked on ${c.n} divers).`;
  if (c.kind === 'prev') return `${c.round} total = ${c.prevLabel.toLowerCase()} + ${c.round.toLowerCase()} only (checked on ${c.n} divers).`;
  if (c.kind === 'part') return `${c.round} total = ${c.round.toLowerCase()} + part of the ${c.prevLabel.toLowerCase()} (checked on ${c.n} divers). Only some ${c.prevLabel.toLowerCase()} dives carry over, for example the voluntary dives; the amount carried is Total minus the ${c.round.toLowerCase()} score.`;
  return `${c.round}: totals do not follow one carry-over rule for every diver. Read the official results.`;
}

function columns(E) {
  const C = [{ k: 'place', h: 'Place', g: '' }, { k: 'name', h: E.sync ? 'Divers' : 'Diver', g: '', t: 1 }];
  if (S.show.club !== false) C.push({ k: 'team', h: 'Club', g: '', t: 1 });
  E.rounds.forEach((rd, i) => {
    if (S.show['r' + rd.key] === false) return;
    const g = 'g' + (i % 3);
    C.push({ k: 'p:' + rd.key, h: 'Place', g, rd }, { k: 's:' + rd.key, h: 'Score', g, rd, n: 1 }, { k: 'd:' + rd.key, h: 'D.D.', g, rd, n: 1 });
  });
  if (E.rounds.length > 1 && S.show.total !== false) C.push({ k: 'total', h: 'Total', g: 'gt', n: 1 });
  return C;
}
function val(c, d) {
  if (c.k === 'place') return d.place != null ? fPlace(d.place) : (d.r[d.last?.key]?.placeText || (d.noPlace ? (d.corrected ? 'NP*' : 'NP') : ''));
  if (c.k === 'name') return d.name + (d.name2 ? ' / ' + d.name2 : '');
  if (c.k === 'team') return d.team;
  if (c.k === 'total') return d.total != null ? f2(d.total) : '';
  const [t, key] = c.k.split(':'); const x = d.r[key]; if (!x) return '';
  if (t === 'p') return x.place != null ? fPlace(x.place) : (x.placeText || (x.posted != null ? 'NP' : ''));
  if (t === 's') return x.score != null ? f2(x.score) : '';
  if (t === 'd') return x.dd != null ? f1(x.dd) : '';
  return '';
}
function sortVal(c, d) {
  if (c.k === 'name' || c.k === 'team') return val(c, d).toLowerCase();
  if (c.k === 'place') return d.place ?? null;
  if (c.k === 'total') return d.total;
  const [t, key] = c.k.split(':'); const x = d.r[key]; if (!x) return null;
  return t === 'p' ? x.place : t === 's' ? x.score : x.dd;
}
function rowsOf(E) {
  const C = columns(E); let R = [...E.divers];
  if (S.sort) { const c = C.find(x => x.k === S.sort.k); if (c) R.sort((a, b) => { const x = sortVal(c, a), y = sortVal(c, b); if (x == null) return 1; if (y == null) return -1; return (x > y ? 1 : x < y ? -1 : 0) * S.sort.d; }); }
  return R;
}

function checks(E) {
  const out = [];
  E.carry.forEach(c => out.push(carryText(c)));
  const np = E.divers.filter(d => d.noPlace);
  if (np.length) out.push(`${np.length} with no place in their last round (DiveMeets marks exhibition entries this way): ${np.map(d => esc(d.name) + (d.corrected ? ' <b>(corrected: counts)</b>' : '')).join(', ')}. Open a diver to correct a mistake.`);
  const ro = E.divers.filter(d => Object.values(d.r).some(x => /result-only/i.test(x.mode)));
  if (ro.length) out.push(`${ro.length} result${ro.length > 1 ? 's' : ''} came from a result-only page, so D.D. and round scores can be blank.`);
  const der = E.divers.filter(d => Object.values(d.r).some(x => x.derived));
  if (der.length) out.push(`Round score worked out as total minus earlier rounds for ${der.map(d => esc(val({ k: 'name' }, d))).join(', ')}, using the carry-over rule above.`);
  if (E.rounds.length > 1) {
    // Only compare rounds with the same number of dives: a different count means a different set of dives, not a changed list.
    const ch = E.divers.filter(d => { const c = E.rounds.map(rd => d.r[rd.key]).filter(x => x && x.dd != null); const v = c.filter(x => x.nd && x.nd === c[0].nd).map(x => x.dd); return v.length > 1 && v.some(x => Math.abs(x - v[0]) > 0.001); });
    if (ch.length) out.push(`List D.D. changed between rounds for ${ch.length} diver${ch.length > 1 ? 's' : ''}: ${ch.slice(0, 8).map(d => esc(d.name)).join(', ')}${ch.length > 8 ? '…' : ''}.`);
  }
  if (S.meet.src === 'hand') out.push('Entered by hand' + (S.meet.note ? ': ' + esc(S.meet.note.replace(/\.$/, '')) : '') + '. Shown until a scraped copy of this meet exists.');
  return out;
}

function renderMeet() {
  const m = S.meet;
  $('mrMeetHead').innerHTML = `<div class="mr-mh"><div><h2>${esc(m.name)}</h2><div class="mr-sub">${esc(m.cat)} · ${m.year} · ${S.events.length} events · ${m.src === 'hand' ? 'entered by hand' : 'DiveMeets results, official as published'}</div></div>
    <div class="mr-btns">${S.hpReady ? `<button type="button" class="btn btn-sm" id="mrStatus">${inProgress(m) ? 'Mark complete' : 'Mark not complete yet'}</button>` : ''}<button type="button" class="btn btn-sm" id="mrXlsx">Download meet (Excel)</button></div></div>
    ${inProgress(m) ? `<div class="mr-checks mr-wip"><b>Not complete yet.</b> Results are still coming in; events without a final are not finished. </div>` : ''}`;
  $('mrEvents').innerHTML = S.events.map((e, i) => `<button type="button" role="tab" class="mr-evtab${i === S.cur ? ' on' : ''}" data-ev="${i}" aria-selected="${i === S.cur}">${esc(e.title)}</button>`).join('');
  renderEvent();
}

function renderEvent() {
  const E = S.events[S.cur]; if (!E) { $('mrEvent').innerHTML = '<div class="mr-empty">No events.</div>'; return; }
  const C = columns(E), R = rowsOf(E), ck = checks(E);
  const groups = []; for (const c of C) { const g = c.rd ? c.rd.key : (c.g === 'gt' ? 'total' : ''); const last = groups[groups.length - 1]; if (last && last.g === g) last.n++; else groups.push({ g, n: 1, cls: c.g, label: c.rd ? c.rd.label : (c.g === 'gt' ? 'Official total' : '') }); }
  const lastIdx = E.rounds.length - 1;
  const cutAt = S.sort || E.rounds.length < 2 ? -1 : R.findIndex(d => d.lastIdx < lastIdx);
  const toggles = [['club', 'Club'], ...E.rounds.map(rd => ['r' + rd.key, rd.label]), ...(E.rounds.length > 1 ? [['total', 'Total']] : [])];
  $('mrEvent').innerHTML = `<div class="mr-evhead"><h3>${esc(E.title)}</h3><div class="mr-btns">
      ${toggles.map(([k, l]) => `<button type="button" class="mr-tog" data-tog="${esc(k)}" aria-pressed="${S.show[k] !== false}">${esc(l)}</button>`).join('')}
      <button type="button" class="btn btn-sm" id="mrCopy">Copy table</button><button type="button" class="btn btn-sm btn-primary" id="mrCsv">CSV</button></div></div>
    <div class="mr-flow">${E.rounds.map((rd, i) => `<span class="mr-rchip g${i % 3}">${esc(rd.label)} · ${E.divers.filter(d => d.r[rd.key]).length}</span>`).join('<span class="mr-arrow">→</span>')}</div>
    ${ck.length ? `<div class="mr-checks"><b>About this event</b><ul>${ck.map(c => `<li>${c}</li>`).join('')}</ul></div>` : ''}
    <div class="mr-grid"><table id="mrTable"><thead>
      <tr>${groups.map(g => `<th colspan="${g.n}" class="mr-gh ${g.cls}">${esc(g.label)}</th>`).join('')}</tr>
      <tr>${C.map(c => `<th data-sort="${esc(c.k)}" class="${c.t ? 't ' : ''}${c.g}">${esc(c.h)}${S.sort && S.sort.k === c.k ? (S.sort.d > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('')}</tr>
    </thead><tbody>${R.map((d, i) => rowHtml(E, C, d, i, i === cutAt)).join('')}</tbody></table></div>
    <p class="mr-note">NP = no place in that round, as published (exhibition entries show this way); NP* = a staff correction counts it. Drag across cells and press Ctrl+C or ⌘C to paste into Excel. Click a heading to sort, a name to open the diver.</p>`;
}
function rowHtml(E, C, d, i, cut) {
  const tr = `<tr data-r="${i}" class="${d.lastIdx < E.rounds.length - 1 ? 'out' : ''}${cut ? ' cut' : ''}">${C.map(c => {
    const v = val(c, d);
    if (c.k === 'name') { const st = S.status[d.id]; return `<td class="t mr-name" data-name="1">${esc(v)}${st ? ` <span class="mr-tag ${st.citizenship === 'us' ? 'ok' : 'no'}">${st.citizenship === 'us' ? 'U.S.' : 'not eligible'}</span>` : ''}${d.noPlace ? ` <span class="mr-tag">${d.corrected ? 'corrected' : 'no place'}</span>` : ''}</td>`; }
    return `<td class="${c.t ? 't ' : ''}${c.g}">${esc(v)}</td>`;
  }).join('')}</tr>`;
  if (S.open !== d.id) return tr;
  return tr + `<tr class="mr-det"><td colspan="${C.length}">${detailHtml(E, d)}</td></tr>`;
}

/* ---------- Diver detail: dives, citizenship, corrections ---------- */
function detailHtml(E, d) {
  const st = S.status[d.id];
  const key = E.id + '|' + d.id;
  const dv = S.dives[key];
  const dives = dv === undefined ? '<div class="mr-sub">Reading dives…</div>' : !dv.length ? '<div class="mr-sub">No dive-by-dive sheet on file for this event.</div>' :
    E.rounds.filter(rd => dv.some(x => String(x.result_set_id) === rd.key)).map(rd => {
      const ds = dv.filter(x => String(x.result_set_id) === rd.key);
      const hasJ = ds.some(x => x.judges_scores), hasV = ds.some(x => /^[VO]$/.test(x.optional_voluntary || '')) && (E.sync || ds.some(x => x.optional_voluntary === 'V'));
      const tot = ds.reduce((a, x) => a + (num(x.score) || 0), 0), ddSum = ds.reduce((a, x) => a + (num(x.dd) || 0), 0);
      return `<div class="mr-dives"><div class="mr-dives-h">${esc(rd.label)}</div><table><thead><tr><th>#</th><th class="t">Dive</th>${hasV ? '<th class="t" title="V = voluntary, O = optional">V/O</th>' : ''}<th class="t">Height</th><th>D.D.</th>${hasJ ? '<th class="t">Judges</th>' : ''}<th>Net</th><th>Dive score</th></tr></thead><tbody>${ds.map(x =>
        `<tr><td>${esc(x.dive_order)}</td><td class="t">${esc(undouble(x.dive_number))}</td>${hasV ? `<td class="t">${esc(x.optional_voluntary || '')}</td>` : ''}<td class="t">${esc(undouble(x.height))}</td><td>${x.dd != null ? Number(x.dd).toFixed(1) : ''}</td>${hasJ ? `<td class="t mr-judges">${esc(judgesText(x.judges_scores))}</td>` : ''}<td>${f2(num(x.net_score))}</td><td>${f2(num(x.score))}</td></tr>`).join('')}
        <tr class="mr-dsum"><td></td><td class="t">Round</td>${hasV ? '<td></td>' : ''}<td></td><td>${ddSum.toFixed(1)}</td>${hasJ ? '<td></td>' : ''}<td></td><td>${f2(tot)}</td></tr></tbody></table></div>`;
    }).join('');
  const hand = S.meet.src === 'hand';
  const cit = hand || E.sync ? '' : `<div class="mr-fix"><b>Citizenship:</b> ${st ? (st.citizenship === 'us' ? 'U.S. citizen' : 'Not eligible') + ` <span class="mr-sub">(${esc(st.changed_by || 'staff')}, ${esc(String(st.changed_at || '').slice(0, 10))}${st.note ? ': ' + esc(st.note) : ''})</span>` : 'Not verified'}
     <button type="button" class="mr-link" data-cit="us">Mark U.S. citizen</button> <button type="button" class="mr-link" data-cit="not_eligible">Mark not eligible</button>${st ? ' <button type="button" class="mr-link" data-cit="clear">Clear</button>' : ''}</div>`;
  const c = d.noPlace && !hand ? corrFor(E.id, d.last.key, d.id.split('+')[0]) : null;
  const fix = d.noPlace && !hand ? `<div class="mr-fix"><b>No place in the ${esc(d.last.label.toLowerCase())}.</b> DiveMeets published this result without a place, usually because it was an exhibition entry. ${c ? `<b>Corrected: counts as a placed result</b> <span class="mr-sub">(${esc(c.changed_by || 'staff')}, ${esc(String(c.changed_at || '').slice(0, 10))}${c.note ? ': ' + esc(c.note) : ''})</span> <button type="button" class="mr-link" data-uncorr="${esc(c.id)}">Undo</button>` : `<button type="button" class="mr-link" data-corr="1">Correct: count this result</button>`} Official places stay as printed; lists that use this result recalculate.</div>` : '';
  return `<div class="mr-detail">${fix}${cit}${dives}</div>`;
}
async function loadDives(E, d) {
  const key = E.id + '|' + d.id;
  if (S.dives[key] !== undefined) return;
  try {
    if (S.meet.src === 'hand') {
      const r = await nq(`SELECT round_label, dive_order, dive_number, height, dd, judges AS judges_scores, net_score, score, optional_voluntary
        FROM hp_results.manual_dives WHERE removed_at IS NULL AND meet_name = $1 AND meet_year = $2 AND event_name = $3 AND diver_name = $4 ORDER BY id`,
        [S.meet.name, String(S.meet.year), E.id, d.name]);
      S.dives[key] = r.rows.map(x => ({ ...x, result_set_id: (E.rounds.find(rd => rd.stage === x.round_label) || {}).key }));
    } else {
      const sheets = [...new Set(Object.values(d.r).map(c => c.sheet).filter(Boolean).map(String))];
      const r = E.sync && sheets.length
        ? await nq(`SELECT result_set_id, dive_order, dive_number, height, dd, score, net_score, judges_scores, optional_voluntary
            FROM core.dive_sheets WHERE meet_id = $1 AND event_id = $2 AND sheet_key = ANY($3::text[]) ORDER BY result_set_id, dive_order`, [S.meet.id, E.id, '{' + sheets.join(',') + '}'])
        : await nq(`SELECT result_set_id, dive_order, dive_number, height, dd, score, net_score, judges_scores, optional_voluntary
            FROM core.dive_sheets WHERE meet_id = $1 AND event_id = $2 AND diver_id = $3 ORDER BY result_set_id, dive_order`, [S.meet.id, E.id, d.id.split('+')[0]]);
      S.dives[key] = r.rows;
    }
  } catch (e) { S.dives[key] = []; }
  if (S.open === d.id) renderEvent();
}
// "J1:8.5; J2:8.0" -> "8.5 8.0"
const undouble = (v) => { const t = String(v ?? ''); const h = t.length / 2; return t.length % 2 === 0 && t.slice(0, h) === t.slice(h) ? t.slice(0, h) : t; };
const judgesText = (j) => String(j || '').split(/;\s*/).map(x => x.replace(/^J\d+:/, '').trim()).filter(Boolean).join('  ');

/* ---------- Saving (who / why) ---------- */
function askReason(title, help, cb) {
  let who = ''; try { who = localStorage.getItem('mr_name') || ''; } catch (e) {}
  const D = $('mrDialog');
  D.innerHTML = `<div class="mr-dlg"><h3 id="mrDlgTitle">${esc(title)}</h3><p class="mr-sub">${esc(help)}</p>
    <label>Your name<input id="mrWho" class="hp-input" value="${esc(who)}" autocomplete="name"></label>
    <label>Reason or source<input id="mrWhy" class="hp-input" placeholder="e.g. confirmed U.S. passport on file"></label>
    <div class="mr-btns"><button type="button" class="btn btn-sm" id="mrCancel">Cancel</button><button type="button" class="btn btn-sm btn-primary" id="mrOk">Save</button></div></div>`;
  D.hidden = false; $('mrWho').focus();
  $('mrCancel').onclick = () => { D.hidden = true; };
  $('mrOk').onclick = async () => {
    const w = $('mrWho').value.trim(), y = $('mrWhy').value.trim();
    if (!w) { $('mrWho').focus(); return; }
    try { localStorage.setItem('mr_name', w); } catch (e) {}
    $('mrOk').disabled = true;
    try { await cb(w, y); D.hidden = true; } catch (e) { $('mrOk').disabled = false; toast('Could not save: ' + e.message); }
  };
}
async function setCitizenship(d, v) {
  if (v === 'clear') {
    askReason('Clear citizenship', `Set ${d.name} back to not verified.`, async () => { await nq('DELETE FROM hp_results.athlete_status WHERE diver_id = $1', [d.id]); await refreshOverlays(); toast('Back to not verified.'); });
    return;
  }
  askReason(v === 'us' ? 'Mark U.S. citizen' : 'Mark not eligible', `Applies to ${d.name} at every meet. Recorded with your name and the time.`, async (w, y) => {
    await nq(`INSERT INTO hp_results.athlete_status (diver_id, diver_name, citizenship, note, changed_by, changed_at) VALUES ($1,$2,$3,$4,$5, now())
      ON CONFLICT (diver_id) DO UPDATE SET diver_name = EXCLUDED.diver_name, citizenship = EXCLUDED.citizenship, note = EXCLUDED.note, changed_by = EXCLUDED.changed_by, changed_at = now()`, [d.id, d.name, v, y || null, w]);
    await refreshOverlays(); toast('Saved.');
  });
}
async function refreshOverlays() {
  await loadOverlays(S.meet);
  if (S.meet) { const cur = S.cur, open = S.open; S.events = S.events.length ? buildEventsAgain() : S.events; S.cur = cur; S.open = open; renderEvent(); }
  if (!$('vTrials').hidden) renderTrials();
}
function buildEventsAgain() {
  for (const E of S.events) for (const d of E.divers) d.corrected = d.noPlace && !!corrFor(E.id, d.last.key, d.id.split('+')[0]);
  return S.events;
}

/* ---------- Copy / CSV / Excel ---------- */
function matrix(E, all) {
  const C = all ? columnsAll(E) : columns(E), R = all ? E.divers : rowsOf(E);
  const head = C.map(c => (c.rd ? c.rd.label + ' ' : c.g === 'gt' ? 'Official ' : '') + c.h);
  return [head, ...R.map(d => C.map(c => val(c, d)))];
}
function columnsAll(E) { const keep = S.show; S.show = {}; const C = columns(E); S.show = keep; return C; }
function selMatrix(E) {
  const C = columns(E), R = rowsOf(E), s = S.sel;
  const [r0, r1] = [s.a.r, s.b.r].sort((a, b) => a - b), [c0, c1] = [s.a.c, s.b.c].sort((a, b) => a - b);
  return R.slice(r0, r1 + 1).map(d => C.slice(c0, c1 + 1).map(c => val(c, d)));
}
async function copyText(t, msg) { try { await navigator.clipboard.writeText(t); toast(msg); } catch (e) { toast('Copy was blocked by the browser.'); } }
const tsv = (M) => M.map(r => r.join('\t')).join('\n');
const csv = (M) => M.map(r => r.map(v => /[",\n]/.test(v) ? '"' + String(v).replace(/"/g, '""') + '"' : v).join(',')).join('\n');
const fileSafe = (s) => String(s).replace(/[\\/?*[\]:"<>|]/g, '').trim();
function download(name, blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }
function loadXlsx() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  return new Promise((ok, bad) => { const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'; s.onload = () => ok(window.XLSX); s.onerror = () => bad(new Error('Excel library did not load')); document.head.appendChild(s); });
}
async function allDives() {
  try {
    if (S.meet.src === 'hand') return (await nq(`SELECT event_name AS event_id, round_label, diver_name, NULL AS diver2_name, NULL AS team_name, dive_order, dive_number, optional_voluntary, height, dd, judges AS judges_scores, net_score, score
      FROM hp_results.manual_dives WHERE removed_at IS NULL AND meet_name = $1 AND meet_year = $2 ORDER BY event_name, id`, [S.meet.name, String(S.meet.year)])).rows;
    return (await nq(`SELECT s.event_id, s.result_set_id, s.diver_name, p.diver2_name, s.team_name, s.dive_order, s.dive_number, s.optional_voluntary, s.height, s.dd, s.judges_scores, s.net_score, s.score
      FROM core.dive_sheets s LEFT JOIN core.result_phases p ON p.meet_id = s.meet_id AND p.event_id = s.event_id AND p.result_set_id = s.result_set_id AND p.diver_id = s.diver_id
      WHERE s.meet_id = $1 ORDER BY s.event_id, s.result_set_id, s.diver_name, s.dive_order`, [S.meet.id])).rows;
  } catch (e) { return []; }
}
async function downloadXlsx() {
  try {
    const X = await loadXlsx(); const wb = X.utils.book_new(); const used = new Set();
    for (const E of S.events) {
      const M = matrix(E, true).map(r => r.map(v => (v !== '' && /^-?\d+(\.\d+)?$/.test(v)) ? Number(v) : v));
      let n = fileSafe(E.title).slice(0, 31) || 'Event'; let k = 2; while (used.has(n)) n = (fileSafe(E.title).slice(0, 28) + ' ' + k++); used.add(n);
      X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([[S.meet.name + ' · ' + E.title], [], ...M]), n);
    }
    // Every dive at the meet on one sheet, so staff can filter and pivot it.
    const D = await allDives();
    if (D.length) {
      const evTitle = Object.fromEntries(S.events.map(E => [E.id, E.title]));
      const rdLabel = {}; S.events.forEach(E => E.rounds.forEach(rd => { rdLabel[E.id + '|' + rd.key] = rd.label; }));
      const head = ['Event', 'Round', 'Diver', 'Partner', 'Club', 'Dive #', 'Dive', 'V/O', 'Height', 'D.D.', 'Judges', 'Net', 'Dive score'];
      const rows = D.map(x => [evTitle[x.event_id] || x.event_id, x.round_label || rdLabel[x.event_id + '|' + x.result_set_id] || x.result_set_id, x.diver_name, x.diver2_name || '', x.team_name || '',
        num(x.dive_order), undouble(x.dive_number), x.optional_voluntary || '', undouble(x.height), num(x.dd), judgesText(x.judges_scores), num(x.net_score), num(x.score)]);
      X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([[S.meet.name + ' · every dive'], [], head, ...rows]), 'All dives');
    }
    X.writeFile(wb, fileSafe(S.meet.name) + ' results.xlsx');
  } catch (e) { toast('Could not build the Excel file: ' + e.message); }
}

/* ================= Olympic Trials list =================
   Rule: LA28 Preliminary Notice, amended 24 Nov 2026. Qualifying meets 2026
   USA Diving Nationals and 2026 Winter Nationals, by official final results.
   Individual: top 12 eligible U.S. citizens per Olympic event; foreign divers
   do not count; a diver already qualified still takes a place.
   Synchro: top 3 eligible U.S. teams per Olympic synchro event.
   A meet comes from the results database when it is there, otherwise from
   results entered by hand (matched by meet name). */
const TRIALS_MEETS = [
  { group: 'USA Diving Nationals', year: 2026, label: '2026 Nationals', hand: /^2026 USA Diving (Summer )?National(s| Championships)$/i },
  { group: 'USA Diving Winter Nationals', year: 2026, label: '2026 Winter Nationals', hand: /^2026 USA Diving Winter National(s| Championships)$/i }];
const OLY = [['Male', '3m', "Men's 3m"], ['Male', 'Platform', "Men's Platform"], ['Female', '3m', "Women's 3m"], ['Female', 'Platform', "Women's Platform"]];
const OLY_SYN = [['Male', 'Synchronized 3m', "Men's synchro 3m"], ['Male', 'Synchronized Platform', "Men's synchro platform"],
  ['Female', 'Synchronized 3m', "Women's synchro 3m"], ['Female', 'Synchronized Platform', "Women's synchro platform"]];
const normName = (n) => String(n || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z]/g, '');
// Hand-entered event names look like "Senior Women 3m" or "Synchronized Men Platform".
function parseHandEvent(ev) {
  const e = String(ev || ''); const sync = /synchro/i.test(e);
  const gender = /\b(women|girls|female)\b/i.test(e) ? 'Female' : /\b(men|boys|male)\b/i.test(e) ? 'Male' : null;
  const base = /platform|10m|\b10\b/i.test(e) ? 'Platform' : /3m|3 m/i.test(e) ? '3m' : /1m|1 m/i.test(e) ? '1m' : null;
  return { gender, discipline: base && (sync ? 'Synchronized ' + base : base), sync, senior: !/junior|\b1[0-9]-|age/i.test(e) };
}
let TR = null;
async function loadTrials() {
  const r = await nq(`SELECT meet_id, meet_name, competition_group, meet_year, event_id, result_set_id, round_stage, diver_id, diver_name, diver2_id, diver2_name, team_name, place, posted_score, gender, discipline, is_synchronized
    FROM core.result_phases WHERE meet_year = 2026 AND competition_group IN ('USA Diving Nationals','USA Diving Winter Nationals')
      AND discipline IN ('3m','Platform','Synchronized 3m','Synchronized Platform') AND event_level IN ('Senior','Senior/Open')`);
  const rows = r.rows.map(x => ({ ...x, src: 'neon' }));
  // Name -> diver id from the database, so a hand-entered diver lines up with the same diver at a scraped meet.
  const idByName = {}; rows.forEach(x => { idByName[normName(x.diver_name)] = String(x.diver_id); if (x.diver2_id) idByName[normName(x.diver2_name)] = String(x.diver2_id); });
  const hid = (n) => idByName[normName(n)] || ('hand:' + normName(n));
  const meetsWithDb = new Set(rows.map(x => x.competition_group));
  const handMeets = S.meets.filter(m => m.src === 'hand' && TRIALS_MEETS.some(t => t.year === m.year && t.hand.test(m.name) && !meetsWithDb.has(t.group)));
  const hand = [];
  for (const m of handMeets) {
    const t = TRIALS_MEETS.find(t => t.year === m.year && t.hand.test(m.name));
    const h = await nq(`SELECT event_name, round_label, round_order, place, diver_name, team_name, round_score, total_score
      FROM hp_results.manual_results WHERE removed_at IS NULL AND meet_name = $1 AND meet_year = $2`, [m.name, String(m.year)]);
    for (const x of h.rows) {
      const pe = parseHandEvent(x.event_name);
      if (!pe.gender || !pe.discipline || !pe.senior || pe.discipline === '1m') continue;
      // A synchro pair is typed "Diver A / Diver B".
      const [n1, n2] = pe.sync ? String(x.diver_name).split(/\s*[\/&]\s*/) : [x.diver_name, null];
      hand.push({ src: 'hand', meet_id: m.id, meet_name: m.name, competition_group: t.group, meet_year: m.year, event_id: x.event_name,
        result_set_id: String(x.round_order), round_stage: x.round_label, diver_id: hid(n1), diver_name: n1, diver2_id: n2 ? hid(n2) : null, diver2_name: n2,
        team_name: x.team_name, place: /^\d+$/.test(String(x.place || '')) ? x.place : null, posted_score: x.total_score ?? x.round_score,
        gender: pe.gender, discipline: pe.discipline, is_synchronized: pe.sync });
    }
  }
  TR = rows.concat(hand);
  const ids = [...new Set(rows.map(x => String(x.meet_id)))];
  const c = ids.length && S.hpReady ? await nq(`SELECT meet_id, event_id, result_set_id, diver_id FROM hp_results.result_corrections WHERE removed_at IS NULL AND meet_id = ANY($1::text[])`, ['{' + ids.join(',') + '}']).catch(() => ({ rows: [] })) : { rows: [] };
  TR.corr = new Set(c.rows.map(x => [x.meet_id, x.event_id, x.result_set_id, x.diver_id].join('|')));
  if (S.hpReady && !Object.keys(S.status).length) await loadOverlays(null);
}
// Qualifiers at one meet for one event. Entrants are units: a diver, or a synchro pair.
function trialsAt(tm, g, disc, take) {
  const rows = TR.filter(x => x.competition_group === tm.group && +x.meet_year === tm.year && x.gender === g && x.discipline === disc);
  const meetObj = S.meets.find(m => rows[0] && m.id === rows[0].meet_id) || S.meets.find(m => m.year === tm.year && (m.group === tm.group || (m.src === 'hand' && tm.hand.test(m.name))));
  const wip = meetObj ? inProgress(meetObj) : false;
  if (!rows.length) return { tm, held: false, wip, q: new Map() };
  const rk = (x) => ROUND_RANK[x.round_stage] || 5;
  const top = Math.max(...rows.map(rk));
  // Both qualifying meets end in a final; without one the event is not finished, so nobody counts from it yet.
  if (top < ROUND_RANK.Final) return { tm, held: true, unfinished: true, wip, q: new Map(), src: rows[0].src };
  const unit = (x) => x.diver2_id ? [String(x.diver_id), String(x.diver2_id)].sort().join('+') : String(x.diver_id);
  const by = new Map();
  for (const x of rows) { const k = unit(x); const p = by.get(k); if (!p || rk(x) > rk(p)) by.set(k, x); }
  // Official order: furthest round first, then the published place, then the total.
  const order = [...by.entries()].sort(([, a], [, b]) => rk(b) - rk(a)
    || (a.place != null && b.place != null ? num(a.place) - num(b.place) : (a.place != null ? -1 : b.place != null ? 1 : 0))
    || (num(b.posted_score) ?? 0) - (num(a.posted_score) ?? 0));
  const q = new Map(); let n = 0; const skipped = [];
  for (const [k, x] of order) {
    if (n >= take) break;
    const placed = x.place != null || TR.corr.has([x.meet_id, x.event_id, x.result_set_id, x.diver_id].join('|'));
    if (!placed) continue;
    const ids = x.diver2_id ? [String(x.diver_id), String(x.diver2_id)] : [String(x.diver_id)];
    if (ids.some(i => S.status[i]?.citizenship === 'not_eligible')) { skipped.push(k); continue; }
    n++; q.set(k, { n, place: num(x.place), names: [x.diver_name, x.diver2_name].filter(Boolean), ids });
  }
  return { tm, held: true, wip, q, src: rows[0].src };
}
async function renderTrials() {
  const V = $('vTrials');
  if (!TR) {
    V.innerHTML = '<div class="mr-loading">Reading the qualifying meets…</div>';
    try { await loadTrials(); } catch (e) { V.innerHTML = `<div class="mr-err">Could not read results: ${esc(e.message)}</div>`; TR = null; return; }
  }
  const build = (defs, take) => defs.map(([g, disc, label]) => {
    const meets = TRIALS_MEETS.map(tm => trialsAt(tm, g, disc, take));
    const units = new Map(); meets.forEach(m => m.q.forEach((v, k) => units.set(k, v)));
    // Show divers marked not eligible too, struck through, so the pass-down is visible.
    TR.filter(x => x.gender === g && x.discipline === disc).forEach(x => {
      const ids = x.diver2_id ? [String(x.diver_id), String(x.diver2_id)] : [String(x.diver_id)];
      const k = ids.slice().sort().join('+');
      if (!units.has(k) && ids.some(i => S.status[i]?.citizenship === 'not_eligible')) units.set(k, { names: [x.diver_name, x.diver2_name].filter(Boolean), ids, out: true });
    });
    const best = (k) => Math.min(...meets.map(m => m.q.get(k)?.n ?? 99));
    const list = [...units.keys()].sort((a, b) => best(a) - best(b) || units.get(a).names[0].localeCompare(units.get(b).names[0]));
    return { label, meets, list, units, count: list.filter(k => meets.some(m => m.q.has(k))).length, take };
  });
  const per = build(OLY, 12), syn = build(OLY_SYN, 3);
  const meetNote = (m, sync) => {
    if (!m.held) return `<div class="mr-sub">${esc(m.tm.label)}: ${sync ? 'no synchro results for this meet in the database or entered by hand.' : 'not in the results database and not entered by hand yet.'}</div>`;
    if (m.unfinished) return `<div class="mr-sub"><span class="mr-tag">not complete</span> ${esc(m.tm.label)}: final not entered yet, so nobody is counted from this meet for this event.</div>`;
    return `${m.src === 'hand' ? `<div class="mr-sub">${esc(m.tm.label)}: entered by hand${m.wip ? ' <span class="mr-tag">not complete</span>' : ''}.</div>` : ''}`;
  };
  const citCell = (u) => u.ids.map((id, i) => { const st = S.status[id]; return `<button type="button" class="mr-link" data-trcit="${esc(id)}" data-nm="${esc(u.names[i] || '')}">${st ? (st.citizenship === 'us' ? 'U.S.' : 'Not eligible') : 'Not verified'}</button>`; }).join('<br>');
  const card = (p, sync) => `<div class="mr-card"><h3>${esc(p.label)} · ${p.count} qualified</h3>
      ${p.meets.map(m => meetNote(m, sync)).join('')}
      ${p.list.length ? `<div class="mr-tw"><table><thead><tr><th class="t">${sync ? 'Team' : 'Diver'}</th>${p.meets.map(m => `<th>${esc(m.tm.label.replace('2026 ', ''))}</th>`).join('')}<th class="t">Citizenship</th></tr></thead><tbody>${p.list.map(k => {
        const u = p.units.get(k), out = u.out || u.ids.some(i => S.status[i]?.citizenship === 'not_eligible');
        return `<tr class="${out ? 'out' : ''}"><td class="t">${esc(u.names.join(' / '))}</td>${p.meets.map(m => `<td>${m.held && !m.unfinished ? (m.q.get(k) ? m.q.get(k).n : '–') : ''}</td>`).join('')}<td class="t">${citCell(u)}</td></tr>`;
      }).join('')}</tbody></table></div>` : ''}</div>`;
  V.innerHTML = `<div class="mr-evhead"><h2>Olympic Trials qualifying list</h2><div class="mr-btns"><button type="button" class="btn btn-sm btn-primary" id="mrTrCsv">CSV</button></div></div>
    <div class="mr-checks"><b>Provisional staff check, not a selection decision.</b> Rule from the <a href="${esc(window.MR_CRITERIA[0].u)}" target="_blank" rel="noopener">LA28 Preliminary Notice, amended 24 Nov 2026</a>: at 2026 Nationals and 2026 Winter Nationals, by official final results, the top 12 eligible U.S. citizens in each individual Olympic event and the top 3 eligible U.S. synchro teams in each synchro Olympic event. Results without a place (exhibition entries) are skipped unless staff corrected them. Citizenship is mostly not on file: "not verified" divers are counted; marking a diver not eligible passes the place down at that meet. A synchro team is the pair as entered.</div>
    <h3 class="mr-sec">Individual events · top 12</h3>
    <div class="mr-cards">${per.map(p => card(p, false)).join('')}</div>
    <h3 class="mr-sec">Synchro events · top 3 teams</h3>
    <div class="mr-cards">${syn.map(p => card(p, true)).join('')}</div>
    <p class="mr-note">Numbers are each diver's or team's qualifying position among counted entries at that meet. Click a citizenship value to change it; the change asks for your name and a reason and applies at every meet.</p>`;
  $('mrTrCsv').onclick = () => {
    const M = [['Event', 'Diver or team', ...TRIALS_MEETS.map(t => t.label + ' position'), 'Citizenship']];
    per.concat(syn).forEach(p => p.list.forEach(k => { const u = p.units.get(k);
      M.push([p.label, u.names.join(' / '), ...p.meets.map(m => !m.held ? 'not held' : m.unfinished ? 'not complete' : (m.q.get(k)?.n ?? '')), u.ids.map(i => S.status[i] ? S.status[i].citizenship : 'not verified').join(' / ')]); }));
    download('Olympic Trials qualifying list (provisional).csv', new Blob([csv(M.map(r => r.map(String)))], { type: 'text/csv' }));
  };
  V.querySelectorAll('[data-trcit]').forEach(b => b.onclick = () => {
    const d = { id: b.dataset.trcit, name: b.dataset.nm }, cur = S.status[d.id]?.citizenship;
    setCitizenship(d, cur == null ? 'us' : cur === 'us' ? 'not_eligible' : 'clear');
  });
}

/* ================= Criteria ================= */
function renderCriteria() {
  $('vCriteria').innerHTML = `<div class="mr-evhead"><h2>Selection criteria on file</h2></div>
    <div class="mr-cards">${window.MR_CRITERIA.map(c => `<div class="mr-card"><h3>${esc(c.t)}</h3><div class="mr-flow"><span class="mr-rchip">${esc(c.st)}</span><span class="mr-rchip ${/^Comp/.test(c.calc) ? 'g0' : /^Part/.test(c.calc) ? 'g1' : 'g2'}">${esc(c.calc)}</span></div>
      <div class="mr-sub">${esc(c.d)}</div><ul>${c.r.map(x => `<li>${esc(x)}</li>`).join('')}</ul><a href="${esc(c.u)}" target="_blank" rel="noopener">Published document</a></div>`).join('')}</div>
    <p class="mr-note">Read from the <a href="https://usadiving.org/events/international-team-selection-procedures" target="_blank" rel="noopener">USA Diving International Team Selection Procedures page</a> on 13 Dec 2026. The documents are the authority. A list is computed only from a rule written in a published document; discretionary factors are listed, never scored.</p>`;
}

/* ================= Enter results by hand ================= */
function renderEnter() {
  const V = $('vEnter');
  V.innerHTML = `<div class="mr-evhead"><h2>Enter results by hand</h2></div>
    <p class="mr-sub">For a meet that is not in the results database yet. Paste rows straight from Excel or a results PDF: one diver per line, columns in this order: <b>Place, Diver, Club, Round score, D.D., Total</b>. Leave Total blank when nothing carries over. For synchro, type the pair as "Diver A / Diver B". Hand-entered results are marked as such everywhere.</p>
    <div class="mr-form">
      <label>Meet name<input id="eMeet" class="hp-input" placeholder="2026 USA Diving Winter Nationals"></label>
      <label>Year<input id="eYear" class="hp-input" inputmode="numeric" value="${new Date().getFullYear()}"></label>
      <label>Event<input id="eEvent" class="hp-input" placeholder="Senior Women 3m"></label>
      <label>Round<input id="eRound" class="hp-input" placeholder="Final" list="eRounds"><datalist id="eRounds"><option>Prelim</option><option>Semifinal</option><option>Final</option></datalist></label>
      <label>Round order<input id="eOrder" class="hp-input" inputmode="numeric" value="1" title="1 for the first round, 2 for the next…"></label>
      <label>Source<input id="eSrc" class="hp-input" placeholder="DiveMeets results PDF, SharePoint"></label>
    </div>
    <label class="mr-block">Rows<textarea id="eRows" class="hp-input" rows="10" placeholder="1&#9;Jane Diver&#9;Example Diving Club&#9;312.40&#9;15.5&#9;604.10"></textarea></label>
    <div id="ePrev"></div>
    <div class="mr-btns"><button type="button" class="btn btn-sm" id="eCheck">Check rows</button><button type="button" class="btn btn-sm btn-primary" id="eSave">Save results</button></div>`;
  const parse = () => $('eRows').value.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => {
    const p = l.includes('\t') ? l.split('\t') : l.split(/\s*,\s*/);
    const n = (v) => { v = (v || '').trim(); return v === '' ? null : (/^-?\d+(\.\d+)?$/.test(v) ? Number(v) : NaN); };
    return { place: (p[0] || '').trim(), name: (p[1] || '').trim(), team: (p[2] || '').trim(), score: n(p[3]), dd: n(p[4]), total: n(p[5]) };
  });
  const check = () => {
    const rows = parse();
    const bad = rows.filter(r => !r.name || Number.isNaN(r.score) || Number.isNaN(r.dd) || Number.isNaN(r.total) || (r.score == null && r.total == null));
    $('ePrev').innerHTML = rows.length ? `<div class="mr-tw"><table><thead><tr><th>Place</th><th class="t">Diver</th><th class="t">Club</th><th>Round score</th><th>D.D.</th><th>Total</th></tr></thead><tbody>${rows.map(r =>
      `<tr class="${bad.includes(r) ? 'bad' : ''}"><td>${esc(r.place)}</td><td class="t">${esc(r.name)}</td><td class="t">${esc(r.team)}</td><td>${Number.isNaN(r.score) ? '?' : f2(r.score)}</td><td>${Number.isNaN(r.dd) ? '?' : f1(r.dd)}</td><td>${Number.isNaN(r.total) ? '?' : f2(r.total)}</td></tr>`).join('')}</tbody></table></div>
      <p class="mr-sub">${rows.length} rows${bad.length ? `, <b>${bad.length} need fixing</b> (highlighted)` : ', all readable'}.</p>` : '';
    return { rows, bad };
  };
  $('eCheck').onclick = check;
  $('eSave').onclick = () => {
    const { rows, bad } = check();
    const meet = $('eMeet').value.trim(), year = +$('eYear').value, ev = $('eEvent').value.trim(), rd = $('eRound').value.trim(), ord = +$('eOrder').value || 1, src = $('eSrc').value.trim();
    if (!meet || !year || !ev || !rd) { toast('Fill in meet, year, event and round.'); return; }
    if (!rows.length || bad.length) { toast(rows.length ? 'Fix the highlighted rows first.' : 'Paste some rows first.'); return; }
    askReason('Save hand-entered results', `${rows.length} rows for ${meet} · ${ev} · ${rd}.`, async (w, y) => {
      for (let i = 0; i < rows.length; i += 40) {
        const chunk = rows.slice(i, i + 40), vals = [], P = [];
        chunk.forEach(r => { const b = P.length; vals.push(`(${Array.from({ length: 13 }, (_, j) => '$' + (b + j + 1)).join(',')})`); P.push(meet, year, ev, rd, ord, r.place || null, r.name, r.team || null, r.score, r.dd, r.total, [src, y].filter(Boolean).join(' · ') || null, w); });
        await nq(`INSERT INTO hp_results.manual_results (meet_name, meet_year, event_name, round_label, round_order, place, diver_name, team_name, round_score, dd, total_score, source_note, entered_by) VALUES ${vals.join(',')}`, P);
      }
      toast('Saved. The meet is listed under "Entered by hand".');
      $('eRows').value = ''; $('ePrev').innerHTML = '';
      await loadCatalog();
    });
  };
}

/* ================= Events & wiring ================= */
function show(view) {
  document.querySelectorAll('#mrViews .hp-tab').forEach(b => b.classList.toggle('active', b.dataset.view === view));
  for (const [v, id] of [['meet', 'vMeet'], ['trials', 'vTrials'], ['criteria', 'vCriteria'], ['enter', 'vEnter']]) $(id).hidden = v !== view;
  if (view === 'trials') renderTrials();
  if (view === 'criteria') renderCriteria();
  if (view === 'enter' && !$('vEnter').innerHTML) renderEnter();
}
$('mrViews').addEventListener('click', e => { const b = e.target.closest('[data-view]'); if (b) show(b.dataset.view); });
$('mrSearch').addEventListener('input', e => { S.q = e.target.value; renderMeetList(); });
$('mrYears').addEventListener('click', e => { const b = e.target.closest('[data-y]'); if (!b) return; S.year = b.dataset.y === 'all' ? 'all' : +b.dataset.y; renderYears(); renderMeetList(); });
$('mrOther').checked = S.other;
$('mrOther').addEventListener('change', e => { S.other = e.target.checked; try { localStorage.setItem('mr_other', S.other ? '1' : '0'); } catch (x) {} renderMeetList(); });
$('mrMeetList').addEventListener('click', e => { const b = e.target.closest('[data-meet]'); if (b) openMeet(b.dataset.meet); });
$('mrMeetHead').addEventListener('click', e => { if (e.target.id === 'mrXlsx') downloadXlsx(); if (e.target.id === 'mrStatus') setMeetStatus(S.meet, inProgress(S.meet) ? 'complete' : 'in_progress'); });
$('mrEvents').addEventListener('click', e => { const b = e.target.closest('[data-ev]'); if (!b) return; S.cur = +b.dataset.ev; S.sort = null; S.sel = null; S.open = null; renderMeet(); });
const EV = $('mrEvent');
EV.addEventListener('click', e => {
  const E = S.events[S.cur]; if (!E) return;
  const t = e.target;
  if (t.closest('[data-tog]')) { const k = t.closest('[data-tog]').dataset.tog; S.show[k] = S.show[k] === false; S.sel = null; renderEvent(); return; }
  if (t.closest('[data-sort]')) { const k = t.closest('[data-sort]').dataset.sort; S.sort = S.sort && S.sort.k === k ? (S.sort.d > 0 ? { k, d: -1 } : null) : { k, d: 1 }; S.sel = null; renderEvent(); return; }
  if (t.id === 'mrCopy') { copyText(tsv(matrix(E, false)), 'Table copied. Paste it into Excel or an email.'); return; }
  if (t.id === 'mrCsv') { download(fileSafe(S.meet.name + ' ' + E.title) + '.csv', new Blob([csv(matrix(E, false))], { type: 'text/csv' })); return; }
  const d = S.open && E.divers.find(x => x.id === S.open);
  if (d && t.closest('[data-cit]')) { setCitizenship(d, t.closest('[data-cit]').dataset.cit); return; }
  if (d && t.closest('[data-corr]')) {
    askReason('Count this result', `${d.name}, ${E.title}, ${d.last.label}. DiveMeets gave no place; this counts the result in lists such as the Trials list.`, async (w, y) => {
      await nq(`INSERT INTO hp_results.result_corrections (meet_id, event_id, result_set_id, diver_id, diver_name, correction, note, changed_by) VALUES ($1,$2,$3,$4,$5,'counts_as_placed',$6,$7)`, [S.meet.id, E.id, d.last.key, d.id.split('+')[0], d.name, y || null, w]);
      TR = null; await refreshOverlays(); toast('Saved.');
    });
    return;
  }
  if (d && t.closest('[data-uncorr]')) {
    const id = t.closest('[data-uncorr]').dataset.uncorr;
    askReason('Undo correction', 'The result goes back to no place, as published.', async (w) => { await nq('UPDATE hp_results.result_corrections SET removed_at = now(), removed_by = $2 WHERE id = $1', [id, w]); TR = null; await refreshOverlays(); toast('Correction removed.'); });
  }
});
EV.addEventListener('mousedown', e => {
  const td = e.target.closest('#mrTable tbody td'); if (!td) return;
  const tr = td.closest('tr[data-r]'); if (!tr) return;
  const E = S.events[S.cur], d = rowsOf(E)[+tr.dataset.r];
  if (td.dataset.name) { S.open = S.open === d.id ? null : d.id; S.sel = null; renderEvent(); if (S.open) loadDives(E, d); return; }
  S.drag = true; S.sel = { a: { r: +tr.dataset.r, c: td.cellIndex }, b: { r: +tr.dataset.r, c: td.cellIndex } }; paint(); e.preventDefault();
});
EV.addEventListener('mouseover', e => {
  if (!S.drag) return; const td = e.target.closest('#mrTable tbody td'); const tr = td && td.closest('tr[data-r]'); if (!tr) return;
  S.sel.b = { r: +tr.dataset.r, c: td.cellIndex }; paint();
});
document.addEventListener('mouseup', () => { S.drag = false; });
document.addEventListener('keydown', e => {
  if ((e.metaKey || e.ctrlKey) && e.key === 'c' && S.sel && !$('vMeet').hidden && !window.getSelection().toString()) {
    e.preventDefault(); const M = selMatrix(S.events[S.cur]); copyText(tsv(M), `Copied ${M.length} row${M.length > 1 ? 's' : ''}.`);
  }
  if (e.key === 'Escape' && !$('mrDialog').hidden) $('mrDialog').hidden = true;
});
function paint() {
  document.querySelectorAll('#mrTable td.sel').forEach(t => t.classList.remove('sel'));
  if (!S.sel) return;
  const [r0, r1] = [S.sel.a.r, S.sel.b.r].sort((a, b) => a - b), [c0, c1] = [S.sel.a.c, S.sel.b.c].sort((a, b) => a - b);
  document.querySelectorAll('#mrTable tbody tr[data-r]').forEach(tr => { const r = +tr.dataset.r; if (r < r0 || r > r1) return; [...tr.cells].forEach((td, c) => { if (c >= c0 && c <= c1) td.classList.add('sel'); }); });
}

(async function boot() {
  try { await loadCatalog(); } catch (e) { $('mrMeetList').innerHTML = `<div class="mr-err">Could not read meets: ${esc(e.message)}</div>`; return; }
  const h = decodeURIComponent((location.hash || '').replace(/^#m/, ''));
  const start = (h && S.meets.find(m => m.id === h)) || S.meets.find(m => m.cat === 'USA Diving championships');
  if (start) openMeet(start.id);
})();

window.__MR = { S, buildEvents, carryOver, category };
})();
