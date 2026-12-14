/* ============================================================
   Meet Results · Voluntary dives

   Every voluntary dive since 2023 that scored 45 or more, flagged by
   score band (50 and over, 49, 48, 47, 46, 45), with who dove it.

   A dive counts as voluntary when:
   - the dive sheet marks it V (DiveMeets), or
   - it is a synchro dive with no V/O mark, in round 1 or 2, at D.D. 2.0.
     World Aquatics and hand-entered sheets carry no V/O mark, and in
     synchro those two rounds are the D.D. 2.0 voluntary rounds. These
     rows say "rounds 1-2 at D.D. 2.0" so the rule is visible.

   Bands use the dive score as published: 48.15 sits in the 48 band.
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

const MIN = 45, TOP = 50;
const BANDS = [50, 49, 48, 47, 46, 45];
const bandOf = (s) => Math.min(TOP, Math.floor(s + 1e-9));
const bandLabel = (b) => b >= TOP ? '50+' : b + '+';
const bandRange = (b) => b >= TOP ? '50 and over' : `${b}.00 to ${b}.99`;
const LIMIT = 600;

const V = {
  rows: null, err: null,
  min: 50, kind: 'sync', sex: 'all', year: 'all', typ: 'all', lvl: 'all', masters: false, q: '', mode: 'dives'
};

function typeOf(fam, name) {
  const f = fam || (/USA Diving/i.test(name) ? 'USA Diving' : /NCAA/i.test(name) ? 'NCAA' : /World Aquatics|World Cup|FINA/i.test(name) ? 'World Aquatics' : '');
  return ['USA Diving', 'NCAA', 'World Aquatics'].includes(f) ? f : 'Other';
}
const sexOf = (g, ev) => {
  const t = (g || '') + ' ' + (ev || '');
  return /mixed/i.test(t) ? 'Mixed' : /female|women|girl/i.test(t) ? 'Women' : /male|\bmen\b|boy/i.test(t) ? 'Men' : '';
};
const levelOf = (ag) => { const m = /Group ([A-D])/i.exec(ag || ''); return m ? 'Group ' + m[1].toUpperCase() : 'Senior'; };

async function load() {
  const core = nq(`SELECT d.meet_id, d.result_set_id, p.meet_name, d.meet_year, p.competition_family, d.event_id, d.event_name, p.gender, p.age_group,
      d.round_stage, p.is_synchronized, d.diver_id, d.diver_name, p.diver2_name, d.team_name, p.team2_name,
      d.dive_order, d.dive_number, d.height, d.dd, d.judges_scores, d.net_score, d.score, d.optional_voluntary
    FROM core.dive_sheets d
    JOIN core.result_phases p ON p.meet_id = d.meet_id AND p.event_id = d.event_id AND p.result_set_id = d.result_set_id AND p.sheet_key = d.sheet_key
    WHERE d.meet_year >= 2023 AND d.score >= ${MIN}
      AND (d.optional_voluntary = 'V'
        OR (p.is_synchronized AND coalesce(d.optional_voluntary, '') = '' AND d.dive_order <= 2 AND d.dd = 2.0))`);
  const hand = nq(`SELECT d.meet_name, d.meet_year, d.event_name, d.round_label, d.diver_name, d.dive_order, d.dive_number, d.height, d.dd,
      d.judges, d.net_score, d.score, d.optional_voluntary,
      (SELECT r.team_name FROM hp_results.manual_results r WHERE r.removed_at IS NULL AND r.meet_name = d.meet_name AND r.meet_year = d.meet_year
         AND lower(r.diver_name) = lower(d.diver_name) AND r.team_name IS NOT NULL LIMIT 1) AS team_name
    FROM hp_results.manual_dives d
    WHERE d.removed_at IS NULL AND d.score >= ${MIN}
      AND (d.optional_voluntary = 'V'
        OR (d.event_name ~* 'synch' AND coalesce(d.optional_voluntary, '') = '' AND d.dive_order <= 2 AND d.dd = 2.0))`).catch(() => ({ rows: [] }));
  const [a, b] = await Promise.all([core, hand]);
  const out = [];
  for (const x of a.rows) {
    const sync = truthy(x.is_synchronized);
    const two = x.diver2_name ? `${x.diver_name} / ${x.diver2_name}` : x.diver_name;
    const team = x.team2_name && x.team2_name !== x.team_name ? `${x.team_name || ''} / ${x.team2_name}` : (x.team_name || '');
    out.push({
      rs: String(x.result_set_id), lead: x.diver_name || '', onePerson: sync && !x.diver2_name && !/\//.test(x.diver_name || ''),
      meetId: String(x.meet_id), meet: (x.meet_name || '').replace(/ \(meet [^)]+\)$/, ''), year: num(x.meet_year), typ: typeOf(x.competition_family, x.meet_name),
      eventId: String(x.event_id), event: (x.event_name || '').replace(/\s*\((Prelims?|Semi-?finals?|Finals?|Prelim \/ Quarterfinal)\)\s*$/i, ''), round: x.round_stage || '',
      sync, sex: sexOf(x.gender, x.event_name), lvl: levelOf(x.age_group),
      diverId: x.diver_id ? String(x.diver_id) : '', diver: two || '', team,
      order: num(x.dive_order), dive: undouble(x.dive_number), height: undouble(x.height), dd: num(x.dd),
      judges: judgesText(x.judges_scores), net: num(x.net_score), score: num(x.score),
      how: x.optional_voluntary === 'V' ? 'V' : 'Rounds 1-2 at D.D. 2.0'
    });
  }
  for (const x of b.rows) {
    out.push({
      meetId: 'hand:' + x.meet_year + ':' + x.meet_name, meet: x.meet_name, year: num(x.meet_year), typ: typeOf('', x.meet_name),
      event: x.event_name, round: x.round_label || '', sync: /synch/i.test(x.event_name), sex: sexOf('', x.event_name), lvl: levelOf(x.event_name),
      diverId: '', diver: x.diver_name || '', team: x.team_name || '',
      order: num(x.dive_order), dive: x.dive_number || '', height: x.height || '', dd: num(x.dd),
      judges: judgesText(x.judges), net: num(x.net_score), score: num(x.score),
      how: x.optional_voluntary === 'V' ? 'V' : 'Rounds 1-2 at D.D. 2.0', hand: true
    });
  }
  // Synchro pairs scraped with one diver: the partner from the published results or a staff confirmation.
  if (window.MRPartners) await window.MRPartners.applyMany(out.filter(r => r.onePerson), (r, x) => {
    r.diver = r.lead + ' / ' + x.partner_name;
    if (x.partner_team && x.partner_team !== r.team) r.team = (r.team ? r.team + ' / ' : '') + x.partner_team;
    r.onePerson = false;
  });
  out.forEach(r => { r.band = bandOf(r.score); r.masters = /masters/i.test(r.meet + ' ' + r.event); });
  out.sort((p, q) => q.score - p.score || (q.year - p.year) || p.diver.localeCompare(q.diver));
  return out;
}

/* Everything but the score threshold: the band counts read from this. */
function base() {
  const q = V.q.trim().toLowerCase();
  return V.rows.filter(r =>
    (V.kind === 'all' || (V.kind === 'sync') === r.sync) &&
    (V.sex === 'all' || r.sex === V.sex) &&
    (V.year === 'all' || r.year === +V.year) &&
    (V.typ === 'all' || r.typ === V.typ) &&
    (V.lvl === 'all' || r.lvl === V.lvl) &&
    (V.masters || !r.masters) &&
    (!q || r.diver.toLowerCase().includes(q) || r.meet.toLowerCase().includes(q) || r.team.toLowerCase().includes(q)));
}
const picked = () => base().filter(r => r.score >= V.min);

function byDiver(rows) {
  const m = new Map();
  for (const r of rows) {
    const k = (r.sync ? 's:' : 'i:') + (r.diverId && !r.sync ? r.diverId : r.diver.toLowerCase());
    let g = m.get(k);
    if (!g) { g = { diver: r.diver, diverId: r.sync ? '' : r.diverId, team: r.team, sync: r.sync, sex: r.sex, n: 0, best: 0, bands: {}, meets: new Set() }; m.set(k, g); }
    g.n++; g.best = Math.max(g.best, r.score); g.bands[r.band] = (g.bands[r.band] || 0) + 1; g.meets.add(r.meet.includes(String(r.year)) ? r.meet : r.meet + ' ' + r.year);
    if (!g.team && r.team) g.team = r.team;
  }
  return [...m.values()].sort((a, b) => b.n - a.n || b.best - a.best || a.diver.localeCompare(b.diver));
}

function chips(id, list, cur, attr) {
  return `<div class="mr-years" id="${id}" role="group">${list.map(([k, l]) => `<button type="button" class="mr-chip${String(cur) === String(k) ? ' on' : ''}" data-${attr}="${esc(k)}">${esc(l)}</button>`).join('')}</div>`;
}

function render() {
  const el = $('vVol'); if (!el) return;
  if (V.err) { el.innerHTML = `<div class="mr-err">Could not read dives: ${esc(V.err)}</div>`; return; }
  if (!V.rows) { el.innerHTML = '<div class="mr-loading">Reading every voluntary dive since 2023…</div>'; return; }
  const years = [...new Set(V.rows.map(r => r.year))].sort((a, b) => b - a);
  const B = base();
  const counts = BANDS.map(b => ({ b, n: B.filter(r => r.band === b).length }));
  const rows = B.filter(r => r.score >= V.min);
  const divers = byDiver(rows);
  const who = V.kind === 'sync' ? 'pairs' : V.kind === 'ind' ? 'divers' : 'divers and pairs';

  el.innerHTML = `
  <div class="mr-vol">
    <div class="mr-vol-h">
      <div>
        <h2 class="mr-vol-t">Voluntary dives</h2>
        <p class="mr-sub">Every voluntary dive since 2023 that scored 45 or more, and who dove it. Pick a score to see everything at that score or better.</p>
      </div>
      <div class="mr-vol-dl">
        <button type="button" class="btn btn-sm" id="vlCopy">Copy table</button>
        <button type="button" class="btn btn-sm" id="vlCsv">CSV</button>
        <button type="button" class="btn btn-sm btn-primary" id="vlXlsx">Excel</button>
      </div>
    </div>

    <div class="mr-vol-bands" role="group" aria-label="Score">
      ${counts.map(({ b, n }) => `<button type="button" class="mr-vband-btn${V.min === b ? ' on' : ''}${b <= V.min ? ' in' : ''}" data-min="${b}">
        <span class="mr-vband-k">${b} or better</span><span class="mr-vband-n">${B.filter(r => r.score >= b).length}</span><span class="mr-vband-s">${n} in ${esc(bandRange(b))}</span></button>`).join('')}
    </div>

    <div class="mr-vol-f">
      ${chips('vlKind', [['sync', 'Synchro'], ['ind', 'Individual'], ['all', 'Both']], V.kind, 'k')}
      ${chips('vlSex', [['all', 'Men and women'], ['Men', 'Men'], ['Women', 'Women'], ['Mixed', 'Mixed']], V.sex, 's')}
      ${chips('vlYear', [['all', 'All years'], ...years.map(y => [y, y])], V.year, 'y')}
      ${chips('vlTyp', [['all', 'All meet types'], ['USA Diving', 'USA Diving'], ['NCAA', 'NCAA'], ['World Aquatics', 'World Aquatics'], ['Other', 'Other']], V.typ, 't')}
      ${chips('vlLvl', [['all', 'All levels'], ['Senior', 'Senior and open'], ['Group A', 'Group A'], ['Group B', 'Group B'], ['Group C', 'Group C'], ['Group D', 'Group D']], V.lvl, 'l')}
      <div class="mr-vol-f2">
        <input type="search" id="vlQ" class="hp-input" placeholder="Find a diver, club or meet" value="${esc(V.q)}" aria-label="Find a diver, club or meet" />
        <label class="mr-check"><input type="checkbox" id="vlMasters"${V.masters ? ' checked' : ''} /> Include masters meets</label>
      </div>
    </div>

    <div class="mr-vol-sum">
      <b>${rows.length}</b> dive${rows.length === 1 ? '' : 's'} at ${V.min} or better, by <b>${divers.length}</b> ${who}.
      <span class="mr-vol-mode" role="group" aria-label="Show">
        <button type="button" class="mr-chip${V.mode === 'dives' ? ' on' : ''}" data-mode="dives">Every dive</button>
        <button type="button" class="mr-chip${V.mode === 'divers' ? ' on' : ''}" data-mode="divers">By ${V.kind === 'sync' ? 'pair' : 'diver'}</button>
      </span>
    </div>

    ${!rows.length ? '<div class="mr-empty">No voluntary dives match.</div>' : V.mode === 'dives' ? divesTable(rows) : diversTable(divers)}

    <p class="mr-note">A dive counts as voluntary when the dive sheet marks it V. World Aquatics and hand-entered sheets have no V/O mark, so for synchro their round 1 and 2 dives at D.D. 2.0 count too; those rows say "Rounds 1-2 at D.D. 2.0". Scores are as published; 48.15 counts in the 48 band. Older synchro results name only the first diver; the partner is filled in from the published results or a staff confirmation (Add results tab), and a pair still showing one name is waiting for that. Click a meet to open its results.</p>
  </div>`;
}

function divesTable(rows) {
  const show = rows.slice(0, LIMIT);
  return `<div class="mr-tw mr-vol-tw"><table id="vlTable"><thead><tr>
    <th>Score</th><th class="t">Band</th><th class="t">${V.kind === 'sync' ? 'Pair' : 'Diver'}</th><th class="t">Club</th><th class="t">Meet</th><th>Year</th><th class="t">Event</th><th class="t">Round</th>
    <th>#</th><th class="t">Dive</th><th>D.D.</th><th class="t">Judges</th><th>Net</th><th class="t">Voluntary by</th></tr></thead><tbody>
    ${show.map(r => `<tr>
      <td><b>${f2(r.score)}</b></td><td class="t"><span class="mr-vband b${r.band}">${bandLabel(r.band)}</span></td>
      <td class="t">${esc(r.diver)}</td><td class="t mr-vol-club">${esc(r.team)}</td>
      <td class="t"><a href="#m${esc(encodeURIComponent(r.meetId))}" class="mr-link" data-open="${esc(r.meetId)}">${esc(r.meet)}</a></td><td>${r.year}</td>
      <td class="t">${esc(r.event)}</td><td class="t">${esc(r.round)}</td>
      <td>${r.order ?? ''}</td><td class="t">${esc(r.dive)}</td><td>${r.dd != null ? r.dd.toFixed(1) : ''}</td>
      <td class="t mr-judges">${esc(r.judges)}</td><td>${f2(r.net)}</td><td class="t mr-vol-how">${esc(r.how === 'V' ? 'Marked V' : r.how)}</td></tr>`).join('')}
  </tbody></table></div>${rows.length > LIMIT ? `<p class="mr-sub">Showing the top ${LIMIT} of ${rows.length}. CSV and Excel have every dive.</p>` : ''}`;
}

function diversTable(divers) {
  return `<div class="mr-tw mr-vol-tw"><table id="vlTable"><thead><tr>
    <th class="t">${V.kind === 'sync' ? 'Pair' : 'Diver'}</th><th class="t">Club</th><th class="t">Event type</th><th>Dives at ${V.min}+</th><th>Best</th>
    ${BANDS.filter(b => b >= V.min).map(b => `<th>${bandLabel(b)}</th>`).join('')}<th class="t">Meets</th></tr></thead><tbody>
    ${divers.map(g => `<tr><td class="t"><b>${esc(g.diver)}</b></td><td class="t mr-vol-club">${esc(g.team)}</td><td class="t">${esc((g.sex ? g.sex + ' ' : '') + (g.sync ? 'synchro' : 'individual'))}</td>
      <td><b>${g.n}</b></td><td>${f2(g.best)}</td>${BANDS.filter(b => b >= V.min).map(b => `<td>${g.bands[b] || ''}</td>`).join('')}
      <td class="t mr-vol-meets">${esc([...g.meets].join('; '))}</td></tr>`).join('')}
  </tbody></table></div>`;
}

/* ---------- Export ---------- */
const DIVE_H = ['Score', 'Band', 'Diver or pair', 'Club', 'Meet', 'Year', 'Meet type', 'Event', 'Synchro', 'Men/Women', 'Level', 'Round', 'Dive #', 'Dive', 'Height', 'D.D.', 'Judges', 'Net', 'Voluntary by'];
const diveRow = (r) => [r.score, bandLabel(r.band), r.diver, r.team, r.meet, r.year, r.typ, r.event, r.sync ? 'Synchro' : 'Individual', r.sex, r.lvl, r.round, r.order, r.dive, r.height, r.dd, r.judges, r.net, r.how === 'V' ? 'Marked V' : r.how];
function diverMatrix(divers) {
  const bs = BANDS.filter(b => b >= V.min);
  return [['Diver or pair', 'Club', 'Event type', `Dives at ${V.min}+`, 'Best', ...bs.map(bandLabel), 'Meets'],
    ...divers.map(g => [g.diver, g.team, (g.sex ? g.sex + ' ' : '') + (g.sync ? 'synchro' : 'individual'), g.n, g.best, ...bs.map(b => g.bands[b] || null), [...g.meets].join('; ')])];
}
function filterText() {
  const k = { sync: 'Synchro', ind: 'Individual', all: 'Synchro and individual' }[V.kind];
  return [`Score ${V.min} or better`, k, V.sex === 'all' ? 'Men and women' : V.sex, V.year === 'all' ? '2023 on' : V.year, V.typ === 'all' ? 'All meet types' : V.typ,
    V.lvl === 'all' ? 'All levels' : V.lvl, V.masters ? 'Masters included' : 'No masters', V.q ? `Search "${V.q}"` : ''].filter(Boolean).join(' · ');
}
const fileName = () => `Voluntary dives ${V.min}+ ${V.kind === 'sync' ? 'synchro' : V.kind === 'ind' ? 'individual' : ''}`.trim();
const NOTES = ['Voluntary = marked V on the dive sheet; for synchro sheets with no V/O mark (World Aquatics, hand entry), round 1 and 2 dives at D.D. 2.0.',
  'Scores as published. Bands: 50+ is 50 and over; 49+ is 49.00 to 49.99, and so on down to 45.'];

async function exportXlsx() {
  const rows = picked(), divers = byDiver(rows);
  const D = diverMatrix(divers);
  await window.USADX.xlsx(fileName(), [
    { name: 'Dives', title: `Voluntary dives, ${V.min} or better`, subtitle: filterText(), header: DIVE_H, rows: rows.map(diveRow),
      cols: [{ w: 8, fmt: '0.00' }, { w: 7, fmt: 'text' }, { w: 30 }, { w: 24 }, { w: 34 }, { w: 7, fmt: 'int' }, { w: 13 }, { w: 26 }, { w: 10 }, { w: 9 }, { w: 10 }, { w: 11 },
        { w: 6, fmt: 'int' }, { w: 8, fmt: 'text' }, { w: 7, fmt: 'text' }, { w: 6, fmt: '0.0' }, { w: 34, fmt: 'text' }, { w: 7, fmt: '0.00' }, { w: 20 }], notes: NOTES },
    { name: V.kind === 'sync' ? 'By pair' : 'By diver', title: `Who dove voluntaries at ${V.min} or better`, subtitle: filterText(), header: D[0], rows: D.slice(1),
      cols: [{ w: 32 }, { w: 26 }, { w: 18 }, { w: 10, fmt: 'int' }, { w: 8, fmt: '0.00' }, ...BANDS.filter(b => b >= V.min).map(() => ({ w: 6, fmt: 'int' })), { w: 60 }], notes: NOTES }
  ]);
}
function matrixNow() {
  const rows = picked();
  return V.mode === 'dives' ? [DIVE_H, ...rows.map(diveRow)] : diverMatrix(byDiver(rows));
}

/* ---------- Wiring ---------- */
function wire() {
  const el = $('vVol');
  el.addEventListener('click', async e => {
    const t = e.target, b = (s) => t.closest(s);
    if (b('[data-min]')) { V.min = +b('[data-min]').dataset.min; return render(); }
    if (b('[data-k]')) { V.kind = b('[data-k]').dataset.k; return render(); }
    if (b('[data-s]')) { V.sex = b('[data-s]').dataset.s; return render(); }
    if (b('[data-y]')) { const y = b('[data-y]').dataset.y; V.year = y === 'all' ? 'all' : +y; return render(); }
    if (b('[data-t]')) { V.typ = b('[data-t]').dataset.t; return render(); }
    if (b('[data-l]')) { V.lvl = b('[data-l]').dataset.l; return render(); }
    if (b('[data-mode]')) { V.mode = b('[data-mode]').dataset.mode; return render(); }
    if (b('[data-open]')) { e.preventDefault(); if (window.__MR_open) window.__MR_open(b('[data-open]').dataset.open); return; }
    if (t.id === 'vlCsv') { const M = matrixNow(); window.USADX.csv(fileName(), M[0], M.slice(1)); return; }
    if (t.id === 'vlXlsx') { t.disabled = true; try { await exportXlsx(); } finally { t.disabled = false; } return; }
    if (t.id === 'vlCopy') {
      const M = matrixNow(), txt = M.map(r => r.map(v => v == null ? '' : String(v).replace(/[\t\n]/g, ' ')).join('\t')).join('\n');
      try { await navigator.clipboard.writeText(txt); toast(`Copied ${M.length - 1} rows. Paste into Excel or an email.`); } catch (x) { toast('Copy was blocked by the browser.'); }
    }
  });
  el.addEventListener('change', e => { if (e.target.id === 'vlMasters') { V.masters = e.target.checked; render(); } });
  let tm; el.addEventListener('input', e => {
    if (e.target.id !== 'vlQ') return;
    V.q = e.target.value; clearTimeout(tm);
    tm = setTimeout(() => { const pos = e.target.selectionStart; render(); const i = $('vlQ'); i.focus(); try { i.setSelectionRange(pos, pos); } catch (x) {} }, 200);
  });
}

let started = false;
async function open() {
  if (!started) { started = true; wire(); render(); try { V.rows = await load(); } catch (e) { V.err = e.message; } }
  render();
}

window.MRVol = { open, V, load, bandOf, bandLabel, picked, byDiver };
})();
