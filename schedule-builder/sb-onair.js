// ── ON-AIR SESSION EDITOR ─────────────────────────────────────────────
// The editor for a block on the broadcast clock. It used to be one long page:
// block settings, a broadcast panel that grew a feature at a time, a second
// announcer panel repeating half of it, judges, volunteers, then the events
// with more broadcast controls inside each card. Same settings, laid out in
// the order the show runs:
//
//   pinned header  show window, runtime, USA Diving share, the actions
//   Run-of-show    the sheet itself, one tap away (the "quick summary")
//   Set up         sections in show order, each folding to a one-line summary
//
// Nothing here changes timing. Every control calls the same setter it always
// did, and the markup for each control comes from bcastSessParts() and the
// existing panels; this file only decides where it sits.

function oaIsOpen(key) { return !!(UI.oaOpen && UI.oaOpen[key]); }
// Called from ontoggle, so it records the state and does NOT re-render: the
// <details> has already opened or closed itself.
function oaToggle(key, open) { UI.oaOpen = Object.assign({}, UI.oaOpen, { [key]: !!open }); }
function oaSetView(v) {
  UI.oaView = v; render();
  // Each view starts at its top, not wherever the other one was scrolled to.
  document.querySelectorAll('.edit-bg .modal, .ep-body[data-edit-body]').forEach(el => { el.scrollTop = 0; });
}
function oaOpenSec(key) {
  UI.oaView = 'edit';
  UI.oaOpen = Object.assign({}, UI.oaOpen, { [key]: true });
  render();
  setTimeout(() => { const el = document.querySelector(`.oa-sec[data-oa="${key}"]`); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 30);
}

function oaSec(key, title, summary, body, warn) {
  return `<details class="oa-sec ${warn ? 'warn' : ''}" data-oa="${key}" ${oaIsOpen(key) ? 'open' : ''} ontoggle="oaToggle('${key}',this.open)">
    <summary class="oa-sum"><span class="oa-chev" aria-hidden="true"></span><span class="oa-t">${title}</span><span class="oa-s">${summary}</span></summary>
    <div class="oa-body">${body}</div>
  </details>`;
}

// ── PINNED HEADER ─────────────────────────────────────────────────────
function oaShare(sess, rows) {
  if (typeof bcastInvOn !== 'function' || !bcastInvOn()) return null;
  const t = bcastInventoryOf(rows);
  if (!t) return { txt: 'No commercial breaks marked', cls: '' };
  const ok = t.usad === t.target && !t.flags.length;
  return { txt: `USA Diving ${+t.usadUnits.toFixed(2)} of ${t.targetUnits} units`, cls: ok ? 'ok' : 'bad' };
}

function renderOnAirHead(sess) {
  const P = bcastSessParts(sess);
  const rows = P.rows;
  if (!rows.length) return '';
  const view = UI.oaView === 'ros' ? 'ros' : 'edit';
  const share = oaShare(sess, rows);
  const coaches = bcastForCoaches();
  const owner = bcastBreakOwner(sess);
  const copyEv = owner ? owner.id : (P.evs[0] && P.evs[0].id) || '';
  return `<div class="oa-bar">
    <div class="oa-stats">
      <div><span class="oa-l">Show</span><span class="oa-v">${bclockShort(rows[0].startSec)} – ${bclockShort(rows[rows.length - 1].endSec)}</span></div>
      <div><span class="oa-l">Runtime</span><span class="oa-v">${bsec(P.totalSec)}</span></div>
      <div><span class="oa-l">vs. standard</span><span class="oa-v ${P.delta > 0 ? 'up' : ''}">${P.delta > 0 ? '+' : ''}${P.delta} min</span></div>
      ${share ? `<button type="button" class="oa-share ${share.cls}" onclick="oaOpenSec('inv')" title="Commercial time for this broadcast">${share.txt}</button>` : ''}
    </div>
    <div class="oa-acts">
      <div class="oa-seg" role="tablist">
        <button type="button" role="tab" class="${view === 'edit' ? 'on' : ''}" onclick="oaSetView('edit')">Set up</button>
        <button type="button" role="tab" class="${view === 'ros' ? 'on' : ''}" onclick="oaSetView('ros')">Run-of-show</button>
      </div>
      <span style="flex:1"></span>
      <button type="button" class="btn btn-sm btn-p" onclick="UI.bcastSessId='${sess.id}';printBroadcast()" title="Print or save this block's run-of-show">${coaches ? "Print coaches' copy" : 'Print / PDF'}</button>
      <button type="button" class="btn btn-sm" onclick="printAnnouncer('${sess.id}')" title="The same show, set for reading aloud: large type, names and clubs, cues kept apart from what is read">Announcer script</button>
      <button type="button" class="btn btn-sm" onclick="UI.modal='pa-cues';render()" title="The wording the PA reads for each moment, for every broadcast in the meet">PA wording</button>
      ${bcastAllFinals().length > 1 ? `<button type="button" class="btn btn-sm" onclick="openBcastCopy('${sess.id}','${copyEv}')" title="Copy this block's breaks and show setup to other finals">Copy to finals…</button>` : ''}
    </div>
  </div>`;
}

// ── RUN-OF-SHOW VIEW ──────────────────────────────────────────────────
function renderOnAirRos(sess) {
  const timed = bcastSessScope(allTimed(), sess.id);
  const coaches = bcastForCoaches();
  return `<div class="oa-ros">
    <div class="oa-ros-hd">
      <div class="chiprow">${bcastCopyChips()}</div>
      <span class="bc-hint">${bcastCopyNote()}</span>
    </div>
    <div class="oa-ros-sheet">${renderBcastSheet(timed, { forCoaches: coaches, showCues: !coaches })}</div>
    <div class="oa-ros-ft">
      ${coaches ? '' : `<button class="btn btn-sm" onclick="busy(this,exportBroadcast)">Run-of-show (.xlsx)</button>`}
      <button class="btn btn-sm" onclick="UI.modal='bcast-preview';UI.bcastSessId='${sess.id}';render()">Open full size</button>
    </div>
  </div>`;
}

// ── SUMMARIES (one line each, what you would check at a glance) ───────
const oaJoin = a => a.filter(Boolean).join(' · ');
function oaBrkWord(sec, tag) { return sec ? `${bmmss(sec)}${tag && tag.comm ? ' commercial' : ''}` : 'none'; }

function oaIntroSummary(sess, P) {
  const c = P.c;
  if (c.introsOn === false) return oaJoin([`No introductions`, `boards close ${c.boardsCloseMin} min`, `break ${oaBrkWord(bcastResetSec(c), bcastSessBrkTag(c, 'reset', c.resetName, bcastResetSec(c)))}`]);
  const cov = bcastIntrosCoveredBy(sess);
  const nAth = P.evs.reduce((a, e) => a + entryValue(e), 0);
  let intro;
  if (cov) intro = `Introduced in ${esc(typeof sessLabelOf === 'function' ? sessLabelOf(cov, null) : 'the block before')}`;
  else if (Number(c.introFlatMin) > 0) intro = `Intros ${c.introFlatMin} min`;
  else intro = `${nAth} finalists, ${bmmss(nAth * Number(c.introSecPer || 0))}${c.introMode === 'withNext' ? ' + next block' : ''}`;
  let order = '';
  try { const st = annOrderStatus(sess); if (st.total) order = st.filled === st.total ? 'dive order loaded' : `<b class="oa-warn">dive order ${st.filled}/${st.total}</b>`; } catch (e) { }
  const an = bcastAnthemSec(sess, c);
  const rs = bcastResetSec(c);
  return oaJoin([intro, order, an ? `anthem ${bmmss(an)}` : '', `reset ${oaBrkWord(rs, bcastSessBrkTag(c, 'reset', c.resetName, rs))}`]);
}

function oaRoundsSummary(sess, P) {
  const owner = bcastBreakOwner(sess) || P.evs[0];
  if (!owner) return '';
  const n = bcastDives(owner);
  const br = bcastBreaks(owner).slice(0, Math.max(0, n - 1));
  const list = br.map(b => brkSec(b, 0)).map(s => s ? bmmss(s) : '–').join(' ');
  const comm = br.filter(b => brkTag(b.name, b, brkSec(b, 0)).comm).length;
  const spds = [...new Set(P.evs.map(bcastEvSpd))].map(s => s + 's').join('/');
  return oaJoin([P.multi ? (P.c.interleave ? 'Alternate rounds' : '<b class="oa-warn">One event, then the other</b>') : '',
    `${spds} per diver`, `breaks ${list || 'none'}`, comm ? `${comm} commercial` : '']);
}

function oaAwardsSummary(sess, P) {
  const c = P.c;
  const mode = { none: 'No awards here', after: 'After each event', end: P.multi ? 'Both at the end' : 'At the end', next: 'After the next block' }[c.awardsMode] || '';
  if (c.awardsMode === 'none') return mode;
  const heldOnly = bcastDefersAwards(sess) && !bcastAwardsSourceFor(sess);
  const aSec = bcastAwardsSec(c);
  return oaJoin([mode, `flash ${c.flashMin}`, heldOnly ? '' : `prep ${c.ceremonyPrepMin}`, heldOnly ? '' : `ceremony ${c.ceremonyMin} min`,
    heldOnly ? '' : (aSec ? `break ${oaBrkWord(aSec, bcastSessBrkTag(c, 'awardsBreak', c.awardsBreakName || 'Commercial break', aSec))}` : '')]);
}

// ── THE EDITOR BODY ───────────────────────────────────────────────────
// parts.block: the block's own settings (note, warm-up, buffer, parallel, Part of)
// parts.events: the Events list without per-event broadcast controls
function renderOnAirEditor(sess, parts) {
  if (UI.oaView === 'ros') return renderOnAirRos(sess);
  const P = bcastSessParts(sess);
  const c = P.c;
  const tags = sessTags(sess);
  const tagLbl = tags.length ? tags.map(k => (EVENT_TAGS.find(t => t.k === k) || { l: k }).l).join(', ') : 'Shared';
  const buf = Number(sess.bufferMinutes || 0);

  const blockSum = oaJoin([`Warm-up ${f12(sess.warmupStartMinutes)}, ${sess.warmupMinutes || 55} min`, buf ? `${buf} min buffer after` : '', tagLbl]);
  const blockBody = `${parts.block}
    <div class="oa-off"><span>Broadcast timing is on for this block.</span>
      <button class="chip" onclick="setBcast('${sess.id}','on',false)">Turn broadcast timing off</button></div>`;

  // Rounds & breaks: the two-finals choice, then each event's pace and breaks.
  const owner = bcastBreakOwner(sess);
  const evBlocks = P.evs.map(ev => `<div class="oa-ev">
      <div class="oa-ev-t">${esc(evName(ev))}${evRound(ev) ? ` <span class="ev-badge ${(ev.round || '').toLowerCase().replace(/[^a-z]+/g, '')}">${esc(evRound(ev))}</span>` : ''}</div>
      ${renderBcastEvPanel(sess, ev)}
    </div>`);
  // The event that owns the breaks goes first, so the editable list is on top.
  if (owner) { const i = P.evs.findIndex(e => e.id === owner.id); if (i > 0) evBlocks.unshift(evBlocks.splice(i, 1)[0]); }
  const roundsBody = `${P.twoFinals}${evBlocks.join('')}`;

  let invWarn = false;
  try { const sh = oaShare(sess, P.rows); invWarn = !!(sh && sh.cls === 'bad'); } catch (e) { }
  const share = oaShare(sess, P.rows);

  const judgesHtml = typeof renderJudgesSessPanel === 'function' ? renderJudgesSessPanel(sess) : '';
  let judgesSum = '';
  try { const d = jSessDefaults(sess); judgesSum = `Prelim ${d.prelimSize} · final ${d.finalSize} · synchro ${d.synchroSize}`; } catch (e) { }
  const volHtml = typeof renderVolSessPanel === 'function' ? renderVolSessPanel(sess) : '';
  let volSum = '', volBad = false;
  try { const v = volSessions().find(x => x.sess.id === sess.id); if (v) { const cov = volSessCoverage(v); volSum = volPill(cov); volBad = cov.open > 0; } } catch (e) { }

  const evNames = (sess.events || []).map(evName);
  const combined = (sess.events || []).some(e => e.combinedWith);

  return `<div class="oa">
    ${oaSec('block', 'Block', blockSum, blockBody)}
    ${c.introsOn === false
      ? oaSec('intro', 'Before round one', oaIntroSummary(sess, P), P.intro)
      : oaSec('intro', 'Introductions &amp; anthem', oaIntroSummary(sess, P), P.intro)}
    ${oaSec('rounds', 'Rounds &amp; breaks', oaRoundsSummary(sess, P), roundsBody)}
    ${P.awards ? oaSec('awards', 'Awards', oaAwardsSummary(sess, P), P.awards) : ''}
    ${oaSec('inv', 'Commercial time', share ? share.txt : 'Not tracked for this meet', P.inv, invWarn)}
    ${judgesHtml ? oaSec('judges', 'Judges', judgesSum, judgesHtml) : ''}
    ${volHtml ? oaSec('vol', 'Volunteers', volSum, `${volHtml}<div class="chiprow" style="margin-top:8px"><button class="chip" onclick="openVolunteers('${sess.id}')">Whole meet volunteers…</button></div>`, volBad) : ''}
    ${oaSec('events', 'Events', oaJoin([`${evNames.length} event${evNames.length === 1 ? '' : 's'}`, combined ? 'combined' : '', esc(evNames.join(' + '))]), parts.events)}
  </div>`;
}
