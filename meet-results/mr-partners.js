/* ============================================================
   Meet Results · Synchro partners

   Until Aug 2026 the DiveMeets scrape kept only the first diver of each
   synchro pair. The partner is filled back in from:
   1. a staff confirmation (hp_results.synchro_partners), else
   2. the published results (core.event_results lists both divers of a pair
      with the same place and score): view hp_results.synchro_partner_resolved.
   Pairs that neither covers are listed for staff to confirm, with the
   partner each diver has dived with at other meets suggested first.
   ============================================================ */
(function () {
'use strict';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const nq = (sql, p) => window.NEON.query(sql, (p || []).map(v => v == null ? null : String(v)));
const toast = (m) => (window.USAD && window.USAD.toast) ? window.USAD.toast(m) : console.log(m);
const truthy = (v) => v === true || v === 't' || v === 'true';
const needs = (r) => truthy(r.is_synchronized) && !r.diver2_name && !/\//.test(r.diver_name || '');
const SPLIT = (v) => '{' + v.map(x => '"' + String(x).replace(/"/g, '') + '"').join(',') + '}';

/* Fill the partner into one meet's result_phases rows (in place). Returns how many pairs still have one diver. */
async function apply(rows, meetId) {
  const miss = rows.filter(needs); if (!miss.length) return 0;
  let res = [];
  try { res = (await nq(`SELECT event_id, result_set_id, diver_id, partner_name, partner_id, partner_team, how FROM hp_results.synchro_partner_resolved WHERE meet_id = $1`, [meetId])).rows; } catch (e) { return 0; }
  const byRound = {}, byEvent = {};
  res.forEach(x => { byRound[x.event_id + '|' + x.result_set_id + '|' + x.diver_id] = x; byEvent[x.event_id + '|' + x.diver_id] = byEvent[x.event_id + '|' + x.diver_id] || x; });
  const left = new Set();
  for (const r of miss) {
    const x = byRound[r.event_id + '|' + r.result_set_id + '|' + r.diver_id] || (byEvent[r.event_id + '|' + r.diver_id] && byEvent[r.event_id + '|' + r.diver_id].how === 'staff' ? byEvent[r.event_id + '|' + r.diver_id] : null);
    if (!x) { left.add(r.event_id + '|' + r.diver_id); continue; }
    r.diver2_name = x.partner_name; r.diver2_id = x.partner_id || ('name:' + x.partner_name.toLowerCase()); r.team2_name = x.partner_team || null; r.partnerHow = x.how;
  }
  return left.size;
}

/* Fill partners into rows from many meets (Voluntary dives). rows: { meetId, eventId, rs, diverId, ... }; set fn(row, partner) */
async function applyMany(rows, set) {
  let res = [];
  try { res = (await nq(`SELECT meet_id, event_id, result_set_id, diver_id, partner_name, partner_team, how FROM hp_results.synchro_partner_resolved`)).rows; } catch (e) { return; }
  const k = {}, ke = {};
  res.forEach(x => { k[[x.meet_id, x.event_id, x.result_set_id, x.diver_id].join('|')] = x; if (x.how === 'staff') ke[[x.meet_id, x.event_id, x.diver_id].join('|')] = x; });
  rows.forEach(r => { const x = k[[r.meetId, r.eventId, r.rs, r.diverId].join('|')] || ke[[r.meetId, r.eventId, r.diverId].join('|')]; if (x) set(r, x); });
}

/* ---------- Pairs to confirm ---------- */
const P = { list: null, sugg: {}, pick: {}, other: {}, scope: 'usa', meetId: null, el: null, at: {} };

async function loadPending() {
  const where = P.meetId ? 'AND p.meet_id::text = $1' + (P.force ? ' AND p.event_id::text = $2 AND p.diver_id::text = $3' : '') : `AND p.meet_year >= 2023 ${P.scope === 'usa' ? "AND p.competition_family = 'USA Diving' AND p.meet_name !~* 'masters'" : ''}`;
  const r = await nq(`SELECT p.meet_id::text AS meet_id, max(p.meet_name) AS meet_name, max(p.meet_year) AS meet_year, p.event_id::text AS event_id,
      max(p.gender) AS gender, max(p.discipline) AS discipline, max(p.age_group) AS age_group, p.diver_id::text AS diver_id, max(p.diver_name) AS diver_name,
      max(p.team_name) AS team_name, min(p.place) AS place, string_agg(DISTINCT p.round_stage, ', ') AS rounds
    FROM core.result_phases p
    WHERE p.is_synchronized AND p.diver2_name IS NULL AND p.diver_name NOT LIKE '%/%' ${where}
      ${P.force ? '' : 'AND NOT EXISTS (SELECT 1 FROM hp_results.synchro_partner_resolved s WHERE s.meet_id = p.meet_id::text AND s.event_id = p.event_id::text AND s.diver_id = p.diver_id::text)'}
    GROUP BY p.meet_id, p.event_id, p.diver_id
    ORDER BY 3 DESC, 2, 5, 6, min(p.place) NULLS LAST`, P.meetId ? (P.force ? [P.meetId, P.force.event, P.force.diver] : [P.meetId]) : []);
  P.list = r.rows;
  const ids = [...new Set(P.list.map(x => x.diver_id))];
  P.sugg = {};
  if (ids.length) {
    const s = await nq(`WITH pr AS (
        SELECT diver_id::text AS a, diver2_id::text AS bid, diver2_name AS b, team2_name AS bt, meet_name AS m, meet_year AS y, gender AS g FROM core.result_phases WHERE diver2_name IS NOT NULL AND diver_id::text = ANY($1::text[])
        UNION ALL SELECT diver2_id::text, diver_id::text, diver_name, team_name, meet_name, meet_year, gender FROM core.result_phases WHERE diver2_id::text = ANY($1::text[])
        UNION ALL SELECT l.diver_id_dm, pa.diver_id_dm, trim(coalesce(pa.diver_first,'') || ' ' || coalesce(pa.diver_last,'')), pa.team_name, l.meet_name, l.year,
            CASE WHEN l.gender IN ('Women','Girls') THEN 'Female' WHEN l.gender IN ('Men','Boys') THEN 'Male' ELSE l.gender END
          FROM core.event_results l JOIN core.event_results pa ON pa.meet_id_dm = l.meet_id_dm AND pa.is_synchro AND pa.event_name = l.event_name AND pa.round = l.round
            AND pa.score = l.score AND pa.place IS NOT DISTINCT FROM l.place AND pa.diver_id_dm <> l.diver_id_dm
          WHERE l.is_synchro AND l.diver_id_dm = ANY($1::text[])
        UNION ALL SELECT diver_id, partner_id, partner_name, partner_team, 'confirmed by staff', NULL, NULL FROM hp_results.synchro_partners WHERE removed_at IS NULL AND diver_id = ANY($1::text[]))
      SELECT a, bid, b, g, max(bt) AS bt, count(DISTINCT m) AS n, array_agg(DISTINCT y) FILTER (WHERE y IS NOT NULL) AS ys, max(y) AS y, (array_agg(m ORDER BY y DESC NULLS LAST))[1] AS m
        FROM pr WHERE b IS NOT NULL AND b <> '' GROUP BY a, bid, b, g`, [SPLIT(ids)]);
    s.rows.forEach(x => { (P.sugg[x.a] = P.sugg[x.a] || []).push(x); });
  }
  // Per pair: only partners from the same men's / women's / mixed synchro, never a diver who leads
  // another pair in the same event, nearest season first. Preselected only when they dived
  // together within a season of this meet.
  const leads = {}; P.list.forEach(x => { (leads[x.meet_id + '|' + x.event_id] = leads[x.meet_id + '|' + x.event_id] || new Set()).add(x.diver_id); });
  P.list.forEach(x => {
    const yr = +x.meet_year, L = leads[x.meet_id + '|' + x.event_id];
    const gap = (s) => { const ys = String(s.ys || '').replace(/[{}]/g, '').split(',').filter(Boolean).map(Number); return ys.length ? Math.min(...ys.map(y => Math.abs(y - yr))) : 9; };
    x.sugg = (P.sugg[x.diver_id] || []).filter(s => (!s.g || !x.gender || s.g === x.gender) && !(s.bid && (L.has(String(s.bid)) || String(s.bid) === x.diver_id)))
      .map(s => ({ ...s, gap: gap(s) })).sort((a, b) => a.gap - b.gap || +b.n - +a.n);
    const k = key(x); if (!(k in P.pick)) P.pick[k] = x.sugg[0] && x.sugg[0].gap <= 1 ? 0 : '';
  });
  // One diver cannot be picked for two pairs in the same event: leave both for staff to choose.
  const seen = {};
  P.list.forEach(x => { const pk = P.pick[key(x)]; if (pk === '' || pk === 'other' || pk == null) return; const b = x.sugg[pk].b.toLowerCase(), e = x.meet_id + '|' + x.event_id + '|' + b; (seen[e] = seen[e] || []).push(x); });
  Object.values(seen).forEach(xs => { if (xs.length > 1) xs.forEach(x => { P.pick[key(x)] = ''; }); });
}
const key = (x) => x.meet_id + '|' + x.event_id + '|' + x.diver_id;
const evName = (x) => [x.gender === 'Female' ? 'Women' : x.gender === 'Male' ? 'Men' : x.gender, x.discipline, /Group/.test(x.age_group || '') ? x.age_group : ''].filter(Boolean).join(' ');

function render() {
  const el = P.el; if (!el) return;
  if (!P.list) { el.innerHTML = '<div class="mr-loading">Looking for synchro pairs with one diver on file…</div>'; return; }
  const n = P.list.length;
  const withS = P.list.filter(x => P.pick[key(x)] !== '' && P.pick[key(x)] != null).length;
  const meets = []; P.list.forEach(x => { let m = meets.find(y => y.id === x.meet_id); if (!m) { m = { id: x.meet_id, name: x.meet_name, year: x.meet_year, rows: [] }; meets.push(m); } m.rows.push(x); });
  el.innerHTML = `<div class="mr-sp">
    ${P.meetId ? `<div class="mr-evhead"><h3>${P.force ? 'Change synchro partner' : 'Synchro partners to confirm'}</h3><button type="button" class="btn btn-sm" id="spClose">Close</button></div>` : `<div class="mr-evhead"><h2>Synchro partners to confirm</h2></div>
    <p class="mr-sub">Older DiveMeets results on file name only the first diver of a synchro pair. Where the published results list both divers, the partner is filled in already. These are the pairs left. The suggestion is the partner that diver has dived with at other meets; pick someone else or type a name if it is wrong.</p>
    <label class="mr-check"><input type="checkbox" id="spAll"${P.scope === 'all' ? ' checked' : ''}> Include every meet (invitationals, masters, other organizers)</label>`}
    ${!n ? '<div class="mr-empty">Every synchro pair here has both divers on file.</div>' : `
    <div class="mr-sp-sum"><b>${n}</b> pair${n === 1 ? '' : 's'} with one diver on file${withS ? `, <b>${withS}</b> picked. A partner is picked for you only when the two dived together within a season of the meet; check each before confirming` : ''}.
      <button type="button" class="btn btn-sm btn-primary" id="spSaveAll"${withS ? '' : ' disabled'}>Confirm the ${withS} picked</button></div>
    ${meets.map(m => `<div class="mr-sp-meet"><div class="mr-cat-h">${esc(m.name)} <span>${m.rows.length}</span></div>
      <div class="mr-tw"><table><thead><tr><th class="t">Event</th><th>Place</th><th class="t">Diver on file</th><th class="t">Partner</th><th></th></tr></thead><tbody>
      ${m.rows.map(x => row(x)).join('')}</tbody></table></div></div>`).join('')}`}
  </div>`;
}
function row(x) {
  const k = key(x), S = x.sugg || [], pk = P.pick[k];
  const opt = S.map((s, i) => `<option value="${i}"${String(pk) === String(i) ? ' selected' : ''}>${esc(s.b)}${s.bt ? ' (' + esc(s.bt) + ')' : ''} · ${s.m === 'confirmed by staff' ? 'confirmed at another meet' : 'paired at ' + esc(s.m) + (+s.n > 1 ? ` and ${+s.n - 1} more` : '')}${s.gap > 1 && s.gap < 9 ? ' (not within a season of this meet)' : ''}</option>`).join('');
  const other = pk === 'other';
  return `<tr data-k="${esc(k)}"><td class="t">${esc(evName(x))}<div class="mr-sub">${esc(x.rounds || '')}</div></td><td>${x.place != null ? +x.place : ''}</td>
    <td class="t"><b>${esc(x.diver_name)}</b><div class="mr-sub">${esc(x.team_name || '')}</div></td>
    <td class="t"><select class="hp-input mr-sp-sel" data-sel="${esc(k)}"><option value=""${pk === '' ? ' selected' : ''}>${S.length ? 'Choose…' : 'No partner seen elsewhere: type a name'}</option>${opt}<option value="other"${other ? ' selected' : ''}>Someone else…</option></select>
      ${other || !S.length ? `<input class="hp-input mr-sp-in" data-in="${esc(k)}" list="spDl${esc(x.meet_id)}" placeholder="Partner's full name" value="${esc(P.other[k] || '')}">${datalist(x.meet_id)}` : ''}</td>
    <td><button type="button" class="btn btn-sm" data-save="${esc(k)}">Confirm</button></td></tr>`;
}
function datalist(meetId) {
  const L = P.at[meetId]; if (!L) { loadAt(meetId); return ''; }
  return `<datalist id="spDl${esc(meetId)}">${L.map(d => `<option value="${esc(d.diver_name)}">${esc(d.team_name || '')}</option>`).join('')}</datalist>`;
}
async function loadAt(meetId) {
  if (P.at[meetId]) return; P.at[meetId] = [];
  try { P.at[meetId] = (await nq(`SELECT DISTINCT diver_id::text AS diver_id, diver_name, team_name FROM core.result_phases WHERE meet_id::text = $1 AND diver_name NOT LIKE '%/%' ORDER BY diver_name`, [meetId])).rows; } catch (e) { }
  render();
}
function chosen(x) {
  const k = key(x), pk = P.pick[k], S = x.sugg || [];
  if (pk !== '' && pk !== 'other' && pk != null && S[+pk]) { const s = S[+pk]; return { name: s.b, id: s.bid || null, team: s.bt || null }; }
  const t = String(P.other[k] || '').trim(); if (!t) return null;
  const hit = (P.at[x.meet_id] || []).find(d => d.diver_name.toLowerCase() === t.toLowerCase());
  return { name: hit ? hit.diver_name : t, id: hit ? hit.diver_id : null, team: hit ? hit.team_name : null };
}
async function save(items, who, why) {
  for (const { x, c } of items) {
    await nq(`UPDATE hp_results.synchro_partners SET removed_at = now(), removed_by = $4 WHERE removed_at IS NULL AND meet_id = $1 AND event_id = $2 AND diver_id = $3`, [x.meet_id, x.event_id, x.diver_id, who]);
    await nq(`INSERT INTO hp_results.synchro_partners (meet_id, event_id, diver_id, diver_name, partner_name, partner_id, partner_team, note, changed_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [x.meet_id, x.event_id, x.diver_id, x.diver_name, c.name, c.id, c.team, why || null, who]);
  }
}
function wire() {
  const el = P.el;
  el.onchange = (e) => {
    const t = e.target;
    if (t.id === 'spAll') { P.scope = t.checked ? 'all' : 'usa'; P.list = null; render(); loadPending().then(render).catch(err => { el.innerHTML = `<div class="mr-err">${esc(err.message)}</div>`; }); return; }
    if (t.dataset.sel) { P.pick[t.dataset.sel] = t.value === '' || t.value === 'other' ? t.value : +t.value; render(); }
  };
  el.oninput = (e) => { if (e.target.dataset.in) P.other[e.target.dataset.in] = e.target.value; };
  el.onclick = (e) => {
    if (e.target.id === 'spClose') { el.innerHTML = ''; el.hidden = true; return; }
    const b = e.target.closest('[data-save]'), all = e.target.id === 'spSaveAll';
    if (!b && !all) return;
    const items = (all ? P.list : P.list.filter(x => key(x) === b.dataset.save)).map(x => ({ x, c: chosen(x) })).filter(i => i.c);
    if (!items.length) { toast('Pick or type the partner first.'); return; }
    window.__MR_ask(items.length === 1 ? 'Confirm synchro partner' : `Confirm ${items.length} synchro partners`,
      items.length === 1 ? `${items[0].x.diver_name} with ${items[0].c.name}, ${evName(items[0].x)}, ${items[0].x.meet_name}. Applies to every round of the event.` : `Each applies to every round of its event. You can change any of them later.`,
      async (w, y) => {
        await save(items, w, y);
        const done = new Set(items.map(i => key(i.x))); P.list = P.list.filter(x => !done.has(key(x)));
        render(); toast(`Saved ${items.length} partner${items.length === 1 ? '' : 's'}.`);
        if (window.__MR_refresh) window.__MR_refresh();
      });
  };
}
// el: where the list goes. meetId: one meet only. force { event, diver }: that one diver, even if a partner is on file (to change it).
async function open(el, meetId, force) {
  P.el = el; P.meetId = meetId || null; P.force = force || null; P.list = null; render(); wire();
  try { await loadPending(); } catch (e) { el.innerHTML = `<div class="mr-err">Could not read synchro pairs: ${esc(e.message)}</div>`; return; }
  render();
}

window.MRPartners = { apply, applyMany, open, P };
})();
