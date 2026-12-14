/* ============================================================
   shared/hp-results-data.js — official results for the qualifying meets,
   shared by Team Selection (national-team/) and Meet Results.

   One normalized row per diver (or synchro pair) per round, from:
     core.result_phases            meets the DiveMeets crawler has loaded
     hp_results.manual_results     meets typed in from the official PDFs,
                                   used only when the crawler has not loaded
                                   that meet yet (matched by meet name)
   plus the staff overlays every list must respect:
     hp_results.athlete_status       citizenship set by staff
     hp_results.result_corrections   "count this result" for a wrongly
                                     unplaced (exhibition) finish
     hp_results.meet_status          meet marked not complete yet

   Nothing here decides who qualifies; the pages apply the written rules.
   ============================================================ */
(function () {
'use strict';

const nq = (sql, params) => window.NEON.query(sql, (params || []).map(p => p == null ? null : String(p)));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (v) => (v === null || v === undefined || v === '') ? null : Number(v);
const normName = (n) => String(n || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z]/g, '');
const ROUND_RANK = { 'Prelim': 1, 'Head-To-Head': 2, 'Quarterfinal': 3, 'Semifinal': 4, 'Final': 9 };

// The domestic selection meets. `hand` matches the name a hand-entered copy is saved under.
const MEETS = [
  { key: 'N26', group: 'USA Diving Nationals', year: 2026, label: '2026 Nationals', hand: /^2026 USA Diving (Summer )?National(s| Championships)$/i },
  { key: 'W26', group: 'USA Diving Winter Nationals', year: 2026, label: '2026 Winter Nationals', hand: /^2026 USA Diving Winter National(s| Championships)$/i },
];

// "Senior Women 3m", "Synchronized Men Platform" -> gender / discipline
function parseEvent(ev) {
  const e = String(ev || ''); const sync = /synchro/i.test(e);
  const gender = /\b(women|girls|female)\b/i.test(e) ? 'Female' : /\b(men|boys|male)\b/i.test(e) ? 'Male' : null;
  const base = /platform|10m|\b10\b/i.test(e) ? 'Platform' : /3m|3 m/i.test(e) ? '3m' : /1m|1 m/i.test(e) ? '1m' : null;
  return { gender, discipline: base && (sync ? 'Synchronized ' + base : base), sync, senior: !/junior|\b1[0-9]-|age group/i.test(e) };
}

const D = { status: {}, corr: new Set(), corrRows: [], meetStatus: {}, ready: true, rows: null, meets: MEETS };

async function loadOverlays() {
  D.status = {}; D.corr = new Set(); D.meetStatus = {};
  try {
    const [st, co, ms] = await Promise.all([
      nq(`SELECT diver_id, diver_name, citizenship, note, changed_by, changed_at FROM hp_results.athlete_status`),
      nq(`SELECT meet_id, event_id, result_set_id, diver_id, diver_name, note, changed_by, changed_at FROM hp_results.result_corrections WHERE removed_at IS NULL`),
      nq(`SELECT meet_name, meet_year, status, note, changed_at FROM hp_results.meet_status`)]);
    st.rows.forEach(r => { D.status[String(r.diver_id)] = r; });
    D.corrRows = co.rows;
    co.rows.forEach(r => D.corr.add([r.meet_id, r.event_id, r.result_set_id, r.diver_id].join('|')));
    ms.rows.forEach(r => { D.meetStatus[r.meet_year + '|' + r.meet_name] = r; });
  } catch (e) { D.ready = false; }
}

/* Rows for the selection meets: every round, senior 1m / 3m / platform and synchro. */
let _rowsP = null, _ovP = null;
function loadRows() { return _rowsP || (_rowsP = (_ovP || (_ovP = loadOverlays())).then(loadRowsNow)); }
async function loadRowsNow() {
  const groups = MEETS.map(m => m.group), years = [...new Set(MEETS.map(m => m.year))];
  const r = await nq(`SELECT meet_id, meet_name, competition_group, meet_year, event_id, result_set_id, round_stage, diver_id, diver_name, diver2_id, diver2_name,
      team_name, place, posted_score, phase_score_from_dives, gender, discipline, is_synchronized
    FROM core.result_phases WHERE meet_year = ANY($1::int[]) AND competition_group = ANY($2::text[])
      AND discipline IN ('1m','3m','Platform','Synchronized 3m','Synchronized Platform') AND event_level IN ('Senior','Senior/Open')`,
    ['{' + years.join(',') + '}', '{' + groups.map(g => '"' + g + '"').join(',') + '}']);
  const rows = [];
  for (const x of r.rows) {
    const m = MEETS.find(mm => mm.group === x.competition_group && mm.year === num(x.meet_year)); if (!m) continue;
    rows.push({ src: 'neon', meet: m.key, meetId: String(x.meet_id), meetName: x.meet_name, eventId: String(x.event_id), rs: String(x.result_set_id),
      round: x.round_stage, rank: ROUND_RANK[x.round_stage] || 5, id: String(x.diver_id), name: x.diver_name,
      id2: x.diver2_id ? String(x.diver2_id) : null, name2: x.diver2_name || null, team: x.team_name || '',
      place: num(x.place), posted: num(x.posted_score), gender: x.gender, discipline: x.discipline,
      sync: x.is_synchronized === true || x.is_synchronized === 't' || /^Synchro/.test(x.discipline || '') });
  }
  await fillSyncPartners(rows, x => !!x.sync && !x.name2 && !/\//.test(x.name || ''), (x, p) => { x.id2 = p.partner_id || ('name:' + normName(p.partner_name)); x.name2 = p.partner_name; });
  // A hand-entered diver takes the database id of the same name, so one person is one person across meets.
  const idByName = {}; rows.forEach(x => { idByName[normName(x.name)] = x.id; if (x.id2) idByName[normName(x.name2)] = x.id2; });
  const hid = (n) => idByName[normName(n)] || ('name:' + normName(n));
  // Names not seen at these meets: take the database id when exactly one diver has that name.
  const lookupMissing = async (names) => {
    const miss = [...new Set(names.map(normName))].filter(k => k && !idByName[k]);
    if (!miss.length) return;
    try {
      const r = await nq(`SELECT lower(regexp_replace(diver_name, '[^A-Za-z]', '', 'g')) AS k, array_agg(DISTINCT diver_id::text) AS ids
        FROM core.result_phases WHERE lower(regexp_replace(diver_name, '[^A-Za-z]', '', 'g')) = ANY($1::text[]) GROUP BY 1`, ['{' + miss.join(',') + '}']);
      for (const x of r.rows) { const ids = Array.isArray(x.ids) ? x.ids : String(x.ids).replace(/[{}]/g, '').split(','); if (ids.length === 1) idByName[x.k] = ids[0]; }
    } catch (e) { /* leave as name ids */ }
  };
  const loaded = new Set(rows.map(x => x.meet));
  try {
    const hm = await nq(`SELECT DISTINCT meet_name, meet_year FROM hp_results.manual_results WHERE removed_at IS NULL`);
    for (const h of hm.rows) {
      const m = MEETS.find(mm => mm.year === num(h.meet_year) && mm.hand.test(h.meet_name)); if (!m || loaded.has(m.key)) continue;
      m.handName = h.meet_name;
      const hr = await nq(`SELECT event_name, round_label, round_order, place, diver_name, team_name, round_score, total_score
        FROM hp_results.manual_results WHERE removed_at IS NULL AND meet_name = $1 AND meet_year = $2`, [h.meet_name, h.meet_year]);
      await lookupMissing(hr.rows.flatMap(x => String(x.diver_name).split(/\s*[\/&]\s*/)));
      for (const x of hr.rows) {
        const pe = parseEvent(x.event_name); if (!pe.gender || !pe.discipline || !pe.senior) continue;
        const [n1, n2] = pe.sync ? String(x.diver_name).split(/\s*[\/&]\s*/) : [x.diver_name, null];
        rows.push({ src: 'hand', meet: m.key, meetId: 'hand:' + h.meet_year + ':' + h.meet_name, meetName: h.meet_name, eventId: x.event_name, rs: String(x.round_order),
          round: x.round_label, rank: ROUND_RANK[x.round_label] || 5, id: hid(n1), name: n1, id2: n2 ? hid(n2) : null, name2: n2 || null, team: x.team_name || '',
          place: /^\d+$/.test(String(x.place || '')) ? num(x.place) : null, posted: num(x.total_score ?? x.round_score),
          gender: pe.gender, discipline: pe.discipline, sync: pe.sync });
      }
    }
  } catch (e) { /* hand tables not there */ }
  for (const m of MEETS) {
    const name = m.handName || (rows.find(x => x.meet === m.key) || {}).meetName;
    const st = name && D.meetStatus[m.year + '|' + name];
    m.loaded = rows.some(x => x.meet === m.key); m.src = m.handName && m.loaded ? 'hand' : m.loaded ? 'neon' : null;
    m.wip = st ? st.status === 'in_progress' : false; m.name = name || m.label;
  }
  D.rows = rows;
  return rows;
}

/* Official result of one event at one meet: each unit's furthest round, in official order.
   A unit is a diver, or a synchro pair. Returns null when the event has no final yet. */
function officialOrder(meetKey, gender, discipline) {
  const rows = D.rows.filter(x => x.meet === meetKey && x.gender === gender && x.discipline === discipline);
  if (!rows.length) return { held: false, list: [] };
  const top = Math.max(...rows.map(x => x.rank));
  if (top < ROUND_RANK.Final) return { held: true, unfinished: true, list: [] };
  const unit = (x) => x.id2 ? [x.id, x.id2].sort().join('+') : x.id;
  const by = new Map();
  for (const x of rows) { const k = unit(x); const p = by.get(k); if (!p || x.rank > p.rank) by.set(k, x); }
  const list = [...by.entries()].map(([k, x]) => ({ key: k, ...x, ids: x.id2 ? [x.id, x.id2] : [x.id], names: [x.name, x.name2].filter(Boolean),
    counted: x.place != null || D.corr.has([x.meetId, x.eventId, x.rs, x.id].join('|')), corrected: x.place == null && D.corr.has([x.meetId, x.eventId, x.rs, x.id].join('|')) }));
  list.sort((a, b) => b.rank - a.rank
    || (a.place != null && b.place != null ? a.place - b.place : (a.place != null ? -1 : b.place != null ? 1 : 0))
    || (b.posted ?? 0) - (a.posted ?? 0));
  return { held: true, list };
}
const notEligible = (ids) => ids.some(i => D.status[i]?.citizenship === 'not_eligible');

/* ---------- who / why dialog, citizenship ---------- */
function ensureDialog() {
  let el = document.getElementById('hprDialog'); if (el) return el;
  const css = document.createElement('style');
  css.textContent = `.hpr-dialog{position:fixed;inset:0;z-index:300;background:rgba(13,16,64,.45);display:flex;align-items:center;justify-content:center;padding:16px}
.hpr-dialog[hidden]{display:none}.hpr-dlg{background:#fff;border-radius:12px;box-shadow:0 20px 50px rgba(0,0,0,.25);padding:18px 20px;width:min(440px,100%);display:flex;flex-direction:column;gap:10px}
.hpr-dlg h3{font:700 20px/1.1 var(--font-display);text-transform:uppercase;color:var(--brand-blue);margin:0}.hpr-dlg p{font:400 12.5px/1.45 var(--font-ui);color:var(--ink-3);margin:0}
.hpr-dlg label{display:flex;flex-direction:column;gap:4px;font:600 12px/1.2 var(--font-ui);color:var(--ink-2)}.hpr-dlg .hpr-btns{display:flex;gap:6px;justify-content:flex-end}`;
  document.head.appendChild(css);
  el = document.createElement('div'); el.id = 'hprDialog'; el.className = 'hpr-dialog'; el.hidden = true;
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); document.body.appendChild(el);
  return el;
}
function askReason(title, help, cb) {
  let who = ''; try { who = localStorage.getItem('mr_name') || ''; } catch (e) {}
  const el = ensureDialog();
  el.innerHTML = `<div class="hpr-dlg"><h3>${esc(title)}</h3><p>${esc(help)}</p>
    <label>Your name<input id="hprWho" class="hp-input" value="${esc(who)}" autocomplete="name"></label>
    <label>Reason or source<input id="hprWhy" class="hp-input" placeholder="e.g. confirmed U.S. passport on file"></label>
    <div class="hpr-btns"><button type="button" class="btn btn-sm" id="hprCancel">Cancel</button><button type="button" class="btn btn-sm btn-primary" id="hprOk">Save</button></div></div>`;
  el.hidden = false; document.getElementById('hprWho').focus();
  document.getElementById('hprCancel').onclick = () => { el.hidden = true; };
  document.getElementById('hprOk').onclick = async () => {
    const w = document.getElementById('hprWho').value.trim(), y = document.getElementById('hprWhy').value.trim();
    if (!w) { document.getElementById('hprWho').focus(); return; }
    try { localStorage.setItem('mr_name', w); } catch (e) {}
    document.getElementById('hprOk').disabled = true;
    try { await cb(w, y); el.hidden = true; } catch (e) { document.getElementById('hprOk').disabled = false; (window.toast || alert)('Could not save: ' + e.message); }
  };
}
function setCitizenship(id, name, v, done) {
  if (v === 'clear') {
    askReason('Clear citizenship', `Set ${name} back to not verified.`, async () => { await nq('DELETE FROM hp_results.athlete_status WHERE diver_id = $1', [id]); await loadOverlays(); done && done(); });
    return;
  }
  askReason(v === 'us' ? 'Mark U.S. citizen' : 'Mark not eligible', `Applies to ${name} at every meet. Recorded with your name and the time.`, async (w, y) => {
    await nq(`INSERT INTO hp_results.athlete_status (diver_id, diver_name, citizenship, note, changed_by, changed_at) VALUES ($1,$2,$3,$4,$5, now())
      ON CONFLICT (diver_id) DO UPDATE SET diver_name = EXCLUDED.diver_name, citizenship = EXCLUDED.citizenship, note = EXCLUDED.note, changed_by = EXCLUDED.changed_by, changed_at = now()`, [id, name, v, y || null, w]);
    await loadOverlays(); done && done();
  });
}

/* Synchro pairs scraped with one diver (before Aug 2026): the partner from the published results
   or a staff confirmation (view hp_results.synchro_partner_resolved; Meet Results confirms them).
   rows need meetId, eventId, rs, id. */
async function fillSyncPartners(rows, needs, set) {
  const miss = rows.filter(needs); if (!miss.length) return;
  const ids = [...new Set(miss.map(x => x.meetId))];
  let res = [];
  try { res = (await nq(`SELECT meet_id, event_id, result_set_id, diver_id, partner_name, partner_id, partner_team, how FROM hp_results.synchro_partner_resolved WHERE meet_id = ANY($1::text[])`, ['{' + ids.join(',') + '}'])).rows; } catch (e) { return; }
  const k = {}, ke = {};
  res.forEach(p => { k[[p.meet_id, p.event_id, p.result_set_id, p.diver_id].join('|')] = p; if (p.how === 'staff') ke[[p.meet_id, p.event_id, p.diver_id].join('|')] = p; });
  miss.forEach(x => { const p = k[[x.meetId, x.eventId, x.rs, x.id].join('|')] || ke[[x.meetId, x.eventId, x.id].join('|')]; if (p) set(x, p); });
}

window.HPR = { fillSyncPartners, nq, esc, num, normName, ROUND_RANK, MEETS, D, parseEvent, loadOverlays, loadRows, officialOrder, notEligible, askReason, setCitizenship };
})();
