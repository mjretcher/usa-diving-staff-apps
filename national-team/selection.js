/* ============================================================
   Team Selection — the published criteria applied to official results.
   Views added to the National Team page:
     all        Who has qualified, for what, and where they earned it
     trials     2028 Olympic Trials qualifying list (LA28 Preliminary Notice, amended 24 Nov 2026)
     history    dated history of the Trials list, and every staff change behind it
     criteria   the selection documents on file
   Rules are only those written in the documents (see criteria.js). Anything a
   rule needs that the data cannot show is named on the page, never guessed.
   ============================================================ */
(function () {
'use strict';
const H = window.HPR; const { esc, D } = H;
const $ = (id) => document.getElementById(id);
const ord = (n) => n + (['th', 'st', 'nd', 'rd'][(n % 100 >= 11 && n % 100 <= 13) ? 0 : Math.min(n % 10, 4) % 4] || 'th');
const IND = [['Female', '3m', "Women's 3m"], ['Female', 'Platform', "Women's 10m"], ['Male', '3m', "Men's 3m"], ['Male', 'Platform', "Men's 10m"]];
const IND1 = [['Female', '1m', "Women's 1m"], ['Male', '1m', "Men's 1m"]];
const SYN = [['Female', 'Synchronized 3m', "Women's 3m synchro"], ['Female', 'Synchronized Platform', "Women's 10m synchro"],
  ['Male', 'Synchronized 3m', "Men's 3m synchro"], ['Male', 'Synchronized Platform', "Men's 10m synchro"]];
const CRIT = () => window.MR_CRITERIA || [];
const meetOf = (k) => H.MEETS.find(m => m.key === k);
const S = { lists: null, filter: '', snapshots: null, log: null };

/* Top N counted, eligible units at one meet for one event. */
function topAt(meetKey, g, d, n) {
  const o = H.officialOrder(meetKey, g, d);
  if (!o.held || o.unfinished) return { ...o, q: [] };
  const q = []; const skipped = [];
  for (const u of o.list) {
    if (q.length >= n) break;
    if (!u.counted) continue;
    if (H.notEligible(u.ids)) { skipped.push(u); continue; }
    q.push({ ...u, pos: q.length + 1 });
  }
  return { ...o, q, skipped };
}

function compute() {
  const L = {};
  // 2028 Olympic Trials: top 12 per individual Olympic event, top 3 synchro teams, at each qualifying meet.
  L.trials = { key: 'trials', title: '2028 Olympic Trials', short: 'Olympic Trials', doc: CRIT()[0], events: [] };
  for (const [g, d, label] of IND) L.trials.events.push({ label, sync: false, meets: H.MEETS.map(m => ({ m, ...topAt(m.key, g, d, 12) })) });
  for (const [g, d, label] of SYN) L.trials.events.push({ label, sync: true, meets: H.MEETS.map(m => ({ m, ...topAt(m.key, g, d, 3) })) });
  // 2027 World Cup Series, Stops 1 and 2: 2026 Winter Nationals final results, top 2 eligible per individual event; top synchro team.
  L.wc = { key: 'wc', title: '2027 World Cup, Stops 1 and 2', short: 'World Cup 1–2', doc: CRIT()[1], events: [],
    caveat: 'Each diver must also meet the World Aquatics minimum points at a listed 2026 event; that is not checked here. Ties are broken by the highest single list in the final, then hit consistency; check any tie by hand. A second synchro team is added only within 3% of the first and never below 3rd: shown as "may also qualify".' };
  const W = H.MEETS.find(m => m.key === 'W26');
  for (const [g, d, label] of IND) L.wc.events.push({ label, sync: false, meets: [{ m: W, ...topAt('W26', g, d, 2) }] });
  for (const [g, d, label] of SYN) {
    const t = topAt('W26', g, d, 3);
    if (t.q.length) {
      const win = t.q[0];
      t.q = t.q.filter((u, i) => i === 0 || (i <= 2 && win.posted && u.posted && u.posted / win.posted >= 0.97)).map((u, i) => i === 0 ? u : { ...u, maybe: true });
    }
    L.wc.events.push({ label, sync: true, meets: [{ m: W, ...t }] });
  }
  // 2027 PanAm Aquatics Championships: 2026 Winter Nationals final placements, top 2 eligible per event incl. 1m.
  L.panam = { key: 'panam', title: '2027 PanAm Aquatics Championships', short: 'PanAm Aquatics', doc: CRIT()[2], events: [],
    caveat: 'One event per athlete; open places pass down. A diver who earned two events must choose, so the final team can differ from this list. Junior divers also need the 10m D.D. requirement, and synchro teams follow section 2.3; neither is checked here.' };
  for (const [g, d, label] of [...IND1, ...IND]) L.panam.events.push({ label, sync: false, meets: [{ m: W, ...topAt('W26', g, d, 2) }] });
  return L;
}

/* National Team members, from the National Team page's own model. */
function ntQuals() {
  const M = window.__NT_TEST__ && window.__NT_TEST__.state.model; const SEQ = window.__NT_TEST__ && window.__NT_TEST__.SEQUENCE;
  if (!M) return [];
  return M.members.map(a => ({ id: a.id, name: a.name, items: a.quals.map(q => ({ event: q.ev, text: q.text.replace(' ' + q.ev, '').replace(', ' + q.ev, '') + (q.partner ? ' with ' + q.partner : ''), meet: SEQ[q.mi].name, wip: !!SEQ[q.mi].wip })), through: a.expiry.name }));
}

/* ---------- Who has qualified ---------- */
function people() {
  const P = new Map();
  const add = (id, name, col, item) => { if (!P.has(id)) P.set(id, { id, name, cols: {} }); const p = P.get(id); (p.cols[col] = p.cols[col] || []).push(item); };
  for (const L of Object.values(S.lists)) for (const e of L.events) for (const mm of e.meets) for (const u of mm.q) {
    const partner = (i) => u.names.filter((_, j) => j !== i).join(' / ');
    u.ids.forEach((id, i) => add(id, u.names[i], L.key, { event: e.label, text: `${ord(u.place ?? u.pos)}${u.place == null ? ' (corrected)' : ''}${e.sync ? ' with ' + partner(i) : ''}${u.maybe ? ' · may also qualify (3%)' : ''}`, meet: mm.m.label, wip: mm.m.wip, pos: u.pos }));
  }
  for (const a of ntQuals()) for (const it of a.items) add(a.id, a.name, 'nt', { event: it.event, text: it.text, meet: it.meet, wip: it.wip, through: a.through });
  return [...P.values()].sort((a, b) => a.name.localeCompare(b.name));
}
const COLS = [['trials', '2028 Olympic Trials'], ['nt', 'National Team'], ['wc', '2027 World Cup 1–2'], ['panam', '2027 PanAm Aquatics']];
function renderAll() {
  const ps = people(); const f = S.filter.trim().toLowerCase();
  const list = ps.filter(p => !f || p.name.toLowerCase().includes(f) || Object.values(p.cols).flat().some(i => i.event.toLowerCase().includes(f)));
  const wipMeets = H.MEETS.filter(m => m.wip).map(m => m.label);
  $('selAll').innerHTML = `
    <header class="panel-head panel-head-row"><div><h2>Who has qualified</h2>
      <p>Every athlete who has earned a place under a published selection document, the event, and the meet and finish it came from.</p></div>
      <div class="panel-tools"><span class="nt-soft">${list.length} of ${ps.length} athletes</span>
      <input type="search" id="selFilter" class="hp-input" placeholder="Filter by name or event" aria-label="Filter athletes" value="${esc(S.filter)}" />
      <button type="button" class="btn btn-sm" id="selAllCsv">CSV</button><button type="button" class="btn btn-sm btn-primary" id="selAllXlsx">Excel</button></div></header>
    ${wipMeets.length ? `<div class="sel-wip"><b>${esc(wipMeets.join(', '))} is not complete yet.</b> Places from it are provisional, and events without a final count nobody yet.</div>` : ''}
    <div class="table-wrap"><table class="data-table nt-table sel-table"><thead><tr><th>Athlete</th>${COLS.map(([, l]) => `<th>${esc(l)}</th>`).join('')}</tr></thead><tbody>
    ${list.map(p => `<tr><td class="c-name"><a class="nt-link" href="../athlete-evaluation/#view=passport&a=${encodeURIComponent(p.id)}">${esc(p.name)}</a>${citTag(p.id)}</td>${COLS.map(([k]) => `<td>${(p.cols[k] || []).map(i =>
      `<div class="sel-q"><b>${esc(i.event)}</b> ${esc(i.text)} <span class="nt-soft">· ${esc(i.meet)}${i.wip ? ' (not complete)' : ''}${i.through ? ' · through ' + esc(i.through) : ''}</span></div>`).join('') || '<span class="nt-soft">–</span>'}</td>`).join('')}</tr>`).join('') || '<tr><td colspan="5" class="nt-empty">No athlete matches that filter.</td></tr>'}
    </tbody></table></div>
    <ul class="nt-notes">${['wc', 'panam'].map(k => `<li><b>${esc(S.lists[k].title)}:</b> ${esc(S.lists[k].caveat)}</li>`).join('')}
      <li><b>National Team:</b> the rules and terms are on the National Team tab. <b>Olympic Trials:</b> qualifying position at each meet is on the Olympic Trials tab.</li>
      <li><b>Citizenship</b> is set from the 2026 Winter Nationals staff list. "Not verified" divers are counted; marking one not eligible passes the place down.</li></ul>`;
  $('selFilter').oninput = (e) => { S.filter = e.target.value; const pos = e.target.selectionStart; renderAll(); const el = $('selFilter'); el.focus(); el.setSelectionRange(pos, pos); };
  const allHead = ['Athlete', 'Citizenship', 'Selection', 'Event', 'Earned', 'Meet', 'Meet complete', 'Valid through'];
  const allRows = () => ps.flatMap(p => COLS.flatMap(([k, l]) => (p.cols[k] || []).map(i => [p.name, citWord(p.id), l, i.event, i.text, i.meet, i.wip ? 'no' : 'yes', i.through || ''])));
  $('selAllCsv').onclick = () => USADX.csv('Who has qualified', allHead, allRows());
  $('selAllXlsx').onclick = () => xl('Who has qualified', [{ name: 'Who has qualified', title: 'Who has qualified', subtitle: 'Team Selection · ' + basisLine(), header: allHead, rows: allRows(),
    notes: ['wc', 'panam'].map(k => S.lists[k].title + ': ' + S.lists[k].caveat) },
    ...COLS.map(([k, l]) => ({ name: l, title: l, subtitle: 'Team Selection · ' + basisLine(), header: ['Athlete', 'Citizenship', 'Event', 'Earned', 'Meet', 'Meet complete', 'Valid through'],
      rows: ps.flatMap(p => (p.cols[k] || []).map(i => [p.name, citWord(p.id), i.event, i.text, i.meet, i.wip ? 'no' : 'yes', i.through || ''])) }))]);
}
const citWord = (id) => D.status[id] ? (D.status[id].citizenship === 'us' ? 'U.S. citizen' : 'Not eligible') : 'Not verified';
const basisLine = () => H.MEETS.map(m => m.label + (m.loaded ? (m.wip ? ' (not complete)' : '') : ' (not on file)')).join(', ');
async function xl(name, sheets) { try { await USADX.xlsx(name, sheets); } catch (e) { (window.USAD && USAD.toast ? USAD.toast(e.message) : alert(e.message)); } }
const citTag = (id) => { const st = D.status[id]; return st ? ` <span class="hp-badge ${st.citizenship === 'us' ? 'good' : 'flag'}">${st.citizenship === 'us' ? 'U.S.' : 'not eligible'}</span>` : ''; };

/* ---------- Olympic Trials ---------- */
function trialsCard(e) {
  const units = new Map();
  e.meets.forEach(mm => mm.q.forEach(u => units.set(u.key, u)));
  e.meets.forEach(mm => (mm.skipped || []).forEach(u => { if (!units.has(u.key)) units.set(u.key, { ...u, out: true }); }));
  const best = (k) => Math.min(...e.meets.map(mm => (mm.q.find(u => u.key === k) || {}).pos ?? 99));
  const keys = [...units.keys()].sort((a, b) => best(a) - best(b) || units.get(a).names[0].localeCompare(units.get(b).names[0]));
  const count = keys.filter(k => e.meets.some(mm => mm.q.some(u => u.key === k))).length;
  const note = (mm) => !mm.held ? `${esc(mm.m.label)}: ${e.sync ? 'no synchro results on file.' : 'not on file yet.'}` : mm.unfinished ? `<span class="hp-badge warn">not complete</span> ${esc(mm.m.label)}: no final yet, so nobody counts from it.` : mm.m.src === 'hand' ? `${esc(mm.m.label)}: entered from the official PDFs${mm.m.wip ? ' <span class="hp-badge warn">meet not complete</span>' : ''}.` : '';
  return `<div class="sel-card"><h3>${esc(e.label)} <span class="nt-count">${count}</span></h3>
    ${e.meets.map(note).filter(Boolean).map(t => `<div class="nt-soft sel-note">${t}</div>`).join('')}
    ${keys.length ? `<div class="table-wrap"><table class="data-table nt-table"><thead><tr><th>${e.sync ? 'Team' : 'Diver'}</th>${e.meets.map(mm => `<th class="num">${esc(mm.m.label.replace('2026 ', ''))}</th>`).join('')}<th>Citizenship</th></tr></thead><tbody>
    ${keys.map(k => { const u = units.get(k); const out = u.out || H.notEligible(u.ids);
      return `<tr class="${out ? 'sel-out' : ''}"><td>${esc(u.names.join(' / '))}</td>${e.meets.map(mm => { const x = mm.q.find(v => v.key === k); return `<td class="num">${mm.held && !mm.unfinished ? (x ? x.pos : '–') : ''}</td>`; }).join('')}
        <td>${u.ids.map((id, i) => `<button type="button" class="nt-cit" data-cit="${esc(id)}" data-nm="${esc(u.names[i])}">${D.status[id] ? (D.status[id].citizenship === 'us' ? 'U.S.' : 'Not eligible') : 'Not verified'}</button>`).join('<br>')}</td></tr>`; }).join('')}
    </tbody></table></div>` : ''}</div>`;
}
function renderTrials() {
  const L = S.lists.trials;
  $('selTrials').innerHTML = `<header class="panel-head panel-head-row"><div><h2>2028 Olympic Trials qualifying list</h2>
      <p>From the <a href="${esc(L.doc.u)}" target="_blank" rel="noopener">LA28 Preliminary Notice, amended 24 Nov 2026</a>: at 2026 Nationals and 2026 Winter Nationals, by official final results, the top 12 eligible U.S. citizens in each individual Olympic event and the top 3 eligible U.S. synchro teams in each synchro Olympic event. Numbers are each diver's or team's qualifying position at that meet.</p></div>
      <div class="panel-tools"><button type="button" class="btn btn-sm" id="selTrCsv">CSV</button><button type="button" class="btn btn-sm btn-primary" id="selTrXlsx">Excel</button></div></header>
    <h3 class="nt-h3">Individual events · top 12</h3><div class="sel-cards">${L.events.filter(e => !e.sync).map(trialsCard).join('')}</div>
    <h3 class="nt-h3">Synchro events · top 3 teams</h3><div class="sel-cards">${L.events.filter(e => e.sync).map(trialsCard).join('')}</div>
    <ul class="nt-notes"><li>Exhibition finishes are skipped unless corrected in Meet Results. A synchro team is the pair as entered. Click a citizenship value to change it; changes are kept on the Trials history tab.</li></ul>`;
  const trHead = ['Event', 'Diver or team', ...H.MEETS.map(m => m.label + ' position'), 'Citizenship'];
  const trRows = (evs) => evs.flatMap(e => { const units = new Map(); e.meets.forEach(mm => mm.q.forEach(u => units.set(u.key, u)));
      return [...units.values()].map(u => [e.label, u.names.join(' / '), ...e.meets.map(mm => !mm.held ? 'not held' : mm.unfinished ? 'not complete' : ((mm.q.find(v => v.key === u.key) || {}).pos ?? '')), u.ids.map(citWord).join(' / ')]); });
  $('selTrCsv').onclick = () => USADX.csv('Olympic Trials list', trHead, trRows(L.events));
  $('selTrXlsx').onclick = () => xl('Olympic Trials list', [
    { name: 'Individual', title: '2028 Olympic Trials: individual events (top 12)', subtitle: 'LA28 Preliminary Notice, amended 24 Nov 2026 · ' + basisLine(), header: trHead, rows: trRows(L.events.filter(e => !e.sync)) },
    { name: 'Synchro', title: '2028 Olympic Trials: synchro events (top 3 teams)', subtitle: 'LA28 Preliminary Notice, amended 24 Nov 2026 · ' + basisLine(), header: trHead, rows: trRows(L.events.filter(e => e.sync)) }]);
  $('selTrials').querySelectorAll('[data-cit]').forEach(b => b.onclick = () => {
    const cur = D.status[b.dataset.cit]?.citizenship;
    H.setCitizenship(b.dataset.cit, b.dataset.nm, cur == null ? 'us' : cur === 'us' ? 'not_eligible' : 'clear', refresh);
  });
}

/* ---------- Trials history ---------- */
function trialsContent() {
  const c = {};
  for (const e of S.lists.trials.events) {
    const units = new Map(); e.meets.forEach(mm => mm.q.forEach(u => { const x = units.get(u.key) || { names: u.names, ids: u.ids, meets: {} }; x.meets[mm.m.key] = u.pos; units.set(u.key, x); }));
    c[e.label] = [...units.values()].sort((a, b) => a.names[0].localeCompare(b.names[0]));
  }
  return c;
}
async function hashOf(s) {
  if (window.crypto && crypto.subtle) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }
  let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return String(h);
}
async function snapshot() {
  if (!D.ready) return;
  try {
    const content = trialsContent(); const body = JSON.stringify(content); const h = await hashOf(body);
    const last = await H.nq(`SELECT list_hash, content FROM hp_results.list_snapshots WHERE list_key = 'la28_trials' ORDER BY created_at DESC, id DESC LIMIT 1`);
    if (last.rows[0] && last.rows[0].list_hash === h) return;
    const prev = last.rows[0] ? (typeof last.rows[0].content === 'string' ? JSON.parse(last.rows[0].content) : last.rows[0].content) : {};
    const nm = (u) => u.names.join(' / ');
    const changes = Object.keys(content).map(ev => {
      const a = new Set((prev[ev] || []).map(nm)), b = new Set(content[ev].map(nm));
      return { event: ev, added: [...b].filter(x => !a.has(x)), removed: [...a].filter(x => !b.has(x)) };
    }).filter(x => x.added.length || x.removed.length);
    const basis = H.MEETS.map(m => `${m.label}: ${m.loaded ? (m.src === 'hand' ? 'entered from PDFs' : 'results database') + (m.wip ? ', not complete' : '') : 'not on file'}`).join('; ')
      + `; ${Object.keys(D.status).length} citizenship settings; ${D.corrRows.length} corrections`;
    await H.nq(`INSERT INTO hp_results.list_snapshots (list_key, list_hash, content, changes, basis) VALUES ('la28_trials', $1, $2::jsonb, $3::jsonb, $4)`,
      [h, body, JSON.stringify(last.rows[0] ? changes : [{ event: 'First copy on file', added: [], removed: [] }]), basis]);
    S.snapshots = null;
  } catch (e) { /* snapshot table not there yet */ }
}
async function renderHistory() {
  const V = $('selHistory');
  V.innerHTML = '<div class="nt-loading">Reading the history…</div>';
  try {
    if (!S.snapshots) S.snapshots = (await H.nq(`SELECT id, changes, basis, created_at FROM hp_results.list_snapshots WHERE list_key = 'la28_trials' ORDER BY created_at DESC, id DESC LIMIT 200`)).rows;
    if (!S.log) S.log = (await H.nq(`SELECT action, diver_name, old_value, new_value, note, changed_by, changed_at FROM hp_results.change_log ORDER BY changed_at DESC LIMIT 300`).catch(() => ({ rows: [] }))).rows;
  } catch (e) { V.innerHTML = `<div class="nt-empty">The history is not available yet: ${esc(e.message)}</div>`; return; }
  const when = (t) => { const d = new Date(t); return isNaN(d) ? esc(t) : d.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }); };
  const cit = (v) => v === 'us' ? 'U.S. citizen' : v === 'not_eligible' ? 'not eligible' : 'not verified';
  // Citizenship: the change log once it exists; settings made before it are read from the settings themselves.
  const logged = new Set(S.log.map(l => l.diver_name + '|' + l.new_value));
  const citEv = [...S.log, ...Object.values(D.status).filter(st => !logged.has(st.diver_name + '|' + st.citizenship))
    .map(st => ({ action: 'set', diver_name: st.diver_name, old_value: null, new_value: st.citizenship, note: st.note, changed_by: st.changed_by, changed_at: st.changed_at }))];
  // Many settings made together (one list import) show as one line that opens to the names.
  const batches = new Map();
  for (const l of citEv) { const k = (l.changed_by || '') + '|' + String(l.changed_at || '').slice(0, 16); (batches.get(k) || batches.set(k, []).get(k)).push(l); }
  const events = [
    ...S.snapshots.map(s => ({ t: s.created_at, kind: 'list', s })),
    ...[...batches.values()].flatMap(g => g.length > 3 ? [{ t: g[0].changed_at, kind: 'batch', g }] : g.map(l => ({ t: l.changed_at, kind: 'cit', l }))),
    ...D.corrRows.map(c => ({ t: c.changed_at, kind: 'corr', c })),
  ].sort((a, b) => new Date(b.t) - new Date(a.t));
  const batchRow = (g) => { const n = (v) => g.filter(l => l.new_value === v).length;
    return `<tr><td class="sel-when">${when(g[0].changed_at)}</td><td><details><summary>Citizenship set for <b>${g.length} divers</b>: ${n('us')} U.S. citizen, ${n('not_eligible')} not eligible</summary>
      <div class="sel-batch">${g.slice().sort((a, b) => a.diver_name.localeCompare(b.diver_name)).map(l => `<div><b>${esc(l.diver_name)}</b> ${esc(cit(l.new_value))} <span class="nt-soft">${esc(l.note || '')}</span></div>`).join('')}</div></details></td>
      <td class="nt-soft">${esc(g[0].changed_by || 'staff')}</td></tr>`; };
  V.innerHTML = `<header class="panel-head"><h2>Trials list history</h2>
      <p>A dated copy of the Olympic Trials list is kept each time it changes, with who moved in or out and what the list was computed from. Staff changes behind it (citizenship, corrected exhibition finishes) are listed with who made them and why.</p></header>
    <div class="table-wrap"><table class="data-table nt-table"><thead><tr><th>When</th><th>What changed</th><th>Why</th></tr></thead><tbody>
    ${events.map(x => x.kind === 'list' ? (() => { const ch = typeof x.s.changes === 'string' ? JSON.parse(x.s.changes) : (x.s.changes || []);
        return `<tr><td class="sel-when">${when(x.t)}</td><td>${ch.map(c => c.added.length || c.removed.length ? `<div><b>${esc(c.event)}</b>${c.added.length ? ` in: ${esc(c.added.join(', '))}` : ''}${c.removed.length ? ` <span class="sel-outtxt">out: ${esc(c.removed.join(', '))}</span>` : ''}</div>` : `<div>${esc(c.event)}</div>`).join('') || '<span class="nt-soft">no change in who is on the list</span>'}</td><td class="nt-soft">List recomputed from ${esc(x.s.basis || '')}</td></tr>`; })()
      : x.kind === 'batch' ? batchRow(x.g)
      : x.kind === 'cit' ? `<tr><td class="sel-when">${when(x.t)}</td><td>Citizenship: <b>${esc(x.l.diver_name)}</b> ${esc(cit(x.l.old_value))} → ${esc(cit(x.l.new_value))}</td><td class="nt-soft">${esc(x.l.changed_by || 'staff')}${x.l.note ? ': ' + esc(x.l.note) : ''}</td></tr>`
      : `<tr><td class="sel-when">${when(x.t)}</td><td>Exhibition finish counted: <b>${esc(x.c.diver_name)}</b> (meet ${esc(x.c.meet_id)})</td><td class="nt-soft">${esc(x.c.changed_by || 'staff')}${x.c.note ? ': ' + esc(x.c.note) : ''}</td></tr>`).join('') || '<tr><td colspan="3" class="nt-empty">No copies on file yet. The first is saved the next time the list is opened.</td></tr>'}
    </tbody></table></div>`;
}

/* ---------- Criteria on file ---------- */
function renderCriteria() {
  const calc = { trials: 'Computed: Olympic Trials tab', wc: 'Computed: Who has qualified', panam: 'Computed: Who has qualified' };
  const nt = { t: 'National Team Selection Criteria', d: 'FINAL 2025', st: 'Final', calc: 'Computed: National Team tab', u: '', r: ['Automatic: 1st to 4th in an individual Olympic event (3m, 10m) at Nationals or Winter Nationals.', 'Consistent: 5th to 7th in the same event at two meets within the rolling four-meet window.', 'Synchro: the winning team, plus any team within 3% of the winner.', 'Term: one year from the last qualifying result.'] };
  const docs = [CRIT()[0] && { ...CRIT()[0], calc: calc.trials }, nt, CRIT()[1] && { ...CRIT()[1], calc: calc.wc }, CRIT()[2] && { ...CRIT()[2], calc: calc.panam }, ...CRIT().slice(3)].filter(Boolean);
  $('selCriteria').innerHTML = `<header class="panel-head"><h2>Selection criteria on file</h2>
      <p>Read from the <a href="https://usadiving.org/events/international-team-selection-procedures" target="_blank" rel="noopener">USA Diving International Team Selection Procedures page</a> on 13 Dec 2026. The documents are the authority; these are summaries. A list is computed only from a rule written in a document; discretionary factors are listed, never scored.</p></header>
    <div class="sel-cards">${docs.map(c => `<div class="sel-card"><h3>${esc(c.t)}</h3><div class="nt-soft">${esc(c.d)} · ${esc(c.st)}</div>
      <div class="sel-calc">${esc(c.calc)}</div><ul>${c.r.map(x => `<li>${esc(x)}</li>`).join('')}</ul>${c.u ? `<a class="nt-link" href="${esc(c.u)}" target="_blank" rel="noopener">Published document</a>` : ''}</div>`).join('')}</div>`;
}

async function refresh() {
  S.lists = compute(); renderAll(); renderTrials(); renderCriteria();
  await snapshot();
  if (!$('selHistory').closest('.nt-view').hidden) renderHistory();
}
async function boot() {
  ['selAll', 'selTrials', 'selCriteria'].forEach(id => { $(id).innerHTML = '<div class="nt-loading">Reading official results…</div>'; });
  try {
    await H.loadOverlays(); await H.loadRows();
    // wait for the National Team model so its members appear in Who has qualified
    for (let i = 0; i < 100 && !(window.__NT_TEST__ && window.__NT_TEST__.state.model); i++) await new Promise(r => setTimeout(r, 100));
    await refresh();
  } catch (e) { $('selAll').innerHTML = `<div class="nt-empty">Could not read the results: ${esc(e.message || e)}</div>`; }
  document.querySelectorAll('#ntViews .hp-tab').forEach(b => b.addEventListener('click', () => { if (b.dataset.view === 'history') renderHistory(); }));
  if (/view=history/.test(location.hash)) renderHistory();
}
window.__SEL = { S, compute, refresh };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
