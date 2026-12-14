/* ============================================================
   Meet Results · Ask

   Questions such as "highest-scoring dive in men's 10m finals" or
   "highest overall 1m". A question is read into plain filters that stay on
   screen (meet, men/women, individual/synchro, board, round, level), so the
   answer always says exactly what it was asked.

   Highest dive   = one dive's score as published (core.dive_sheets, or hand
                    entry from results PDFs).
   Highest total  = the official total as posted (core.result_phases). With
                    "all rounds" each diver's last round counts, so the total
                    is their final official score for the event. Divers with
                    no place (exhibition) are left out of totals.
   ============================================================ */
(function () {
'use strict';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num = (v) => (v === null || v === undefined || v === '') ? null : Number(v);
const f2 = (v) => v == null ? '' : Number(v).toFixed(2);
const nq = (sql, p) => window.NEON.query(sql, (p || []).map(v => v == null ? null : String(v)));
const truthy = (v) => v === true || v === 't' || v === 'true';
const undouble = (v) => { const t = String(v ?? ''); const h = t.length / 2; return t.length % 2 === 0 && t.slice(0, h) === t.slice(h) ? t.slice(0, h) : t; };
const judgesText = (j) => String(j || '').split(/;\s*/).map(x => x.replace(/^J\d+:/, '').trim()).filter(Boolean).join('  ');
const toast = (m) => (window.USAD && window.USAD.toast) ? window.USAD.toast(m) : console.log(m);
const MR = () => (window.__MR && window.__MR.S) || { meets: [] };

const A = {
  q: '', what: 'dive', scope: 'meet', meetId: null, year: 'all', sex: 'all', kind: 'all', board: 'all', round: 'all',
  lvl: 'all', masters: false, vo: 'all', n: 10, rows: null, busy: false, err: null, asked: ''
};

const EXAMPLES = [
  "Highest-scoring dive of men's 10m prelims and finals",
  "Highest-scoring dive of men's 10m finals",
  'Highest-scoring dive of the entire competition',
  'Highest-scoring synchro dive',
  'Highest-scoring individual dive',
  'Highest overall 1m',
  'Highest overall 3m',
  'Highest overall platform, all meets since 2023'
];

/* ---------- Reading a question ---------- */
function parse(text) {
  const t = ' ' + String(text || '').toLowerCase().replace(/[’']/g, "'").replace(/-/g, ' ') + ' ';
  const o = {};
  o.what = /\b(overall|total|totals|final score|meet score|event score|highest score in|best score)\b/.test(t) && !/\bdives?\b/.test(t) ? 'total' : /\bdives?\b/.test(t) ? 'dive' : A.what;
  o.sex = /\b(mixed)\b/.test(t) ? 'Mixed' : /\b(women'?s?|girls?'?|ladies|female)\b/.test(t) ? 'Female' : /\b(men'?s?|boys?'?|male)\b/.test(t) ? 'Male' : 'all';
  o.kind = /\bsynchro|synchronized|synchronised|sync\b/.test(t) ? 'sync' : /\bindividual\b/.test(t) ? 'ind' : 'all';
  o.board = /\b(10 ?m|10 meter|ten meter|platform|tower)\b/.test(t) ? 'Platform' : /\b(3 ?m|3 meter|three meter)\b/.test(t) ? '3m' : /\b(1 ?m|1 meter|one meter)\b/.test(t) ? '1m' : 'all';
  const pre = /\bprelim/.test(t), semi = /\bsemi/.test(t), fin = /\bfinals?\b/.test(t) && !/\bprelims? and finals?\b|\bprelims?\s*(?:&|\+|,)\s*finals?\b/.test(t);
  o.round = /\bprelims? and finals?\b|\bprelims?\s*(?:&|\+|,)\s*finals?\b|\ball rounds\b/.test(t) ? 'all' : semi ? 'Semifinal' : pre && !fin ? 'Prelim' : fin && !pre ? 'Final' : 'all';
  o.vo = /\bvoluntar/.test(t) ? 'V' : /\boptional/.test(t) ? 'O' : 'all';
  o.lvl = /\bgroup a\b/.test(t) ? 'Group A' : /\bgroup b\b/.test(t) ? 'Group B' : /\bgroup c\b/.test(t) ? 'Group C' : /\bgroup d\b/.test(t) ? 'Group D' : /\bsenior\b/.test(t) ? 'Senior' : /\bjunior|age group\b/.test(t) ? 'Junior' : 'all';
  if (/\bmasters\b/.test(t)) o.masters = true;
  const top = t.match(/\btop (\d{1,2})\b/); if (top) o.n = Math.min(100, +top[1]);
  // Where: this meet, a named meet, a year, or every meet.
  const yr = t.match(/\b(202[3-9])\b/);
  const all = /\b(all meets|every meet|any meet|all competitions|ever|of all time|since 2023|across meets|all years)\b/.test(t);
  const named = findMeet(t);
  if (named) { o.scope = 'meet'; o.meetId = named.id; }
  else if (all || (yr && !/\b(this|entire|whole) (competition|meet|championships?)\b/.test(t))) { o.scope = 'all'; o.year = yr && !/since 2023/.test(t) ? +yr[1] : 'all'; }
  else o.scope = 'meet';
  return o;
}
const STOP = new Set(['the', 'of', 'and', 'in', 'at', 'a', 'usa', 'diving', 'what', 'was', 'highest', 'scoring', 'dive', 'dives', 'score', 'overall', 'men', "men's", 'mens', 'women', "women's", 'womens', 'final', 'finals', 'prelim', 'prelims', 'synchro', 'individual', 'meet', 'competition', 'this', 'entire', 'whole', 'top', 'best', 'all', 'platform', '3m', '1m', '10m', 'meter', 'meters', 'by', 'for', 'who', 'had', 'did', 'is', 'since', 'meets', 'scores', 'prelims', 'semis', 'semifinal', 'semifinals', 'round', 'rounds', 'girls', 'boys', 'mixed', 'tower', 'meter', 'one', 'three', 'ten', 'voluntary', 'optional', 'group', 'senior', 'junior', 'any', 'every', 'ever', 'time', 'year', 'scored', 'highest', 'biggest', 'best', 'top']);
function findMeet(t) {
  const words = t.split(/[^a-z0-9]+/).filter(w => w && !STOP.has(w) && w.length > 2);
  const yr = (t.match(/\b(202[3-9])\b/) || [])[1];
  if (!words.filter(w => !/^\d+$/.test(w)).length) return null;
  let best = null, bs = 0;
  for (const m of MR().meets) {
    if (yr && String(m.year) !== yr) continue;
    const nm = (m.name + ' ' + m.year).toLowerCase();
    const sc = words.filter(w => !/^\d+$/.test(w) && nm.includes(w)).length;
    const nWords = words.filter(w => !/^\d+$/.test(w)).length;
    if (sc >= Math.min(2, nWords) && (sc > bs || (sc === bs && best && m.name.length < best.name.length))) { bs = sc; best = m; }
  }
  return best;
}

/* ---------- Data ---------- */
const BOARD_SQL = {
  '1m': `(p.discipline IN ('1m','Synchronized 1m'))`,
  '3m': `(p.discipline IN ('3m','Synchronized 3m') OR (p.discipline = 'Synchronized' AND d_ev ~* '3 ?m'))`,
  Platform: `(p.discipline IN ('Platform','Synchronized Platform') OR (p.discipline = 'Synchronized' AND d_ev ~* 'platform|10 ?m'))`
};
function coreWhere(P, evCol) {
  const w = []; const add = (sql, v) => { P.push(v); w.push(sql.replace('?', '$' + P.length)); };
  const m = curMeet();
  if (A.scope === 'meet') { if (!m || m.src === 'hand') return null; add('p.meet_id::text = ?', m.id); }
  else { w.push('p.meet_year >= 2023'); if (A.year !== 'all') add('p.meet_year = ?', A.year); if (!A.masters) w.push("p.meet_name !~* 'masters'"); }
  if (A.sex !== 'all') add('p.gender = ?', A.sex);
  if (A.kind !== 'all') w.push(A.kind === 'sync' ? 'p.is_synchronized' : 'NOT coalesce(p.is_synchronized, false)');
  if (A.board !== 'all') w.push(BOARD_SQL[A.board].replace(/d_ev/g, evCol));
  if (A.round !== 'all') add('p.round_stage = ?', A.round);
  if (A.lvl === 'Senior') w.push("coalesce(p.age_group, '') !~* 'group'");
  else if (A.lvl === 'Junior') w.push("p.age_group ~* 'group'");
  else if (A.lvl !== 'all') add('p.age_group = ?', A.lvl);
  return w;
}
const ROUND_RANK = "CASE p.round_stage WHEN 'Final' THEN 9 WHEN 'Semifinal' THEN 4 WHEN 'Quarterfinal' THEN 3 WHEN 'Head-To-Head' THEN 2 ELSE 1 END";
async function coreRows() {
  const P = [];
  if (A.what === 'dive') {
    const w = coreWhere(P, 'd.event_name'); if (!w) return [];
    if (A.vo !== 'all') { P.push(A.vo); w.push('d.optional_voluntary = $' + P.length); }
    P.push(A.n);
    const r = await nq(`SELECT p.meet_id::text AS meet_id, p.meet_name, p.meet_year, d.event_name, p.round_stage, p.gender, p.discipline, p.is_synchronized, p.age_group,
        p.diver_id::text AS diver_id, p.diver_name, coalesce(p.diver2_name, sp.partner_name) AS diver2_name, p.team_name, p.place,
        d.dive_order, d.dive_number, d.height, d.dd, d.judges_scores, d.net_score, d.score, d.optional_voluntary
      FROM core.dive_sheets d
      JOIN core.result_phases p ON p.meet_id = d.meet_id AND p.event_id = d.event_id AND p.result_set_id = d.result_set_id AND p.sheet_key = d.sheet_key
      LEFT JOIN hp_results.synchro_partner_resolved sp ON p.diver2_name IS NULL AND sp.meet_id = p.meet_id::text AND sp.event_id = p.event_id::text AND sp.result_set_id = p.result_set_id::text AND sp.diver_id = p.diver_id::text
      WHERE d.score IS NOT NULL AND (d.dd IS NULL OR d.score <= 30 * d.dd + 0.01) AND ${w.join(' AND ')}
      ORDER BY d.score DESC, d.dd DESC LIMIT $${P.length}`, P);
    return r.rows.map(x => ({
      meetId: x.meet_id, meet: x.meet_name, year: num(x.meet_year), event: cleanEv(x.event_name) || evTitle(x), round: x.round_stage, sync: truthy(x.is_synchronized),
      who: x.diver2_name ? x.diver_name + ' / ' + x.diver2_name : x.diver_name, club: x.team_name || '', place: num(x.place),
      order: num(x.dive_order), dive: undouble(x.dive_number), height: undouble(x.height), dd: num(x.dd), judges: judgesText(x.judges_scores),
      net: num(x.net_score), score: num(x.score), vo: x.optional_voluntary || ''
    }));
  }
  const w = coreWhere(P, "''"); if (!w) return [];
  w.push('p.posted_score IS NOT NULL', 'p.place IS NOT NULL');
  P.push(A.n);
  const r = await nq(`SELECT * FROM (
      SELECT DISTINCT ON (p.meet_id, p.event_id, p.diver_id, coalesce(p.diver2_id::text, '')) p.meet_id::text AS meet_id, p.meet_name, p.meet_year, p.event_id, p.round_stage,
        p.gender, p.discipline, p.is_synchronized, p.age_group, p.event_level, p.diver_name, coalesce(p.diver2_name, sp.partner_name) AS diver2_name, p.team_name, p.place,
        p.posted_score, p.phase_score_from_dives, p.phase_dive_count
      FROM core.result_phases p
      LEFT JOIN hp_results.synchro_partner_resolved sp ON p.diver2_name IS NULL AND sp.meet_id = p.meet_id::text AND sp.event_id = p.event_id::text AND sp.result_set_id = p.result_set_id::text AND sp.diver_id = p.diver_id::text
      WHERE ${w.join(' AND ')}
      ORDER BY p.meet_id, p.event_id, p.diver_id, coalesce(p.diver2_id::text, ''), ${ROUND_RANK} DESC) z
    ORDER BY posted_score::numeric DESC LIMIT $${P.length}`, P);
  return r.rows.map(x => ({
    meetId: x.meet_id, meet: x.meet_name, year: num(x.meet_year), event: evTitle(x), round: x.round_stage, sync: truthy(x.is_synchronized),
    who: x.diver2_name ? x.diver_name + ' / ' + x.diver2_name : x.diver_name, club: x.team_name || '', place: num(x.place),
    total: num(x.posted_score), roundScore: num(x.phase_score_from_dives), nd: num(x.phase_dive_count)
  }));
}
const cleanEv = (e) => String(e || '').replace(/\s*\((Prelims?|Semi-?finals?|Finals?|Prelim \/ Quarterfinal)\)\s*$/i, '');
const evTitle = (x) => [x.gender === 'Female' ? 'Women' : x.gender === 'Male' ? 'Men' : x.gender, x.discipline, /Group/.test(x.age_group || '') ? x.age_group : ''].filter(Boolean).join(' ');

/* Meets entered from results PDFs: read and filtered here. */
const hSex = (e) => /mixed/i.test(e) ? 'Mixed' : /women|girls/i.test(e) ? 'Female' : /\bmen\b|boys/i.test(e) ? 'Male' : '';
const hBoard = (e) => /platform|10 ?m/i.test(e) ? 'Platform' : /3 ?m/i.test(e) ? '3m' : /1 ?m/i.test(e) ? '1m' : '';
function handOk(ev, round, meetName) {
  if (A.sex !== 'all' && hSex(ev) !== A.sex) return false;
  if (A.kind !== 'all' && (A.kind === 'sync') !== /synch/i.test(ev)) return false;
  if (A.board !== 'all' && hBoard(ev) !== A.board) return false;
  if (A.round !== 'all' && round !== A.round) return false;
  if (A.lvl === 'Senior' && /group [a-d]/i.test(ev)) return false;
  if ((A.lvl === 'Junior' || /^Group/.test(A.lvl)) && !(A.lvl === 'Junior' ? /group [a-d]/i : new RegExp(A.lvl, 'i')).test(ev)) return false;
  if (!A.masters && /masters/i.test(meetName)) return false;
  return true;
}
async function handRows() {
  const m = curMeet();
  if (A.scope === 'meet' && (!m || m.src !== 'hand')) return [];
  const P = []; let w = 'removed_at IS NULL';
  if (A.scope === 'meet') { P.push(m.name, m.year); w += ' AND meet_name = $1 AND meet_year = $2'; }
  else if (A.year !== 'all') { P.push(A.year); w += ' AND meet_year = $1'; }
  try {
    if (A.what === 'dive') {
      const r = await nq(`SELECT d.meet_name, d.meet_year, d.event_name, d.round_label, d.diver_name, d.dive_order, d.dive_number, d.height, d.dd, d.judges, d.net_score, d.score, d.optional_voluntary,
          (SELECT r.team_name FROM hp_results.manual_results r WHERE r.removed_at IS NULL AND r.meet_name = d.meet_name AND r.meet_year = d.meet_year AND lower(r.diver_name) = lower(d.diver_name) AND r.team_name IS NOT NULL LIMIT 1) AS team_name
        FROM hp_results.manual_dives d WHERE ${w.replace(/\b(removed_at|meet_name|meet_year)\b/g, 'd.$1')} AND d.score IS NOT NULL`, P);
      return r.rows.filter(x => handOk(x.event_name, x.round_label, x.meet_name) && (A.vo === 'all' || x.optional_voluntary === A.vo) && !(num(x.dd) && num(x.score) > 30 * num(x.dd) + 0.01)).map(x => ({
        meetId: 'hand:' + x.meet_year + ':' + x.meet_name, meet: x.meet_name, year: num(x.meet_year), event: x.event_name, round: x.round_label, sync: /synch/i.test(x.event_name),
        who: x.diver_name, club: x.team_name || '', place: null, order: num(x.dive_order), dive: x.dive_number, height: x.height, dd: num(x.dd), judges: judgesText(x.judges),
        net: num(x.net_score), score: num(x.score), vo: x.optional_voluntary || ''
      }));
    }
    const r = await nq(`SELECT meet_name, meet_year, event_name, round_label, round_order, place, diver_name, team_name, round_score, total_score
      FROM hp_results.manual_results WHERE ${w}`, P);
    const best = new Map();
    r.rows.filter(x => handOk(x.event_name, x.round_label, x.meet_name) && /^\d+$/.test(String(x.place || ''))).forEach(x => {
      const k = x.meet_name + '|' + x.meet_year + '|' + x.event_name + '|' + x.diver_name.toLowerCase();
      const o = best.get(k); if (!o || num(x.round_order) > num(o.round_order)) best.set(k, x);
    });
    return [...best.values()].map(x => ({
      meetId: 'hand:' + x.meet_year + ':' + x.meet_name, meet: x.meet_name, year: num(x.meet_year), event: x.event_name, round: x.round_label, sync: /synch/i.test(x.event_name),
      who: x.diver_name, club: x.team_name || '', place: num(x.place), total: num(x.total_score) ?? num(x.round_score), roundScore: num(x.round_score), nd: null
    })).filter(x => x.total != null);
  } catch (e) { return []; }
}
function curMeet() { const S = MR(); return (A.meetId && S.meets.find(m => m.id === A.meetId)) || S.meet || null; }

async function run() {
  A.busy = true; A.err = null; render();
  try {
    const [a, b] = await Promise.all([coreRows(), handRows()]);
    const key = A.what === 'dive' ? 'score' : 'total';
    A.rows = a.concat(b).sort((x, y) => y[key] - x[key]).slice(0, A.n);
  } catch (e) { A.err = e.message; A.rows = null; }
  A.busy = false; render();
}

/* ---------- Saying what was asked ---------- */
function scopeText() {
  if (A.scope === 'meet') { const m = curMeet(); return m ? m.name : 'the meet open in Meet results'; }
  return (A.year === 'all' ? 'all meets since 2023' : 'all ' + A.year + ' meets') + (A.masters ? '' : ', masters left out');
}
function filterText() {
  const sx = { Female: "women's", Male: "men's", Mixed: 'mixed' }[A.sex] || '';
  const bd = { '1m': '1m', '3m': '3m', Platform: 'platform' }[A.board] || '';
  const kd = A.kind === 'sync' ? 'synchro' : A.kind === 'ind' ? 'individual' : '';
  const rd = A.round === 'all' ? '' : A.round.toLowerCase() + 's';
  const lv = A.lvl === 'all' ? '' : A.lvl === 'Senior' ? 'senior and open' : A.lvl === 'Junior' ? 'junior (age group)' : A.lvl;
  const vo = A.vo === 'V' ? 'voluntary' : A.vo === 'O' ? 'optional' : '';
  const parts = [sx, lv, bd, kd, vo].filter(Boolean).join(' ');
  return (parts || (A.what === 'dive' ? 'all events' : 'all events')) + (rd ? ', ' + rd : '');
}
function answerText() {
  const r = A.rows && A.rows[0]; if (!r) return '';
  const where = A.scope === 'all' ? `, ${esc(r.meet)}${String(r.meet).includes(String(r.year)) ? '' : ' ' + r.year}` : '';
  if (A.what === 'dive')
    return `<b>${f2(r.score)}</b>: ${esc(r.dive)}${r.dd != null ? ` (D.D. ${r.dd.toFixed(1)})` : ''} by <b>${esc(r.who)}</b>${r.club ? ` (${esc(r.club)})` : ''}, ${esc(r.event)} ${esc((r.round || '').toLowerCase())}${where}${r.place == null && !r.meetId.startsWith('hand:') ? ' <span class="mr-tag">no place (exhibition)</span>' : ''}.`;
  return `<b>${f2(r.total)}</b>: <b>${esc(r.who)}</b>${r.club ? ` (${esc(r.club)})` : ''}, ${esc(r.event)}, ${r.place != null ? ordinal(r.place) + ' place' : ''} after the ${esc((r.round || '').toLowerCase())}${where}.`;
}
const ordinal = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');

/* ---------- Screen ---------- */
function chips(list, cur, attr) {
  return `<div class="mr-years">${list.map(([k, l]) => `<button type="button" class="mr-chip${String(cur) === String(k) ? ' on' : ''}" data-${attr}="${esc(k)}">${esc(l)}</button>`).join('')}</div>`;
}
function render() {
  const el = $('vAsk'); if (!el) return;
  const m = curMeet(), S = MR();
  const years = [...new Set(S.meets.map(x => x.year))].sort((a, b) => b - a);
  el.innerHTML = `<div class="mr-ask">
    <div><h2 class="mr-vol-t">Ask Meet Results</h2>
      <p class="mr-sub">Ask for the highest-scoring dive or the highest overall score, for one meet or every meet since 2023. The question sets the filters below; change any of them and the answer follows.</p></div>
    <form id="akForm" class="mr-ask-q" autocomplete="off">
      <input id="akQ" class="hp-input" placeholder="e.g. Highest-scoring dive of men's 10m finals" value="${esc(A.q)}" aria-label="Ask a question">
      <button type="submit" class="btn btn-primary">Ask</button>
    </form>
    <div class="mr-ask-ex">${EXAMPLES.map(x => `<button type="button" class="mr-link" data-ex="${esc(x)}">${esc(x)}</button>`).join('')}</div>

    <div class="mr-ask-f">
      <div class="mr-ask-row"><span>Find</span>${chips([['dive', 'Highest dive'], ['total', 'Highest overall score']], A.what, 'w')}</div>
      <div class="mr-ask-row"><span>Where</span>${chips([['meet', 'One meet'], ['all', 'All meets since 2023']], A.scope, 'sc')}
        ${A.scope === 'meet' ? `<select id="akMeet" class="hp-input mr-ask-meet">${S.meets.map(x => `<option value="${esc(x.id)}"${m && m.id === x.id ? ' selected' : ''}>${esc(x.name)}${String(x.name).includes(String(x.year)) ? '' : ' · ' + x.year}</option>`).join('')}</select>`
          : `${chips([['all', 'All years'], ...years.map(y => [y, y])], A.year, 'y')}<label class="mr-check"><input type="checkbox" id="akMasters"${A.masters ? ' checked' : ''}> Include masters</label>`}</div>
      <div class="mr-ask-row"><span>Who</span>${chips([['all', 'Men and women'], ['Male', 'Men'], ['Female', 'Women'], ['Mixed', 'Mixed']], A.sex, 's')}${chips([['all', 'Individual and synchro'], ['ind', 'Individual'], ['sync', 'Synchro']], A.kind, 'k')}</div>
      <div class="mr-ask-row"><span>Board</span>${chips([['all', 'All boards'], ['1m', '1m'], ['3m', '3m'], ['Platform', 'Platform (10m)']], A.board, 'b')}</div>
      <div class="mr-ask-row"><span>Round</span>${chips([['all', 'All rounds'], ['Prelim', 'Prelims'], ['Semifinal', 'Semifinals'], ['Final', 'Finals']], A.round, 'r')}</div>
      <div class="mr-ask-row"><span>Level</span>${chips([['all', 'All levels'], ['Senior', 'Senior and open'], ['Junior', 'Junior (age groups)'], ['Group A', 'Group A'], ['Group B', 'Group B']], A.lvl, 'l')}
        ${A.what === 'dive' ? chips([['all', 'Every dive'], ['V', 'Voluntary only'], ['O', 'Optional only']], A.vo, 'v') : ''}
        ${chips([[10, 'Top 10'], [25, 'Top 25'], [50, 'Top 50']], A.n, 'n')}</div>
    </div>

    <div class="mr-ask-a">
      <div class="mr-ask-h">${A.what === 'dive' ? 'Highest-scoring dive' : 'Highest overall score'} · ${esc(filterText())} · ${esc(scopeText())}</div>
      ${A.busy ? '<div class="mr-loading">Looking…</div>' : A.err ? `<div class="mr-err">${esc(A.err)}</div>` : !A.rows ? '' : !A.rows.length ? `<div class="mr-empty">Nothing on file matches.${A.scope === 'meet' && curMeet() && window.__MR_inProgress && window.__MR_inProgress(curMeet()) ? ' This meet is marked not complete yet, so some events or rounds may not be in.' : ''}</div>` : `<div class="mr-ask-ans">${answerText()}</div>`}
    </div>
    ${A.rows && A.rows.length && !A.busy ? table() : ''}
    ${A.rows && A.rows.length && !A.busy ? `<div class="mr-btns"><button type="button" class="btn btn-sm" id="akCopy">Copy table</button><button type="button" class="btn btn-sm" id="akCsv">CSV</button><button type="button" class="btn btn-sm btn-primary" id="akXlsx">Excel</button></div>` : ''}
    <p class="mr-note">Dive scores and totals are as published. "Overall" is the official total after the diver's last round of the event (with a round picked, the total posted for that round); divers with no place (exhibition) are left out of totals. A dive scoring more than 30 × D.D. (the most a dive can score) is left out; that comes from a local meet's scoring setup. Totals from different formats (for example 5-dive and 6-dive events) are not like for like; the Dives column shows the count where it is on file.</p>
  </div>`;
}
function matrix() {
  if (A.what === 'dive') return [['#', 'Score', 'Dive', 'D.D.', 'Judges', 'Net', 'Diver or pair', 'Club', 'Event', 'Round', 'Dive #', 'V/O', 'Meet', 'Year'],
    ...A.rows.map((r, i) => [i + 1, r.score, r.dive, r.dd, r.judges, r.net, r.who, r.club, r.event, r.round, r.order, r.vo, r.meet, r.year])];
  return [['#', 'Total', 'Diver or pair', 'Club', 'Event', 'After round', 'Place', 'Dives', 'Meet', 'Year'],
    ...A.rows.map((r, i) => [i + 1, r.total, r.who, r.club, r.event, r.round, r.place, r.nd, r.meet, r.year])];
}
function table() {
  const M = matrix(), h = M[0];
  return `<div class="mr-tw mr-vol-tw"><table id="akTable"><thead><tr>${h.map((x, i) => `<th class="${typeof M[1][i] === 'number' || ['Score', 'Total', 'D.D.', 'Net', 'Place', 'Dives', 'Year', '#', 'Dive #'].includes(x) ? '' : 't'}">${esc(x)}</th>`).join('')}</tr></thead><tbody>
    ${A.rows.map((r, i) => `<tr>${M[i + 1].map((v, j) => {
      const hd = h[j]; const t = ['Score', 'Total', 'Net'].includes(hd) ? `<b>${f2(v)}</b>` : hd === 'D.D.' && v != null ? Number(v).toFixed(1) : hd === 'Meet' ? `<a href="#m${esc(encodeURIComponent(r.meetId))}" class="mr-link" data-open="${esc(r.meetId)}">${esc(v)}</a>` : esc(v ?? '');
      return `<td class="${['#', 'Score', 'Total', 'D.D.', 'Net', 'Place', 'Dives', 'Year', 'Dive #'].includes(hd) ? '' : 't'}${hd === 'Judges' ? ' mr-judges' : ''}">${t}</td>`; }).join('')}</tr>`).join('')}
  </tbody></table></div>`;
}
const fileName = () => (A.what === 'dive' ? 'Highest dives' : 'Highest overall scores') + ' ' + filterText().replace(/[^\w ]+/g, ' ').trim();

function wire() {
  const el = $('vAsk');
  el.addEventListener('submit', e => { e.preventDefault(); ask($('akQ').value); });
  el.addEventListener('change', e => {
    if (e.target.id === 'akMeet') { A.meetId = e.target.value; run(); }
    if (e.target.id === 'akMasters') { A.masters = e.target.checked; run(); }
  });
  el.addEventListener('click', async e => {
    const t = e.target, b = (s) => t.closest(s);
    if (b('[data-ex]')) { ask(b('[data-ex]').dataset.ex); return; }
    const set = { w: 'what', sc: 'scope', y: 'year', s: 'sex', k: 'kind', b: 'board', r: 'round', l: 'lvl', v: 'vo', n: 'n' };
    for (const [attr, field] of Object.entries(set)) {
      const x = b('[data-' + attr + ']'); if (x && x.classList.contains('mr-chip')) { let v = x.dataset[attr]; if (field === 'n' || (field === 'year' && v !== 'all')) v = +v; A[field] = v; if (field === 'scope' && v === 'meet' && !A.meetId && MR().meet) A.meetId = MR().meet.id; return run(); }
    }
    if (b('[data-open]')) { e.preventDefault(); if (window.__MR_open) window.__MR_open(b('[data-open]').dataset.open); return; }
    if (t.id === 'akCsv') { const M = matrix(); window.USADX.csv(fileName(), M[0], M.slice(1)); return; }
    if (t.id === 'akXlsx') {
      const M = matrix(), dive = A.what === 'dive';
      await window.USADX.xlsx(fileName(), [{ name: dive ? 'Highest dives' : 'Highest scores', title: (dive ? 'Highest-scoring dives' : 'Highest overall scores') + ': ' + filterText(), subtitle: scopeText(), header: M[0], rows: M.slice(1),
        cols: dive ? [{ w: 5, fmt: 'int' }, { w: 8, fmt: '0.00' }, { w: 8, fmt: 'text' }, { w: 6, fmt: '0.0' }, { w: 34, fmt: 'text' }, { w: 7, fmt: '0.00' }, { w: 32 }, { w: 24 }, { w: 26 }, { w: 10 }, { w: 7, fmt: 'int' }, { w: 5 }, { w: 34 }, { w: 7, fmt: 'int' }]
          : [{ w: 5, fmt: 'int' }, { w: 9, fmt: '0.00' }, { w: 32 }, { w: 24 }, { w: 26 }, { w: 11 }, { w: 7, fmt: 'int' }, { w: 7, fmt: 'int' }, { w: 34 }, { w: 7, fmt: 'int' }],
        notes: ['Scores as published. Overall = official total after the last round of the event; exhibition entries left out of totals.'] }]);
      return;
    }
    if (t.id === 'akCopy') {
      const M = matrix(), txt = M.map(r => r.map(v => v == null ? '' : String(v)).join('\t')).join('\n');
      try { await navigator.clipboard.writeText(txt); toast(`Copied ${M.length - 1} rows.`); } catch (x) { toast('Copy was blocked by the browser.'); }
    }
  });
}
function ask(text) {
  A.q = text; const o = parse(text);
  Object.assign(A, { what: o.what, sex: o.sex, kind: o.kind, board: o.board, round: o.round, vo: o.vo, lvl: o.lvl, scope: o.scope, year: o.year ?? 'all', masters: !!o.masters, n: o.n || A.n });
  if (o.meetId) A.meetId = o.meetId; else if (o.scope === 'meet' && MR().meet) A.meetId = MR().meet.id;
  run();
}

let started = false;
function open() {
  if (!started) { started = true; wire(); }
  if (!A.meetId && MR().meet) A.meetId = MR().meet.id;
  render(); if (!A.rows && !A.busy) run();
}

window.MRAsk = { open, parse, A, ask };
})();
