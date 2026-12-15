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
const toast = (m, o) => (window.USAD && window.USAD.toast) ? window.USAD.toast(m, o) : console.log(m);
// The Vercel copy of the suite reads through a proxy that refuses every write to results tables.
const READ_ONLY = !!(window.USAD_CONFIG && window.USAD_CONFIG.neon && window.USAD_CONFIG.neon.proxy);
const WRITE_URL = 'https://mjretcher.github.io/usa-diving-staff-apps/meet-results/';
const saveErr = (e) => { const m = (e && e.message) || String(e || 'unknown error');
  return READ_ONLY || /from this deployment|passcode/i.test(m) ? 'this web address can only read results, so nothing was saved. Open Meet Results at ' + WRITE_URL + ' to save.' : m; };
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
  meets: [], year: 'all', typ: 'all', q: '', other: false,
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
  renderYears(); renderTypes(); renderMeetList();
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
    await loadMeetStatus(); renderMeetList(); renderMeet(); toast('Saved.');
  });
}

function renderYears() {
  const ys = ['all', ...[...new Set(S.meets.map(m => m.year))].sort((a, b) => b - a)];
  $('mrYears').innerHTML = ys.map(y => `<button type="button" class="mr-chip${S.year === y ? ' on' : ''}" data-y="${y}">${y === 'all' ? 'All years' : y}</button>`).join('');
}
/* Meet type: the organizing body, read from the results family (or the name, for meets entered by hand). */
const TYPES = [['all', 'All types'], ['trials', 'Olympic Trials meets'], ['USA Diving', 'USA Diving'], ['NCAA', 'NCAA'], ['World Aquatics', 'World Aquatics'], ['Other', 'Other']];
function typeOf(m) {
  const f = m.src === 'hand' ? (/USA Diving/i.test(m.name) ? 'USA Diving' : /NCAA/i.test(m.name) ? 'NCAA' : /World Aquatics|World Cup|FINA/i.test(m.name) ? 'World Aquatics' : '') : m.fam;
  return ['USA Diving', 'NCAA', 'World Aquatics'].includes(f) ? f : 'Other';
}
// The meets the LA28 Olympic Trials list is computed from (2026 Nationals and 2026 Winter Nationals).
const isTrialsMeet = (m) => m.year === 2026 && typeOf(m) === 'USA Diving' && /national/i.test(m.name) && !/junior|qualifier/i.test(m.name);
function typeOk(m) { return S.typ === 'all' || (S.typ === 'trials' ? isTrialsMeet(m) : typeOf(m) === S.typ); }
function renderTypes() {
  $('mrTypes').innerHTML = TYPES.map(([k, l]) => `<button type="button" class="mr-chip${S.typ === k ? ' on' : ''}" data-t="${esc(k)}">${esc(l)}</button>`).join('');
}
function renderMeetList() {
  const q = S.q.toLowerCase();
  const list = S.meets.filter(m => (S.year === 'all' || m.year === +S.year) && typeOk(m) && (S.other || S.typ === 'Other' || !OTHER.has(m.cat)) && (!q || m.name.toLowerCase().includes(q) || String(m.group || '').toLowerCase().includes(q)));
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
  S.meet = m; S.cur = 0; S.sort = null; S.sel = null; S.open = null; S.dives = {}; S.cut = null;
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
  // Synchro pairs scraped with one diver: fill the partner in (published results or staff confirmation).
  S.syncLeft = m.src !== 'hand' && window.MRPartners ? await window.MRPartners.apply(rows, m.id) : 0;
  const sp = $('mrSyncP'); if (sp) { sp.innerHTML = ''; sp.hidden = true; }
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
      if (!d) { d = { id: did, name: r.diver_name || '', name2: r.diver2_name || '', how: r.partnerHow || '', team: r.team_name || '', nat: r.nat || '', r: {} }; divers.set(did, d); }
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
    // Later rounds: the round place is where the diver's score in that round alone would rank among
    // the divers in it (Mike, 13 Dec 2026). The printed place is overall, so it is kept as officialPlace.
    // Exhibition divers stay out of the ranking unless a staff correction counts them.
    rounds.forEach((rd, i) => {
      if (i === 0) return;
      const cells = list.map(d => ({ d, c: d.r[rd.key] })).filter(x => x.c);
      cells.forEach(({ d, c }) => { c.officialPlace = c.place; c.counts = c.place != null || !!corrFor(eid, rd.key, d.id.split('+')[0]); });
      const ranked = cells.filter(x => x.c.counts && x.c.score != null).sort((a, b) => b.c.score - a.c.score);
      cells.forEach(({ c }) => { if (c.counts) { c.place = null; if (c.score == null) c.placeText = '–'; } });
      ranked.forEach((x, j) => { x.c.place = j && ranked[j - 1].c.score === x.c.score ? ranked[j - 1].c.place : j + 1; x.c.roundRanked = true; });
    });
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
  const cl = cutLine(E);
  if (cl) C.push({ k: 'cg', h: 'Gap', g: 'gw', n: 1, cl }, { k: 'cp', h: 'Per dive', g: 'gw', n: 1, cl }, { k: 'cd', h: '+D.D. to close', g: 'gw', n: 1, cl });
  return C;
}
/* What-if cut line: the score that held a chosen place in a chosen round, and each diver's distance from it.
   "+D.D. to close" assumes the diver's execution in that round stays the same: points per unit of D.D. = round score / round D.D. */
function cutLine(E) {
  if (!S.cut || !S.cut.place) return null;
  const rd = E.rounds.find(r => r.key === S.cut.rd) || E.rounds[E.rounds.length - 1];
  const cells = E.divers.map(d => d.r[rd.key]).filter(c => c && c.posted != null);
  const op = (c) => c.officialPlace !== undefined ? c.officialPlace : c.place;
  const exact = cells.filter(c => op(c) === S.cut.place).map(c => c.posted);
  const placed = cells.filter(c => op(c) != null).map(c => c.posted).sort((a, b) => b - a);
  const line = exact.length ? Math.min(...exact) : placed[S.cut.place - 1];
  if (line == null) return { rd, place: S.cut.place, line: null };
  return { rd, place: S.cut.place, line };
}
function cutVals(c, d) {
  const x = d.r[c.cl.rd.key]; if (!x || x.posted == null || c.cl.line == null) return null;
  const gap = Math.round((x.posted - c.cl.line) * 100) / 100;
  const nd = x.nd || null;
  const rate = x.score != null && x.dd ? x.score / x.dd : null;
  return { gap, per: nd ? gap / nd : null, dd: gap < 0 && rate ? -gap / rate : (gap >= 0 ? 0 : null) };
}
function val(c, d) {
  if (c.cl) return valCut(c, d);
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
function valCut(c, d) {
  const v = cutVals(c, d); if (!v) return '';
  if (c.k === 'cg') return (v.gap > 0 ? '+' : '') + f2(v.gap);
  if (c.k === 'cp') return v.per == null ? '' : (v.per > 0 ? '+' : '') + f2(v.per);
  if (c.k === 'cd') return v.dd == null ? '' : v.dd === 0 ? 'clear' : '+' + f1(v.dd);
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
    <div id="mrDone"></div>
    ${inProgress(m) ? `<div class="mr-checks mr-wip"><b>Not complete yet.</b> Results are still coming in; events without a final are not finished. </div>` : ''}
    ${S.syncLeft ? `<div class="mr-checks"><b>${S.syncLeft} synchro pair${S.syncLeft === 1 ? '' : 's'} with one diver on file.</b> The results on file name only the first diver. <button type="button" class="mr-link" id="mrSyncBtn">Confirm the partner${S.syncLeft === 1 ? '' : 's'}</button></div>` : ''}`;
  if (window.MRComplete) window.MRComplete.render($('mrDone'), m, S.events, S.hpReady && inProgress(m));
  $('mrEvents').innerHTML = S.events.map((e, i) => `<button type="button" role="tab" class="mr-evtab${i === S.cur ? ' on' : ''}" data-ev="${i}" aria-selected="${i === S.cur}">${esc(e.title)}</button>`).join('');
  renderEvent();
}

function renderEvent() {
  const E = S.events[S.cur]; if (!E) { $('mrEvent').innerHTML = '<div class="mr-empty">No events.</div>'; return; }
  const C = columns(E), R = rowsOf(E), ck = checks(E);
  const groups = []; for (const c of C) { const g = c.rd ? c.rd.key : (c.g === 'gt' ? 'total' : c.g === 'gw' ? 'cut' : ''); const last = groups[groups.length - 1]; if (last && last.g === g) last.n++; else groups.push({ g, n: 1, cls: c.g, label: c.rd ? c.rd.label : (c.g === 'gt' ? 'Official total' : c.g === 'gw' ? cutLabel(c.cl) : '') }); }
  const lastIdx = E.rounds.length - 1;
  const cutAt = S.sort || E.rounds.length < 2 ? -1 : R.findIndex(d => d.lastIdx < lastIdx);
  const toggles = [['club', 'Club'], ...E.rounds.map(rd => ['r' + rd.key, rd.label]), ...(E.rounds.length > 1 ? [['total', 'Total']] : [])];
  $('mrEvent').innerHTML = `<div class="mr-evhead"><h3>${esc(E.title)}</h3><div class="mr-btns">
      ${toggles.map(([k, l]) => `<button type="button" class="mr-tog" data-tog="${esc(k)}" aria-pressed="${S.show[k] !== false}">${esc(l)}</button>`).join('')}
      ${cutControl(E)}
      <button type="button" class="btn btn-sm" id="mrCopy">Copy table</button><button type="button" class="btn btn-sm" id="mrCsv">CSV</button><button type="button" class="btn btn-sm btn-primary" id="mrXlsxEv">Excel</button><button type="button" class="btn btn-sm" id="mrDetBtn" aria-expanded="${!!S.detOpen}">Detailed results</button></div></div>
    ${S.detOpen ? detBar(E) : ''}
    <div class="mr-flow">${E.rounds.map((rd, i) => `<span class="mr-rchip g${i % 3}">${esc(rd.label)} · ${E.divers.filter(d => d.r[rd.key]).length}</span>`).join('<span class="mr-arrow">→</span>')}</div>
    ${ck.length ? `<div class="mr-checks"><b>About this event</b><ul>${ck.map(c => `<li>${c}</li>`).join('')}</ul></div>` : ''}
    <div class="mr-grid"><table id="mrTable"><thead>
      <tr>${groups.map(g => `<th colspan="${g.n}" class="mr-gh ${g.cls}">${esc(g.label)}</th>`).join('')}</tr>
      <tr>${C.map(c => `<th data-sort="${esc(c.k)}" class="${c.t ? 't ' : ''}${c.g}">${esc(c.h)}${S.sort && S.sort.k === c.k ? (S.sort.d > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('')}</tr>
    </thead><tbody>${R.map((d, i) => rowHtml(E, C, d, i, i === cutAt)).join('')}</tbody></table></div>
    <p class="mr-note">${E.rounds.length > 1 ? 'Place in a later round ranks that round\'s score alone; the first column is the official overall place. ' : ''}NP = no place in that round, as published (exhibition entries show this way); NP* = a staff correction counts it. Drag across cells and press Ctrl+C or ⌘C to paste into Excel. Click a heading to sort, a name to open the diver.</p>`;
}
/* What-if line: pick a place in a round; every diver gets the gap to the score at that place,
   the gap per dive, and how much more D.D. would close it at their own scoring rate. */
function cutLabel(cl) { return cl ? `What-if: ${fPlace(cl.place)} in ${cl.rd.label.toLowerCase()}${cl.line != null ? ' = ' + f2(cl.line) : ''}` : ''; }
function cutControl(E) {
  const rd = E.rounds.find(r => r.key === (S.cut && S.cut.rd)) || E.rounds[E.rounds.length - 1];
  const n = E.divers.filter(d => d.r[rd.key]).length;
  return `<span class="mr-what" title="Compare everyone with the score at one place"><label for="mrCutPlace">What-if line</label>
    <select id="mrCutPlace" class="hp-input"><option value="">off</option>${Array.from({ length: n }, (_, i) => i + 1).map(p => `<option value="${p}"${S.cut && S.cut.place === p ? ' selected' : ''}>${fPlace(p)}</option>`).join('')}</select>
    ${E.rounds.length > 1 ? `<select id="mrCutRd" class="hp-input" aria-label="Round for the what-if line">${E.rounds.map(r => `<option value="${esc(r.key)}"${r.key === rd.key ? ' selected' : ''}>${esc(r.label)}</option>`).join('')}</select>` : ''}</span>`;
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

/* Voluntary dives at 45 or better carry their score band (see mr-vol.js for the rule). */
function volFlag(E, x) {
  const sc = num(x.score); if (sc == null || sc < 45) return '';
  const vo = x.optional_voluntary || '';
  if (!(vo === 'V' || (E.sync && !vo && num(x.dive_order) <= 2 && num(x.dd) === 2))) return '';
  const b = Math.min(50, Math.floor(sc + 1e-9));
  return ` <span class="mr-vband b${b}" title="Voluntary dive scoring ${b >= 50 ? '50 or more' : b + ' to ' + b + '.99'}">${b >= 50 ? '50+' : b + '+'}</span>`;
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
        `<tr><td>${esc(x.dive_order)}</td><td class="t">${esc(undouble(x.dive_number))}</td>${hasV ? `<td class="t">${esc(x.optional_voluntary || '')}</td>` : ''}<td class="t">${esc(undouble(x.height))}</td><td>${x.dd != null ? Number(x.dd).toFixed(1) : ''}</td>${hasJ ? `<td class="t mr-judges">${esc(judgesText(x.judges_scores))}</td>` : ''}<td>${f2(num(x.net_score))}</td><td>${f2(num(x.score))}${volFlag(E, x)}</td></tr>`).join('')}
        <tr class="mr-dsum"><td></td><td class="t">Round</td>${hasV ? '<td></td>' : ''}<td></td><td>${ddSum.toFixed(1)}</td>${hasJ ? '<td></td>' : ''}<td></td><td>${f2(tot)}</td></tr></tbody></table></div>`;
    }).join('');
  const hand = S.meet.src === 'hand';
  const cit = hand || E.sync ? '' : `<div class="mr-fix"><b>Citizenship:</b> ${st ? (st.citizenship === 'us' ? 'U.S. citizen' : 'Not eligible') + ` <span class="mr-sub">(${esc(String(st.changed_at || '').slice(0, 10))}${st.note ? ': ' + esc(st.note) : ''})</span>` : 'Not verified'}
     <button type="button" class="mr-link" data-cit="us">Mark U.S. citizen</button> <button type="button" class="mr-link" data-cit="not_eligible">Mark not eligible</button>${st ? ' <button type="button" class="mr-link" data-cit="clear">Clear</button>' : ''}</div>`;
  const c = d.noPlace && !hand ? corrFor(E.id, d.last.key, d.id.split('+')[0]) : null;
  const fix = d.noPlace && !hand ? `<div class="mr-fix"><b>No place in the ${esc(d.last.label.toLowerCase())}.</b> DiveMeets published this result without a place, usually because it was an exhibition entry. ${c ? `<b>Corrected: counts as a placed result</b> <span class="mr-sub">(${esc(c.changed_by || 'staff')}, ${esc(String(c.changed_at || '').slice(0, 10))}${c.note ? ': ' + esc(c.note) : ''})</span> <button type="button" class="mr-link" data-uncorr="${esc(c.id)}">Undo</button>` : `<button type="button" class="mr-link" data-corr="1">Correct: count this result</button>`} Official places stay as printed; lists that use this result recalculate.</div>` : '';
  const howTxt = { published: 'read from the published results', other_round: "read from the published results of this event's other round", staff: 'confirmed by staff' }[d.how];
  const pair = hand || !E.sync || /\//.test(d.name) ? '' : `<div class="mr-fix"><b>Synchro partner:</b> ${d.name2 ? esc(d.name2) + (howTxt ? ` <span class="mr-sub">(${howTxt})</span>` : '') : 'not on file (the results name only the first diver).'}
     ${!d.name2 || d.how ? `<button type="button" class="mr-link" data-sp="1">${d.name2 ? 'Change' : 'Confirm the partner'}</button>` : ''}</div>`;
  const ae = hand ? '' : `<div class="mr-fix"><a class="mr-link" href="../athlete-evaluation/#view=divelog&a=${encodeURIComponent(d.id.split('+')[0])}">${esc(d.name)}: every dive on file and head to head, in Athlete Evaluation →</a></div>`;
  return `<div class="mr-detail">${fix}${pair}${cit}${ae}${dives}</div>`;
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
    <p class="mr-dlgerr" id="mrDlgErr" role="alert" hidden></p>
    <div class="mr-btns"><button type="button" class="btn btn-sm" id="mrCancel">Cancel</button><button type="button" class="btn btn-sm btn-primary" id="mrOk">Save</button></div></div>`;
  D.hidden = false; $('mrWho').focus();
  const err = (m) => { const x = $('mrDlgErr'); x.textContent = m; x.hidden = !m; };
  $('mrCancel').onclick = () => { D.hidden = true; };
  $('mrOk').onclick = async () => {
    const w = $('mrWho').value.trim(), y = $('mrWhy').value.trim();
    if (!w) { err('Type your name first. It is recorded with the change.'); $('mrWho').focus(); return; }
    try { localStorage.setItem('mr_name', w); } catch (e) {}
    $('mrOk').disabled = true; $('mrOk').textContent = 'Saving…'; err('');
    try { await cb(w, y); D.hidden = true; } catch (e) { $('mrOk').disabled = false; $('mrOk').textContent = 'Save'; err('Not saved: ' + saveErr(e)); toast('Could not save: ' + saveErr(e), { kind: 'error', duration: 8000 }); }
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
async function allDives() {
  if (S.allDives && S.allDives.meet === S.meet.id) return S.allDives.rows;
  const rows = await allDivesNow();
  S.allDives = { meet: S.meet.id, rows };
  return rows;
}
async function allDivesNow() {
  try {
    if (S.meet.src === 'hand') return (await nq(`SELECT event_name AS event_id, round_label, NULL AS diver_id, diver_name, NULL AS diver2_name, NULL AS team_name, dive_order, dive_number, optional_voluntary, height, dd, judges AS judges_scores, net_score, score
      FROM hp_results.manual_dives WHERE removed_at IS NULL AND meet_name = $1 AND meet_year = $2 ORDER BY event_name, id`, [S.meet.name, String(S.meet.year)])).rows;
    return (await nq(`SELECT s.event_id, s.result_set_id, s.diver_id, s.diver_name, p.diver2_name, s.team_name, s.dive_order, s.dive_number, s.optional_voluntary, s.height, s.dd, s.judges_scores, s.net_score, s.score
      FROM core.dive_sheets s LEFT JOIN core.result_phases p ON p.meet_id = s.meet_id AND p.event_id = s.event_id AND p.result_set_id = s.result_set_id AND p.diver_id = s.diver_id
      WHERE s.meet_id = $1 ORDER BY s.event_id, s.result_set_id, s.diver_name, s.dive_order`, [S.meet.id])).rows;
  } catch (e) { return []; }
}
/* ---------- Detailed results for a whole round or event (DiveMeets detailed-results style) ---------- */
function detBar(E) {
  const k = S.detRd && (S.detRd === 'all' || E.rounds.some(r => r.key === S.detRd)) ? S.detRd : E.rounds[E.rounds.length - 1].key;
  return `<div class="mr-detbar"><b>Detailed results</b> every dive, every judge, for
    <select id="mrDetRd" class="hp-input" aria-label="Round">${E.rounds.map(r => `<option value="${esc(r.key)}"${r.key === k ? ' selected' : ''}>${esc(r.label)}</option>`).join('')}${E.rounds.length > 1 ? `<option value="all"${k === 'all' ? ' selected' : ''}>All rounds</option>` : ''}</select>
    <button type="button" class="btn btn-sm btn-primary" id="mrDetPrint">Print or save as PDF</button><button type="button" class="btn btn-sm" id="mrDetXlsx">Excel</button><button type="button" class="btn btn-sm" id="mrDetCsv">CSV</button>
    <span class="mr-sub" id="mrDetMsg"></span></div>`;
}
const detKeyOf = (E) => { const sel = document.getElementById('mrDetRd'); return sel ? sel.value : E.rounds[E.rounds.length - 1].key; };
const nkey = (s) => String(s || '').toLowerCase().replace(/[^a-z]/g, '');
// Blocks: one per diver per round, in round order and then by place in that round.
async function detBlocks(E, which) {
  const D = (await allDives()).filter(x => String(x.event_id) === String(E.id));
  const rounds = which === 'all' ? E.rounds : E.rounds.filter(r => r.key === which);
  const rdOf = (x) => x.round_label ? (E.rounds.find(r => r.stage === x.round_label || r.label === x.round_label) || {}).key : String(x.result_set_id);
  const out = [];
  for (const rd of rounds) {
    const ds = D.filter(x => rdOf(x) === rd.key);
    const divers = E.divers.filter(d => d.r[rd.key]).sort((a, b) => (a.r[rd.key].place ?? 999) - (b.r[rd.key].place ?? 999) || (b.r[rd.key].posted ?? -1) - (a.r[rd.key].posted ?? -1));
    for (const d of divers) {
      const c = d.r[rd.key], id0 = d.id.split('+')[0], nm = nkey(d.name + (d.name2 ? d.name2 : ''));
      const dives = ds.filter(x => x.diver_id != null ? String(x.diver_id) === id0 : nkey(x.diver_name) === nm || nkey(x.diver_name) === nkey(d.name))
        .sort((a, b) => (num(a.dive_order) || 0) - (num(b.dive_order) || 0));
      out.push({ rd, d, c, dives, place: c.place != null ? fPlace(c.place) : (c.placeText || 'NP') });
    }
  }
  return out;
}
const judgesArr = (j) => String(j || '').split(/;\s*/).map(x => x.replace(/^J\d+:/, '').trim()).filter(Boolean);
async function detTable(E, which) {
  const B = await detBlocks(E, which);
  const nJ = Math.max(0, ...B.flatMap(b => b.dives.map(x => judgesArr(x.judges_scores).length)));
  const header = ['Round', 'Round place', 'Official place', 'Diver', 'Club', 'Dive #', 'Dive', 'V/O', 'Height', 'D.D.', ...Array.from({ length: nJ }, (_, i) => 'J' + (i + 1)), 'Net', 'Dive score', 'Round score', 'Total after round'];
  const rows = [];
  for (const b of B) {
    const off = b.c.officialPlace !== undefined ? b.c.officialPlace : b.c.place;
    const base = [b.rd.label, b.place, off != null ? off : (b.c.placeText || ''), b.d.name + (b.d.name2 ? ' / ' + b.d.name2 : ''), b.d.team];
    if (!b.dives.length) { rows.push([...base, '', 'no dive sheet on file', '', '', '', ...Array(nJ).fill(''), '', '', b.c.score ?? '', b.c.posted ?? '']); continue; }
    b.dives.forEach(x => { const j = judgesArr(x.judges_scores); rows.push([...base, num(x.dive_order), undouble(x.dive_number), x.optional_voluntary || '', undouble(x.height), num(x.dd), ...Array.from({ length: nJ }, (_, i) => j[i] != null ? num(j[i]) ?? j[i] : ''), num(x.net_score), num(x.score), b.c.score ?? '', b.c.posted ?? '']); });
  }
  return { B, nJ, header, rows };
}
function detTitle(E, which) { return E.title + ': ' + (which === 'all' ? 'all rounds' : (E.rounds.find(r => r.key === which) || {}).label || '') + ' detailed results'; }
async function detPrint(E, which) {
  const w = window.open('', '_blank'); if (!w) { toast('The browser blocked the new window. Allow pop-ups for this site.'); return; }
  w.document.write('<p style="font:14px Inter,sans-serif;padding:20px">Building the detailed results…</p>');
  const { B, nJ } = await detTable(E, which);
  const logo = new URL('../shared/images/logo-white-horizontal.png', location.href).href;
  const head = `<tr><th>#</th><th class="t">Dive</th><th class="t">Height</th>${B.some(b => b.dives.some(x => /^[VO]$/.test(x.optional_voluntary || ''))) ? '<th class="t">V/O</th>' : ''}<th>D.D.</th>${Array.from({ length: nJ }, (_, i) => `<th>J${i + 1}</th>`).join('')}<th>Net</th><th>Score</th></tr>`;
  const hasV = /V\/O/.test(head);
  let curRd = '';
  const body = B.map(b => {
    const rh = b.rd.key !== curRd ? `<h2>${esc(b.rd.label)}</h2>` : ''; curRd = b.rd.key;
    const dd = b.dives.reduce((t, x) => t + (num(x.dd) || 0), 0);
    return rh + `<section class="blk"><div class="bh"><span class="pl">${esc(b.place)}</span><span class="nm">${esc(b.d.name + (b.d.name2 ? ' / ' + b.d.name2 : ''))}</span><span class="cl">${esc(b.d.team || '')}</span>
      <span class="sc">Round ${b.c.score != null ? f2(b.c.score) : '–'}${b.c.posted != null && b.c.posted !== b.c.score ? ` · Total ${f2(b.c.posted)}` : ''}</span></div>
      ${b.dives.length ? `<table><thead>${head}</thead><tbody>${b.dives.map(x => { const j = judgesArr(x.judges_scores); return `<tr><td>${esc(x.dive_order)}</td><td class="t">${esc(undouble(x.dive_number))}</td><td class="t">${esc(undouble(x.height))}</td>${hasV ? `<td class="t">${esc(x.optional_voluntary || '')}</td>` : ''}<td>${num(x.dd) != null ? num(x.dd).toFixed(1) : ''}</td>${Array.from({ length: nJ }, (_, i) => `<td>${esc(j[i] ?? '')}</td>`).join('')}<td>${f2(num(x.net_score))}</td><td><b>${f2(num(x.score))}</b></td></tr>`; }).join('')}
      <tr class="sum"><td></td><td class="t">Round</td><td></td>${hasV ? '<td></td>' : ''}<td>${dd.toFixed(1)}</td>${'<td></td>'.repeat(nJ + 1)}<td><b>${b.c.score != null ? f2(b.c.score) : ''}</b></td></tr></tbody></table>` : '<p class="none">No dive sheet on file for this round.</p>'}</section>`;
  }).join('');
  w.document.open();
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(S.meet.name + ' · ' + detTitle(E, which))}</title><style>
    @page { size: letter portrait; margin: 0.45in; } * { box-sizing: border-box; }
    body { font: 10.5px/1.35 Inter, Arial, sans-serif; color: #1B2033; margin: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .top { background: #171F69; color: #fff; padding: 12px 16px; display: flex; align-items: center; gap: 16px; border-bottom: 4px solid #009AC7; }
    .top img { height: 26px; } .top h1 { font: 700 19px 'Barlow Condensed', Arial Narrow, sans-serif; margin: 0; letter-spacing: .02em; } .top p { margin: 2px 0 0; font-size: 11px; opacity: .85; }
    h2 { font: 700 15px 'Barlow Condensed', Arial Narrow, sans-serif; color: #171F69; text-transform: uppercase; letter-spacing: .05em; margin: 14px 0 4px; border-bottom: 2px solid #171F69; }
    .blk { break-inside: avoid; margin: 8px 0 10px; } .bh { display: flex; gap: 10px; align-items: baseline; background: #E6F2FA; padding: 4px 8px; border-left: 4px solid #171F69; }
    .pl { font-weight: 800; min-width: 26px; color: #171F69; } .nm { font-weight: 700; } .cl { color: #5B6478; flex: 1; } .sc { font-weight: 700; color: #171F69; white-space: nowrap; }
    table { width: 100%; border-collapse: collapse; margin-top: 2px; } th, td { padding: 2px 6px; text-align: right; border-bottom: 1px solid #E3E6EF; font-variant-numeric: tabular-nums; }
    th { font-size: 9px; text-transform: uppercase; color: #5B6478; letter-spacing: .04em; } .t { text-align: left; } tr.sum td { border-bottom: 0; color: #171F69; } .none { color: #5B6478; margin: 4px 8px; }
    .foot { margin-top: 12px; color: #5B6478; font-size: 9px; }
    @media screen { body { max-width: 900px; margin: 0 auto; padding: 16px; } .bar { margin: 0 0 10px; } .bar button { font: 600 12px Inter, sans-serif; padding: 6px 12px; background: #171F69; color: #fff; border: 0; border-radius: 6px; cursor: pointer; } }
    @media print { .bar { display: none; } }
  </style></head><body><div class="bar"><button onclick="window.print()">Print or save as PDF</button></div>
  <div class="top"><img src="${logo}" alt="USA Diving"><div><h1>${esc(detTitle(E, which))}</h1><p>${esc(S.meet.name)} · ${esc(String(S.meet.year))}${S.meet.src === 'hand' ? ' · entered from the official PDFs' : ''}</p></div></div>
  ${body || '<p class="none">No results for this round.</p>'}
  <p class="foot">Places in a later round rank that round's score alone; "Total" is the posted total after the round. E = exhibition, NP = no place as published. Downloaded ${esc(new Date().toLocaleString())}.</p>
  <script>window.onload = () => setTimeout(() => window.print(), 300);<\/script></body></html>`);
  w.document.close();
}
async function detDownload(E, which, kind) {
  try {
    const { header, rows, nJ } = await detTable(E, which);
    const name = S.meet.name + ' ' + detTitle(E, which);
    if (kind === 'csv') { window.USADX.csv(name, header, rows); return; }
    const fmt = ['text', undefined, undefined, 'text', 'text', 'int', 'text', 'text', 'text', '0.0', ...Array(nJ).fill('0.0'), '0.00', '0.00', '0.00', '0.00'];
    await window.USADX.xlsx(name, [{ name: 'Detailed results', title: detTitle(E, which), subtitle: S.meet.name + ' · ' + S.meet.year, header, rows, cols: fmt.map(f => ({ fmt: f })),
      notes: ['Round place ranks that round\'s score alone; official place is the overall place as published. E = exhibition, NP = no place as published.'] }]);
  } catch (e) { toast('Could not build the file: ' + e.message); }
}
function fmtOf(c) {
  if (c.k === 'name' || c.k === 'team') return 'text';
  if (c.k === 'place' || c.k.startsWith('p:')) return undefined; // whole numbers unless a tie or NP is in the column
  if (c.k.startsWith('d:') || c.k === 'cd') return '0.0';
  return '0.00';
}
function eventSheet(E, all) {
  const C = all ? columnsAll(E) : columns(E), R = all ? E.divers : rowsOf(E);
  const ck = checks(E).map(t => String(t).replace(/<[^>]+>/g, ''));
  return { name: E.title, title: E.title, subtitle: S.meet.name + ' · ' + S.meet.year + (S.meet.src === 'hand' ? ' · entered from the official PDFs' : '') + (inProgress(S.meet) ? ' · not complete yet' : ''),
    header: C.map(c => (c.rd ? c.rd.label + ' ' : c.g === 'gt' ? 'Official ' : c.g === 'gw' ? 'What-if ' : '') + c.h),
    rows: R.map(d => C.map(c => val(c, d))),
    cols: C.map(c => ({ fmt: fmtOf(c) })),
    notes: [...(E.rounds.length > 1 ? ['Place in a later round ranks that round\'s score alone; the first Place column is the official overall place.'] : []), 'NP = no place in that round, as published (exhibition entries show this way); NP* = a staff correction counts it.', ...ck] };
}
async function downloadXlsx(only) {
  try {
    const sheets = (only != null ? [S.events[only]] : S.events).map(E => eventSheet(E, only == null));
    // Every dive on one sheet, so staff can filter and pivot it.
    const D = await allDives();
    const evTitle = Object.fromEntries(S.events.map(E => [E.id, E.title]));
    const keep = only != null ? new Set([S.events[only].id]) : null;
    const rdLabel = {}; S.events.forEach(E => E.rounds.forEach(rd => { rdLabel[E.id + '|' + rd.key] = rd.label; }));
    const DD = D.filter(x => !keep || keep.has(String(x.event_id)));
    if (DD.length) sheets.push({ name: only != null ? 'Dives' : 'All dives', title: (only != null ? S.events[only].title : S.meet.name) + ': every dive', subtitle: S.meet.name + ' · ' + S.meet.year,
      header: ['Event', 'Round', 'Diver', 'Partner', 'Club', 'Dive #', 'Dive', 'V/O', 'Height', 'D.D.', 'Judges', 'Net', 'Dive score'],
      cols: [{ fmt: 'text' }, { fmt: 'text' }, { fmt: 'text' }, { fmt: 'text' }, { fmt: 'text' }, { fmt: 'int' }, { fmt: 'text' }, { fmt: 'text' }, { fmt: 'text' }, { fmt: '0.0' }, { fmt: 'text' }, { fmt: '0.00' }, { fmt: '0.00' }],
      rows: DD.map(x => [evTitle[x.event_id] || x.event_id, x.round_label || rdLabel[x.event_id + '|' + x.result_set_id] || x.result_set_id, x.diver_name, x.diver2_name || '', x.team_name || '',
        num(x.dive_order), undouble(x.dive_number), x.optional_voluntary || '', undouble(x.height), num(x.dd), judgesText(x.judges_scores), num(x.net_score), num(x.score)]) });
    await window.USADX.xlsx(S.meet.name + (only != null ? ' ' + S.events[only].title : ' results'), sheets);
  } catch (e) { toast('Could not build the Excel file: ' + e.message); }
}

/* ================= Enter results by hand ================= */
/* ================= Upload DiveMeets PDFs ================= */
// Event Results (place, club, D.D., total) and Event Detailed Results (every dive and judge) both load here.
// A new upload for the same meet, event and round replaces the earlier rows; they are kept, marked removed.
const UP = { files: [], names: {}, abbr: [] }; window.__MR_UP = UP;
const normMeet = (x) => String(x || '').toLowerCase().replace(/championships?/g, '').replace(/nationals?/g, 'national').replace(/[^a-z0-9]/g, '');
const RORDER = (meet, rd) => /qualifier/i.test(meet) ? 1 : rd === 'Prelim' ? 1 : rd === 'Semifinal' ? 2 : 3;
function upSection() {
  return `<section class="mr-up"><div class="mr-evhead"><h2>Upload DiveMeets results PDFs</h2></div>
    <p class="mr-sub">Drop any DiveMeets <b>Event Results</b> or <b>Event Detailed Results</b> PDF, one or many at once: prelims, semifinals, finals or qualifiers. Detailed results bring every dive and every judge's award. Each event is checked before anything is saved (places in order; every dive equals net × D.D.; dives add up to the round). Uploading an event again replaces it.</p>
    ${READ_ONLY ? `<div class="mr-upstat warn" role="status"><b>This web address can only read results.</b> PDFs can be checked here, but saving needs the main copy of Meet Results: <a href="${WRITE_URL}#enter">open it here</a>.</div>` : ''}
    <label class="mr-drop" id="upDrop"><input type="file" id="upFile" accept="application/pdf,.pdf" multiple hidden><b>Drop PDFs here</b> or click to choose</label>
    <div id="upStatus" class="mr-upstat" role="status" aria-live="polite" hidden></div>
    <div id="upPrev">${upPreview()}</div>
    <div id="upRecent" class="mr-uprecent"></div></section>`;
}
// One status line that stays on screen: reading, ready, saving, saved or not saved.
function upStatus(kind, html) { const el = $('upStatus'); if (!el) return; el.className = 'mr-upstat ' + (kind || ''); el.innerHTML = html || ''; el.hidden = !html; }
function upReadySummary() {
  const evs = UP.files.flatMap(f => f.res ? f.res.events.map(e => ({ f, e })) : []);
  const ok = evs.filter(x => !x.f.res.problems.length).length;
  const bad = UP.files.filter(f => f.err || (f.res && f.res.problems.length));
  const ask = (UP.abbr || []).filter(a => !UP.names[a.k]).length;
  if (!UP.files.length) { upStatus('', ''); return; }
  const parts = [];
  parts.push(ok ? `<b>${ok} event${ok === 1 ? '' : 's'} ready to save.</b> Nothing is saved until you press <b>Save</b> below.` : '<b>Nothing here can be saved yet.</b>');
  if (bad.length) parts.push(`${bad.length} file${bad.length === 1 ? '' : 's'} will not save: ` + bad.map(f => esc(f.name) + ' (' + esc(f.err || f.res.problems[0]) + ')').join('; ') + '.');
  if (ask) parts.push(`${ask} printed name${ask === 1 ? '' : 's'} to check below (or keep as printed).`);
  if (ok && READ_ONLY) parts.push('Saving is off at this web address; <a href="' + WRITE_URL + '#enter">open the main copy</a> to save.');
  upStatus(ok && !bad.length && !READ_ONLY ? 'ready' : bad.length && !ok ? 'bad' : 'warn', parts.join(' '));
}
// What has been saved lately, so a save can be confirmed at a glance.
async function upRecent() {
  const el = $('upRecent'); if (!el) return;
  try {
    const r = await nq(`SELECT meet_name, meet_year, event_name, round_label, count(*) AS n, max(entered_at) AS at
      FROM hp_results.manual_results WHERE removed_at IS NULL AND entered_at > now() - interval '14 days'
      GROUP BY 1, 2, 3, 4 ORDER BY max(entered_at) DESC, 3, 4 LIMIT 16`);
    if (!r.rows.length) { el.innerHTML = ''; return; }
    const when = (t) => { const d = new Date(t); return isNaN(d) ? '' : d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); };
    el.innerHTML = `<b>Saved in the last two weeks</b>
      <div class="mr-tw"><table><thead><tr><th class="t">Saved</th><th class="t">Meet</th><th class="t">Event</th><th class="t">Round</th><th>Rows</th></tr></thead><tbody>
      ${r.rows.map(x => `<tr${UP.last && UP.last.has(x.meet_name + '|' + x.event_name + '|' + x.round_label) ? ' class="new"' : ''}><td class="t">${esc(when(x.at))}</td><td class="t">${esc(x.meet_name)}</td><td class="t">${esc(x.event_name)}</td><td class="t">${esc(x.round_label)}</td><td>${num(x.n)}</td></tr>`).join('')}
      </tbody></table></div>`;
  } catch (e) { el.innerHTML = ''; }
}
function upPreview() {
  if (!UP.files.length) return '';
  const evs = UP.files.flatMap(f => f.res ? f.res.events.map(e => ({ f, e })) : []);
  const okN = evs.filter(x => !x.f.res.problems.length).length;
  return `<div class="mr-tw"><table><thead><tr><th class="t">File</th><th class="t">Kind</th><th class="t">Meet</th><th class="t">Event</th><th class="t">Round</th><th>Divers</th><th>Dives</th><th class="t">Check</th></tr></thead><tbody>
    ${UP.files.map(f => !f.res ? `<tr><td class="t">${esc(f.name)}</td><td class="t" colspan="7">${f.err ? '<b>Not read:</b> ' + esc(f.err) : 'Reading…'}</td></tr>`
      : !f.res.events.length ? `<tr class="bad"><td class="t">${esc(f.name)}</td><td class="t" colspan="7">${esc(f.res.problems.join(' '))}</td></tr>`
      : f.res.events.map((e, i) => `<tr class="${f.res.problems.length ? 'bad' : ''}"><td class="t">${i ? '' : esc(f.name)}</td><td class="t">${f.res.kind === 'detailed' ? 'Detailed results' : 'Event results'}</td><td class="t">${esc(f.meet)}</td><td class="t">${esc(e.title)}</td><td class="t">${esc(e.round)}</td><td>${e.rows.length}</td><td>${e.rows.reduce((t, r) => t + (r.dives ? r.dives.length : 0), 0) || ''}</td>
        <td class="t">${i ? '' : f.res.problems.length ? '<b>Will not save:</b> ' + esc(f.res.problems.slice(0, 3).join(' ')) + (f.res.problems.length > 3 ? ` (+${f.res.problems.length - 3} more)` : '') : 'All checks pass'}</td></tr>`).join('')).join('')}
    </tbody></table></div>
    ${upNamesHtml()}
    <div class="mr-btns"><button type="button" class="btn btn-sm" id="upClear">Clear</button><button type="button" class="btn btn-sm btn-primary" id="upSave"${okN && !READ_ONLY ? '' : ' disabled'}${READ_ONLY ? ' title="Saving is off at this web address"' : ''}>Save ${okN} event${okN === 1 ? '' : 's'} to Meet Results</button></div>`;
}
async function upRead(files) {
  let have = [];
  try { have = (await nq('SELECT DISTINCT meet_name, meet_year FROM hp_results.manual_results WHERE removed_at IS NULL')).rows; } catch (e) { }
  if (!files.length) { upStatus('bad', '<b>No PDF in what was dropped.</b> Drop DiveMeets results PDFs (files ending in .pdf).'); return; }
  let i = 0;
  for (const file of files) {
    i++; upStatus('busy', `Reading ${files.length > 1 ? `file ${i} of ${files.length}: ` : ''}<b>${esc(file.name)}</b>…`);
    const f = { name: file.name }; UP.files.push(f); $('upPrev').innerHTML = upPreview();
    try {
      f.res = await window.DMPDF.read(file);
      const hit = have.find(h => +h.meet_year === f.res.year && normMeet(h.meet_name) === normMeet(f.res.meet));
      f.meet = hit ? hit.meet_name : f.res.meet;
    } catch (e) { f.err = e.message || String(e); }
    $('upPrev').innerHTML = upPreview();
  }
  upStatus('busy', 'Matching names…');
  await upResolveNames(); $('upPrev').innerHTML = upPreview(); upReadySummary();
}
/* Synchro Event Results print first initials ("M. Weinrich (JDA)"). Match each to a full name:
   the same meet's detailed results or hand entries first, then divers on file with that last name,
   first initial and club code. A clear match is filled in; anything else asks staff to pick. */
const ABBR = /^([A-Z])\.\s*(\S.*)$/;
const SUFFIX = /\s+(jr\.?|sr\.?|ii|iii|iv|v)$/i;
const sexKey = (t) => /mixed/i.test(t || '') ? '' : /\b(women|girls?|female)\b/i.test(t || '') ? 'F' : /\b(men|boys?|male)\b/i.test(t || '') ? 'M' : '';
const nameKey = (t) => String(t || '').toLowerCase().replace(/[^a-z ]/g, '');
const lastOf = (full) => nameKey(String(full || '').trim().replace(SUFFIX, '').split(/\s+/).slice(1).join(' '));
function upAbbrs() {
  const out = new Map();
  UP.files.forEach(f => f.res && f.res.kind === 'summary' && f.res.events.forEach(e => e.rows.forEach(r => (r.people || []).forEach(p => {
    const m = ABBR.exec(p.name); if (!m) return;
    const k = p.name + '|' + (p.club || '');
    if (!out.has(k)) out.set(k, { k, printed: p.name, club: p.club || '', init: m[1], last: m[2].replace(SUFFIX, '').trim(), year: f.res.year, meet: f.meet, g: sexKey(e.title), cands: [] });
  }))));
  return [...out.values()];
}
async function upResolveNames() {
  const A = upAbbrs(); UP.abbr = A; if (!A.length) return;
  const lasts = [...new Set(A.map(a => a.last.toLowerCase().replace(/[^a-z ]/g, '_')))];
  const pool = [];
  // This upload's own full names (detailed results print them), and the meet's entries on file.
  UP.files.forEach(f => f.res && f.res.events.forEach(e => e.rows.forEach(r => (r.people || r.names.map(n => ({ name: n, club: r.club })) ).forEach(p => {
    if (!ABBR.test(p.name)) pool.push({ name: p.name, team: '', code: p.club || '', y: f.res.year, here: 1 }); }))));
  const meets = [...new Set(UP.files.filter(f => f.res).map(f => f.meet + '|' + f.res.year))];
  try {
    for (const mk of meets) { const [mn, my] = mk.split('|');
      (await nq(`SELECT DISTINCT diver_name, team_name FROM hp_results.manual_results WHERE removed_at IS NULL AND meet_name = $1 AND meet_year = $2`, [mn, my])).rows
        .forEach(x => x.diver_name.split(/\s+\/\s+/).forEach(n => { if (!ABBR.test(n)) pool.push({ name: n, team: x.team_name || '', code: '', y: +my, here: 1 }); })); }
    // Club codes: the printout's code (JDA) against every code that diver has competed under.
    (await nq(`SELECT trim(diver_first || ' ' || diver_last) AS name, string_agg(DISTINCT upper(team_code), ',') AS codes,
        (array_agg(team_name ORDER BY year DESC))[1] AS team, max(year) AS y, string_agg(DISTINCT gender, ',') AS g
      FROM core.event_results WHERE lower(diver_last) LIKE ANY($1::text[]) GROUP BY 1`, ['{' + lasts.map(l => '"' + l + '%"').join(',') + '}'])).rows
      .forEach(x => pool.push({ name: x.name, team: x.team || '', code: x.codes || '', y: num(x.y), g: /Women|Girls/.test(x.g || '') ? 'F' : /Men|Boys/.test(x.g || '') ? 'M' : '' }));
    (await nq(`SELECT diver_name AS name, (array_agg(team_name ORDER BY meet_year DESC))[1] AS team, max(meet_year) AS y, string_agg(DISTINCT gender, ',') AS g FROM core.result_phases
      WHERE meet_year >= 2019 AND diver_name NOT LIKE '%/%' AND NOT is_synchronized AND lower(diver_name) LIKE ANY($1::text[]) GROUP BY 1`, ['{' + lasts.map(l => '"% ' + l + '%"').join(',') + '}'])).rows
      .forEach(x => pool.push({ name: x.name, team: x.team || '', code: '', y: num(x.y), g: /Female/.test(x.g || '') ? 'F' : /Male/.test(x.g || '') ? 'M' : '' }));
  } catch (e) { }
  for (const a of A) {
    const best = new Map();
    pool.forEach(c => {
      if (!c.name || c.name[0].toUpperCase() !== a.init || lastOf(c.name) !== nameKey(a.last)) return;
      if (a.g && c.g && a.g !== c.g) return; // a women's pair has no men in it
      let sc = 1 + (c.here ? 5 : 0) + (a.club && c.code && c.code.toUpperCase().split(/[,\/ ]+/).includes(a.club.toUpperCase()) ? 3 : 0) + (c.y && c.y >= a.year - 1 ? 1 : 0);
      const k = c.name.toLowerCase(), o = best.get(k);
      if (!o) best.set(k, { name: c.name, team: c.team, sc, y: c.y }); else { o.sc = Math.max(o.sc, sc); o.team = o.team || c.team; o.y = Math.max(o.y || 0, c.y || 0); }
    });
    a.cands = [...best.values()].sort((x, y) => y.sc - x.sc || (y.y || 0) - (x.y || 0));
    a.sure = a.cands.length === 1 || (a.cands.length > 1 && a.cands[0].sc - a.cands[1].sc >= 3);
    if (!(a.k in UP.names)) UP.names[a.k] = a.sure ? a.cands[0].name : '';
  }
}
function upNamesHtml() {
  const A = UP.abbr || []; if (!A.length) return '';
  const ask = A.filter(a => !UP.names[a.k]).length;
  return `<div class="mr-names"><b>Names printed with first initials${ask ? `: ${ask} to check` : ''}</b>
    <p class="mr-sub">Synchro Event Results print the first initial only. Each is matched to a full name from this meet's other results and the divers on file with that last name, initial and club. Check the ones marked, or keep the name as printed.</p>
    <div class="mr-tw"><table><thead><tr><th class="t">Printed</th><th class="t">Full name</th><th class="t"></th></tr></thead><tbody>
    ${A.map(a => `<tr><td class="t">${esc(a.printed)}${a.club ? ` <span class="mr-sub">(${esc(a.club)})</span>` : ''}</td>
      <td class="t"><select class="hp-input" data-nm="${esc(a.k)}"><option value=""${!UP.names[a.k] ? ' selected' : ''}>Keep as printed</option>
        ${a.cands.map(c => `<option value="${esc(c.name)}"${UP.names[a.k] === c.name ? ' selected' : ''}>${esc(c.name)}${c.team ? ' (' + esc(c.team) + ')' : ''}</option>`).join('')}</select></td>
      <td class="t">${UP.names[a.k] ? (a.sure && UP.names[a.k] === (a.cands[0] || {}).name ? '<span class="ok">Matched</span>' : '<span class="ok">Picked</span>') : `<span class="ask">${a.cands.length ? 'Please check' : 'No match on file'}</span>`}</td></tr>`).join('')}
    </tbody></table></div></div>`;
}
// A row's diver name and club with the full names chosen above.
function upFullRow(r) {
  if (!r.people || !(UP.abbr || []).length) return { name: r.name, club: r.club };
  const ps = r.people.map(p => { const full = UP.names[p.name + '|' + (p.club || '')];
    return { name: full || p.name, club: p.club || '' }; }); // the club stays as printed: a diver's club can change between meets
  return { name: ps.map(p => p.name).join(' / '), club: [...new Set(ps.map(p => p.club).filter(Boolean))].join(' / ') };
}
async function upSave(who, why, prog) {
  const by = who || 'Meet Results PDF upload'; const day = new Date().toISOString().slice(0, 10);
  let nEv = 0, nRows = 0, nDives = 0; const meets = new Set(), done = [];
  const todo = UP.files.filter(x => x.res && !x.res.problems.length), total = todo.reduce((t, f) => t + f.res.events.length, 0);
  for (const f of todo) {
    const kind = f.res.kind === 'detailed' ? 'Event Detailed Results' : 'Event Results';
    const note = [`DiveMeets ${kind} PDF "${f.name}", uploaded in Meet Results ${day}`, why].filter(Boolean).join(' · ');
    const year = String(f.res.year), meet = f.meet;
    // Clubs: detailed results print an abbreviation only; use the full club already on file for the diver when there is one.
    const clubs = {};
    if (f.res.kind === 'detailed') { try { (await nq(`SELECT diver_name, max(team_name) AS team FROM hp_results.manual_results WHERE meet_name = $1 AND meet_year = $2 AND team_name IS NOT NULL GROUP BY 1`, [meet, year])).rows.forEach(r => { clubs[r.diver_name.toLowerCase()] = r.team; }); } catch (e) { } }
    for (const e of f.res.events) {
      if (prog) prog(`Saving ${esc(e.title)} ${esc(e.round)} (${nEv + 1} of ${total})…`);
      const ord = String(RORDER(meet, e.round));
      // New rows go in first; the earlier rows for this event and round are retired only once every new row is in.
      // If anything fails part way, the new rows are retired instead, so the event is never left half saved.
      const newR = [], newD = [];
      const undo = async () => {
        if (newR.length) await nq(`UPDATE hp_results.manual_results SET removed_at = now() WHERE id = ANY($1::bigint[])`, ['{' + newR.join(',') + '}']).catch(() => {});
        if (newD.length) await nq(`UPDATE hp_results.manual_dives SET removed_at = now() WHERE id = ANY($1::bigint[])`, ['{' + newD.join(',') + '}']).catch(() => {});
      };
      try {
      for (let i = 0; i < e.rows.length; i += 50) {
        const ch = e.rows.slice(i, i + 50), vals = [], P = [];
        ch.forEach(r => { const b = P.length; vals.push('(' + Array.from({ length: 13 }, (_, j) => '$' + (b + j + 1)).join(',') + ')');
          const fr = upFullRow(r);
          P.push(meet, year, e.title, e.round, ord, r.exh ? 'E' : r.place != null ? String(r.place) : (r.mark || null), fr.name, clubs[fr.name.toLowerCase()] || fr.club || null,
            r.round != null ? String(r.round) : null, r.dd != null ? String(r.dd) : null, r.total != null ? String(r.total) : null, note, by); });
        (await nq(`INSERT INTO hp_results.manual_results (meet_name, meet_year, event_name, round_label, round_order, place, diver_name, team_name, round_score, dd, total_score, source_note, entered_by) VALUES ${vals.join(',')} RETURNING id`, P)).rows.forEach(x => newR.push(x.id));
      }
      if (f.res.kind === 'detailed') {
        const D = e.rows.flatMap(r => r.dives.map(d => ({ r, d })));
        for (let i = 0; i < D.length; i += 60) {
          const ch = D.slice(i, i + 60), vals = [], P = [];
          ch.forEach(({ r, d }) => { const b = P.length; vals.push('(' + Array.from({ length: 15 }, (_, j) => '$' + (b + j + 1)).join(',') + ')');
            P.push(meet, year, e.title, e.round, r.name, String(d.n), d.dive, d.height, String(d.dd), d.judges.map((j, k) => `J${k + 1}:${j}`).join('; '), String(d.net), String(d.score), String(d.run), note, by); });
          (await nq(`INSERT INTO hp_results.manual_dives (meet_name, meet_year, event_name, round_label, diver_name, dive_order, dive_number, height, dd, judges, net_score, score, running_total, source_note, entered_by) VALUES ${vals.join(',')} RETURNING id`, P)).rows.forEach(x => newD.push(x.id));
        }
      }
      await nq(`UPDATE hp_results.manual_results SET removed_at = now() WHERE removed_at IS NULL AND meet_name = $1 AND meet_year = $2 AND event_name = $3 AND round_label = $4 AND NOT (id = ANY($5::bigint[]))`, [meet, year, e.title, e.round, '{' + newR.join(',') + '}']);
      if (f.res.kind === 'detailed') await nq(`UPDATE hp_results.manual_dives SET removed_at = now() WHERE removed_at IS NULL AND meet_name = $1 AND meet_year = $2 AND event_name = $3 AND round_label = $4 AND NOT (id = ANY($5::bigint[]))`, [meet, year, e.title, e.round, '{' + newD.join(',') + '}']);
      } catch (err) {
        await undo();
        const m = new Error(`${e.title} ${e.round}: ${(err && err.message) || err}` + (nEv ? ` (${nEv} event${nEv === 1 ? '' : 's'} before it saved: ${done.map(d => d.event + ' ' + d.round).join(', ')})` : ''));
        throw m;
      }
      nRows += e.rows.length;
      if (f.res.kind === 'detailed') nDives += e.rows.reduce((t, r) => t + r.dives.length, 0);
      nEv++; meets.add(meet + '|' + year); done.push({ meet, year, event: e.title, round: e.round, rows: e.rows.length, dives: f.res.kind === 'detailed' ? e.rows.reduce((t, r) => t + r.dives.length, 0) : 0 });
    }
  }
  return { nEv, nRows, nDives, meets: [...meets], done, total };
}
function upWire() {
  const drop = $('upDrop'); if (!drop) return;
  $('upFile').onchange = (e) => { upRead([...e.target.files]); e.target.value = ''; };
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); upRead([...e.dataTransfer.files].filter(f => /\.pdf$/i.test(f.name) || f.type === 'application/pdf')); };
  $('upPrev').onchange = (e) => { const k = e.target.dataset && e.target.dataset.nm; if (k != null) { UP.names[k] = e.target.value; $('upPrev').innerHTML = upPreview(); upReadySummary(); } };
  $('upStatus').onclick = (e) => { const id = e.target.dataset && e.target.dataset.upopen; if (id) { show('meet'); openMeet(id); window.scrollTo(0, 0); } };
  upRecent();
  $('upPrev').onclick = (e) => {
    if (e.target.id === 'upClear') { UP.files = []; UP.names = {}; UP.abbr = []; $('upPrev').innerHTML = ''; upStatus('', ''); }
    if (e.target.id === 'upSave') {
      const ok = UP.files.filter(x => x.res && !x.res.problems.length);
      askReason('Save uploaded results', `${ok.reduce((t, f) => t + f.res.events.length, 0)} events from ${ok.length} PDF${ok.length === 1 ? '' : 's'}. Earlier rows for the same events and rounds are replaced.`, async (w, y) => {
        if (READ_ONLY) throw new Error('not permitted');
        let r;
        try { r = await upSave(w, y, (m) => upStatus('busy', m)); }
        catch (e) {
          upStatus('bad', `<b>Not saved:</b> ${esc(saveErr(e))}`);
          upRecent(); throw e;
        }
        // Read the saved rows back, so the message says what is really in the database.
        const chk = [];
        for (const d of r.done) {
          try { const q = await nq(`SELECT count(*) AS n FROM hp_results.manual_results WHERE removed_at IS NULL AND meet_name = $1 AND meet_year = $2 AND event_name = $3 AND round_label = $4`, [d.meet, d.year, d.event, d.round]);
            d.found = num(q.rows[0].n); } catch (e) { d.found = null; }
          chk.push(d);
        }
        const short = chk.filter(d => d.found != null && d.found !== d.rows);
        UP.files = []; UP.names = {}; UP.abbr = []; $('upPrev').innerHTML = '';
        UP.last = new Set(chk.map(d => d.meet + '|' + d.event + '|' + d.round));
        await loadCatalog();
        const opens = r.meets.map(k => { const [mn, my] = k.split('|'); const m = S.meets.find(x => x.src === 'hand' && x.name === mn && String(x.year) === my); return m ? `<button type="button" class="btn btn-sm" data-upopen="${esc(m.id)}">Open ${esc(mn)}</button>` : ''; }).join(' ');
        upStatus(short.length ? 'warn' : 'ok', `<b>Saved ${r.nEv} event${r.nEv === 1 ? '' : 's'}: ${r.nRows} results${r.nDives ? ', ' + r.nDives + ' dives' : ''}.</b>
          <ul>${chk.map(d => `<li>${esc(d.meet)} · ${esc(d.event)} · ${esc(d.round)}: ${d.found == null ? d.rows + ' rows' : d.found + ' row' + (d.found === 1 ? '' : 's') + ' now on file'}${d.dives ? ', ' + d.dives + ' dives' : ''}${d.found != null && d.found !== d.rows ? ` <b>(expected ${d.rows})</b>` : ''}</li>`).join('')}</ul>
          <div class="mr-btns">${opens}</div>`);
        toast(`Saved ${r.nEv} event${r.nEv === 1 ? '' : 's'}.`, { kind: 'success', duration: 5000 });
        upRecent();
      });
    }
  };
}

function renderEnter() {
  const V = $('vEnter');
  V.innerHTML = upSection() + `<section class="mr-up" id="spAllList"></section><div class="mr-evhead"><h2>Or type or paste results</h2></div>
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
  upWire();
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
  for (const [v, id] of [['meet', 'vMeet'], ['ask', 'vAsk'], ['vol', 'vVol'], ['enter', 'vEnter']]) $(id).hidden = v !== view;
  if (view === 'ask' && window.MRAsk) window.MRAsk.open();
  if (view === 'enter' && !$('vEnter').innerHTML) renderEnter();
  if (view === 'enter' && window.MRPartners && $('spAllList')) window.MRPartners.open($('spAllList'));
  if (view === 'vol' && window.MRVol) window.MRVol.open();
  try { history.replaceState(null, '', view === 'vol' ? '#vol' : view === 'ask' ? '#ask' : view === 'enter' ? '#enter' : (view === 'meet' && S.meet ? '#m' + encodeURIComponent(S.meet.id) : location.pathname + location.search)); } catch (e) {}
}
const onEnter = () => !$('vEnter').hidden && $('upFile');
document.addEventListener('dragover', (e) => { if (onEnter()) e.preventDefault(); });
document.addEventListener('drop', (e) => { if (!onEnter() || e.defaultPrevented) return; e.preventDefault();
  upRead([...(e.dataTransfer ? e.dataTransfer.files : [])].filter(f => /\.pdf$/i.test(f.name) || f.type === 'application/pdf')); });
window.__MR_ask = (t, h, cb) => askReason(t, h, cb);
// "All results are in": mark the meet complete, with the check as the note.
window.__MR_markComplete = (R) => {
  const m = S.meet; if (!m) return;
  askReason('Mark meet complete', `${m.name}: all ${R.items.length} events and rounds in the schedule have results on file.`, async (w, y) => {
    await nq(`INSERT INTO hp_results.meet_status (meet_name, meet_year, status, note, changed_by, changed_at) VALUES ($1,$2,'complete',$3,$4, now())
      ON CONFLICT (meet_name, meet_year) DO UPDATE SET status = EXCLUDED.status, note = EXCLUDED.note, changed_by = EXCLUDED.changed_by, changed_at = now()`,
      [baseName(m), String(m.year), y || `All ${R.items.length} events and rounds in the schedule are in.`, w]);
    await loadMeetStatus(); renderMeetList(); renderMeet(); toast('Meet marked complete.', { kind: 'success' });
  });
};
window.__MR_inProgress = (m) => inProgress(m);
window.__MR_refresh = () => { if (S.meet && S.meet.src !== 'hand') openMeet(S.meet.id); };
window.__MR_open = (id) => { show('meet'); openMeet(id); window.scrollTo(0, 0); };
$('mrViews').addEventListener('click', e => { const b = e.target.closest('[data-view]'); if (b) show(b.dataset.view); });
$('mrSearch').addEventListener('input', e => { S.q = e.target.value; renderMeetList(); });
$('mrYears').addEventListener('click', e => { const b = e.target.closest('[data-y]'); if (!b) return; S.year = b.dataset.y === 'all' ? 'all' : +b.dataset.y; renderYears(); renderMeetList(); });
$('mrTypes').addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (!b) return; S.typ = b.dataset.t; renderTypes(); renderMeetList(); });
$('mrOther').checked = S.other;
$('mrOther').addEventListener('change', e => { S.other = e.target.checked; try { localStorage.setItem('mr_other', S.other ? '1' : '0'); } catch (x) {} renderMeetList(); });
$('mrMeetList').addEventListener('click', e => { const b = e.target.closest('[data-meet]'); if (b) openMeet(b.dataset.meet); });
function openSync(force) { const sp = $('mrSyncP'); if (!sp || !window.MRPartners) return; sp.hidden = false; window.MRPartners.open(sp, S.meet.id, force); sp.scrollIntoView({ block: 'nearest' }); }
$('mrMeetHead').addEventListener('click', e => { if (e.target.id === 'mrSyncBtn') openSync(); if (e.target.id === 'mrXlsx') downloadXlsx(); if (e.target.id === 'mrStatus') setMeetStatus(S.meet, inProgress(S.meet) ? 'complete' : 'in_progress'); });
$('mrEvents').addEventListener('click', e => { const b = e.target.closest('[data-ev]'); if (!b) return; S.cur = +b.dataset.ev; S.sort = null; S.sel = null; S.open = null; S.cut = null; renderMeet(); });
const EV = $('mrEvent');
EV.addEventListener('change', e => {
  if (e.target.id === 'mrCutPlace') { const p = +e.target.value; S.cut = p ? { place: p, rd: (S.cut && S.cut.rd) || (document.getElementById('mrCutRd') || {}).value } : null; renderEvent(); }
  if (e.target.id === 'mrDetRd') { S.detRd = e.target.value; return; }
  if (e.target.id === 'mrCutRd') { S.cut = { place: (S.cut && S.cut.place) || 0, rd: e.target.value }; if (!S.cut.place) S.cut = { ...S.cut, place: 0 }; renderEvent(); }
});
EV.addEventListener('click', e => {
  const E = S.events[S.cur]; if (!E) return;
  const t = e.target;
  if (t.closest('[data-tog]')) { const k = t.closest('[data-tog]').dataset.tog; S.show[k] = S.show[k] === false; S.sel = null; renderEvent(); return; }
  if (t.closest('[data-sort]')) { const k = t.closest('[data-sort]').dataset.sort; S.sort = S.sort && S.sort.k === k ? (S.sort.d > 0 ? { k, d: -1 } : null) : { k, d: 1 }; S.sel = null; renderEvent(); return; }
  if (t.id === 'mrCopy') { copyText(tsv(matrix(E, false)), 'Table copied. Paste it into Excel or an email.'); return; }
  if (t.id === 'mrXlsxEv') { downloadXlsx(S.cur); return; }
  if (t.id === 'mrDetBtn') { S.detOpen = !S.detOpen; renderEvent(); return; }
  if (t.id === 'mrDetPrint') { detPrint(E, detKeyOf(E)); return; }
  if (t.id === 'mrDetXlsx') { detDownload(E, detKeyOf(E), 'xlsx'); return; }
  if (t.id === 'mrDetCsv') { detDownload(E, detKeyOf(E), 'csv'); return; }
  if (t.id === 'mrCsv') { const M = matrix(E, false); window.USADX.csv(S.meet.name + ' ' + E.title, M[0], M.slice(1)); return; }
  const d = S.open && E.divers.find(x => x.id === S.open);
  if (d && t.closest('[data-sp]')) { openSync({ event: E.id, diver: d.id.split('+')[0] }); return; }
  if (d && t.closest('[data-cit]')) { setCitizenship(d, t.closest('[data-cit]').dataset.cit); return; }
  if (d && t.closest('[data-corr]')) {
    askReason('Count this result', `${d.name}, ${E.title}, ${d.last.label}. DiveMeets gave no place; this counts the result in lists such as the Trials list.`, async (w, y) => {
      await nq(`INSERT INTO hp_results.result_corrections (meet_id, event_id, result_set_id, diver_id, diver_name, correction, note, changed_by) VALUES ($1,$2,$3,$4,$5,'counts_as_placed',$6,$7)`, [S.meet.id, E.id, d.last.key, d.id.split('+')[0], d.name, y || null, w]);
      await refreshOverlays(); toast('Saved.');
    });
    return;
  }
  if (d && t.closest('[data-uncorr]')) {
    const id = t.closest('[data-uncorr]').dataset.uncorr;
    askReason('Undo correction', 'The result goes back to no place, as published.', async (w) => { await nq('UPDATE hp_results.result_corrections SET removed_at = now(), removed_by = $2 WHERE id = $1', [id, w]); await refreshOverlays(); toast('Correction removed.'); });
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
  const hash = location.hash;
  if (hash === '#vol') show('vol');
  const h = decodeURIComponent((hash || '').replace(/^#m/, ''));
  const start = (h && S.meets.find(m => m.id === h)) || S.meets.find(m => m.cat === 'USA Diving championships');
  if (start) await openMeet(start.id);
  if (hash === '#ask') show('ask'); // after the meet is open: Ask starts on it
  if (hash === '#enter') show('enter');
})();

window.__MR = { S, buildEvents, carryOver, category };
})();
