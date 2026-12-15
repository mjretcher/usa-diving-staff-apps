/* Meet Results: "Are all the results in?"
   Every competition event and round in the meet's Schedule Builder schedule (prelims, semifinals, finals,
   qualifiers, synchro) is checked against the results on file. When everything is in, the meet says so
   and offers to mark the meet complete. A meet with no schedule falls back to what the results themselves
   show (a final whose totals carry an earlier round that is not on file). */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nq = (sql, p) => window.NEON.query(sql, (p || []).map(v => v == null ? null : String(v)));

  const C = { sched: {}, open: false };

  /* ---------- Matching a meet to its schedule ---------- */
  const DROP = new Set(['usa', 'diving', 'championship', 'championships', 'the', 'and', 'of', 'meet', 'summer', 'qualifier', 'draft', 'template']);
  const tokens = (s) => new Set(String(s || '').toLowerCase().replace(/&/g, ' ').replace(/\bnationals?\b/g, 'national')
    .replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w && !/^\d{4}$/.test(w) && !DROP.has(w)));
  const sameSet = (a, b) => a.size === b.size && [...a].every(x => b.has(x));
  const pickKey = (m) => 'mr_sched_' + m.year + '|' + m.base;
  async function schedulesFor(year) {
    if (C.sched[year]) return C.sched[year];
    const r = await nq(`SELECT id, name, data->'sessions' AS sessions FROM schedule_builder.schedules
      WHERE year = $1 AND NOT is_builtin AND name !~* '^(draft|template)' ORDER BY name`, [year]);
    C.sched[year] = r.rows.map(x => ({ id: x.id, name: x.name, sessions: typeof x.sessions === 'string' ? JSON.parse(x.sessions || '[]') : (x.sessions || []) }));
    return C.sched[year];
  }
  function chooseSchedule(m, list) {
    let pick = null; try { pick = localStorage.getItem(pickKey(m)); } catch (e) {}
    if (pick === 'none') return null;
    if (pick) { const s = list.find(x => x.id === pick); if (s) return s; }
    const t = tokens(m.base);
    return list.find(s => sameSet(tokens(s.name), t)) || null;
  }

  /* ---------- Event keys: synchro | sex | board | age group ---------- */
  const AGE = { '16-18': 'A', '14-15': 'B', '12-13': 'C', '11&under': 'D', '14-18': 'AB' };
  function groupOf(s) {
    const t = String(s || '').toLowerCase();
    const g = /group\s*([a-d](?:\s*\/\s*[a-d])?)\b/.exec(t);
    if (g) return g[1].replace(/[^a-d]/g, '').toUpperCase();
    const a = /(\d{1,2})\s*-\s*(\d{1,2})|(\d{1,2})\s*&\s*under/.exec(t);
    if (a) { const k = a[3] ? a[3] + '&under' : a[1] + '-' + a[2]; return AGE[k] || k; }
    return '';
  }
  const sexOf = (s) => /\bmixed\b/i.test(s) ? 'X' : /\b(women|girls?|female)\b/i.test(s) ? 'F' : /\b(men|boys?|male)\b/i.test(s) ? 'M' : '';
  function boardOf(s) {
    const t = String(s || '').toLowerCase();
    if (/platform|tower|10\s*-?\s*m(eter)?\b|10m/.test(t)) return 'P';
    if (/\b3\s*-?\s*m(eter)?\b|\b3m\b/.test(t)) return '3';
    if (/\b1\s*-?\s*m(eter)?\b|\b1m\b/.test(t)) return '1';
    return '';
  }
  const BOARD = { '1': '1m', '3': '3m', 'P': 'Platform' };
  const SEX = { M: 'Men', F: 'Women', X: 'Mixed' };
  const evKeyTitle = (title) => [/synch/i.test(title) ? 'S' : 'I', sexOf(title), boardOf(title), groupOf(title)].join('|');
  const catOf = (level, round) => /qualif/i.test(level) || /qualif/i.test(round) ? 'qual' : /^(group|junior)\b|\d+\s*-\s*\d+|&\s*under/i.test(level) ? 'junior' : 'other';
  const meetCat = (m) => /qualif/i.test(m.base) ? 'qual' : /junior/i.test(m.base) ? 'junior' : 'other';

  // The schedule's competition events (custom blocks such as training and breaks left out).
  function expected(m, sch) {
    const all = [];
    (sch.sessions || []).forEach((s, si) => (s.events || []).forEach(e => {
      if (!e || /custom/i.test(e.style || '') || s.isPractice) return;
      const sync = /synch/i.test(e.style || '');
      const sex = sexOf(e.gender || ''), board = boardOf(e.apparatus || ''), grp = groupOf(e.level || '');
      if (!sex || !board) return;
      all.push({ key: [sync ? 'S' : 'I', sex, board, grp].join('|'), round: e.round || 'Final', cat: catOf(e.level || '', e.round || ''),
        session: s.title || ('Session ' + (si + 1)), order: si,
        label: [e.level && !/^(senior|senior synchro|national qualifier)$/i.test(e.level) ? e.level : (sync ? 'Synchro' : ''), SEX[sex] || '', BOARD[board]].filter(Boolean).join(' ') });
    }));
    const want = meetCat(m);
    const mine = all.filter(x => x.cat === want);
    const list = mine.length ? mine : all.filter(x => x.cat !== 'qual');
    // One line per event and round (a schedule can split an event across sessions).
    const seen = new Map();
    for (const x of list) { const k = x.key + '#' + x.round; if (!seen.has(k)) seen.set(k, x); }
    return [...seen.values()];
  }
  const roundOk = (expRound, stage) => /qualif/i.test(expRound) ? true : String(stage || '').toLowerCase() === String(expRound).toLowerCase();

  /* ---------- What is on file ---------- */
  async function divesOnFile(m) {
    if (m.src !== 'hand') return null;
    try {
      const r = await nq(`SELECT event_name, round_label, count(*) AS n FROM hp_results.manual_dives WHERE removed_at IS NULL AND meet_name = $1 AND meet_year = $2 GROUP BY 1, 2`, [m.base, m.year]);
      const o = {}; r.rows.forEach(x => { o[x.event_name + '|' + x.round_label] = +x.n; }); return o;
    } catch (e) { return null; }
  }
  function onFile(events) {
    const out = [];
    events.forEach(E => E.rounds.forEach(rd => out.push({ E, rd, key: evKeyTitle(E.title), title: E.title, stage: rd.stage, label: rd.label,
      n: E.divers.filter(d => d.r[rd.key]).length })));
    return out;
  }

  /* ---------- The check ---------- */
  async function compute(m, events) {
    let list = [];
    try { list = await schedulesFor(m.year); } catch (e) { list = []; }
    const sch = chooseSchedule(m, list);
    const have = onFile(events), dives = await divesOnFile(m);
    if (sch) {
      const exp = expected(m, sch);
      const used = new Set();
      const items = exp.map(x => {
        const hits = have.filter(h => h.key === x.key && roundOk(x.round, h.stage));
        hits.forEach(h => used.add(h));
        const n = hits.reduce((t, h) => t + h.n, 0);
        const dv = dives ? hits.reduce((t, h) => t + (dives[h.title + '|' + h.stage] || 0), 0) : null;
        return { ...x, ok: n > 0, n, dives: dv, title: hits[0] ? hits[0].title : x.label };
      });
      const extra = have.filter(h => !used.has(h));
      return { m, list, sch, items, extra, how: 'schedule' };
    }
    // No schedule: read what the results say about themselves.
    const items = [];
    events.forEach(E => {
      const first = E.rounds[0]; if (!first) return;
      const carries = E.divers.some(d => d.r[first.key] && d.r[first.key].cum);
      if (carries && /final|semi/i.test(first.stage)) items.push({ title: E.title, round: 'Earlier round', ok: false, session: '', why: `The ${first.label.toLowerCase()} totals include an earlier round that is not on file.` });
      E.rounds.forEach(rd => items.push({ title: E.title, round: rd.label, ok: true, n: E.divers.filter(d => d.r[rd.key]).length, session: '',
        dives: dives ? (dives[E.title + '|' + rd.stage] || 0) : null }));
    });
    const finals = events.some(E => E.rounds.some(rd => /final/i.test(rd.stage)));
    if (finals) events.forEach(E => { if (E.rounds.length && E.rounds.every(rd => /prelim/i.test(rd.stage))) items.push({ title: E.title, round: 'Final', ok: false, session: '', why: 'Other events have a final; this one has only prelims on file.' }); });
    return { m, list, sch: null, items, extra: [], how: 'results' };
  }

  function html(R, inProg) {
    const tot = R.items.length, inN = R.items.filter(x => x.ok).length, miss = R.items.filter(x => !x.ok);
    const allIn = tot > 0 && !miss.length;
    const pick = `<label class="mr-done-pick">Checked against <select class="hp-input" data-cpick>
        <option value="none"${!R.sch ? ' selected' : ''}>No schedule (read the results)</option>
        ${R.list.map(s => `<option value="${esc(s.id)}"${R.sch && R.sch.id === s.id ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>`;
    let head;
    if (R.how === 'schedule') {
      head = allIn
        ? `<b>All ${tot} events and rounds are in.</b> Every prelim, semifinal, final and qualifier in the Schedule Builder schedule has results on file.${inProg ? ' <button type="button" class="btn btn-sm btn-primary" data-cmark>Mark meet complete</button>' : ''}`
        : `<b>${inN} of ${tot} events and rounds are in.</b> Still to come: ${miss.slice(0, 6).map(x => esc(x.label + ' ' + x.round)).join(', ')}${miss.length > 6 ? ` and ${miss.length - 6} more` : ''}.`;
    } else {
      head = miss.length
        ? `<b>${miss.length} round${miss.length === 1 ? '' : 's'} look${miss.length === 1 ? 's' : ''} missing.</b> ${miss.slice(0, 4).map(x => esc(x.title + ': ' + x.why)).join(' ')} No Schedule Builder schedule is linked, so this is read from the results themselves; pick the schedule below for a full check.`
        : `<b>No gaps found in the results on file.</b> No Schedule Builder schedule is linked, so this cannot confirm that every event is here; pick the schedule below for a full check.`;
    }
    const rows = R.items.slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0)).map(x => `<tr class="${x.ok ? '' : 'miss'}">
        ${R.how === 'schedule' ? `<td class="t">${esc(x.session)}</td>` : ''}<td class="t">${esc(R.how === 'schedule' ? x.label : x.title)}</td><td class="t">${esc(x.round)}</td>
        <td class="t">${x.ok ? `<span class="ok">In</span> · ${x.n} ${/^S\|/.test(x.key || '') || /synch/i.test(x.title || '') ? 'pair' : 'diver'}${x.n === 1 ? '' : 's'}${x.dives ? ' · ' + x.dives + ' dives' : x.dives === 0 ? ' · results only (no dive detail)' : ''}` : `<span class="no">${R.how === 'schedule' ? 'Not in yet' : 'Missing?'}</span>${x.why ? ' · ' + esc(x.why) : ''}`}</td></tr>`).join('');
    const extra = R.extra.length ? `<p class="mr-sub">Also on file, not in the schedule: ${R.extra.map(h => esc(h.title + ' ' + h.label)).join(', ')}.</p>` : '';
    return `<div class="mr-done ${allIn ? 'all' : miss.length ? 'part' : 'none'}">
      <div class="mr-done-h"><div>${head}</div><button type="button" class="mr-link" data-ctoggle aria-expanded="${C.open}">${C.open ? 'Hide' : 'Show'} the checklist</button></div>
      ${C.open ? `<div class="mr-tw"><table><thead><tr>${R.how === 'schedule' ? '<th class="t">Session</th>' : ''}<th class="t">Event</th><th class="t">Round</th><th class="t">Results</th></tr></thead><tbody>${rows}</tbody></table></div>${extra}${pick}` : ''}
    </div>`;
  }

  let last = null;
  async function render(el, meet, events, inProg) {
    if (!el) return;
    const m = { ...meet, base: meet.src === 'hand' ? meet.name : meet.name.replace(/ \(meet [^)]+\)$/, '') };
    const token = {}; last = token;
    el.innerHTML = '';
    try {
      const R = await compute(m, events);
      if (last !== token) return;
      C.R = R; C.inProg = inProg;
      el.innerHTML = html(R, inProg);
      el.onclick = (e) => {
        if (e.target.closest('[data-ctoggle]')) { C.open = !C.open; el.innerHTML = html(C.R, C.inProg); }
        if (e.target.closest('[data-cmark]') && window.__MR_markComplete) window.__MR_markComplete(R);
      };
      el.onchange = (e) => {
        if (!e.target.matches('[data-cpick]')) return;
        try { localStorage.setItem(pickKey(m), e.target.value); } catch (x) {}
        render(el, meet, events, inProg);
      };
    } catch (e) { el.innerHTML = ''; }
  }
  // Plain summary for other screens (e.g. after an upload).
  async function summary(meet, events) {
    const m = { ...meet, base: meet.src === 'hand' ? meet.name : meet.name.replace(/ \(meet [^)]+\)$/, '') };
    const R = await compute(m, events);
    return { total: R.items.length, inN: R.items.filter(x => x.ok).length, missing: R.items.filter(x => !x.ok).map(x => (x.label || x.title) + ' ' + x.round), how: R.how };
  }
  window.MRComplete = { render, summary, _t: { tokens, evKeyTitle, groupOf, boardOf, sexOf, expected, chooseSchedule } };
})();
