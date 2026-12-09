/* ═══════════════════════════════════════════════════════════════════════
   VOLUNTEERS — table crews for every competition event
   ───────────────────────────────────────────────────────────────────────
   Every scoring event needs its own table crew of three:
     Announcer · Gen 7 / DiveMeets operator · Score writer
   Two prelims running at the same time therefore need six people; a final
   on its own needs three. The count follows the events, so adding, moving
   or combining events on the schedule changes the needs here without any
   extra step.

   Storage lives at the top of the schedule (S.volunteers), not inside the
   sessions. Day and meet locks protect the timetable; they should not stop
   anyone from typing a name in on meet day.

     S.volunteers = {
       ev:    { [eventId]: { ann, gen7, score, off:{role:true}, unplaced:[name] } },
       extra: { [sessionId]: [ { id, label, name } ] },
       seeded: 'paper-list-2026-12'          // set once the paper list is loaded
     }

   `unplaced` holds names that are assigned to an event but whose role is not
   known yet (the handwritten list gives two names per event with no role).
   They count toward coverage as "needs a role", never as a filled role.
═══════════════════════════════════════════════════════════════════════ */

const VOL_ROLES = [
  { k: 'ann', l: 'Announcer' },
  { k: 'gen7', l: 'Gen 7 / DiveMeets' },
  { k: 'score', l: 'Score writer' }
];
const VOL_ROLE_L = Object.fromEntries(VOL_ROLES.map(r => [r.k, r.l]));

function volS() {
  if (!S.volunteers || typeof S.volunteers !== 'object') S.volunteers = {};
  if (!S.volunteers.ev) S.volunteers.ev = {};
  if (!S.volunteers.extra) S.volunteers.extra = {};
  return S.volunteers;
}
function volRead() { return (S && S.volunteers) || { ev: {}, extra: {} }; }
function volCrew(evId) {
  const c = (volRead().ev || {})[evId] || {};
  return { ann: c.ann || '', gen7: c.gen7 || '', score: c.score || '', off: c.off || {}, unplaced: Array.isArray(c.unplaced) ? c.unplaced : [] };
}
function volExtras(sessId) { return ((volRead().extra || {})[sessId]) || []; }
const volClean = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
const volKey = v => volClean(v).toLowerCase();

// ── WHAT NEEDS STAFFING ───────────────────────────────────────────────
function volIsScoring(ev) { return ev && ev.style !== 'Custom Block'; }
function volDayOf(sess) { return ((S.meet && S.meet.days) || []).find(d => d.id === sess.dayId) || null; }
function volDayLabel(sess) {
  const d = volDayOf(sess); if (!d) return '';
  return typeof shortDate === 'function' ? shortDate(d.date) : d.date;
}
// Competition sessions in schedule order, each with its timing and its
// scoring events (combined partners come back as their own rows).
function volSessions() {
  const timed = typeof allTimed === 'function' ? allTimed() : [];
  return timed.filter(s => !s.isPractice && (s.events || []).some(volIsScoring)).map(s => {
    const rows = (typeof timedEventRows === 'function' ? timedEventRows(s.timing, s) : (s.timing.events || []))
      .filter(volIsScoring);
    return { sess: s, t: s.timing, evs: rows, day: volDayOf(s) };
  });
}
function volEvCoverage(ev) {
  const c = volCrew(ev.id);
  const roles = VOL_ROLES.filter(r => !c.off[r.k]);
  const filled = roles.filter(r => volClean(c[r.k])).length;
  const need = roles.length;
  const waiting = Math.min(c.unplaced.length, need - filled);
  return { need, filled, waiting, open: need - filled - waiting, crew: c };
}
function volSessCoverage(v) {
  let need = 0, filled = 0, waiting = 0, open = 0;
  v.evs.forEach(ev => { const c = volEvCoverage(ev); need += c.need; filled += c.filled; waiting += c.waiting; open += c.open; });
  volExtras(v.sess.id).forEach(x => { need++; if (volClean(x.name)) filled++; else open++; });
  return { need, filled, waiting, open };
}
// Most people needed at the same moment: events whose windows overlap.
function volPeak(v) {
  const pts = [];
  v.evs.forEach(ev => {
    const n = volEvCoverage(ev).need; if (!n) return;
    pts.push([Number(ev.eventStartMinutes) || 0, n], [Number(ev.eventEndMinutes) || 0, -n]);
  });
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let cur = 0, peak = 0, evCur = 0, evPeak = 0;
  pts.forEach(p => { cur += p[1]; evCur += p[1] > 0 ? 1 : -1; if (cur > peak) peak = cur; if (evCur > evPeak) evPeak = evCur; });
  const extras = volExtras(v.sess.id).length;
  return { people: peak + extras, events: evPeak };
}
function volTotals(list) {
  const t = { need: 0, filled: 0, waiting: 0, open: 0 };
  list.forEach(v => { const c = volSessCoverage(v); t.need += c.need; t.filled += c.filled; t.waiting += c.waiting; t.open += c.open; });
  return t;
}

// ── PEOPLE, DOUBLE-BOOKINGS, LOOK-ALIKE NAMES ─────────────────────────
// Every place a name appears, with the time window it covers.
function volAssignments(list) {
  const out = [];
  (list || volSessions()).forEach(v => {
    v.evs.forEach(ev => {
      const c = volCrew(ev.id);
      const base = { v, ev, s: Number(ev.eventStartMinutes) || 0, e: Number(ev.eventEndMinutes) || 0 };
      VOL_ROLES.forEach(r => { if (!c.off[r.k] && volClean(c[r.k])) out.push(Object.assign({ name: volClean(c[r.k]), role: r.l }, base)); });
      c.unplaced.forEach(n => { if (volClean(n)) out.push(Object.assign({ name: volClean(n), role: 'Role not set' }, base)); });
    });
    volExtras(v.sess.id).forEach(x => {
      if (volClean(x.name)) out.push({ name: volClean(x.name), role: volClean(x.label) || 'Other', v, ev: null,
        s: Number(v.t.eventStartMinutes) || 0, e: Number(v.t.sessionEndMinutes) || 0 });
    });
  });
  return out;
}
function volPeople(list) {
  const m = new Map();
  volAssignments(list).forEach(a => {
    const k = volKey(a.name);
    if (!m.has(k)) m.set(k, { name: a.name, items: [] });
    m.get(k).items.push(a);
  });
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
}
// One person in two places whose times overlap on the same day.
function volClashes(list) {
  const out = [];
  volPeople(list).forEach(p => {
    const it = p.items;
    for (let i = 0; i < it.length; i++) for (let j = i + 1; j < it.length; j++) {
      const a = it[i], b = it[j];
      if (a.v.sess.dayId !== b.v.sess.dayId) continue;
      if (a.ev && b.ev && a.ev.id === b.ev.id) { out.push({ name: p.name, a, b, same: true }); continue; }
      if (a.s < b.e && b.s < a.e) out.push({ name: p.name, a, b, same: false });
    }
  });
  return out;
}
function volClashKeys(list) {
  const k = new Set();
  volClashes(list).forEach(c => [c.a, c.b].forEach(x => k.add(volKey(c.name) + '|' + (x.ev ? x.ev.id : x.v.sess.id))));
  return k;
}
// "Kim J." next to "Kim Johnson", "Monica C." next to "Monica Corey".
function volLookAlikes(people) {
  const out = [];
  const parts = n => volClean(n).replace(/\./g, '').split(' ');
  people.forEach(short => {
    const sp = parts(short.name); if (sp.length !== 2 || sp[1].length !== 1) return;
    const hits = people.filter(full => {
      if (full === short) return false;
      const fp = parts(full.name);
      return fp.length >= 2 && fp[1].length > 1 && fp[0].toLowerCase() === sp[0].toLowerCase() && fp[fp.length - 1][0].toLowerCase() === sp[1].toLowerCase();
    });
    if (hits.length === 1) out.push({ from: short.name, to: hits[0].name });
  });
  return out;
}

// ── EDITS ─────────────────────────────────────────────────────────────
// Text boxes commit on change. The commit waits one tick so the box the
// cursor moved to (Tab) already has focus when the page redraws, and
// render() puts the cursor back there.
function volLater(fn) { setTimeout(() => upd(s => { fn(volS()); }), 0); }
function volEvObj(V, evId) { if (!V.ev[evId]) V.ev[evId] = {}; return V.ev[evId]; }
function volSet(evId, role, value) { volLater(V => { volEvObj(V, evId)[role] = volClean(value); }); }
function volToggleOff(evId, role) {
  volLater(V => { const c = volEvObj(V, evId); c.off = c.off || {}; if (c.off[role]) delete c.off[role]; else { c.off[role] = true; c[role] = ''; } });
}
function volPlace(evId, idx, role) {
  if (!role) return;
  volLater(V => {
    const c = volEvObj(V, evId); const un = c.unplaced || [];
    const name = un[idx]; if (name == null) return;
    un.splice(idx, 1);
    if (volClean(c[role])) un.push(c[role]);
    if (c.off && c.off[role]) delete c.off[role];
    c[role] = name; c.unplaced = un;
  });
}
function volDropUnplaced(evId, idx) {
  volLater(V => { const c = volEvObj(V, evId); (c.unplaced || []).splice(idx, 1); });
}
function volExtraAdd(sessId) {
  upd(() => { const V = volS(); (V.extra[sessId] = V.extra[sessId] || []).push({ id: 'x' + Math.random().toString(36).slice(2, 8), label: '', name: '' }); });
}
function volExtraSet(sessId, id, field, value) {
  volLater(V => { const x = (V.extra[sessId] || []).find(e => e.id === id); if (x) x[field] = volClean(value); });
}
function volExtraDel(sessId, id) {
  upd(() => { const V = volS(); V.extra[sessId] = (V.extra[sessId] || []).filter(e => e.id !== id); });
}
// Rename a person everywhere they appear. Renaming to a name already on the
// list merges the two.
function volRename(oldName, newName) {
  const from = volKey(oldName), to = volClean(newName);
  if (!from || !to || from === volKey(to)) { render(); return; }
  volLater(V => {
    Object.values(V.ev).forEach(c => {
      VOL_ROLES.forEach(r => { if (volKey(c[r.k]) === from) c[r.k] = to; });
      if (Array.isArray(c.unplaced)) c.unplaced = c.unplaced.map(n => volKey(n) === from ? to : n);
    });
    Object.values(V.extra).forEach(arr => arr.forEach(x => { if (volKey(x.name) === from) x.name = to; }));
  });
  if (typeof toast === 'function') toast(`Renamed to ${to} everywhere`);
}
function volClearPerson(name) {
  const k = volKey(name);
  askConfirm({
    title: `Take ${name} off every spot?`,
    message: 'Their spots go back to open. Undo brings them back.',
    confirmText: 'Take off',
    onConfirm: () => upd(() => {
      const V = volS();
      Object.values(V.ev).forEach(c => {
        VOL_ROLES.forEach(r => { if (volKey(c[r.k]) === k) c[r.k] = ''; });
        if (Array.isArray(c.unplaced)) c.unplaced = c.unplaced.filter(n => volKey(n) !== k);
      });
      Object.values(V.extra).forEach(arr => arr.forEach(x => { if (volKey(x.name) === k) x.name = ''; }));
    })
  });
}

// ── PAPER LIST (Winter Nationals 2026) ────────────────────────────────
// Transcribed from the two handwritten pages (sheet Sessions 1–16 are this
// schedule's Sessions 20–35). The pages give two names per event and no
// roles, so every name lands in "role not set". Blank lines on the pages
// are simply not entered. Names are spelled exactly as written.
// Sheet Session 7 lists "M. 3m Prelim"; this schedule's Session 26 has the
// Men 1-Meter Prelim beside the Women 3-Meter Prelim, so that line goes on
// Men 1-Meter.
const VOL_PAPER_ID = 'wtspo3t6';
const VOL_PAPER = [
  ['sr-session-20', 'Women', '10-Meter', ['Lindsay Owens']],
  ['sr-session-20', 'Men', '3-Meter', ['Kim Johnson', 'Leslie Tomlin']],
  ['sr-session-21', 'Women', '1-Meter', ['Kim Johnson', 'Michelle Townsand']],
  ['sr-session-21', 'Men', '10-Meter', ['Riley Townsand']],
  ['sr-session-22', 'Women', '3-Meter', ['Kim Johnson', 'Kuniko Sada']],
  ['sr-session-22', 'Men', '1-Meter', ['Monica Corey', 'Dan Corey']],
  ['sr-session-23', 'Women', '10-Meter', ['Julie L.', 'Shawna B.']],
  ['sr-session-24', 'Men', '3-Meter', ['Amanda Reynolds', 'Emily Waldrop']],
  ['sr-session-25', 'Women', '10-Meter', ['Kara Murrow', 'Lindsay Owens']],
  ['sr-session-26', 'Women', '3-Meter', ['Kara Murrow']],
  ['sr-session-26', 'Men', '1-Meter', ['Kim Johnson']],
  ['sr-session-27', 'Men', '1-Meter', ['Kim Johnson', 'Angie Case']],
  ['sr-session-29', 'Men', '10-Meter', ['Kim Johnson', 'Angie Case']],
  ['sr-session-29', 'Women', '1-Meter', ['Sarah Andres']],
  ['sr-session-30', 'Men', '10-Meter', ['Kim J.', 'Emily W.']],
  ['sr-session-31', 'Women', '1-Meter', ['Amanda Reynolds']],
  ['sr-session-32', 'Women', '10-Meter', ['Monica C.', 'Dan C.']],
  ['sr-session-33', 'Men', '3-Meter', ['Monica C.', 'Dan C.']],
  ['sr-session-34', 'Men', '10-Meter', ['Kim Johnson']]
];
function volSeedPaper() {
  if (!S || S.currentLibraryId !== VOL_PAPER_ID) return false;
  if (S.volunteers && S.volunteers.seeded) return false;
  const V = volS();
  VOL_PAPER.forEach(([sid, g, app, names]) => {
    const sess = (S.sessions || []).find(x => x.id === sid); if (!sess) return;
    const ev = (sess.events || []).find(e => e.gender === g && e.apparatus === app && volIsScoring(e)); if (!ev) return;
    const c = volEvObj(V, ev.id);
    const have = new Set([...(c.unplaced || []), c.ann, c.gen7, c.score].map(volKey));
    c.unplaced = (c.unplaced || []).concat(names.filter(n => !have.has(volKey(n))));
  });
  V.seeded = 'paper-list-2026-12';
  return true;
}

// ── OPEN / FILTERS ────────────────────────────────────────────────────
function openVolunteers(sessId) {
  UI.barMenu = false;
  if (volSeedPaper()) { saveS(); if (S.currentLibraryId) scheduleSave(); }
  UI.modal = 'volunteers';
  UI.volFocus = sessId || null;
  if (sessId) { const s = S.sessions.find(x => x.id === sessId); if (s) UI.volDay = s.dayId; }
  render();
  if (sessId) setTimeout(() => { const el = document.getElementById('vol-s-' + sessId); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start' }); }, 30);
}
function volFiltered() {
  let list = volSessions();
  if (UI.volDay) list = list.filter(v => v.sess.dayId === UI.volDay);
  return list;
}

// ── RENDER: ONE SESSION ───────────────────────────────────────────────
function volPill(c) {
  if (!c.need) return '';
  if (!c.open && !c.waiting) return `<span class="vol-pill ok">All ${c.need} filled</span>`;
  const bits = [];
  if (c.open) bits.push(`${c.open} open`);
  if (c.waiting) bits.push(`${c.waiting} need a role`);
  return `<span class="vol-pill ${c.open ? 'bad' : 'warn'}">${bits.join(' · ')}</span>`;
}
function volSessBlock(v, clash, opts) {
  opts = opts || {};
  const s = v.sess, t = v.t;
  const cov = volSessCoverage(v), peak = volPeak(v);
  const onlyOpen = !!UI.volOnlyOpen && !opts.inEditor;
  const atOnce = peak.events > 1 ? `${peak.events} events at once · ${peak.people} people` : `${peak.people} people`;

  const evRows = v.evs.map(ev => {
    const c = volEvCoverage(ev), crew = c.crew;
    if (onlyOpen && !c.open && !c.waiting) return '';
    const cells = VOL_ROLES.map(r => {
      if (crew.off[r.k]) return `<td class="vol-cell off" data-l="${esc(r.l)}"><span>Not needed</span><button class="vol-mini" id="vol-on-${ev.id}-${r.k}" title="This event needs a ${esc(r.l)} after all" onclick="volToggleOff('${ev.id}','${r.k}')">Needed</button></td>`;
      const val = crew[r.k];
      const dup = val && clash.has(volKey(val) + '|' + ev.id);
      return `<td class="vol-cell${val ? '' : ' open'}${dup ? ' dup' : ''}" data-l="${esc(r.l)}">
        <input class="vol-in" id="vol-${ev.id}-${r.k}" list="vol-names" value="${esc(val)}" placeholder="Open" aria-label="${esc(r.l)} for ${esc(evName(ev))}"
          ${dup ? `title="${esc(val)} is also somewhere else at this time"` : ''}
          onchange="volSet('${ev.id}','${r.k}',this.value)"/>
        ${val ? '' : `<button class="vol-x" tabindex="-1" title="This event does not need a ${esc(r.l)}" aria-label="Not needed" onclick="volToggleOff('${ev.id}','${r.k}')">×</button>`}
      </td>`;
    }).join('');
    const un = crew.unplaced.length ? `<tr class="vol-unrow"><td colspan="4">
        <span class="vol-unlbl">Role not set</span>
        ${crew.unplaced.map((n, i) => {
          const dup = clash.has(volKey(n) + '|' + ev.id);
          return `<span class="vol-un${dup ? ' dup' : ''}"${dup ? ` title="${esc(n)} is also somewhere else at this time"` : ''}>${esc(n)}
          <select class="vol-sel" id="vol-sel-${ev.id}-${i}" aria-label="Role for ${esc(n)}" onchange="volPlace('${ev.id}',${i},this.value)">
            <option value="">Make them…</option>${VOL_ROLES.map(r => `<option value="${r.k}">${esc(r.l)}${crew[r.k] ? ' (swap)' : ''}</option>`).join('')}
          </select><button class="vol-mini" id="vol-unx-${ev.id}-${i}" title="Take ${esc(n)} off this event" onclick="volDropUnplaced('${ev.id}',${i})">×</button></span>`;
        }).join('')}
      </td></tr>` : '';
    const when = (ev.eventStartMinutes != null && typeof f12r === 'function') ? f12r(ev.eventStartMinutes, ev.eventEndMinutes) : '';
    return `<tr class="vol-evrow">
        <td class="vol-ev"><div class="vol-evn">${esc(evName(ev))}${evRound(ev) ? ` <span class="vol-rd">${esc(evRound(ev))}</span>` : ''}</div><div class="vol-evt">${esc(when)}</div></td>
        ${cells}
      </tr>${un}`;
  }).join('');

  const ex = volExtras(s.id);
  const exRows = ex.filter(x => !onlyOpen || !volClean(x.name)).map(x => {
    const dup = x.name && clash.has(volKey(x.name) + '|' + s.id);
    return `<div class="vol-exrow">
      <input class="vol-in vol-exl" id="vol-xl-${x.id}" value="${esc(x.label)}" placeholder="What is needed (e.g. Runner)" onchange="volExtraSet('${s.id}','${x.id}','label',this.value)"/>
      <span class="vol-cell${x.name ? '' : ' open'}${dup ? ' dup' : ''}"><input class="vol-in" id="vol-xn-${x.id}" list="vol-names" value="${esc(x.name)}" placeholder="Open" onchange="volExtraSet('${s.id}','${x.id}','name',this.value)"/></span>
      <button class="vol-mini" id="vol-xd-${x.id}" title="Remove this need" onclick="volExtraDel('${s.id}','${x.id}')">Remove</button>
    </div>`;
  }).join('');

  if (onlyOpen && !evRows && !exRows) return '';
  return `<section class="vol-sess${UI.volFocus === s.id ? ' focus' : ''}" id="vol-s-${s.id}">
    ${opts.inEditor ? '' : `<div class="vol-sh">
      <span class="vol-st">${esc(s.title || 'Session')}</span>
      <span class="vol-sm">${esc(volDayLabel(s))} · ${esc(typeof f12r === 'function' ? f12r(t.eventStartMinutes, t.sessionEndMinutes) : '')}</span>
      <span class="vol-sm">${atOnce}</span>
      <span style="flex:1"></span>${volPill(cov)}
    </div>`}
    ${evRows ? `<table class="vol-tbl"><thead><tr><th>Event</th>${VOL_ROLES.map(r => `<th>${esc(r.l)}</th>`).join('')}</tr></thead><tbody>${evRows}</tbody></table>` : ''}
    ${exRows ? `<div class="vol-ex">${exRows}</div>` : ''}
    <button class="vol-add" id="vol-add-${s.id}" onclick="volExtraAdd('${s.id}')">+ Add another need for this session</button>
  </section>`;
}

function volDatalist(people) {
  return `<datalist id="vol-names">${people.map(p => `<option value="${esc(p.name)}"></option>`).join('')}</datalist>`;
}

// ── RENDER: SESSION EDITOR PANEL ──────────────────────────────────────
function renderVolSessPanel(sess) {
  if (!sess || sess.isPractice || !(sess.events || []).some(volIsScoring)) return '';
  const v = volSessions().find(x => x.sess.id === sess.id); if (!v) return '';
  const all = volSessions();
  const cov = volSessCoverage(v);
  return `<div class="fdiv"></div>
    <div class="fsec">Volunteers ${volPill(cov)}<span style="flex:1"></span><button class="chip" onclick="openVolunteers('${sess.id}')">Whole meet</button></div>
    ${volDatalist(volPeople(all))}
    <div class="vol-inline">${volSessBlock(v, volClashKeys(all), { inEditor: true })}</div>`;
}

// ── RENDER: MODAL ─────────────────────────────────────────────────────
function renderVolModal() {
  const all = volSessions();
  const list = volFiltered();
  const people = volPeople(all);
  const clash = volClashKeys(all);
  const tot = volTotals(list);
  const days = ((S.meet && S.meet.days) || []).filter(d => all.some(v => v.sess.dayId === d.id));
  const dayChip = (id, l) => `<button class="chip ${(UI.volDay || '') === id ? 'on' : ''}" onclick="UI.volDay='${id}';render()">${esc(l)}</button>`;

  const blocks = list.map(v => volSessBlock(v, clash)).join('');
  const clashes = volClashes(all);
  const look = volLookAlikes(people);

  const peopleRows = people.map((p, i) => `<div class="vol-prow">
      <input class="vol-in" id="vol-p-${i}" value="${esc(p.name)}" aria-label="Rename ${esc(p.name)}" onchange="volRename(${esc(JSON.stringify(p.name))},this.value)"/>
      <span class="vol-pc" title="${esc(p.items.map(a => `${a.v.sess.title} · ${a.ev ? evName(a.ev) : a.role}`).join('\n'))}">${p.items.length}</span>
      <button class="vol-mini" title="Take ${esc(p.name)} off every spot" onclick="volClearPerson(${esc(JSON.stringify(p.name))})">×</button>
    </div>`).join('');

  const where = a => `${a.v.sess.title || 'Session'} ${a.ev ? evName(a.ev) : a.role}`;
  const side = `<aside class="vol-side">
    ${clashes.length ? `<div class="vol-box bad"><div class="vol-bh">In two places at once</div>${clashes.map(c => `<div class="vol-bl"><b>${esc(c.name)}</b> ${c.same ? `is listed twice on ${esc(where(c.a))}` : `${esc(where(c.a))} and ${esc(where(c.b))}`}</div>`).join('')}</div>` : ''}
    ${look.length ? `<div class="vol-box"><div class="vol-bh">Same person?</div>${look.map(l => `<div class="vol-bl">${esc(l.from)} → ${esc(l.to)} <button class="vol-mini" onclick="volRename(${esc(JSON.stringify(l.from))},${esc(JSON.stringify(l.to))})">Merge</button></div>`).join('')}</div>` : ''}
    <div class="vol-bh" style="margin-top:4px">People (${people.length})</div>
    <div class="vol-hint">Fix a spelling here and it changes on every spot. Type an existing name to merge two.</div>
    ${peopleRows || '<div class="vol-hint">Nobody entered yet.</div>'}
  </aside>`;

  return `<div class="modal modal-xl vol-modal" onclick="event.stopPropagation()">
    <div class="modal-hd"><div><span class="modal-title">Volunteers</span>
      <div class="vol-sub">${tot.need} spots · <b>${tot.filled}</b> filled${tot.waiting ? ` · <b class="w">${tot.waiting}</b> need a role` : ''} · <b class="${tot.open ? 'r' : ''}">${tot.open}</b> open · each event needs an announcer, a Gen 7 / DiveMeets operator and a score writer</div></div>
      <button class="modal-close" aria-label="Close" onclick="UI.modal=null;render()">×</button></div>
    <div class="vol-tools">
      <div class="chiprow">${dayChip('', 'All days')}${days.map(d => dayChip(d.id, typeof shortDate === 'function' ? shortDate(d.date) : d.date)).join('')}</div>
      <button class="chip ${UI.volOnlyOpen ? 'on' : ''}" onclick="UI.volOnlyOpen=!UI.volOnlyOpen;render()">Only show holes</button>
      <span style="flex:1"></span>
      <span class="vol-pl">Print</span>
      <button class="chip" onclick="printVolunteers('coverage')">Coverage</button>
      <button class="chip" onclick="printVolunteers('open')">Holes only</button>
      <button class="chip" onclick="printVolunteers('people')">By volunteer</button>
    </div>
    <div class="modal-body vol-body">
      ${volDatalist(people)}
      <div class="vol-main">${blocks || `<div class="vol-hint" style="padding:30px 0;text-align:center">${list.length ? 'No holes on this day.' : 'No competition sessions on this day.'}</div>`}</div>
      ${side}
    </div>
  </div>`;
}

// ── PRINT ─────────────────────────────────────────────────────────────
function printVolunteers(mode) {
  const list = volFiltered();
  if (!list.length) { toast('No competition sessions to print'); return; }
  const all = volSessions();
  const clash = volClashKeys(all);
  const title = (typeof genTitle === 'function' && genTitle()) || (S.meet && S.meet.name) || 'USA Diving';
  const dayName = UI.volDay ? volDayLabel({ dayId: UI.volDay }) : 'All days';
  const tot = volTotals(list);
  const tm = (a, b) => typeof f12r === 'function' ? f12r(a, b) : '';
  const byDay = [];
  list.forEach(v => { let g = byDay.find(x => x.id === v.sess.dayId); if (!g) byDay.push(g = { id: v.sess.dayId, label: volDayLabel(v.sess), items: [] }); g.items.push(v); });

  let body = '', sub = '';
  if (mode === 'open') {
    sub = 'Holes to fill';
    const rows = [];
    byDay.forEach(g => g.items.forEach(v => {
      v.evs.forEach(ev => {
        const c = volEvCoverage(ev);
        const miss = VOL_ROLES.filter(r => !c.crew.off[r.k] && !volClean(c.crew[r.k])).map(r => r.l);
        if (miss.length) rows.push({ g, v, what: evName(ev) + (evRound(ev) ? ' ' + evRound(ev) : ''), when: tm(ev.eventStartMinutes, ev.eventEndMinutes), roles: miss, note: c.crew.unplaced.join(', ') });
      });
      volExtras(v.sess.id).forEach(x => { if (!volClean(x.name)) rows.push({ g, v, what: 'Whole session', when: tm(v.t.eventStartMinutes, v.t.sessionEndMinutes), roles: [volClean(x.label) || 'Other'], note: '' }); });
    }));
    body = rows.length ? `<table class="vp-tbl vp-holes"><colgroup><col style="width:12%"><col style="width:10%"><col style="width:26%"><col style="width:17%"><col style="width:17%"><col style="width:18%"></colgroup>
      <thead><tr><th>Day</th><th>Session</th><th>Event</th><th>Time</th><th>Still needed</th><th>On the event, role not set</th></tr></thead><tbody>
      ${rows.map(r => `<tr><td>${esc(r.g.label)}</td><td>${esc(r.v.sess.title || '')}</td><td class="b">${esc(r.what)}</td><td class="m">${esc(r.when)}</td><td class="hole">${r.roles.map(esc).join('<br>')}</td><td class="nt">${esc(r.note)}</td></tr>`).join('')}
      </tbody></table>` : '<p class="vp-none">Every spot has a name.</p>';
  } else if (mode === 'people') {
    sub = 'Assignments by volunteer';
    const people = volPeople(list);
    body = people.map(p => {
      const it = p.items.slice().sort((a, b) => {
        const da = (S.meet.days || []).findIndex(d => d.id === a.v.sess.dayId), db = (S.meet.days || []).findIndex(d => d.id === b.v.sess.dayId);
        return da - db || a.s - b.s;
      });
      return `<section class="vp-person"><div class="vp-pn">${esc(p.name)}<span>${it.length} spot${it.length === 1 ? '' : 's'}</span></div>
        <table class="vp-tbl"><tbody>${it.map(a => {
          const dup = clash.has(volKey(p.name) + '|' + (a.ev ? a.ev.id : a.v.sess.id));
          return `<tr${dup ? ' class="dupr"' : ''}><td class="w1">${esc(volDayLabel(a.v.sess))}</td><td class="m w2">${esc(tm(a.s, a.e))}</td><td class="w3">${esc(a.v.sess.title || '')}</td><td class="b">${esc(a.ev ? evName(a.ev) + (evRound(a.ev) ? ' ' + evRound(a.ev) : '') : 'Session')}</td><td>${esc(a.role)}${dup ? ' <b class="dupt">Overlaps another spot</b>' : ''}</td></tr>`;
        }).join('')}</tbody></table></section>`;
    }).join('') || '<p class="vp-none">Nobody entered yet.</p>';
  } else {
    sub = 'Volunteer coverage';
    body = byDay.map(g => g.items.map((v, vi) => {
      const cov = volSessCoverage(v), peak = volPeak(v);
      const rows = v.evs.map(ev => {
        const c = volEvCoverage(ev), crew = c.crew;
        const cells = VOL_ROLES.map(r => {
          if (crew.off[r.k]) return '<td class="na">Not needed</td>';
          const n = volClean(crew[r.k]);
          if (!n) return '<td class="hole">OPEN</td>';
          return `<td class="${clash.has(volKey(n) + '|' + ev.id) ? 'dup' : ''}">${esc(n)}</td>`;
        }).join('');
        const un = crew.unplaced.length ? `<tr class="un"><td></td><td colspan="3">Role not set: ${esc(crew.unplaced.join(', '))}</td></tr>` : '';
        return `<tr><td class="b">${esc(evName(ev))}${evRound(ev) ? ` <span class="rd">${esc(evRound(ev))}</span>` : ''}<div class="m sm">${esc(tm(ev.eventStartMinutes, ev.eventEndMinutes))}</div></td>${cells}</tr>${un}`;
      }).join('');
      const ex = volExtras(v.sess.id).map(x => `<tr><td class="b">${esc(volClean(x.label) || 'Other')}</td><td colspan="3" class="${volClean(x.name) ? '' : 'hole'}">${esc(volClean(x.name) || 'OPEN')}</td></tr>`).join('');
      const status = (cov.open ? `<span class="st bad">${cov.open} open</span>` : '') + (cov.waiting ? ` <span class="st warn">${cov.waiting} need a role</span>` : '') + (!cov.open && !cov.waiting ? '<span class="st ok">Covered</span>' : '');
      return `<section class="vp-sess">${vi === 0 ? `<div class="vp-day">${esc(g.label)}</div>` : ''}<div class="vp-sh"><b>${esc(v.sess.title || 'Session')}</b><span>${esc(tm(v.t.eventStartMinutes, v.t.sessionEndMinutes))}</span><span>${peak.people} people${peak.events > 1 ? `, ${peak.events} events at once` : ''}</span><i></i>${status}</div>
        <table class="vp-tbl vp-cov"><colgroup><col style="width:31%"><col><col><col></colgroup><thead><tr><th>Event</th>${VOL_ROLES.map(r => `<th>${esc(r.l)}</th>`).join('')}</tr></thead><tbody>${rows}${ex}</tbody></table></section>`;
    }).join('')).join('');
  }

  const printed = new Date().toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  const tzTxt = typeof tzNote === 'function' ? tzNote() : '';
  // Chrome and Safari print their own header and footer (URL, date, page
  // title) inside the page margin. A zero @page margin removes them; the
  // repeating thead/tfoot of this frame table then supplies the margins and a
  // header and footer of our own on every sheet.
  const html = `<table class="vp-frame">
    <thead><tr><td><div class="vp-run"><span class="vp-runm">${esc(title)}</span><span>${esc(sub)} · ${esc(dayName)}</span></div></td></tr></thead>
    <tfoot><tr><td><div class="vp-ft"><span>USA Diving${tzTxt ? ' · ' + esc(tzTxt) : ''}</span><span>Printed ${esc(printed)}</span></div></td></tr></tfoot>
    <tbody><tr><td>
      <div class="vp-hd"><div><div class="vp-meet">${esc(title)}</div><div class="vp-sub">${esc(sub)} · ${esc(dayName)}</div></div>
        <div class="vp-tot"><span><b>${tot.need}</b> spots</span><span><b>${tot.filled}</b> filled</span>${tot.waiting ? `<span><b>${tot.waiting}</b> need a role</span>` : ''}<span class="${tot.open ? 'r' : ''}"><b>${tot.open}</b> open</span></div></div>
      <div class="vp-key">Each event needs an Announcer, a Gen 7 / DiveMeets operator and a Score writer. <b class="k-open">OPEN</b> = nobody yet. <b class="k-role">Role not set</b> = on the event, seat not decided.</div>
      <div class="vp-body">${body}</div>
    </td></tr></tbody>
  </table>`;

  const w = window.open('', '_blank');
  if (!w) { toast('Pop-up blocked. Allow pop-ups for this site and try again.', 5000); return; }
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"/><title>${esc(title)} — ${esc(sub)}</title>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@500;700&display=swap" rel="stylesheet">
  <style>${VOL_PRINT_CSS}</style></head><body>${html}</body></html>`);
  w.document.close();
  setTimeout(() => { try { w.focus(); w.print(); } catch (e) { } }, 700);
}

const VOL_PRINT_CSS = `
*{box-sizing:border-box;margin:0;padding:0}
:root{--navy:#171F69;--red:#E31937;--pool:#009AC7;--sky:#8FC3EA;--gray:#5F6062}
html,body{background:#fff;font-family:'Inter',system-ui,sans-serif;color:#1a1c2e;-webkit-print-color-adjust:exact;print-color-adjust:exact}
@page{size:letter portrait;margin:0}
body{padding:0 0.45in}
.vp-frame{width:100%;border-collapse:collapse}
.vp-frame>thead>tr>td,.vp-frame>tfoot>tr>td,.vp-frame>tbody>tr>td{padding:0}
.vp-run{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;padding:0.32in 0 6px;margin-bottom:10px;border-bottom:1px solid #D9DEE8;font-size:8.5px;font-weight:600;color:var(--gray);letter-spacing:.04em;text-transform:uppercase}
.vp-runm{color:var(--navy);font-weight:800;text-transform:none;letter-spacing:0;font-size:9.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:65%}
.vp-ft{display:flex;justify-content:space-between;margin-top:10px;padding:6px 0 0.3in;border-top:2px solid var(--navy);font-size:8.5px;color:var(--gray)}
.vp-hd{background:var(--navy);color:#fff;padding:12px 16px;display:flex;align-items:center;justify-content:space-between;gap:16px;border-bottom:3px solid var(--pool);border-radius:6px 6px 0 0}
.vp-meet{font-size:15px;font-weight:800;line-height:1.2}
.vp-sub{font-size:9.5px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:var(--sky);margin-top:3px}
.vp-tot{display:flex;gap:12px;font-size:10px;color:#dfe5ff;white-space:nowrap}
.vp-tot b{font-family:'JetBrains Mono',monospace;font-size:13px;color:#fff;margin-right:3px}
.vp-key{font-size:9px;color:var(--gray);padding:6px 2px 2px}
.vp-key b{font-weight:800;padding:0 4px;border-radius:3px}
.k-open{background:#FDE8EB;color:#B91230}.k-role{background:#FFFBEB;color:#B45309}
.vp-body{padding:8px 0 0}
.vp-day{font-size:12px;font-weight:800;color:var(--navy);text-transform:uppercase;letter-spacing:.06em;margin:6px 0 8px;padding-bottom:3px;border-bottom:2px solid var(--navy)}
.vp-sess{break-inside:avoid;page-break-inside:avoid;margin-bottom:14px}
.vp-sess .vp-day{margin-top:4px}
.vp-sh{display:flex;align-items:baseline;gap:10px;font-size:10px;color:var(--gray);margin-bottom:4px}
.vp-sh b{font-size:12px;color:#1a1c2e}
.vp-sh i{flex:1}
.st{font-size:9px;font-weight:800;text-transform:uppercase;letter-spacing:.05em;padding:2px 7px;border-radius:4px}
.st.ok{background:#ECFDF5;color:#047857}.st.warn{background:#FFFBEB;color:#B45309}.st.bad{background:#FDE8EB;color:#B91230}
.vp-tbl{width:100%;border-collapse:collapse;table-layout:fixed}
.vp-tbl tr{break-inside:avoid;page-break-inside:avoid}
.vp-holes td{font-size:9.5px}.vp-holes td:nth-child(-n+2),.vp-holes td.m{white-space:nowrap}
.vp-tbl th{background:#F2F4F8;color:var(--navy);font-size:8px;font-weight:800;letter-spacing:.07em;text-transform:uppercase;text-align:left;padding:4px 7px;border-bottom:1px solid #D9DEE8}
.vp-tbl td{padding:5px 7px;font-size:10.5px;vertical-align:top;border-bottom:1px solid #E6E9F0}
.vp-tbl td.b{font-weight:700}
.vp-tbl .m{font-family:'JetBrains Mono',monospace;font-size:9.5px;color:#4a5068}
.vp-tbl .sm{font-weight:500;margin-top:1px}
.vp-tbl .rd{font-size:8px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:var(--red);margin-left:4px}
.vp-tbl td.hole{background:#FDE8EB;color:#B91230;font-weight:800;letter-spacing:.04em}
.vp-tbl td.na{color:#9aa1b5;font-style:italic}
.vp-tbl td.dup,.vp-tbl tr.dupr td{background:#FFF7E6}
.vp-cov tr:has(+ tr.un) td{border-bottom:none}
.vp-tbl tr.un td{font-size:9.5px;color:#B45309;padding-top:0;border-bottom:1px solid #E6E9F0}
.vp-tbl td.nt{font-size:9.5px;color:#B45309}
.dupt{color:#B45309;font-size:9px;margin-left:6px}
.vp-person{break-inside:avoid;page-break-inside:avoid;margin-bottom:12px}
.vp-pn{font-size:12.5px;font-weight:800;color:var(--navy);padding-bottom:3px;border-bottom:2px solid var(--navy);margin-bottom:3px;display:flex;justify-content:space-between;align-items:baseline}
.vp-pn span{font-size:9.5px;font-weight:600;color:var(--gray)}
.vp-person td.w1{width:110px}.vp-person td.w2{width:150px}.vp-person td.w3{width:80px}
.vp-none{font-size:12px;color:var(--gray);padding:20px 0}
@media screen{body{max-width:8.5in;margin:0 auto;background:#fff}}
`;
