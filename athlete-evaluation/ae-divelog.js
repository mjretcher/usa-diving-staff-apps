/* ============================================================
   ae-divelog.js — Two plain record views.

   Dive log (Athlete): every dive on file for the selected athlete, newest
   meet first, with D.D., V/O, judges' awards and score, filterable by year,
   event and round, and downloadable as CSV or branded Excel. It reads the
   results database dive sheets the rest of this app uses, plus dives that
   staff entered by hand from official PDFs (hp_results.manual_dives), matched
   by name and marked as such.

   Head to head (Compare): the selected athlete against up to two others at
   every meet and event they both contested, round by round: place, score and
   D.D. Places are as published; nothing is re-ranked.
   ============================================================ */
(function () {
  'use strict';
  const esc = (s) => window.AE.esc(s);
  const num = (v) => (v == null || v === '' || isNaN(+v) ? null : +v);
  const f1 = (v) => (v == null ? '' : Number(v).toFixed(1));
  const f2 = (v) => (v == null ? '' : Number(v).toFixed(2));
  const undouble = (s) => { s = String(s || ''); const h = s.length / 2; return s.length % 2 === 0 && h && s.slice(0, h) === s.slice(h) ? s.slice(0, h) : s; };
  const judges = (t) => String(t || '').split(/;\s*/).map(x => x.replace(/^J\d+:\s*/, '')).filter(Boolean).join('  ');
  const ROUND = { prelim: 1, prelims: 1, preliminary: 1, semifinal: 2, semifinals: 2, semi: 2, final: 3, finals: 3 };
  const rRank = (s) => ROUND[String(s || '').toLowerCase().replace(/[^a-z]/g, '')] || 0;

  /* ---------------- Dive log ---------------- */
  const L = { forId: null, rows: null, year: '', ev: '', rd: '', q: '' };

  async function loadLog(b) {
    const meetName = {};
    b.phases.forEach(p => { meetName[p.meet_id] = p.meet_name; });
    const rows = b.sheets.map(r => ({
      year: r.meet_year, meet: meetName[r.meet_id] || ('Meet ' + r.meet_id), event: r.event_name || '', round: r.round_stage || '',
      order: r.dive_order, dive: undouble(r.dive_code_norm || r.dive_number), desc: r.description || '', height: undouble(r.height),
      vo: r.optional_voluntary || '', dd: r.dd, judges: judges(r.judges_scores), score: r.score, src: 'Results database', meetId: String(r.meet_id),
    }));
    // Hand-entered dives (official PDFs) for meets the database does not have yet.
    try {
      const nm = b.ident.display_name;
      const h = await window.AE.q(`SELECT meet_name, meet_year, event_name, round_label, diver_name, dive_order, dive_number, optional_voluntary, height, dd, judges, score
        FROM hp_results.manual_dives WHERE removed_at IS NULL AND (lower(diver_name) = lower($1) OR diver_name ILIKE $2 OR diver_name ILIKE $3)
        ORDER BY meet_year, meet_name, event_name, id`, [nm, nm + ' / %', '% / ' + nm]);
      h.rows.forEach(r => rows.push({ year: num(r.meet_year), meet: r.meet_name, event: r.event_name + (/\//.test(r.diver_name) ? ' (' + r.diver_name + ')' : ''), round: r.round_label || '',
        order: num(r.dive_order), dive: r.dive_number || '', desc: '', height: r.height || '', vo: r.optional_voluntary || '', dd: num(r.dd), judges: judges(r.judges),
        score: num(r.score), src: 'Entered from official PDFs', meetId: 'hand:' + r.meet_name }));
    } catch (e) { /* hand-entered table not reachable: database dives only */ }
    rows.sort((a, b2) => (b2.year - a.year) || a.meet.localeCompare(b2.meet) || a.event.localeCompare(b2.event) || (rRank(a.round) - rRank(b2.round)) || ((a.order || 0) - (b2.order || 0)));
    return rows;
  }
  function filtered() {
    const q = L.q.trim().toLowerCase();
    return L.rows.filter(r => (!L.year || String(r.year) === L.year) && (!L.ev || r.event === L.ev) && (!L.rd || r.round === L.rd)
      && (!q || (r.meet + ' ' + r.dive + ' ' + r.desc).toLowerCase().includes(q)));
  }
  const HEAD = ['Year', 'Meet', 'Event', 'Round', '#', 'Dive', 'Description', 'Height', 'V/O', 'D.D.', 'Judges', 'Score', 'Source'];
  const asRow = (r) => [r.year, r.meet, r.event, r.round, r.order, r.dive, r.desc, r.height, r.vo, r.dd, r.judges, r.score, r.src];

  async function renderLog(root) {
    const b = window.AE.state.bundle;
    if (!b) { root.innerHTML = '<div class="ae-card"><div class="ae-empty">Pick an athlete to see every dive on file.</div></div>'; return; }
    if (L.forId !== b.ident.canonical_id) { L.forId = b.ident.canonical_id; L.rows = null; L.year = L.ev = L.rd = L.q = ''; }
    if (!L.rows) { root.innerHTML = '<div class="ae-card"><div class="ae-empty">Reading every dive…</div></div>'; L.rows = await loadLog(b); }
    draw(root);
  }
  function draw(root) {
    const b = window.AE.state.bundle, R = filtered();
    const opts = (vals, cur, all) => `<option value="">${all}</option>` + vals.map(v => `<option${String(v) === cur ? ' selected' : ''}>${esc(v)}</option>`).join('');
    const years = [...new Set(L.rows.map(r => r.year))].filter(Boolean).sort((a, c) => c - a);
    const evs = [...new Set(L.rows.map(r => r.event))].sort(), rds = [...new Set(L.rows.map(r => r.round))].filter(Boolean).sort((a, c) => rRank(a) - rRank(c));
    const shown = R.slice(0, 1500);
    let lastKey = '';
    root.innerHTML = `<div class="ae-card"><div class="ae-card-h"><div><h3>Dive log</h3>
        <p class="ae-dl-sub">Every dive on file for ${esc(b.ident.display_name)}: ${L.rows.length.toLocaleString()} dives${L.rows.some(r => r.src !== 'Results database') ? ', including dives entered from official PDFs' : ''}. Synchro dives are included where the athlete is listed first on the sheet.</p></div>
        <div class="ae-dl-tools"><button type="button" class="ae-btn-ghost" id="dlCsv">CSV</button><button type="button" class="ae-btn-ghost ae-dl-x" id="dlXlsx">Excel</button></div></div>
      <div class="ae-dl-filters">
        <select id="dlYear" class="hp-input">${opts(years, L.year, 'All years')}</select>
        <select id="dlEv" class="hp-input">${opts(evs, L.ev, 'All events')}</select>
        <select id="dlRd" class="hp-input">${opts(rds, L.rd, 'All rounds')}</select>
        <input id="dlQ" class="hp-input" type="search" placeholder="Find a meet or dive" value="${esc(L.q)}">
        <span class="ae-dl-n">${R.length.toLocaleString()} dives</span></div>
      <div class="table-wrap"><table class="data-table ae-tbl ae-dl"><thead><tr><th>#</th><th>Dive</th><th>Height</th><th>V/O</th><th class="num">D.D.</th><th>Judges</th><th class="num">Score</th></tr></thead><tbody>
      ${shown.map(r => { const k = r.year + r.meet + r.event + r.round; const head = k !== lastKey ? `<tr class="ae-dl-h"><td colspan="7"><b>${esc(r.meet)}</b> · ${esc(r.event)} · ${esc(r.round)}${r.src !== 'Results database' ? ' <span class="ae-dl-tag">from PDFs</span>' : ''}</td></tr>` : ''; lastKey = k;
        return head + `<tr><td>${r.order ?? ''}</td><td title="${esc(r.desc)}"><b>${esc(r.dive)}</b> <span class="ae-dl-desc">${esc(r.desc)}</span></td><td>${esc(r.height)}</td><td>${esc(r.vo)}</td><td class="num">${f1(r.dd)}</td><td class="ae-dl-j">${esc(r.judges)}</td><td class="num">${f2(r.score)}</td></tr>`; }).join('')
      || '<tr><td colspan="7" class="ae-empty">No dives match.</td></tr>'}
      </tbody></table></div>${R.length > shown.length ? `<p class="ae-dl-sub">Showing the first 1,500. The download has all ${R.length.toLocaleString()}.</p>` : ''}</div>`;
    const re = () => draw(root);
    root.querySelector('#dlYear').onchange = (e) => { L.year = e.target.value; re(); };
    root.querySelector('#dlEv').onchange = (e) => { L.ev = e.target.value; re(); };
    root.querySelector('#dlRd').onchange = (e) => { L.rd = e.target.value; re(); };
    root.querySelector('#dlQ').oninput = (e) => { L.q = e.target.value; const p = e.target.selectionStart; re(); const el = root.querySelector('#dlQ'); el.focus(); el.setSelectionRange(p, p); };
    const name = b.ident.display_name + ' dive log';
    root.querySelector('#dlCsv').onclick = () => window.USADX.csv(name, HEAD, filtered().map(asRow));
    root.querySelector('#dlXlsx').onclick = () => window.USADX.xlsx(name, [{ name: 'Dive log', title: 'Dive log: ' + b.ident.display_name, subtitle: [L.year, L.ev, L.rd].filter(Boolean).join(' · ') || 'Every dive on file',
      header: HEAD, rows: filtered().map(asRow),
      cols: [{ fmt: 'int' }, { fmt: 'text', w: 34 }, { fmt: 'text', w: 26 }, { fmt: 'text' }, { fmt: 'int' }, { fmt: 'text' }, { fmt: 'text', w: 34 }, { fmt: 'text' }, { fmt: 'text' }, { fmt: '0.0' }, { fmt: 'text', w: 30 }, { fmt: '0.00' }, { fmt: 'text', w: 24 }] }])
      .catch(e => window.USAD && USAD.toast && USAD.toast(e.message));
  }

  /* ---------------- Head to head ---------------- */
  const H = { others: [], results: [] };
  async function renderH2H(root) {
    const b = window.AE.state.bundle;
    if (!b) { root.innerHTML = '<div class="ae-card"><div class="ae-empty">Pick an athlete, then add up to two others to compare at the meets they shared.</div></div>'; return; }
    const all = [b, ...H.others].filter(Boolean);
    // Shared events: same meet and event, individual only.
    const keyOf = (p) => p.meet_id + '|' + p.event_id;
    const sets = all.map(x => new Map());
    all.forEach((x, i) => x.phases.filter(p => p.is_synchronized !== true && String(p.is_synchronized) !== 'true').forEach(p => {
      const k = keyOf(p); const m = sets[i]; if (!m.has(k)) m.set(k, []); m.get(k).push(p); }));
    const shared = all.length > 1 ? [...sets[0].keys()].filter(k => sets.slice(1).every(s => s.has(k))) : [];
    shared.sort((a, c) => { const pa = sets[0].get(a)[0], pc = sets[0].get(c)[0]; return (pc.meet_year - pa.meet_year) || String(pc.meet_id).localeCompare(String(pa.meet_id)); });
    const finalOf = (ps) => ps.slice().sort((a, c) => rRank(c.round_stage) - rRank(a.round_stage))[0];
    const wins = all.map(() => 0);
    shared.forEach(k => { const fp = all.map((_, i) => finalOf(sets[i].get(k)).place); const best = Math.min(...fp.filter(v => v != null)); fp.forEach((v, i) => { if (v === best && isFinite(best)) wins[i]++; }); });
    const names = all.map(x => x.ident.display_name);
    const rowsFor = (k) => { const rounds = [...new Set(all.flatMap((_, i) => sets[i].get(k).map(p => p.round_stage)))].sort((a, c) => rRank(a) - rRank(c));
      return rounds.map(rd => [rd, ...all.map((_, i) => { const p = sets[i].get(k).find(x => x.round_stage === rd); return p ? { place: p.place, score: p.posted_score, dd: p.phase_dd_sum } : null; })]); };
    root.innerHTML = `<div class="ae-card"><div class="ae-card-h"><div><h3>Head to head</h3>
        <p class="ae-dl-sub">${esc(names[0])} against up to two others at every meet and event they all contested. Places and scores as published; "ahead" counts the better official finish.</p></div>
        ${shared.length ? '<div class="ae-dl-tools"><button type="button" class="ae-btn-ghost" id="hhCsv">CSV</button><button type="button" class="ae-btn-ghost ae-dl-x" id="hhXlsx">Excel</button></div>' : ''}</div>
      <div class="ae-dl-filters"><span class="ae-hh-who">${all.map((x, i) => `<span class="ae-hh-chip c${i}">${esc(x.ident.display_name)}${i ? ` <button type="button" data-rm="${i - 1}" aria-label="Remove">×</button>` : ''}</span>`).join('')}</span>
        ${H.others.length < 2 ? '<span class="ae-hh-add"><input id="hhQ" class="hp-input" type="search" placeholder="Add a diver to compare" autocomplete="off"><div id="hhRes" class="ae-hh-res"></div></span>' : ''}</div>
      ${all.length < 2 ? '<div class="ae-empty">Add a diver to compare.</div>' : !shared.length ? '<div class="ae-empty">They have no individual event in common on file.</div>' : `
      <div class="ae-hh-sum">${all.map((x, i) => `<div class="ae-hh-k c${i}"><b>${wins[i]}</b><span>${esc(x.ident.display_name)} finished ahead</span></div>`).join('')}<div class="ae-hh-k"><b>${shared.length}</b><span>shared events</span></div></div>
      <div class="table-wrap"><table class="data-table ae-tbl ae-hh"><thead><tr><th>Round</th>${names.map((n, i) => `<th class="num c${i}" colspan="3">${esc(n)}</th>`).join('')}</tr>
        <tr><th></th>${names.map(() => '<th class="num">Place</th><th class="num">Score</th><th class="num">D.D.</th>').join('')}</tr></thead><tbody>
      ${shared.map(k => { const p0 = sets[0].get(k)[0]; return `<tr class="ae-dl-h"><td colspan="${1 + 3 * all.length}"><b>${esc(p0.meet_name)}</b> · ${esc(p0.meet_year)} · ${esc([p0.gender, p0.discipline, p0.age_group].filter(Boolean).join(' '))}</td></tr>`
        + rowsFor(k).map(([rd, ...cs]) => { const best = Math.min(...cs.filter(c => c && c.place != null).map(c => c.place));
          return `<tr><td>${esc(rd)}</td>${cs.map(c => c ? `<td class="num${c.place === best ? ' ae-hh-best' : ''}">${c.place ?? ''}</td><td class="num">${f2(c.score)}</td><td class="num">${f1(c.dd)}</td>` : '<td></td><td></td><td></td>').join('')}</tr>`; }).join(''); }).join('')}
      </tbody></table></div>`}</div>`;
    root.querySelectorAll('[data-rm]').forEach(x => x.onclick = () => { H.others.splice(+x.dataset.rm, 1); renderH2H(root); });
    const qi = root.querySelector('#hhQ'); let t = null;
    if (qi) qi.oninput = () => { clearTimeout(t); const v = qi.value.trim(); if (v.length < 2) { root.querySelector('#hhRes').innerHTML = ''; return; }
      t = setTimeout(async () => { const r = await window.AE.searchAthletes(v); root.querySelector('#hhRes').innerHTML = r.slice(0, 10).map(a => `<button type="button" data-add="${esc(a.canonical_id)}">${esc(a.display_name)} <span>${esc(a.team_name || a.nat || '')} · ${esc(a.first_year)}–${esc(a.last_year)}</span></button>`).join('') || '<div class="ae-empty">No match.</div>';
        root.querySelectorAll('[data-add]').forEach(x => x.onclick = async () => { x.textContent = 'Loading…'; try { H.others.push(await window.AE.loadAthlete(x.dataset.add)); } catch (e) { /* not found */ } renderH2H(root); }); }, 250); };
    const head = ['Year', 'Meet', 'Event', 'Round', ...names.flatMap(n => [n + ' place', n + ' score', n + ' D.D.'])];
    const flat = () => shared.flatMap(k => { const p0 = sets[0].get(k)[0]; return rowsFor(k).map(([rd, ...cs]) => [p0.meet_year, p0.meet_name, [p0.gender, p0.discipline, p0.age_group].filter(Boolean).join(' '), rd, ...cs.flatMap(c => c ? [c.place, c.score, c.dd] : ['', '', ''])]); });
    const nm = 'Head to head ' + names.join(' v ');
    const c = root.querySelector('#hhCsv'); if (c) c.onclick = () => window.USADX.csv(nm, head, flat());
    const xx = root.querySelector('#hhXlsx'); if (xx) xx.onclick = () => window.USADX.xlsx(nm, [{ name: 'Head to head', title: 'Head to head: ' + names.join(' v '), subtitle: shared.length + ' shared events', header: head, rows: flat() }]).catch(e => window.USAD && USAD.toast && USAD.toast(e.message));
  }

  window.AEDiveLog = { render: renderLog };
  window.AEH2H = { render: renderH2H };
})();
