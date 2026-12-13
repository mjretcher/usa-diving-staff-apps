/* ═══════════════════════════════════════════════════════════════════════
   BROADCAST RUN-OF-SHOW
   ───────────────────────────────────────────────────────────────────────
   A PRESENTED FINAL runs on a broadcast clock, not the standard throughput
   clock. A televised/streamed dive is not "how long does the dive take" —
   it is: name announced → walk → dive → music sting → two commentators talk
   it through → replay/camera cuts → score. That is 45–60 seconds per diver,
   not 32.

   This is available on ANY final — Senior, Junior, Junior Synchro, E/W/C,
   Zone — and is opt-in per session. It began as a Senior Nationals tool, but
   the show is the same shape wherever a final is presented rather than just
   run. Junior Synchro is the case that opened it up: finals-only, no prelim
   to pace it, and it needs a break after every round.

   This module is AUTHORITATIVE. When broadcast timing is switched on for a
   session, calcSessTiming() defers to bcastTiming() and the entire day
   reflows around it — published schedule, downstream sessions, exports.
   The broadcast clock IS the schedule for those sessions.

   Show spine (matches the World Aquatics run-of-show format):
     warm-up ends / CLOSE BOARDS
       → gap (default 10 min: deck clears, judges seat, broadcast opens)
       → ATHLETE PRESENTATION (intros)
       → RESET / commercial break (default 3 min, athletes get ready)
       → ROUND 1 … break … ROUND 2 … break … final round
       → FLASH INTERVIEWS → CEREMONY PREP → CEREMONY
       → FINISH

   Every break is named and independently timed, so "National commercial",
   "Host commercial", "Sponsor read" and a plain 90-second reset can all sit
   in the same session and read correctly to the producer and the PA.

   Results / standings time is BAKED INTO the per-diver seconds (per Mike) —
   there is deliberately no separate results column.
═══════════════════════════════════════════════════════════════════════ */

// ── ELIGIBILITY ───────────────────────────────────────────────────────
// ANY FINAL can be run on the broadcast clock — Senior, Junior, Junior
// Synchro, E/W/C, Zone. It started as a Senior Nationals tool, but the shape
// of the show is the same wherever a final is being presented rather than
// simply run: introduce the field, dive a round, take a break, dive again.
// Junior Synchro is the case that forced this — it is finals-only, so there
// is no prelim to pace it, and it needs the round-by-round breaks.
//
// Eligibility is deliberately wide; ACTUALLY running on this clock is still
// opt-in per session (sess.bcast.on), so nothing changes for any block until
// it is switched on by hand. National Qualifier events carry round
// "Qualifier" and so never qualify.
/* WHAT CAN RUN ON THE BROADCAST CLOCK

   Finals, always \u2014 that is what this was built for.

   And senior preliminary rounds, because a synchro prelim has the same problem a
   final does: left alone it runs faster than the building can follow, and there
   is no way to pace it out or hand anyone a run-of-show. There is no television
   involved here; the clock is being used for what it actually is, a way to slow
   a session down and write down the shape of it.

   Junior prelims are deliberately excluded. The Junior Circuit runs long fields
   on tight facility windows, where pacing out is the opposite of what the day
   needs, and the junior announcer script already covers that block. */
function isBcastEv(sess, ev) {
  if (!ev || ev.style === 'Custom Block') return false;
  if (ev.round === 'Final') return true;
  if (ev.round === 'Prelim' || ev.round === 'Semifinal') return isSeniorish(sess, ev);
  return false;
}
// Medals are only given out after a final. A prelim block gets the pacing and the
// run-of-show; it does not get a ceremony, a prep window or a results flash.
/* Naming the block on the sheet.

   Event names carry level, gender and apparatus but not the round, which was
   fine while only finals ran on this clock. Now that a synchro prelim can too,
   "Senior Synchro Men 3-Meter & Senior Synchro Women 10-Meter" is the same title
   on both days of the meet, and the sheet on the desk does not say which one you
   are holding.

   One round shared across the block is said once at the end \u2014 repeating it after
   every event name is noise. A block holding different rounds says it per event,
   because there the round is the thing telling them apart. */
const BCAST_ROUND_WORD = { Prelim: ['Prelim', 'Prelims'], Semifinal: ['Semifinal', 'Semifinals'], Final: ['Final', 'Finals'] };
function bcastRoundWord(round, plural) {
  const w = BCAST_ROUND_WORD[round];
  return w ? w[plural ? 1 : 0] : '';
}
// Does anything on this block end in a medal? Two ways it can be no: the block
// holds no final (a prelim gives out nothing), or awards have been switched off
// for it. Everything downstream of a ceremony \u2014 the prep window, the break
// around it, the flash interviews \u2014 hangs off this one answer, so the settings
// for those can disappear when the answer is no instead of sitting there
// collecting numbers that will never be used.
function bcastAwardsHappen(sess) {
  if (!bcastHasFinal(sess)) return false;
  return bcastCfg(sess).awardsMode !== 'none';
}
function bcastBlockTitle(evs, sep) {
  const list = (evs || []).filter(Boolean);
  if (!list.length) return '';
  const join = sep || '  &  ';
  const rounds = Array.from(new Set(list.map(e => e.round).filter(Boolean)));
  if (rounds.length === 1) {
    const w = bcastRoundWord(rounds[0], list.length > 1);
    return list.map(evName).join(join) + (w ? ' \u2014 ' + w : '');
  }
  return list.map(e => {
    const w = bcastRoundWord(e.round, false);
    return evName(e) + (w ? ' ' + w : '');
  }).join(join);
}
function bcastHasFinal(sess) {
  return ((sess && sess.events) || []).some(e => isBcastEv(sess, e) && e.round === 'Final');
}
// Gates preliminary rounds onto the clock, and shades the wording on the
// off-state panel so a Zone final does not get sold a television show.
function isSeniorish(sess, ev) {
  if (/^senior/i.test((ev && ev.level) || '')) return true;
  try { return sessTags(sess).includes('senior'); } catch (e) { return false; }
}
function sessHasBcastEvents(sess) {
  if (!sess || sess.isPractice) return false;
  return (sess.events || []).some(e => isBcastEv(sess, e));
}
function bcastOn(sess) {
  return Boolean(sess && sess.bcast && sess.bcast.on && sessHasBcastEvents(sess));
}

// ── DEFAULTS ──────────────────────────────────────────────────────────
const BCAST_SPD_CHOICES = [45, 50, 55, 60];
const BCAST_DEFAULTS = {
  on: false,
  boardsCloseMin: 10,      // gap from boards closing to athlete presentation
  introSecPer: 20,         // seconds per athlete during introductions
  introFlatMin: 0,         // >0 overrides the per-athlete calculation
  resetMin: 3,             // legacy minutes mirror of resetSec
  resetSec: 180,           // the "get ready" break around the introductions
  resetName: 'Commercial break',
  resetPos: 'afterIntros', // inBoards | beforeIntros | midIntros | afterIntros
  resetSplitAfter: 0,      // midIntros only — athlete number to break after (0 = halfway)
  introsOn: true,          // false = no walk-out at all; the block goes straight to diving
  introMode: 'own',        // own | withNext — introduce the next block's finalists here too
  // anthemOn is left unset: unset = automatic (the first finals of the night
  // only). true / false is a hand-set override for one block.
  anthemSec: 90,           // National Anthem length — played straight after the introductions
  interleave: true,        // two finals in one session alternate round by round
  awardsMode: 'end',       // 'after' = ceremony follows each event | 'end' = both at the end
  flashMin: 5,
  ceremonyPrepMin: 5,
  ceremonyMin: 8,
  awardsBreakSec: 0,            // 0 = no break around the awards (default)
  awardsBreakName: 'Commercial break',
  awardsBreakPos: 'inPrep',     // inPrep | beforePrep | beforeCeremony
};
// Switching on seeds the break with a name that fits the block. A prelim sheet
// that says COMMERCIAL BREAK when nothing is being broadcast is a wrong fact on
// a printed page, and the name is the one default that cannot be inferred later.
function bcastTurnOn(sessId) {
  const sess = S.sessions.find(x => x.id === sessId);
  if (sess && !bcastHasFinal(sess)) {
    if (!(sess.bcast && sess.bcast.resetName)) setBcast(sessId, 'resetName', 'Break');
    if (!(sess.bcast && sess.bcast.introsOn !== undefined)) setBcast(sessId, 'introsOn', false);
  }
  setBcast(sessId, 'on', true);
}
function bcastCfg(sess) {
  return Object.assign({}, BCAST_DEFAULTS, sess.bcast || {});
}
function bcastEvSpd(ev) {
  const v = Number(ev && ev.bcast && ev.bcast.spd);
  return v > 0 ? v : 45;
}
function bcastDives(ev) {
  return Math.max(1, Number(ev.numberOfDives || ev.defaultDives || 0) || 1);
}
// Dive order for a combined-finals session: biggest field first, ties keep the
// order the events already sit in on the session so it stays predictable.
function bcastDiveOrder(evs) {
  return evs.map((e, i) => ({ e, i }))
    .sort((a, b) => (entryValue(b.e) - entryValue(a.e)) || (a.i - b.i))
    .map(x => x.e);
}

// Two finals alternating rounds are run as ONE event: round 1 of each, a break,
// round 2 of each, a break. So there is one break per round, not one per event
// per round, and it is taken from a single event's settings — the event with
// the most rounds, because it is the only one that has a slot for every round
// (ties go to the event that dives first). Null when the block is not combined.
function bcastCombined(sess) {
  const evs = (sess.events || []).filter(e => isBcastEv(sess, e));
  return evs.length > 1 && Boolean(bcastCfg(sess).interleave);
}
function bcastBreakOwner(sess) {
  if (!bcastCombined(sess)) return null;
  const order = bcastDiveOrder((sess.events || []).filter(e => isBcastEv(sess, e)));
  return order.reduce((a, e) => bcastDives(e) > bcastDives(a) ? e : a, order[0]);
}

// ── BREAK LENGTHS ─────────────────────────────────────────────────────
// Breaks are stored in SECONDS. A television break is not always a round
// number of minutes — it can be a 30-second reset between rounds, a 90-second
// sponsor read, or a full 3-minute national commercial after round 2 and 4.
// Older schedules stored whole/half minutes in `min`; those are read and
// converted on the fly, and every write mirrors `min` back out so a schedule
// saved here still reads correctly in an older cached copy of the app.
const BCAST_BREAK_DEFAULT_SEC = 120;
const BCAST_BREAK_PICKS = [0, 30, 60, 90, 120, 180];   // None · 0:30 · 1:00 · 1:30 · 2:00 · 3:00
const BCAST_BREAK_MAX_SEC = 3600;

function brkSec(b, dflt) {
  if (!b) return dflt;
  if (b.sec != null && b.sec !== '') return clampSec(Number(b.sec));
  if (b.min != null && b.min !== '') return clampSec(Number(b.min) * 60);
  return dflt;
}
function clampSec(v) {
  v = Math.round(Number(v) || 0);
  return Math.min(BCAST_BREAK_MAX_SEC, Math.max(0, v));
}
// One break slot after each round. Slots are seeded on demand and preserved by
// index when a dive count changes, so a producer's naming/timing survives edits.
function bcastBreaks(ev) {
  const n = bcastDives(ev);
  const cur = (ev.bcast && Array.isArray(ev.bcast.breaks)) ? ev.bcast.breaks : [];
  const out = [];
  for (let i = 0; i < n; i++) {
    const b = cur[i] || {};
    const sec = brkSec(b, BCAST_BREAK_DEFAULT_SEC);
    out.push(brkCarry({ name: b.name != null ? b.name : 'Break', sec, min: sec / 60 }, b));
  }
  return out;
}

// ── COMMERCIAL INVENTORY ──────────────────────────────────────────────
// A break is either commercial time or stays in-house (leaderboard, score
// graphics). Commercial time is shared with the broadcast partner: USA Diving
// holds a percentage of it, counted in units, per broadcast. The percentage,
// the unit and the standard rounds are meet settings, because they come from
// the agreement and the agreement changes.
const BCAST_INV_DEFAULTS = { sharePct: 25, unitSec: 15, menRounds: [2, 4], womenRounds: [2, 4] };
const BCAST_STD_COMM_SEC = 90, BCAST_STD_HOUSE_SEC = 30;
function bcastInv() { return Object.assign({}, BCAST_INV_DEFAULTS, (S.meet && S.meet.inventory) || {}); }
function bcastInvOn() { return !(S.meet && S.meet.inventory && S.meet.inventory.on === false); }
function setBcastInv(field, value) {
  upd(s => {
    if (!s.meet.inventory) s.meet.inventory = {};
    if (field === 'sharePct') value = Math.min(100, Math.max(0, Number(value) || 0));
    if (field === 'unitSec') value = Number(value) === 15 ? 15 : 30;
    if (field === 'menRounds' || field === 'womenRounds') {
      value = String(value).split(/[^0-9]+/).map(Number).filter(n => n >= 1 && n <= 20);
      value = Array.from(new Set(value)).sort((a, b) => a - b);
    }
    s.meet.inventory[field] = value;
  });
}
// Extra fields ride along whenever a break is rebuilt, so tagging one is never
// undone by changing its length.
function brkCarry(out, b) {
  if (b && (b.comm === true || b.comm === false)) out.comm = b.comm;
  if (b && b.own) out.own = b.own;
  if (b && b.usadSec != null) out.usadSec = b.usadSec;
  return out;
}
// Breaks saved before this existed are read from their name, so a schedule that
// already says "Commercial Break - USAD" is counted without being retagged.
function brkTag(name, o, sec) {
  o = o || {};
  sec = Math.max(0, Number(sec) || 0);
  const nm = String(name || '');
  const comm = sec > 0 && ((o.comm === true || o.comm === false) ? o.comm : /commercial/i.test(nm));
  const own = (o.own === 'usad' || o.own === 'espn' || o.own === 'split') ? o.own
    : (/usad|usa diving/i.test(nm) ? 'usad' : 'espn');
  const usadSec = !comm ? 0 : own === 'usad' ? sec : own === 'split' ? Math.min(sec, Math.max(0, Math.round(Number(o.usadSec) || 0))) : 0;
  return { comm, own, usadSec };
}
function bcastSessBrkTag(c, pfx, name, sec) {
  return brkTag(name, { comm: c[pfx + 'Comm'], own: c[pfx + 'Own'], usadSec: c[pfx + 'UsadSec'] }, sec);
}
// The tally for one broadcast, read off its run-of-show rows.
function bcastInventoryOf(rows) {
  if (!bcastInvOn()) return null;
  const br = (rows || []).filter(r => r.inv && r.inv.comm && r.durSec > 0);
  if (!br.length) return null;
  const inv = bcastInv();
  const unit = inv.unitSec, pct = Number(inv.sharePct) || 0;
  const total = br.reduce((a, r) => a + r.durSec, 0);
  const usad = br.reduce((a, r) => a + r.inv.usadSec, 0);
  // The share is worked out in whole units, not seconds: count the units of
  // commercial time, take the percentage, and round to the nearest unit (an
  // exact half goes to the partner). 25% of 38 units is 9.5, so 9.
  const units = Math.floor(total / unit);
  const targetUnits = Math.ceil(units * pct / 100 - 0.5);
  const target = targetUnits * unit;
  const usadUnits = usad / unit;
  const u = n => `${+(+n).toFixed(2)} unit${Math.abs(n) === 1 ? '' : 's'}`;
  const flags = [];
  br.filter(r => r.durSec % unit !== 0).forEach(r =>
    flags.push(`${r.breakLabel || r.label} at ${bclockShort(r.startSec)} is ${bmmss(r.durSec)}, which is not a multiple of ${unit} seconds.`));
  if (usad % unit !== 0) flags.push(`USA Diving's ${bmmss(usad)} is not a whole number of ${unit}-second units.`);
  const diff = usad - target;
  if (diff < 0) flags.push(`USA Diving has ${u(usadUnits)} of its ${u(targetUnits)}. ${u(-diff / unit)} (${bmmss(-diff)}) still to assign.`);
  if (diff > 0) flags.push(`USA Diving has ${u(usadUnits)}, which is ${u(diff / unit)} (${bmmss(diff)}) over its ${u(targetUnits)}.`);
  return { total, usad, espn: total - usad, target, unit, pct, units, targetUnits, usadUnits, count: br.length, flags };
}
function bcastInventory(sess) {
  if (!bcastOn(sess)) return null;
  const t = sess.timing || calcSessTiming(sess);
  return bcastInventoryOf(t && t.bcastRows);
}
// Standard commercial rounds for a senior individual final, by gender.
function bcastStdRounds(ev) {
  if (!ev || ev.round !== 'Final') return null;
  if (!/^senior/i.test(ev.level || '') || /synchro/i.test((ev.level || '') + ' ' + (ev.style || ''))) return null;
  const inv = bcastInv(), n = bcastDives(ev);
  const pick = /^(men|boys)$/i.test(ev.gender || '') ? inv.menRounds : /^(women|girls)$/i.test(ev.gender || '') ? inv.womenRounds : null;
  return Array.isArray(pick) ? pick.filter(r => r >= 1 && r < n) : null;
}
function bcastCommRounds(ev) {
  const br = bcastBreaks(ev), n = bcastDives(ev), out = [];
  for (let i = 0; i < n - 1; i++) if (brkTag(br[i].name, br[i], brkSec(br[i], 0)).comm) out.push(i + 1);
  return out;
}
function bcRoundList(a) { return a.length < 3 ? a.join(' and ') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }
function bcastOffStandard(ev) {
  const std = bcastStdRounds(ev);
  if (!bcastInvOn() || !std || !std.length) return null;
  const cur = bcastCommRounds(ev);
  return cur.join(',') === std.join(',') ? null : { std, cur };
}
function bcastStdBreaks(ev) {
  const std = bcastStdRounds(ev);
  if (!bcastInvOn() || !std || !std.length) return null;
  const n = bcastDives(ev);
  return Array.from({ length: n }, (_, i) => {
    if (i === n - 1) return { name: 'Break', sec: BCAST_BREAK_DEFAULT_SEC, min: BCAST_BREAK_DEFAULT_SEC / 60 };
    return std.includes(i + 1)
      ? { name: 'Commercial break', sec: BCAST_STD_COMM_SEC, min: BCAST_STD_COMM_SEC / 60, comm: true }
      : { name: 'Break', sec: BCAST_STD_HOUSE_SEC, min: BCAST_STD_HOUSE_SEC / 60, comm: false };
  });
}
// Moves an existing final onto the standard rounds without touching the breaks
// that are already right.
function setBcastStdBreaks(sessId, evId) {
  upd(s => {
    const sess = s.sessions.find(x => x.id === sessId); if (!sess) return;
    const ev = sess.events.find(e => e.id === evId); if (!ev) return;
    const std = bcastStdRounds(ev); if (!std) return;
    if (!ev.bcast) ev.bcast = {};
    const cur = bcastBreaks(ev), n = bcastDives(ev);
    for (let i = 0; i < n - 1; i++) {
      const b = cur[i], was = brkTag(b.name, b, brkSec(b, 0)).comm;
      if (std.includes(i + 1)) {
        if (!was) { b.sec = BCAST_STD_COMM_SEC; b.min = b.sec / 60; if (!/commercial/i.test(b.name || '')) b.name = 'Commercial break'; }
        b.comm = true;
      } else {
        if (was) { b.sec = BCAST_STD_HOUSE_SEC; b.min = b.sec / 60; if (/commercial/i.test(b.name || '')) b.name = 'Break'; }
        b.comm = false;
      }
    }
    ev.bcast.breaks = cur;
    cascadeSession(s, sess.id);
  });
}
const BCAST_OWN_LABEL = { espn: 'Network', usad: 'USA Diving', split: 'Split' };
function brkOwnText(r) {
  if (!r || !r.inv) return '';
  if (!r.inv.comm) return 'In-house';
  if (r.inv.own === 'split') return `Commercial \u00b7 USA Diving ${bmmss(r.inv.usadSec)}, Network ${bmmss(r.durSec - r.inv.usadSec)}`;
  return 'Commercial \u00b7 ' + BCAST_OWN_LABEL[r.inv.own];
}
// The two switches under a break: what kind it is and, if commercial, whose.
function bcInvCtl(tag, sec, call) {
  if (!bcastInvOn() || !(sec > 0)) return '';
  const b = (on, js, l) => `<button type="button" class="bc-dp ${on ? 'on' : ''}" onclick="${js}">${l}</button>`;
  return `<div class="bc-br-inv">
    ${b(!tag.comm, call('comm', 'false'), 'In-house')}${b(tag.comm, call('comm', 'true'), 'Commercial')}
    ${tag.comm ? `<span class="bc-br-inv-sep"></span>${['espn', 'usad', 'split'].map(k => b(tag.own === k, call('own', `'${k}'`), BCAST_OWN_LABEL[k])).join('')}` : ''}
    ${tag.comm && tag.own === 'split' ? `<span class="bc-br-inv-split">USA Diving <input class="ep-inp bc-dur-i" type="number" min="0" max="${sec}" step="${bcastInv().unitSec}" value="${tag.usadSec}" aria-label="USA Diving seconds" onchange="${call('usadSec', 'Number(this.value)||0')}"/> sec of ${bmmss(sec)}</span>` : ''}
  </div>`;
}
function bcSessInvCtl(sess, c, pfx, name, sec) {
  return bcInvCtl(bcastSessBrkTag(c, pfx, name, sec), sec, (f, v) => `setBcast('${sess.id}','${pfx}${f.charAt(0).toUpperCase() + f.slice(1)}',${v})`);
}
function bcastInvIssues(sess) {
  if (!bcastInvOn() || !bcastOn(sess)) return [];
  const out = [];
  const inv = bcastInventory(sess);
  if (inv) inv.flags.forEach(f => out.push({ title: 'Commercial time needs a look', detail: f }));
  (sess.events || []).forEach(ev => {
    if (!isBcastEv(sess, ev)) return;
    const off = bcastOffStandard(ev);
    if (off) out.push({ title: 'Commercial breaks are not on the standard rounds', detail: `${evName(ev)} has commercial breaks after ${off.cur.length ? 'rounds ' + bcRoundList(off.cur) : 'no rounds'}. The standard is after rounds ${bcRoundList(off.std)}.` });
  });
  return out;
}
function renderBcastInvBox(sess, rows) {
  if (!bcastInvOn()) return `<div class="bc-inv off"><span class="bc-hint">Commercial time is not being tracked for this meet.</span> <button type="button" class="bc-dp ghost" onclick="setBcastInv('on',true)">Track it</button></div>`;
  const inv = bcastInv(), t = bcastInventoryOf(rows);
  const offStd = (sess.events || []).filter(e => isBcastEv(sess, e)).map(e => ({ e, off: bcastOffStandard(e) })).filter(x => x.off);
  return `<div class="bc-inv">
    <div class="bc-inv-hd">Commercial time <span>this broadcast</span></div>
    ${t ? `<div class="bc-sum">
      <div><span class="bc-sum-l">Commercial time</span><span class="bc-sum-v">${t.units} units \u00b7 ${bmmss(t.total)}</span></div>
      <div><span class="bc-sum-l">USA Diving ${t.pct}%</span><span class="bc-sum-v ${t.usad !== t.target ? 'up' : ''}">${+t.usadUnits.toFixed(2)} of ${t.targetUnits} units \u00b7 ${bmmss(t.usad)}</span></div>
      <div><span class="bc-sum-l">Network ${100 - t.pct}%</span><span class="bc-sum-v">${+((t.total - t.usad) / t.unit).toFixed(2)} of ${t.units - t.targetUnits} units \u00b7 ${bmmss(t.espn)}</span></div>
    </div>` : `<span class="bc-hint">No break in this block is marked commercial yet. Mark them on the breaks below and under each event.</span>`}
    ${t ? t.flags.map(f => `<span class="bc-hint warn">${esc(f)}</span>`).join('') : ''}
    ${offStd.map(x => `<span class="bc-hint warn">${esc(evName(x.e))}: commercial breaks are after ${x.off.cur.length ? 'rounds ' + bcRoundList(x.off.cur) : 'no rounds'}; the standard is after rounds ${bcRoundList(x.off.std)}. <button type="button" class="bc-dp ghost" onclick="setBcastStdBreaks('${sess.id}','${x.e.id}')">Use the standard rounds</button></span>`).join('')}
    <details class="bc-inv-meet" ${UI.oaOpen && UI.oaOpen.invMeet ? 'open' : ''} ontoggle="if(typeof oaToggle==='function')oaToggle('invMeet',this.open)">
    <summary>Meet-wide settings <span>${inv.sharePct}% USA Diving \u00b7 ${inv.unitSec}s units \u00b7 standard rounds men ${esc(inv.menRounds.join(', '))}, women ${esc(inv.womenRounds.join(', '))}</span></summary>
    <div class="bc-inv-set">
      <span>USA Diving share</span><input class="ep-inp bc-dur-i" type="number" min="0" max="100" step="1" value="${inv.sharePct}" aria-label="USA Diving share percent" onchange="setBcastInv('sharePct',this.value)"/><span>%</span>
      <span class="bc-br-inv-sep"></span><span>Units</span>
      ${[15, 30].map(u => `<button type="button" class="bc-dp ${inv.unitSec === u ? 'on' : ''}" onclick="setBcastInv('unitSec',${u})">${u}s</button>`).join('')}
      <span class="bc-br-inv-sep"></span><span>Standard rounds: men</span><input class="ep-inp bc-inv-r" value="${inv.menRounds.join(', ')}" aria-label="Men's commercial rounds" onchange="setBcastInv('menRounds',this.value)"/>
      <span>women</span><input class="ep-inp bc-inv-r" value="${inv.womenRounds.join(', ')}" aria-label="Women's commercial rounds" onchange="setBcastInv('womenRounds',this.value)"/>
      <button type="button" class="bc-dp ghost" onclick="setBcastInv('on',false)">Stop tracking for this meet</button>
    </div>
    <span class="bc-hint">The share is counted in whole units and rounded to the nearest one. These settings apply to every broadcast in this meet.</span>
    </details>
  </div>`;
}
// The reset break after introductions is the same kind of thing, so it takes
// the same seconds-accurate control.
function bcastResetSec(c) {
  if (c.resetSec != null && c.resetSec !== '') return clampSec(Number(c.resetSec));
  return clampSec(Number(c.resetMin || 0) * 60);
}

// ── WHERE THE RESET / COMMERCIAL BREAK SITS ───────────────────────────
// Producers place the opening commercial differently depending on how the
// window is built. All four positions are legitimate run-of-show:
//   inBoards     — runs while the deck clears. Comes OUT of the boards-close
//                  gap, so the show does not get any longer.
//   beforeIntros — deck is clear, break, then the finalists walk out. Adds time.
//   midIntros    — introductions split around the break. Adds time.
//   afterIntros  — finalists introduced, break, round 1. Adds time. (default)
const BCAST_RESET_POS = ['inBoards', 'beforeIntros', 'midIntros', 'afterIntros'];
const BCAST_RESET_POS_LABEL = {
  inBoards: 'In the boards-close gap',
  beforeIntros: 'Before intros',
  midIntros: 'Middle of intros',
  afterIntros: 'After intros',
};
const BCAST_RESET_POS_HINT = {
  inBoards: 'Runs while the deck clears and the judges seat. It comes out of the boards-close gap, so the show does not get any longer.',
  beforeIntros: 'Deck is clear, break, then the finalists are introduced. This adds to the length of the show.',
  midIntros: 'Introductions split around the break — some finalists, break, the rest. This adds to the length of the show.',
  afterIntros: 'Finalists are introduced, then the break, then round one. This adds to the length of the show.',
};
// ── NATIONAL ANTHEM ───────────────────────────────────────────────────
// One anthem a night, in the first finals on the broadcast clock that day,
// right after its introductions. A block can be switched on or off by hand.
function bcastFirstFinalsOfDay(sess) {
  if (!sess || !sess.dayId) return false;
  const par = (x) => (typeof isParallel === 'function' ? isParallel(x) : false);
  const first = (S.sessions || [])
    .filter(x => x.dayId === sess.dayId && !par(x) && bcastOn(x) && bcastHasFinal(x))
    .sort((a, b) => (Number(a.warmupStartMinutes) || 0) - (Number(b.warmupStartMinutes) || 0))[0];
  return Boolean(first && first.id === sess.id);
}
function bcastAnthemAuto(c) { return !(c && (c.anthemOn === true || c.anthemOn === false)); }
function bcastAnthemOn(sess, c) {
  c = c || bcastCfg(sess);
  return bcastAnthemAuto(c) ? bcastFirstFinalsOfDay(sess) : c.anthemOn === true;
}
// 0 when it is off, so the rundown never has to ask twice.
function bcastAnthemSec(sess, c) { c = c || bcastCfg(sess); return bcastAnthemOn(sess, c) ? clampSec(Number(c.anthemSec) || 0) : 0; }
function setBcastAnthemAuto(sessId) {
  upd(s => {
    const sess = s.sessions.find(x => x.id === sessId); if (!sess || !sess.bcast) return;
    delete sess.bcast.anthemOn;
    cascadeSession(s, sess.id);
  });
}
// A "National Anthem" written in as a show element would play it a second time.
function bcastAnthemFlowDupes(sess) {
  if (typeof bcastFlowItems !== 'function') return [];
  try { return bcastFlowItems(sess).filter(it => /anthem/i.test(String(it.label || ''))); } catch (e) { return []; }
}
function setBcastAnthemSec(sessId, sec) { setBcast(sessId, 'anthemSec', clampSec(sec)); }
function setBcastAnthemPart(sessId, part, value) {
  const sess = S.sessions.find(x => x.id === sessId); if (!sess) return;
  const cur = clampSec(Number(bcastCfg(sess).anthemSec) || 0);
  const m = part === 'm' ? Math.max(0, Math.round(Number(value) || 0)) : Math.floor(cur / 60);
  const x = part === 's' ? Math.max(0, Math.min(59, Math.round(Number(value) || 0))) : cur % 60;
  setBcastAnthemSec(sessId, m * 60 + x);
}
// The setting, shown on the broadcast timing panel and on the dive-order screen
// (where the finals order is loaded), so it can be set from either.
function renderBcastAnthemCtl(sess) {
  const c = bcastCfg(sess);
  const sec = clampSec(Number(c.anthemSec) || 0);
  const m = Math.floor(sec / 60), x = sec % 60;
  let row = null;
  try { row = ((calcSessTiming(sess) || {}).bcastRows || []).find(r => r.kind === 'anthem'); } catch (e) { }
  const on = bcastAnthemOn(sess, c), auto = bcastAnthemAuto(c);
  const dupes = on ? bcastAnthemFlowDupes(sess) : [];
  const picks = [60, 75, 90, 120].map(v =>
    `<button type="button" class="bc-dp ${sec === v ? 'on' : ''}" onclick="setBcastAnthemSec('${sess.id}',${v})">${bmmss(v)}</button>`).join('');
  return `<div class="bc-f wide"><label>National Anthem <span class="bc-opt">right after the introductions</span></label>
      <div class="chiprow" style="margin-bottom:6px">
        <button type="button" class="chip ${on ? 'on' : ''}" onclick="setBcast('${sess.id}','anthemOn',true)">In this block</button>
        <button type="button" class="chip ${on ? '' : 'on'}" onclick="setBcast('${sess.id}','anthemOn',false)">Not in this block</button>
      </div>
      <span class="bc-hint">${auto
        ? `Set automatically: the anthem goes in the first finals of each night${on ? ', which is this block' : ', and that is not this block'}.`
        : `Set by hand for this block. <button type="button" class="bc-dp ghost" onclick="setBcastAnthemAuto('${sess.id}')">Back to automatic</button> (first finals of each night only)`}</span>
      ${on ? `<div class="bc-dur">
        <div class="bc-dp-row">${picks}</div>
        <span class="bc-dur-ms">
          <input class="ep-inp bc-dur-i" type="number" min="0" max="60" step="1" value="${m}" aria-label="anthem minutes" onchange="setBcastAnthemPart('${sess.id}','m',this.value)"/><em>min</em>
          <input class="ep-inp bc-dur-i" type="number" min="0" max="59" step="5" value="${x}" aria-label="anthem seconds" onchange="setBcastAnthemPart('${sess.id}','s',this.value)"/><em>sec</em>
        </span>
      </div>
      <span class="bc-hint">${row
        ? `Plays at <strong>${bclock(row.startSec)}</strong> to ${bclock(row.endSec)}, the moment the last finalist is introduced, while they are still standing. Round one moves back by its length.`
        : (sec > 0 ? 'Plays the moment the last finalist is introduced, while they are still standing.' : 'Set to 0, so nothing prints.')}</span>
      ${dupes.length ? `<span class="bc-hint warn">There is also a show element called “${esc(dupes[0].label)}” on this block's Flow list, so the anthem would print twice. Remove it under <button type="button" class="bc-dp ghost" onclick="UI.annSessId='${sess.id}';UI.annTab='flow';UI.modal='announcer';render()">Show elements…</button></span>` : ''}`
      : ''}
    </div>`;
}

function bcastResetPos(c) {
  const p = c && c.resetPos;
  return BCAST_RESET_POS.includes(p) ? p : 'afterIntros';
}
// Athlete number the introductions break after. 0 / out of range = halfway.
function bcastResetSplit(c, total) {
  const v = Math.round(Number(c && c.resetSplitAfter) || 0);
  if (v >= 1 && v <= total - 1) return v;
  return Math.max(1, Math.ceil(total / 2));
}

// ── THE AWARDS BREAK ──────────────────────────────────────────────────
// A second optional commercial around the medal presentation. Off by default.
//   inPrep         — runs while the awards area is set. Comes OUT of the
//                    ceremony-prep window, so the show does not get longer.
//   beforePrep     — straight after the flash interviews. Adds time.
//   beforeCeremony — prep runs in full, then the break, then the medals. Adds time.
const BCAST_AWARDS_POS = ['inPrep', 'beforePrep', 'beforeCeremony'];
const BCAST_AWARDS_POS_LABEL = {
  inPrep: 'In the ceremony-prep gap',
  beforePrep: 'Before prep',
  beforeCeremony: 'Right before the medals',
};
const BCAST_AWARDS_POS_HINT = {
  inPrep: 'Runs while the awards area is set. It comes out of the ceremony-prep window, so the show does not get any longer.',
  beforePrep: 'Straight after the flash interviews, then the awards area is set. This adds to the length of the show.',
  beforeCeremony: 'The awards area is set first, then the break, then the medals. This adds to the length of the show.',
};
// ── AWARDS ON A LATER BLOCK ───────────────────────────────────────────
// Sometimes the medals do not follow the diving. The TV window closes, or the
// next block is already in the water, so the ceremony is held and run at the
// end of the block that comes next. The awards then belong to THAT block's
// clock — this session ends earlier, the next one ends later, and the day
// reflows around both. Flash interviews stay put: they happen on the deck the
// moment the last dive is scored.
function bcastNextBlockOf(sess) {
  if (!sess || !sess.dayId) return null;
  const par = (x) => (typeof isParallel === 'function' ? isParallel(x) : false);
  if (par(sess)) return null;                       // an alongside block pushes nothing
  const day = (S.sessions || [])
    .filter(x => x.dayId === sess.dayId && !par(x))
    .sort((a, b) => (Number(a.warmupStartMinutes) || 0) - (Number(b.warmupStartMinutes) || 0));
  const i = day.findIndex(x => x.id === sess.id);
  return (i < 0 || i + 1 >= day.length) ? null : day[i + 1];
}
// True only when the move can actually happen. With no block after this one
// the awards stay where they are rather than falling off the schedule.
function bcastDefersAwards(sess) {
  return bcastOn(sess) && bcastCfg(sess).awardsMode === 'next' && Boolean(bcastNextBlockOf(sess));
}
// The block whose awards land on this one, if any.
function bcastAwardsSourceFor(sess) {
  if (!sess || !sess.dayId) return null;
  const par = (x) => (typeof isParallel === 'function' ? isParallel(x) : false);
  if (par(sess)) return null;
  const day = (S.sessions || [])
    .filter(x => x.dayId === sess.dayId && !par(x))
    .sort((a, b) => (Number(a.warmupStartMinutes) || 0) - (Number(b.warmupStartMinutes) || 0));
  const i = day.findIndex(x => x.id === sess.id);
  if (i <= 0) return null;
  const prev = day[i - 1];
  return bcastDefersAwards(prev) ? prev : null;
}

// ── ONE SET OF INTRODUCTIONS ACROSS TWO BLOCKS ────────────────────────
// Two finals running back to back are one television show. The finalists for
// both walk out once, at the top of the first block, and the second block goes
// straight to diving. The introduction time moves with them: the first block
// gets longer by exactly what the second block gives up.
function bcastFinalsOf(sess) {
  return ((sess && sess.events) || []).filter(e => isBcastEv(sess, e));
}
// The block whose finalists are introduced here, if this block covers one.
function bcastIntrosCoverNext(sess) {
  if (!bcastOn(sess) || bcastCfg(sess).introMode !== 'withNext') return null;
  const nx = bcastNextBlockOf(sess);
  return (nx && bcastFinalsOf(nx).length) ? nx : null;
}
// The earlier block that already introduced this block's finalists, if any.
function bcastIntrosCoveredBy(sess) {
  if (!sess || !sess.dayId) return null;
  const par = (x) => (typeof isParallel === 'function' ? isParallel(x) : false);
  if (par(sess)) return null;
  const day = (S.sessions || [])
    .filter(x => x.dayId === sess.dayId && !par(x))
    .sort((a, b) => (Number(a.warmupStartMinutes) || 0) - (Number(b.warmupStartMinutes) || 0));
  const i = day.findIndex(x => x.id === sess.id);
  if (i <= 0) return null;
  const prev = day[i - 1];
  const covers = bcastIntrosCoverNext(prev);
  return covers && covers.id === sess.id ? prev : null;
}

function bcastAwardsSec(c) { return clampSec(Number(c && c.awardsBreakSec) || 0); }
// When the medals are held for the next block, this block still goes to a break
// after the last dive and comes back for the flash interviews. Until it is set
// on its own it takes the length and name already given to the awards break.
function bcastFlashBreakSec(c) {
  return clampSec(c && c.flashBreakSec != null ? (Number(c.flashBreakSec) || 0) : bcastAwardsSec(c));
}
function bcastFlashBreakName(c) {
  return (c && (c.flashBreakName || c.awardsBreakName)) || 'Commercial break';
}
function bcastAwardsPos(c) {
  const p = c && c.awardsBreakPos;
  return BCAST_AWARDS_POS.includes(p) ? p : 'inPrep';
}

// The awards block for one or more events — prep, the optional break, medals.
// Ceremonies that run back to back share ONE prep and ONE break: the awards
// area only gets set up once, and the producer only takes one commercial. The
// medals then follow each other. Built standalone so it can run at the end of
// THIS session or be handed to the next block without the two ever drifting.
function bcastAwardsRows(sess, evs, startSec) {
  const c = bcastCfg(sess);
  if (c.awardsMode === 'none') return [];
  const list = (evs || []).filter(Boolean).filter(e => e.round === 'Final');
  if (!list.length) return [];
  const awSec = bcastAwardsSec(c);
  const awPos = bcastAwardsPos(c);
  const awName = c.awardsBreakName || 'Commercial break';
  const prepSec = Math.max(0, Number(c.ceremonyPrepMin || 0) * 60);
  const inPrep = awPos === 'inPrep' && awSec > 0;
  const prepShown = inPrep ? Math.max(0, prepSec - awSec) : prepSec;
  const label = list.map(e => evName(e)).join(' & ');

  let t = Math.max(0, Math.round(startSec));
  const rows = [];
  const push = (kind, cueKey, lbl, durSec, extra) => {
    const d = Math.max(0, Math.round(durSec));
    rows.push(Object.assign({ kind, cueKey, label: lbl, startSec: t, durSec: d, endSec: t + d }, extra || {}));
    t += d;
  };
  const meta = { evName: label, evId: list[0].id };
  const pushBreak = () => {
    if (awSec > 0) push('break', 'awardsBreak', awName.toUpperCase(), awSec, Object.assign({ breakLabel: awName, awardsBreak: true, inv: bcastSessBrkTag(c, 'awardsBreak', awName, awSec) }, meta));
  };

  if (awPos === 'beforePrep') pushBreak();
  if (prepShown > 0) push('ceremonyprep', 'ceremonyPrep', 'CEREMONY PREP', prepShown, Object.assign({
    note: inPrep ? 'Awards area is set, then we go to break' : '',
  }, meta));
  if (awPos === 'inPrep' || awPos === 'beforeCeremony') pushBreak();
  list.forEach(ev => {
    const nm = evName(ev);
    if (Number(c.ceremonyMin) > 0) push('ceremony', 'ceremony', 'CEREMONY — ' + nm.toUpperCase(), Number(c.ceremonyMin) * 60, { evName: nm, evId: ev.id });
  });
  return rows;
}

// Friendly text for the handoff marker. Safe to call from renderers, NOT from
// anything reached by calcSessTiming() — sessLabelOf() times the whole meet.
function bcastBlockLabelById(id, fallback) {
  const b = id ? (S.sessions || []).find(x => x.id === id) : null;
  return (b && typeof sessLabelOf === 'function') ? sessLabelOf(b, null) : (fallback || 'the next block');
}
// Look up a row in ANOTHER block's clock. Render-time only: it asks for that
// block's timing, which must never happen from inside a timing calculation —
// hence the in-flight check, which is belt and braces on top of the audit.
function bcastRowsOfBlock(id) {
  if (!id) return [];
  for (const k in _bcastInFlight) return [];   // a timing pass is running — don't nest
  const b = (S.sessions || []).find(x => x.id === id);
  if (!b || typeof calcSessTiming !== 'function') return [];
  try {
    const t = calcSessTiming(b);
    if (t && t.bcastRows && t.bcastRows.length) return t.bcastRows;
    if (t && t.deferredAwards && t.deferredAwards.rows) return t.deferredAwards.rows;
  } catch (e) { /* fall through to no time */ }
  return [];
}
function bcastHandoffLabel(r) {
  const where = bcastBlockLabelById(r && r.nextSessId, 'the next block');
  // The medals are on the next block's clock, so read the actual time off it.
  const ids = (r && r.handoffEvIds) || [];
  const cer = bcastRowsOfBlock(r && r.nextSessId)
    .find(x => x.kind === 'ceremony' && (!ids.length || ids.indexOf(x.evId) >= 0));
  const when = cer ? bclockShort(cer.startSec) : '';
  return {
    where, when,
    label: when
      ? 'AWARDS HELD — CEREMONY AT ' + when + ', AFTER ' + String(where).toUpperCase()
      : 'AWARDS HELD — CEREMONY RUNS AFTER ' + String(where).toUpperCase(),
  };
}
function bcastIntrosDoneLabel(r) {
  const where = bcastBlockLabelById(r && r.prevSessId, 'the previous block');
  const pres = bcastRowsOfBlock(r && r.prevSessId).find(x => x.kind === 'presentation');
  const when = pres ? bclockShort(pres.startSec) : '';
  return {
    where, when,
    label: 'FINALISTS ALREADY INTRODUCED — SEE ' + String(where).toUpperCase() + (when ? ', ' + when : ''),
  };
}

/* ═══════════════════════════════════════════════════════════════════════
   THE NAMES READ DURING ATHLETE PRESENTATION
   ───────────────────────────────────────────────────────────────────────
   The run-of-show times the introductions. It does not know who is being
   introduced until somebody loads the finals dive order — which is done on
   the shared dive-order screen (sb-announcer.js), stored on the session the
   athletes actually dive in, and read back here.

   Resolved at RENDER time, never inside bcastRows(). bcastRows runs inside
   the timing pass on every recalculation, and the club lookup reads the
   DiveMeets entrant list held in UI state. Timing must not move because a
   list finished loading, so the rundown carries identity only and the names
   are attached to the page.
═══════════════════════════════════════════════════════════════════════ */
function bcastPresentGroups(r) {
  if (!r || r.kind !== 'presentation') return [];
  if (typeof annRoster !== 'function' || typeof annEntrantIndex !== 'function') return [];
  let idx;
  try { idx = annEntrantIndex(); } catch (e) { return []; }
  const groups = [];
  (r.introRefs || []).forEach(ref => {
    const sess = (S.sessions || []).find(x => x.id === ref.sessId);
    const ev = sess && (sess.events || []).find(e => e.id === ref.evId);
    if (!ev) return;
    let rows = [];
    try { rows = annRoster(sess, ev, idx) || []; } catch (e) { return; }
    if (rows.length) groups.push({ ev, rows });
  });
  if (!groups.length) return [];
  // A split presentation reads a slice of the running order. Positions are
  // counted across the whole read, the same way the row label numbers them.
  const from = Number(r.introFrom) || 0, to = Number(r.introTo) || 0;
  if (!from && !to) return groups;
  const out = [];
  let n = 0;
  groups.forEach(g => {
    const rows = [];
    g.rows.forEach(x => { n++; if ((!from || n >= from) && (!to || n <= to)) rows.push(x); });
    if (rows.length) out.push({ ev: g.ev, rows });
  });
  return out;
}
// Printed under the presentation row: number, name, club — reading order.
function bcastPresentHtml(r) {
  const groups = bcastPresentGroups(r);
  if (!groups.length) return '';
  const many = groups.length > 1;
  return `<div class="bcr-ord">${groups.map(g =>
    `${many ? `<div class="bcr-ord-ev">${esc(evName(g.ev))}</div>` : ''}
     <ol class="bcr-ord-l">${g.rows.map(x =>
      `<li><b>${x.no}</b>${esc(x.name)}${x.club ? `<span> — ${esc(x.club)}</span>` : ''}</li>`).join('')}</ol>`).join('')}</div>`;
}

// A flow item's note is the crew instruction \u2014 "roll the countdown video, hold
// the microphone until it has finished" \u2014 written into the row rather than the
// cue column. It is the one piece of crew copy that would survive dropping the
// PA column, so it is dropped by name.
function bcNote(r, forCoaches) {
  const n = bcastRowNote(r);
  if (!n) return '';
  if (forCoaches && /^\s*CUE\b/i.test(n)) return '';
  return n;
}
function bcastRowLabel(r) {
  if (!r) return '';
  if (r.kind === 'handoff') return bcastHandoffLabel(r).label;
  if (r.kind === 'introsdone') return bcastIntrosDoneLabel(r).label;
  return r.label;
}
function bcastRowNote(r) {
  if (!r) return '';
  if (r.kind === 'handoff') {
    const h = bcastHandoffLabel(r);
    return 'Medals for ' + (r.handoffOf || r.evName || 'this event') + ' are presented'
      + (h.when ? ' at ' + h.when + ',' : '') + ' at the end of ' + h.where + ' — not here';
  }
  if (r.kind === 'introsdone') {
    const iv = bcastIntrosDoneLabel(r);
    return 'Introduced with the rest of the finalists in ' + iv.where + (iv.when ? ' at ' + iv.when : '')
      + ' — this block goes straight to diving';
  }
  return r.note || '';
}

// ── TIME HELPERS (seconds precision — broadcast sheets need it) ───────
const bsec = s => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}`; };
const bmmss = s => { s = Math.max(0, Math.round(s)); const m = Math.floor(s / 60), x = s % 60; return `${m}:${String(x).padStart(2, '0')}`; };
const bclock = s => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600) % 24, m = Math.floor((s % 3600) / 60), x = s % 60, ap = h >= 12 ? 'PM' : 'AM', h12 = h % 12 || 12; return `${h12}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')} ${ap}`; };
const bclockShort = s => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600) % 24, m = Math.floor((s % 3600) / 60), ap = h >= 12 ? 'PM' : 'AM', h12 = h % 12 || 12; return `${h12}:${String(m).padStart(2, '0')} ${ap}`; };

// ── PA CUE LIBRARY ────────────────────────────────────────────────────
// Cue text the on-site PA reads. Every line is editable and saved with the
// schedule. Tokens are replaced at render time:
//   {event} {round} {rounds} {divers} {meet} {break} {time}
const PA_CUE_DEFAULTS = {
  boardsClose: 'Boards are now closed. Athletes, please clear the boards and towers and report to the marshalling area.',
  presentation: 'Ladies and gentlemen, please welcome your finalists for the {event}.',
  presentationCont: 'Continuing with the introduction of your finalists for the {event}.',
  anthem: 'Ladies and gentlemen, please rise, if you are able, and remove your hats for the playing of our National Anthem.',
  reset: 'Our finalists have {break} to prepare. Diving begins in just a few minutes.',
  round: 'Round {round} of {rounds} — {event}.',
  break: '{break}. We return with round {round} of the {event}.',
  flash: 'Please remain in your seats — we have flash interviews on the deck.',
  ceremonyPrep: 'Ladies and gentlemen, please direct your attention to the awards area.',
  awardsBreak: 'Stay with us — the awards presentation for the {event} is coming up next.',
  flashBreak: 'Stay with us — flash interviews from the {event} are coming up next.',
  ceremony: 'Awards presentation — {event}. Please stand for the presentation of medals.',
  finish: 'That concludes this session. Thank you for joining us at the {meet}.',
};
function paCues() {
  return Object.assign({}, PA_CUE_DEFAULTS, (S.meet && S.meet.paCues) || {});
}
// The standard reset line reads differently depending on where the break sits.
// A producer who has written their own line always wins — this only swaps the
// wording when the cue is still the stock one.
const RESET_CUE_BY_POS = {
  inBoards: 'Boards are closed. We are going to a short break — your finalists will be introduced in just a few minutes.',
  beforeIntros: 'We return in {break} with the introduction of your finalists for the {event}.',
  midIntros: 'We continue with the introduction of your finalists in just a moment.',
  afterIntros: PA_CUE_DEFAULTS.reset,
};
function paCueFor(row, cues) {
  // A show element carries the words its author wrote. There is no library cue
  // for a countdown video or a moment of silence, and inventing one would put
  // words in the PA's mouth that nobody signed off.
  if (row && row.kind === 'item') return String(row.paText || '');
  let tpl = cues[row.cueKey] || '';
  const userSet = S.meet && S.meet.paCues && S.meet.paCues.reset;
  if (row.cueKey === 'reset' && row.resetPos && !userSet) tpl = RESET_CUE_BY_POS[row.resetPos] || tpl;
  if (!tpl) return '';
  return tpl
    .replace(/\{event\}/g, row.evName || 'this event')
    .replace(/\{round\}/g, row.round != null ? row.round : '')
    .replace(/\{rounds\}/g, row.rounds != null ? row.rounds : '')
    .replace(/\{divers\}/g, row.divers != null ? row.divers : '')
    .replace(/\{break\}/g, row.breakLabel || row.label || '')
    .replace(/\{meet\}/g, (S.meet && S.meet.name) || 'USA Diving National Championships')
    .replace(/\{time\}/g, bclockShort(row.startSec));
}

// ── RUNDOWN BUILDER ───────────────────────────────────────────────────
// Returns an ordered array of rows, each with absolute start/end in seconds
// from midnight. This is the single source of truth for the broadcast sheet,
// the PA run sheet, and the reflowed session timing.
function bcastRows(sess) {
  const evs = (sess.events || []).filter(e => isBcastEv(sess, e));
  if (!evs.length) return null;
  const c = bcastCfg(sess);
  const wuStart = Number(sess.warmupStartMinutes) || 0;
  const wuEnd = wuStart + (Number(sess.warmupMinutes) || 0);

  let t = wuEnd * 60;
  const rows = [];
  const push = (kind, cueKey, label, durSec, extra) => {
    const r = Object.assign({ kind, cueKey, label, startSec: t, durSec: Math.max(0, Math.round(durSec)), endSec: t + Math.max(0, Math.round(durSec)) }, extra || {});
    rows.push(r); t = r.endSec; return r;
  };

  const evLabel = evs.map(e => evName(e)).join(' & ');

  // ── Front of show ───────────────────────────────────────────────────
  // The roster being introduced here: this block's finalists, plus the next
  // block's if this block is doing the introductions for both.
  const coverNext = bcastIntrosCoverNext(sess);
  const coveredBy = bcastIntrosCoveredBy(sess);
  const introEvs = evs.concat(coverNext ? bcastFinalsOf(coverNext) : []);
  // Which events' dive orders are read during the presentation, and where each
  // one is STORED. Identity only — the names themselves are resolved at render
  // time (see bcastPresentGroups) so the timing pass never depends on whether
  // the DiveMeets entrant list has finished loading.
  const introRefs = evs.map(e => ({ sessId: sess.id, evId: e.id }))
    .concat(coverNext ? bcastFinalsOf(coverNext).map(e => ({ sessId: coverNext.id, evId: e.id })) : []);
  const introLabel = introEvs.map(e => evName(e)).join(' & ');
  const totalDivers = introEvs.reduce((a, e) => a + entryValue(e), 0);
  // Introductions switched off entirely. A prelim does not walk athletes out —
  // it is being paced, not presented — and this is the difference between the
  // clock being useful there and being a costume.
  const introsOff = c.introsOn === false;
  const introSec = (coveredBy || introsOff) ? 0
    : (Number(c.introFlatMin) > 0 ? Number(c.introFlatMin) * 60 : totalDivers * Number(c.introSecPer || 0));
  const introPer = Number(c.introSecPer || 0);
  const resetSec = bcastResetSec(c);
  // With no introductions in this block there is nothing to sit before, after
  // or in the middle of, so the break simply runs ahead of round one.
  const resetPos = (coveredBy || introsOff)
    ? (bcastResetPos(c) === 'inBoards' ? 'inBoards' : 'beforeIntros')
    : bcastResetPos(c);
  const resetName = c.resetName || 'Commercial break';
  const boardsSec = Math.max(0, Number(c.boardsCloseMin || 0) * 60);

  // A break placed inside the boards-close gap is absorbed by it rather than
  // added to it — the deck-clear row shrinks by exactly the length of the break.
  const inBoards = resetPos === 'inBoards' && resetSec > 0;
  const closeSec = inBoards ? Math.max(0, boardsSec - resetSec) : boardsSec;

  const pushReset = () => {
    if (resetSec <= 0) return;
    push('reset', 'reset', resetName.toUpperCase(), resetSec, { evName: evLabel, breakLabel: resetName, resetPos, inv: bcastSessBrkTag(c, 'reset', resetName, resetSec) });
  };
  // Show elements — countdown video, moment of silence, presentation. Set on
  // the Flow tab of the dive-order screen; stored on their own list so no
  // existing block grew when this shipped (see annMeetFlowKey). Each one ADDS
  // its length to the show: the broadcast clock is the schedule for this block,
  // so a 60-second countdown really does push the day out 60 seconds. Nothing
  // is absorbed silently — a sponsor read that must not lengthen the show goes
  // inside a named break instead.
  const pushFlow = (slot) => {
    if (typeof annFlowAt !== 'function') return;
    let items = [];
    try { items = annFlowAt(sess, 'bcast', slot) || []; } catch (e) { return; }
    items.forEach(it => {
      const sec = (typeof annFlowSec === 'function') ? annFlowSec(it) : Math.max(0, Math.round(Number(it.sec) || 0));
      push('item', 'item', String(it.label || 'Show element').toUpperCase(), sec, {
        evName: evLabel, slot, itemId: it.id,
        paText: String(it.say || ''),
        note: it.cue ? 'CUE — ' + String(it.cue) : '',
      });
    });
  };
  // The anthem follows the LAST name read, while the finalists are still
  // standing on deck from their introductions — so it sits after the whole
  // presentation (after the second half when a break splits it) and ahead of
  // the reset break. Off by default: switching it on adds its length to the show.
  const anthemSec = bcastAnthemSec(sess, c);
  const pushAnthem = () => {
    if (anthemSec <= 0) return;
    push('anthem', 'anthem', 'NATIONAL ANTHEM', anthemSec, {
      evName: evLabel,
      note: (introsOff || coveredBy) ? '' : 'Finalists stay standing on deck after their introductions',
    });
  };
  const pushIntro = (label, divers, sec, cueKey, extra) =>
    push('presentation', cueKey || 'presentation', label, sec, Object.assign({ evName: introLabel || evLabel, divers, perSec: introPer, introRefs }, extra || {}));

  push('boardsclose', 'boardsClose', 'CLOSE BOARDS', closeSec, {
    evName: evLabel,
    note: inBoards ? 'Warm-up ends — deck clears and judges seat, then we go to break' : 'Warm-up ends — deck clears, judges seat, broadcast opens',
  });

  if (inBoards || resetPos === 'beforeIntros') pushReset();
  pushFlow('preIntros');

  if (introsOff) {
    pushAnthem();
    // Nothing else at all. Not even a row saying there is nothing — a sheet that
    // narrates its own absences is a sheet nobody reads to the end.
  } else if (coveredBy) {
    // Marker only — no time. Label resolved at render time (see bcastRowLabel).
    push('introsdone', 'introsMoved', 'FINALISTS ALREADY INTRODUCED', 0, { evName: evLabel, prevSessId: coveredBy.id });
    pushAnthem();
    // (time of those introductions is resolved at render time — see bcastIntrosDoneLabel)
  } else if (resetPos === 'midIntros' && resetSec > 0 && totalDivers > 1) {
    // Introductions split around the break: first block of athletes, break,
    // the rest. Time is apportioned by how many athletes are in each block.
    const cut = bcastResetSplit(c, totalDivers);
    const sec1 = Math.round(introSec * (cut / totalDivers));
    pushIntro(`ATHLETE PRESENTATION (1–${cut})`, cut, sec1, null, { note: coverNext ? introLabel + ' — introduced together' : '', introFrom: 1, introTo: cut });
    pushReset();
    pushIntro(`ATHLETE PRESENTATION (${cut + 1}–${totalDivers})`, totalDivers - cut, introSec - sec1, 'presentationCont', { introFrom: cut + 1, introTo: totalDivers });
    pushAnthem();
  } else {
    pushIntro(coverNext ? 'ATHLETE PRESENTATION — ALL FINALISTS' : 'ATHLETE PRESENTATION', totalDivers, introSec, null,
      { note: coverNext ? introLabel + ' — introduced together, once' : '' });
    pushAnthem();
    if (resetPos === 'afterIntros' || (resetPos === 'midIntros' && resetSec > 0)) pushReset();
  }
  pushFlow('preRound1');

  // ── Competition segments ────────────────────────────────────────────
  const interleaved = Boolean(c.interleave) && evs.length > 1;
  const segs = [];
  if (interleaved) {
    // Combined finals alternate by round, and within each round the event with
    // the bigger field dives first: round 1 of the larger event, round 1 of the
    // other, round 2 of the larger, and so on. When one event has more rounds
    // than the other (men's 6 against women's 5) the longer one finishes alone.
    const order = bcastDiveOrder(evs);
    const maxR = Math.max.apply(null, order.map(bcastDives));
    for (let r = 1; r <= maxR; r++) order.forEach(e => { if (r <= bcastDives(e)) segs.push({ ev: e, round: r }); });
  } else {
    evs.forEach(e => { const n = bcastDives(e); for (let r = 1; r <= n; r++) segs.push({ ev: e, round: r }); });
  }

  // Ceremonies immediately after each event only make sense when events run
  // start-to-finish. If the two finals alternate rounds there is no gap to put
  // a ceremony in, so they always collect at the end.
  // Declared before ceremonyAfterEach reads it — a const in the temporal dead
  // zone throws, and a throw in here takes the whole render down.
  const nextBlock = c.awardsMode === 'next' ? bcastNextBlockOf(sess) : null;
  const awardsToNext = Boolean(nextBlock);
  const ceremonyAfterEach = c.awardsMode === 'after' && !interleaved && !awardsToNext;
  const deferred = [];
  const breakOwner = interleaved ? bcastBreakOwner(sess) : null;

  // Flash interviews happen on the deck the moment the last dive is scored, so
  // they never travel. The awards block is built by bcastAwardsRows() and can
  // run here or be handed to the next block on the day.
  const pushFlash = (ev) => {
    if (!bcastAwardsHappen(sess)) return;   // nothing to interview anyone about
    if (Number(c.flashMin) > 0) push('flash', 'flash', 'FLASH INTERVIEWS', Number(c.flashMin) * 60, { evName: evName(ev), evId: ev.id });
  };
  // Combined finals finish together, so the winners are interviewed in ONE
  // flash window. It used to be one window per event, which put the flash time
  // on the clock twice.
  const pushFlashRun = (list) => {
    if (!interleaved || list.length < 2) { list.forEach(pushFlash); return; }
    if (!bcastAwardsHappen(sess)) return;
    if (Number(c.flashMin) > 0) push('flash', 'flash', 'FLASH INTERVIEWS', Number(c.flashMin) * 60, { evName: list.map(e => evName(e)).join(' & '), evId: list[0].id });
  };
  // One run of ceremonies = one prep, one break, then the medals back to back.
  const pushAwardsRun = (list) => {
    bcastAwardsRows(sess, list, t).forEach(r => { rows.push(r); t = r.endSec; });
  };
  const pushCeremony = (ev) => { pushFlash(ev); pushAwardsRun([ev]); };
  // Medals handed to this block by the one before it join the same run rather
  // than repeating the prep and the commercial.
  const incomingSrc = bcastAwardsSourceFor(sess);
  const incomingEvs = incomingSrc ? bcastFinalsOf(incomingSrc) : [];

  segs.forEach((sg, i) => {
    const ev = sg.ev;
    const divers = entryValue(ev);
    const spd = bcastEvSpd(ev);
    const nRounds = bcastDives(ev);
    push('round', 'round', `ROUND ${sg.round} — ${evName(ev)}`, divers * spd, {
      evId: ev.id, evName: evName(ev), round: sg.round, rounds: nRounds, divers, perSec: spd,
    });

    const isEvLastRound = sg.round === nRounds;
    const isLastSeg = i === segs.length - 1;

    // Placed here rather than after the loop so it lands ahead of the back of
    // show in BOTH branches — before the last ceremony when ceremonies follow
    // each event, and before the interviews and medals when they do not.
    if (isLastSeg) pushFlow('preAwards');

    if (isEvLastRound && ceremonyAfterEach) { pushCeremony(ev); return; }
    if (isEvLastRound) deferred.push(ev);
    if (isLastSeg) return; // nothing follows the last segment except the back of show

    // Combined finals: the round is not over until every event has dived it, so
    // nothing goes between the two halves of a round, and the break that follows
    // the round is taken once, from the one event that holds the breaks.
    const nextSeg = segs[i + 1];
    if (breakOwner && nextSeg.round === sg.round) return;
    const brEv = breakOwner || ev;
    const br = bcastBreaks(brEv)[sg.round - 1];
    const brSec = br ? brkSec(br, 0) : 0;
    if (brSec > 0) {
      push('break', 'break', (br.name || 'Break').toUpperCase(), brSec, {
        evId: brEv.id, evName: nextSeg ? evName(nextSeg.ev) : evName(ev),
        round: nextSeg ? nextSeg.round : sg.round, rounds: bcastDives(brEv), breakLabel: br.name || 'Break', inv: brkTag(br.name, br, brSec),
      });
    }
  });

  if (awardsToNext) {
    // Break, then interviews here; our own medals are read onto the next block's sheet.
    const fbSec = bcastFlashBreakSec(c);
    if (fbSec > 0 && deferred.length) {
      const fbName = bcastFlashBreakName(c);
      push('break', 'flashBreak', fbName.toUpperCase(), fbSec, { breakLabel: fbName, flashBreak: true, evName: evLabel, evId: deferred[0].id, inv: bcastSessBrkTag(c, 'flashBreak', fbName, fbSec) });
    }
    pushFlashRun(deferred);
    // NOTE: no session label here on purpose — see bcastHandoffLabel().
    push('handoff', 'awardsMoved', 'AWARDS HELD — CEREMONY RUNS AFTER THE NEXT BLOCK', 0, {
      evName: evLabel, nextSessId: nextBlock.id, handoffOf: evLabel,
      handoffEvIds: deferred.map(e => e.id),
    });
    // We can still be presenting medals handed to US by the block before.
    if (incomingEvs.length) pushAwardsRun(incomingEvs);
  } else {
    pushFlashRun(deferred);
    pushAwardsRun(deferred.concat(incomingEvs));
  }
  push('finish', 'finish', 'FINISH', 0, { evName: evLabel });

  return rows;
}

// ── AUTHORITATIVE TIMING ──────────────────────────────────────────────
// Shaped exactly like calcSessTiming()'s return so every existing consumer —
// timeline, entries grid, conflict detection, Ops export, print preview —
// keeps working with no changes.
// Belt and braces. Anything reached from here that ends up asking for the
// meet's timing again would recurse forever and lock the browser tab. If that
// ever happens the session degrades to the standard clock instead of freezing.
const _bcastInFlight = Object.create(null);
function bcastTiming(sess) {
  if (!bcastOn(sess)) return null;
  if (_bcastInFlight[sess.id]) { console.warn('[broadcast] re-entrant timing for', sess.id); return null; }
  _bcastInFlight[sess.id] = 1;
  try { return bcastTimingInner(sess); } finally { delete _bcastInFlight[sess.id]; }
}
function bcastTimingInner(sess) {
  const rows = bcastRows(sess);
  if (!rows || !rows.length) return null;
  // Medals handed to this block are already woven into rows above; the flag is
  // what the run-of-show header and the export scope read.
  const incomingSrc = bcastAwardsSourceFor(sess);
  const incomingEvs = incomingSrc ? bcastFinalsOf(incomingSrc) : [];

  const wuStart = Number(sess.warmupStartMinutes) || 0;
  const wuEnd = wuStart + (Number(sess.warmupMinutes) || 0);
  const pres = rows.find(r => r.kind === 'presentation');
  const roundRows = rows.filter(r => r.kind === 'round');
  const lastRound = roundRows[roundRows.length - 1];
  const finish = rows[rows.length - 1];

  // Per-event window = first round start → last round end for that event.
  // Combined finals are one event on the schedule: both carry the same window,
  // first dive of the block to the last, so neither reads as starting late or
  // finishing early.
  const combined = bcastCombined(sess) && roundRows.length > 0;
  const tevs = [];
  (sess.events || []).forEach(ev => {
    const mine = roundRows.filter(r => r.evId === ev.id);
    if (mine.length) {
      const win = combined ? roundRows : mine;
      const s = win[0].startSec / 60, e = win[win.length - 1].endSec / 60;
      const d = calcEvDur(ev);
      tevs.push(Object.assign({}, ev, {
        eventStartMinutes: s, eventEndMinutes: e, evMin: e - s, rawMin: d.rawMin,
        _combined: false, _simul: false, _bcast: true, _bcastCombined: combined,
      }));
    }
  });
  // Any non-broadcast event sharing the session (rare) stacks after the show.
  let cursor = finish.endSec / 60;
  (sess.events || []).forEach(ev => {
    if (tevs.some(x => x.id === ev.id)) return;
    const d = calcEvDur(ev);
    tevs.push(Object.assign({}, ev, {
      eventStartMinutes: cursor, eventEndMinutes: cursor + Math.ceil(d.evMin),
      evMin: Math.ceil(d.evMin), rawMin: d.rawMin, _combined: false, _simul: false,
    }));
    cursor += Math.ceil(d.evMin);
  });

  const endMin = Math.max(finish.endSec / 60, cursor);
  const extra = incomingEvs.length
    ? { deferredAwards: { fromSessId: incomingSrc.id, evNames: incomingEvs.map(evName).join(' & '), inline: true, rows: [] } }
    : null;
  return Object.assign(extra || {}, {
    warmupStartMinutes: wuStart,
    warmupEndMinutes: wuEnd,
    eventStartMinutes: pres ? pres.startSec / 60 : wuEnd,
    competitiveEnd: lastRound ? lastRound.endSec / 60 : endMin,
    sessionEndMinutes: endMin,
    events: tevs,
    flightTimes: [],
    bcastRows: rows,
  });
}

// ── DURATION CONTROL (shared by the reset break and every round break) ─
// Quick-pick buttons for the lengths a producer actually calls, plus an
// explicit minutes + seconds pair for anything else. Two separate boxes on
// purpose: a single "90" in one box is ambiguous, "1 min 30 sec" never is.
//   pickPfx : call prefix taking the value, e.g. "setBcastBreakSec('s','e',0,"
//   partPfx : call prefix taking a part,    e.g. "setBcastBreakPart('s','e',0,"
function bcDurCtl(sec, pickPfx, partPfx) {
  sec = clampSec(sec);
  const m = Math.floor(sec / 60), s = sec % 60;
  const picks = BCAST_BREAK_PICKS.map(v =>
    `<button type="button" class="bc-dp ${sec === v ? 'on' : ''}" onclick="${pickPfx}${v})">${v === 0 ? 'None' : bmmss(v)}</button>`
  ).join('');
  return `<div class="bc-dur">
    <div class="bc-dp-row">${picks}</div>
    <span class="bc-dur-ms">
      <input class="ep-inp bc-dur-i" type="number" min="0" max="60" step="1" value="${m}" aria-label="minutes" onchange="${partPfx}'m',this.value)"/><em>min</em>
      <input class="ep-inp bc-dur-i" type="number" min="0" max="59" step="5" value="${s}" aria-label="seconds" onchange="${partPfx}'s',this.value)"/><em>sec</em>
    </span>
  </div>`;
}

// Called for EVERY session by calcSessTiming(). Almost always a no-op; when the
// previous block handed its awards over, this appends them to the end of this
// block's clock and pushes its end time out accordingly.
function bcastAppendDeferredAwards(sess, t) {
  if (!t || !sess) return t;
  // A broadcast block builds its own sheet and has already merged any handed-over
  // medals into a single run of ceremonies — nothing to do here.
  if (t.bcastRows && t.bcastRows.length) return t;
  let src = null;
  try { src = bcastAwardsSourceFor(sess); } catch (e) { return t; }
  if (!src) return t;
  const evs = (src.events || []).filter(e => isBcastEv(src, e));
  if (!evs.length) return t;

  const startSec = Math.round(Number(t.sessionEndMinutes || 0) * 60);
  const rows = bcastAwardsRows(src, evs, startSec);
  if (!rows.length) return t;
  const endSec = rows[rows.length - 1].endSec;
  return Object.assign({}, t, {
    sessionEndMinutes: Math.max(Number(t.sessionEndMinutes || 0), endSec / 60),
    deferredAwards: { fromSessId: src.id, evNames: evs.map(evName).join(' & '), rows },
  });
}

// ── EDITOR: SESSION PANEL ─────────────────────────────────────────────
function renderBcastSessPanel(sess) {
  if (!sessHasBcastEvents(sess)) return '';
  const c = bcastCfg(sess);
  const on = bcastOn(sess);
  const evs = (sess.events || []).filter(e => isBcastEv(sess, e));
  const multi = evs.length > 1;

  if (!on) {
    const annLive = typeof annOn === 'function' && sess.announcer && sess.announcer.on
      && typeof annSessHasFinals === 'function' && annSessHasFinals(sess);
    return `<div class="bc-panel off">
      <div class="bc-hd"><span class="bc-dot"></span><span class="bc-title">Broadcast timing</span>
        <button class="chip" onclick="bcastTurnOn('${sess.id}')">Turn on</button></div>
      <p class="bc-help">${bcastHasFinal(sess)
        ? `Runs ${multi ? 'these finals' : 'this final'} as a presented show instead of straight through: athletes introduced, a slower ${bcastEvSpd(evs[0])} seconds per diver, and a named break after every round that you set yourself.`
        : `Paces ${multi ? 'these rounds' : 'this round'} out instead of running them straight through: a slower ${bcastEvSpd(evs[0])} seconds per diver and a named break after every round, so the block holds a shape you can hand to somebody. No ceremony and no results flash \u2014 those belong to a final.`}
      Off by default \u2014 nothing changes until you turn it on. <strong>When you do, the whole day reflows around it.</strong></p>
      ${annLive ? `<p class="bc-help">This block currently uses the <strong>announcer script</strong>. Turning broadcast timing on
      switches that off, because the run-of-show does the introductions itself.</p>` : ''}
    </div>`;
  }
  const P = bcastSessParts(sess);
  return `<div class="bc-panel">${P.head}${P.sum}${P.inv}${P.intro}${P.twoFinals}${P.awards}${P.copyFor}${P.actions}</div>`;
}
// The ON-state panel, cut into the pieces the session editor lays out on its
// own (sb-onair.js). Each piece is the exact markup the single long panel used
// to carry; only where it sits on screen changed.
function bcastSessParts(sess) {
  const c = bcastCfg(sess);
  const evs = (sess.events || []).filter(e => isBcastEv(sess, e));
  const multi = evs.length > 1;
  const t = calcSessTiming(sess);
  const rows = t.bcastRows || [];
  const totalSec = rows.length ? rows[rows.length - 1].endSec - rows[0].startSec : 0;
  const std = evs.reduce((a, e) => a + calcEvDur(Object.assign({}, e, { bcast: null })).evMin, 0);
  const delta = Math.round(totalSec / 60 - std);

  // Medals held for the next block: only the break and the interviews are left
  // here, unless this block is also presenting medals handed to it.
  const held = bcastDefersAwards(sess);
  const heldOnly = held && !bcastAwardsSourceFor(sess);
  const num = (lbl, field, val, step, hint) => `<div class="bc-f"><label>${lbl}</label><input class="ep-inp" type="number" min="0" step="${step || 1}" value="${val}" onchange="setBcast('${sess.id}','${field}',this.value)"/>${hint ? `<span class="bc-hint">${hint}</span>` : ''}</div>`;

  const P = { rows, totalSec, delta, evs, multi, c };
  P.head = `
    <div class="bc-hd"><span class="bc-dot on"></span><span class="bc-title">Broadcast timing</span>
      <span class="bc-live">ON AIR CLOCK</span>
      <button class="chip" onclick="setBcast('${sess.id}','on',false)">Turn off</button></div>
    <p class="bc-help">This session runs on the broadcast clock. Times below are what the streaming partner and the PA will work from, and the rest of the day is scheduled around them.</p>`;
  P.sum = `
    <div class="bc-sum">
      <div><span class="bc-sum-l">Show window</span><span class="bc-sum-v">${bclockShort(rows[0].startSec)} – ${bclockShort(rows[rows.length - 1].endSec)}</span></div>
      <div><span class="bc-sum-l">Total runtime</span><span class="bc-sum-v">${bsec(totalSec)}</span></div>
      <div><span class="bc-sum-l">vs. standard clock</span><span class="bc-sum-v ${delta > 0 ? 'up' : ''}">${delta > 0 ? '+' : ''}${delta} min</span></div>
    </div>`;
  P.inv = renderBcastInvBox(sess, rows);
  P.intro = `
    <div class="bc-grid">
      ${num(c.introsOn === false ? 'Boards close → round one (min)' : 'Boards close → intros (min)',
        'boardsCloseMin', c.boardsCloseMin, 1, 'Deck clears, judges seat')}
      ${c.introsOn === false ? '' : num('Intro seconds per athlete', 'introSecPer', c.introSecPer, 5, c.introFlatMin > 0 ? 'Overridden below' : 'Auto from entries')}
      ${c.introsOn === false ? '' : num('Fixed intro length (min)', 'introFlatMin', c.introFlatMin, 1, '0 = use per-athlete')}
    </div>
    <div class="bc-f wide"><label>Athlete introductions</label>
      <div class="chiprow" style="margin-bottom:6px">
        <button class="chip ${c.introsOn === false ? '' : 'on'}" onclick="setBcast('${sess.id}','introsOn',true)"
          title="Athletes walk out and are read in before round one">Introduce the athletes</button>
        <button class="chip ${c.introsOn === false ? 'on' : ''}" onclick="setBcast('${sess.id}','introsOn',false)"
          title="No walk-out. Boards close, then straight into round one.">No introductions</button>
      </div>
      ${c.introsOn === false
        ? `<span class="bc-hint">Boards close and the block goes straight into round one. Nothing is read in, and the time the walk-out would have taken comes out of the block.</span>`
        : (() => {
    const cov = bcastIntrosCoveredBy(sess);
    if (cov) {
      const lbl = typeof sessLabelOf === 'function' ? sessLabelOf(cov, null) : 'the block before';
      const n = bcastFinalsOf(sess).reduce((a, e) => a + entryValue(e), 0);
      return `<div class="bc-covered"><span class="bc-covered-i">✓</span><span>These ${n} finalists are introduced in <strong>${esc(lbl)}</strong>, with that block's finalists. This block opens the boards and goes straight to diving.<em>Change it back in ${esc(lbl)} if you want separate introductions.</em></span></div>`;
    }
    const nx = bcastNextBlockOf(sess);
    const nxFinals = nx ? bcastFinalsOf(nx) : [];
    const mine = evs.reduce((a, e) => a + entryValue(e), 0);
    const theirs = nxFinals.reduce((a, e) => a + entryValue(e), 0);
    const lbl = nx && typeof sessLabelOf === 'function' ? sessLabelOf(nx, null) : 'the next block';
    return `<div class="chiprow">
        <button class="chip ${c.introMode !== 'withNext' ? 'on' : ''}" onclick="setBcast('${sess.id}','introMode','own')">This block only</button>
        <button class="chip ${c.introMode === 'withNext' ? 'on' : ''}" onclick="setBcast('${sess.id}','introMode','withNext')">Also introduce the next block</button>
      </div>
      ${c.introMode === 'withNext'
        ? (nxFinals.length
          ? `<span class="bc-hint">All ${mine + theirs} finalists — ${esc(evs.concat(nxFinals).map(evName).join(' & '))} — walk out once here, about ${bmmss((mine + theirs) * Number(c.introSecPer || 0))} at ${c.introSecPer}s each. <strong>${esc(lbl)}</strong> skips its own introductions and that time moves here.</span>${(bcastHasFinal(sess) && c.awardsMode !== 'next') ? `<span class="bc-hint">Medals for this block are still presented here. <button type="button" class="bc-dp ghost" onclick="setBcast('${sess.id}','awardsMode','next')">Hold them until after ${esc(lbl)}</button></span>` : ''}`
          : `<span class="bc-hint warn">${nx ? `${esc(lbl)} has no finals in it, so there is nobody extra to introduce.` : "There is no block after this one on this day, so only this block's finalists are introduced."} This block introduces its own ${mine} finalists as normal.</span>`)
        : `<span class="bc-hint">${mine} finalists, about ${bmmss(mine * Number(c.introSecPer || 0))} at ${c.introSecPer}s each.${nxFinals.length ? ` ${esc(lbl)} introduces its own separately.` : ''}</span>`}`;
  })()}
    </div>

    ${(c.introsOn === false) ? '' : (() => {
    if (typeof annOrderStatus !== 'function') return '';
    let st; try { st = annOrderStatus(sess); } catch (e) { return ''; }
    if (!st.total) return '';
    return `<div class="bc-f wide"><label>Finals dive order for the introductions <span class="bc-opt">the names read out loud</span></label>
      <div class="chiprow">
        <button type="button" class="chip" onclick="openAnnouncer('${sess.id}')">${st.filled ? 'Dive order…' : 'Load the dive order…'}</button>
        <button type="button" class="chip" onclick="UI.annSessId='${sess.id}';UI.annTab='flow';UI.modal='announcer';render()">${(() => { const fs = typeof bcastFlowAddedSec === 'function' ? bcastFlowAddedSec(sess) : 0; return fs ? `Show elements (+${bmmss(fs)})` : 'Show elements…'; })()}</button>
      </div>
      <span class="bc-hint">${st.filled
        ? `Loaded for <strong>${st.filled} of ${st.total}</strong> event${st.total === 1 ? '' : 's'} — ${st.athletes} ${st.athletes === 1 ? 'name' : 'names'} print under Athlete presentation, in reading order, with each athlete's club.`
        : 'Drop the printed dive order PDFs in and the names print under Athlete presentation, in reading order. Without them that row is still timed — it just has no names on it.'}</span>
      ${st.mismatch.length ? `<span class="bc-hint warn">${st.mismatch.map(m => `${esc(evName(m.ev))}: the sheet has ${m.sheet}, the show is timed on ${m.sched}`).join(' · ')}. The read uses the sheet; the clock uses the entries.</span>` : ''}
    </div>`;
  })()}

    ${renderBcastAnthemCtl(sess)}

    <div class="bc-f wide"><label>${c.introsOn === false ? 'Break before round one' : 'Reset break around introductions'}</label>
      <input class="fi" value="${esc(c.resetName)}" onchange="setBcast('${sess.id}','resetName',this.value)" aria-label="Name of the break" placeholder="Commercial break"/>
      ${bcDurCtl(bcastResetSec(c), `setBcastResetSec('${sess.id}',`, `setBcastResetPart('${sess.id}',`)}
      ${bcSessInvCtl(sess, c, 'reset', c.resetName || 'Commercial break', bcastResetSec(c))}
      ${(() => {
    // With no walk-out there is nothing to be before, after or in the middle of,
    // so only the two positions that still mean something are offered \u2014 and the
    // one that survives is renamed for what it actually is. Offering \"Middle of
    // intros\" on a block with no intros is how a setting ends up meaning nothing.
    const introsOff = c.introsOn === false;
    const posKeys = introsOff ? ['inBoards', 'beforeIntros'] : BCAST_RESET_POS;
    const pos = introsOff ? (bcastResetPos(c) === 'inBoards' ? 'inBoards' : 'beforeIntros') : bcastResetPos(c);
    const posLabel = k => (introsOff && k === 'beforeIntros') ? 'Before round one' : BCAST_RESET_POS_LABEL[k];
    const posHint = (introsOff && pos === 'beforeIntros')
      ? 'Boards close, then the break, then round one.'
      : BCAST_RESET_POS_HINT[pos];
    const rSec = bcastResetSec(c);
    const nAth = evs.reduce((a, e) => a + entryValue(e), 0);
    const cut = bcastResetSplit(c, nAth);
    const bSec = Math.max(0, Number(c.boardsCloseMin || 0) * 60);
    const chips = posKeys.map(k =>
      `<button type="button" class="chip ${pos === k ? 'on' : ''}" onclick="setBcast('${sess.id}','resetPos','${k}')">${posLabel(k)}</button>`).join('');
    const over = pos === 'inBoards' && rSec > bSec;
    return `<div class="bc-pos">
        <span class="bc-pos-l">Where it goes</span>
        <div class="chiprow">${chips}</div>
        <span class="bc-hint">${posHint}</span>
        ${over ? `<span class="bc-hint warn">The break is longer than the ${bmmss(bSec)} boards-close gap, so the gap is used up and the show still gets ${bmmss(rSec - bSec)} longer.</span>` : ''}
        ${pos === 'midIntros' ? `<div class="bc-split"><span>Break after athlete</span>
          <input class="ep-inp bc-dur-i" type="number" min="1" max="${Math.max(1, nAth - 1)}" step="1" value="${cut}" onchange="setBcast('${sess.id}','resetSplitAfter',this.value)"/>
          <span>of ${nAth}</span>
          <button type="button" class="bc-dp ghost" onclick="setBcast('${sess.id}','resetSplitAfter',0)">Halfway</button></div>` : ''}
      </div>`;
  })()}
      ${bcastResetSec(c) === 0 ? `<span class="bc-hint">Set to None — no break will appear on the run-of-show.</span>` : ''}</div>`;
  P.twoFinals = multi ? (() => {
    const ord = bcastDiveOrder(evs);
    const lead = ord[0], follow = ord[1];
    const leadN = entryValue(lead), followN = entryValue(follow);
    const tied = leadN === followN;
    return `<div class="bc-f wide"><label>Two finals in this session</label>
      <div class="chiprow">
        <button class="chip ${c.interleave ? 'on' : ''}" onclick="setBcast('${sess.id}','interleave',true)">Alternate rounds</button>
        <button class="chip ${!c.interleave ? 'on' : ''}" onclick="setBcast('${sess.id}','interleave',false)">One event, then the other</button>
      </div>
      ${c.interleave
        ? `<span class="bc-hint">Round 1 of <strong>${esc(evName(lead))}</strong>${tied ? '' : ` (the bigger field, ${leadN})`}, then round 1 of <strong>${esc(evName(follow))}</strong>${tied ? '' : ` (${followN})`}, then round 2 of each, and so on.${bcastDives(lead) !== bcastDives(follow) ? ` ${esc(evName(bcastDives(lead) > bcastDives(follow) ? lead : follow))} has the extra round and finishes on its own.` : ''}</span>
          <span class="bc-hint">Timed as one event: one break after each round, once both have dived it, set under <strong>${esc(evName(bcastBreakOwner(sess)))}</strong>. One flash interview window for both.</span>`
        : `<span class="bc-hint warn">This runs <strong>${esc(evName(evs[0]))}</strong> start to finish and only then starts <strong>${esc(evName(evs[1]))}</strong>. Combined finals normally alternate — round 1 of the bigger field, round 1 of the other, then round 2 of each. Choose <strong>Alternate rounds</strong> for that.</span>`}</div>`;
  })() : '';
  P.awards = !bcastHasFinal(sess) ? '' : `
    <div class="bc-f wide"><label>Awards</label>
      <div class="chiprow">
        <button class="chip ${c.awardsMode === 'none' ? 'on' : ''}" onclick="setBcast('${sess.id}','awardsMode','none')"
          title="No medal ceremony in this block at all">No awards here</button>
        <button class="chip ${c.awardsMode === 'after' ? 'on' : ''}" onclick="setBcast('${sess.id}','awardsMode','after')">After each event</button>
        <button class="chip ${c.awardsMode === 'end' ? 'on' : ''}" onclick="setBcast('${sess.id}','awardsMode','end')">${multi ? 'Both at the end' : 'At the end of this block'}</button>
        <button class="chip ${c.awardsMode === 'next' ? 'on' : ''}" onclick="setBcast('${sess.id}','awardsMode','next')">After the next block</button>
      </div>
      ${(multi && c.interleave && c.awardsMode === 'after') ? `<span class="bc-hint warn">Rounds are alternating, so there is no gap mid-show — both ceremonies will run at the end, in the order the events finish.</span>` : ''}
      ${(() => {
    if (c.awardsMode !== 'next') return '';
    const nx = bcastNextBlockOf(sess);
    if (!nx) return `<span class="bc-hint warn">There is no block after this one on this day, so the medals stay at the end of this session. Add a block after it, or move this one up, and they will follow it automatically.</span>`;
    const lbl = typeof sessLabelOf === 'function' ? sessLabelOf(nx, null) : 'the next block';
    const mins = Math.round((bcastAwardsRows(sess, (sess.events || []).filter(e => isBcastEv(sess, e)), 0).reduce((a, r) => a + r.durSec, 0)) / 60);
    return `<span class="bc-hint">Flash interviews stay on the deck here. Prep, any awards break and the medals — about ${mins} min — move to the end of <strong>${esc(lbl)}</strong>${nx.isPractice ? ' (a training block)' : ''}, and the day reflows around both.${bcastOn(nx) && bcastHasFinal(nx) ? ` ${esc(lbl)} has awards on at the end, for its own medals and these.` : ''}</span>${(c.introsOn !== false && c.introMode !== 'withNext' && !bcastIntrosCoveredBy(sess) && bcastFinalsOf(nx).length) ? `<span class="bc-hint">Each block still introduces its own finalists. <button type="button" class="bc-dp ghost" onclick="setBcast('${sess.id}','introMode','withNext')">Introduce both blocks here</button></span>` : ''}`;
  })()}
    </div>

    ${c.awardsMode === 'none' ? '' : `
    ${held ? `<div class="bc-f wide"><label>Break before flash interviews</label>
      <input class="fi" value="${esc(bcastFlashBreakName(c))}" onchange="setBcast('${sess.id}','flashBreakName',this.value)" aria-label="Name of the break" placeholder="Commercial break"/>
      ${bcDurCtl(bcastFlashBreakSec(c), `setBcastFlashSec('${sess.id}',`, `setBcastFlashPart('${sess.id}',`)}
      ${bcSessInvCtl(sess, c, 'flashBreak', bcastFlashBreakName(c), bcastFlashBreakSec(c))}
      <span class="bc-hint">${bcastFlashBreakSec(c) === 0 ? 'Set to None. The flash interviews follow the last dive directly.' : 'Last dive, this break, then flash interviews with the winners. The medals wait for the next block.'}</span>
    </div>` : ''}
    <div class="bc-grid">
      ${num('Flash interviews (min)', 'flashMin', c.flashMin, 1)}
      ${heldOnly ? '' : num('Ceremony prep (min)', 'ceremonyPrepMin', c.ceremonyPrepMin, 1)}
      ${heldOnly ? '' : num('Ceremony (min)', 'ceremonyMin', c.ceremonyMin, 1)}
    </div>

    ${(() => {
    const inc = bcastAwardsSourceFor(sess);
    if (!inc) return '';
    const incEvs = bcastFinalsOf(inc);
    const mine = bcastCfg(sess).awardsMode === 'next' ? [] : evs;
    const n = mine.length + incEvs.length;
    const lbl = typeof sessLabelOf === 'function' ? sessLabelOf(inc, null) : 'the block before';
    return `<div class="bc-covered"><span class="bc-covered-i">✓</span><span>This block also presents the medals for <strong>${esc(incEvs.map(evName).join(' & '))}</strong>, held from ${esc(lbl)}.
      ${n > 1 ? `All ${n} ceremonies share <strong>one</strong> ceremony prep and <strong>one</strong> break — the settings on this panel.` : 'Prep and the break come from the settings on this panel.'}<em>Prep, break and ceremony lengths for those medals are set here, not in ${esc(lbl)}.</em></span></div>`;
  })()}

    ${heldOnly ? '' : `<div class="bc-f wide"><label>Break around the awards <span class="bc-opt">optional</span></label>
      <input class="fi" value="${esc(c.awardsBreakName || 'Commercial break')}" onchange="setBcast('${sess.id}','awardsBreakName',this.value)" aria-label="Name of the break" placeholder="Commercial break"/>
      ${bcDurCtl(bcastAwardsSec(c), `setBcastAwardsSec('${sess.id}',`, `setBcastAwardsPart('${sess.id}',`)}
      ${bcSessInvCtl(sess, c, 'awardsBreak', c.awardsBreakName || 'Commercial break', bcastAwardsSec(c))}
      ${(() => {
    const aSec = bcastAwardsSec(c);
    const aPos = bcastAwardsPos(c);
    const prepSec = Math.max(0, Number(c.ceremonyPrepMin || 0) * 60);
    const chips = BCAST_AWARDS_POS.map(k =>
      `<button type="button" class="chip ${aPos === k ? 'on' : ''}" onclick="setBcast('${sess.id}','awardsBreakPos','${k}')">${BCAST_AWARDS_POS_LABEL[k]}</button>`).join('');
    if (aSec === 0) return `<span class="bc-hint">Set to None — no break runs around the medal presentation.</span>`;
    const over = aPos === 'inPrep' && aSec > prepSec;
    return `<div class="bc-pos">
        <span class="bc-pos-l">Where it goes</span>
        <div class="chiprow">${chips}</div>
        <span class="bc-hint">${BCAST_AWARDS_POS_HINT[aPos]}</span>
        ${over ? `<span class="bc-hint warn">${prepSec ? `The break is longer than the ${bmmss(prepSec)} ceremony-prep window, so the window is used up and the show still gets ${bmmss(aSec - prepSec)} longer.` : 'There is no ceremony-prep time to absorb this, so the break adds to the length of the show.'}</span>` : ''}
        ${c.awardsMode === 'after' ? `<span class="bc-hint">Awards run after each event, so this break runs before each ceremony.</span>` : ''}
      </div>`;
  })()}</div>`}
    `}
    `;
  P.copyFor = `
    <div class="bc-pos">
      <span class="bc-pos-l">Who this run-of-show is for</span>
      <div class="chiprow">${bcastCopyChips()}</div>
      <span class="bc-hint">${bcastCopyNote()}</span>
    </div>`;
  P.actions = `
    <div class="bc-actions">
      <button class="btn btn-sm" onclick="UI.modal='pa-cues';render()">Edit PA announcements</button>
      <button class="btn btn-sm" onclick="UI.modal='bcast-preview';UI.bcastSessId='${sess.id}';render()">Preview run-of-show</button>
      <button class="btn btn-sm btn-p" onclick="UI.bcastSessId='${sess.id}';printBroadcast()" title="Print or save this block's run-of-show as it is set above">Print / PDF</button>
      ${bcastAllFinals().length > 1 ? `<button class="btn btn-sm" onclick="openBcastCopy('${sess.id}',null)">Copy setup to other finals…</button>` : ''}
    </div>`;
  return P;
}

// ── EDITOR: PER-EVENT BROADCAST CONTROLS ──────────────────────────────
function renderBcastEvPanel(sess, ev) {
  if (!bcastOn(sess) || !isBcastEv(sess, ev)) return '';
  const spd = bcastEvSpd(ev);
  const breaks = bcastBreaks(ev);
  const n = bcastDives(ev);
  const divers = entryValue(ev);
  const diveSec = divers * spd * n;

  const chips = BCAST_SPD_CHOICES.map(v => `<button class="bc-spd ${spd === v ? 'on' : ''}" onclick="setBcastEv('${sess.id}','${ev.id}','spd',${v})">${v}s</button>`).join('') +
    `<button class="bc-spd ${BCAST_SPD_CHOICES.includes(spd) ? '' : 'on'}" onclick="askPrompt({title:'Seconds per diver',message:'Broadcast seconds per diver — announce, dive, music, commentary, replay, score.',inputType:'number',defaultValue:${spd},confirmText:'Set',onConfirm:(v)=>{if(v!=='')setBcastEv('${sess.id}','${ev.id}','spd',Number(v)||45)}})">Custom</button>`;

  const owner = bcastBreakOwner(sess);
  const follows = owner && owner.id !== ev.id;
  const brRows = follows ? '' : breaks.map((b, i) => {
    const last = i === n - 1;
    const sec = brkSec(b, 0);
    return `<div class="bc-br ${last ? 'last' : ''} ${sec === 0 ? 'off' : ''}">
      <span class="bc-br-n">After round ${i + 1}</span>
      <input class="fi bc-br-name" value="${esc(b.name)}" aria-label="Name of the break" placeholder="Break name" onchange="setBcastBreak('${sess.id}','${ev.id}',${i},'name',this.value)"/>
      ${bcDurCtl(sec, `setBcastBreakSec('${sess.id}','${ev.id}',${i},`, `setBcastBreakPart('${sess.id}','${ev.id}',${i},`)}
      <span class="bc-br-v">${sec === 0 ? 'no break' : bmmss(sec)}</span>
      ${bcInvCtl(brkTag(b.name, b, sec), sec, (f, v) => `setBcastBreak('${sess.id}','${ev.id}',${i},'${f}',${v})`)}
      ${last ? `<span class="bc-br-note">${owner ? 'last round — not used, the show goes to the interviews' : 'last round — only used if another event follows'}</span>` : ''}
    </div>`;
  }).join('');

  // Between-rounds total is what always applies: the slot after the final round
  // only runs if a second event follows it, so it is reported separately.
  const betweenSec = breaks.slice(0, Math.max(0, n - 1)).reduce((a, b) => a + brkSec(b, 0), 0);
  const betweenCt = breaks.slice(0, Math.max(0, n - 1)).filter(b => brkSec(b, 0) > 0).length;
  const allRow = BCAST_BREAK_PICKS.map(v =>
    `<button type="button" class="bc-dp ghost" onclick="setBcastBreaksAll('${sess.id}','${ev.id}',${v})">${v === 0 ? 'None' : bmmss(v)}</button>`
  ).join('');

  return `<div class="bc-ev">
    <div class="bc-ev-hd"><span class="bc-dot on"></span>Broadcast clock</div>
    <div class="bc-ev-row">
      <div><div class="bc-ev-l">Seconds per diver</div><div class="bc-spdrow">${chips}</div></div>
      <div class="bc-ev-calc">${divers} divers × ${n} rounds × ${spd}s = <strong>${bsec(diveSec)}</strong> of diving</div>
    </div>
    ${follows ? `<span class="bc-hint">Breaks for this combined final are set under <strong>${esc(evName(owner))}</strong>. There is one break after each round, once both events have dived it.</span>` : `<div class="bc-br-hd">
      <span class="bc-ev-l" style="margin:0">Breaks — name each one so the producer and PA read the same sheet</span>
      <span class="bc-br-tot">${betweenCt} break${betweenCt === 1 ? '' : 's'} between rounds · <strong>${bmmss(betweenSec)}</strong></span>
    </div>
    ${owner ? `<span class="bc-hint">Combined final: each break runs once, after both events have dived the round.</span>` : ''}
    <div class="bc-br-all"><span>Set every round:</span>${allRow}</div>
    <div class="bc-brs">${brRows}</div>`}
  </div>`;
}

// ── STATE SETTERS ─────────────────────────────────────────────────────
// Does a medal ceremony actually run inside this block? Its own, unless they
// are held for the next block, plus any handed to it by the block before.
function bcastCeremonyHere(sess) {
  if (!bcastOn(sess) || bcastCfg(sess).awardsMode === 'none') return false;
  const inc = bcastAwardsSourceFor(sess);
  if (inc && bcastFinalsOf(inc).some(e => e.round === 'Final')) return true;
  return bcastHasFinal(sess) && !bcastDefersAwards(sess);
}
// One choice on the broadcast panel settles everything it implies. The block's
// own intro minutes come off, because the run-of-show times the walk-out. Medals
// held for the next block switch that block's awards on at the end, so they are
// never handed to a block that has awards off. Introductions shared with the
// next block take that block's intro minutes off as well.
function bcastKeepInStep(sess, field, value) {
  if (field === 'introsOn' || field === 'introMode' || (field === 'on' && value === true)) sess.introMinutes = 0;
  if (field === 'introMode' && value === 'withNext') {
    const nx = bcastIntrosCoverNext(sess);
    if (nx) nx.introMinutes = 0;
  }
  if (field === 'awardsMode' && value === 'next') {
    const nx = bcastNextBlockOf(sess);
    if (nx && nx.bcast && nx.bcast.on && (nx.bcast.awardsMode === 'none' || nx.bcast.awardsMode === 'after')) nx.bcast.awardsMode = 'end';
  }
}
// Both halves of running two blocks as one show, in one click.
function setBcastOneShow(sessId) {
  upd(s => {
    const sess = s.sessions.find(x => x.id === sessId); if (!sess) return;
    if (!sess.bcast) sess.bcast = Object.assign({}, BCAST_DEFAULTS);
    sess.bcast.introsOn = true;
    sess.bcast.introMode = 'withNext';
    sess.bcast.awardsMode = 'next';
    bcastKeepInStep(sess, 'introMode', 'withNext');
    bcastKeepInStep(sess, 'awardsMode', 'next');
    cascadeSession(s, sess.id);
  });
}
const BCAST_NUM_FIELDS = ['boardsCloseMin', 'introSecPer', 'introFlatMin', 'resetMin', 'resetSplitAfter', 'flashMin', 'ceremonyPrepMin', 'ceremonyMin'];
function setBcast(sessId, field, value) {
  upd(s => {
    const sess = s.sessions.find(x => x.id === sessId); if (!sess) return;
    if (!sess.bcast) sess.bcast = Object.assign({}, BCAST_DEFAULTS);
    sess.bcast[field] = BCAST_NUM_FIELDS.includes(field) ? (Number(value) || 0) : value;
    // resetMin and resetSec are two views of one number — keep them in step.
    if (field === 'resetMin') sess.bcast.resetSec = clampSec(Number(value) * 60);
    if (field === 'resetSec') { sess.bcast.resetSec = clampSec(value); sess.bcast.resetMin = sess.bcast.resetSec / 60; }
    bcastKeepInStep(sess, field, value);
    if (field === 'on' && value === true) {
      // Seed sensible broadcast values on every eligible event the first time on.
      (sess.events || []).forEach(ev => {
        if (!isBcastEv(sess, ev)) return;
        if (!ev.bcast) ev.bcast = {};
        if (!(Number(ev.bcast.spd) > 0)) ev.bcast.spd = 45;
        if (!Array.isArray(ev.bcast.breaks) || !ev.bcast.breaks.length) ev.bcast.breaks = bcastStdBreaks(ev) || bcastBreaks(ev);
      });
    }
    cascadeSession(s, sess.id);
  });
}
function setBcastEv(sessId, evId, field, value) {
  upd(s => {
    const sess = s.sessions.find(x => x.id === sessId); if (!sess) return;
    const ev = sess.events.find(e => e.id === evId); if (!ev) return;
    if (!ev.bcast) ev.bcast = {};
    ev.bcast[field] = field === 'spd' ? (Number(value) || 45) : value;
    cascadeSession(s, sess.id);
  });
}
function setBcastBreak(sessId, evId, idx, field, value) {
  upd(s => {
    const sess = s.sessions.find(x => x.id === sessId); if (!sess) return;
    const ev = sess.events.find(e => e.id === evId); if (!ev) return;
    if (!ev.bcast) ev.bcast = {};
    const cur = bcastBreaks(ev);
    if (!cur[idx]) return;
    if (field === 'min') { cur[idx].sec = clampSec(Number(value) * 60); cur[idx].min = cur[idx].sec / 60; }
    else if (field === 'sec') { cur[idx].sec = clampSec(value); cur[idx].min = cur[idx].sec / 60; }
    else cur[idx][field] = value;
    // Marking a plain "Break" commercial renames it, and the other way round, so
    // the sheet never prints BREAK over a commercial.
    if (field === 'comm') {
      const nm = String(cur[idx].name || '').trim();
      if (value === true && /^break$/i.test(nm)) cur[idx].name = 'Commercial break';
      if (value === false && /^commercial break$/i.test(nm)) cur[idx].name = 'Break';
    }
    ev.bcast.breaks = cur;
    cascadeSession(s, sess.id);
  });
}
// Quick-pick / typed break length, in seconds.
function setBcastBreakSec(sessId, evId, idx, sec) {
  setBcastBreak(sessId, evId, idx, 'sec', sec);
}
// Minutes box and seconds box edit the same stored value. Entering 90 in the
// seconds box gives 1:30, not an invalid state.
function setBcastBreakPart(sessId, evId, idx, part, value) {
  upd(s => {
    const sess = s.sessions.find(x => x.id === sessId); if (!sess) return;
    const ev = sess.events.find(e => e.id === evId); if (!ev) return;
    if (!ev.bcast) ev.bcast = {};
    const cur = bcastBreaks(ev);
    if (!cur[idx]) return;
    const now = brkSec(cur[idx], 0);
    const m = part === 'm' ? (Number(value) || 0) : Math.floor(now / 60);
    const x = part === 's' ? (Number(value) || 0) : now % 60;
    cur[idx].sec = clampSec(m * 60 + x);
    cur[idx].min = cur[idx].sec / 60;
    ev.bcast.breaks = cur;
    cascadeSession(s, sess.id);
  });
}
// One click to put every round on the same length — then override the rounds
// that carry a longer commercial.
function setBcastBreaksAll(sessId, evId, sec) {
  upd(s => {
    const sess = s.sessions.find(x => x.id === sessId); if (!sess) return;
    const ev = sess.events.find(e => e.id === evId); if (!ev) return;
    if (!ev.bcast) ev.bcast = {};
    const cur = bcastBreaks(ev);
    const v = clampSec(sec);
    cur.forEach(b => { b.sec = v; b.min = v / 60; });
    ev.bcast.breaks = cur;
    cascadeSession(s, sess.id);
  });
}
function setBcastResetSec(sessId, sec) {
  upd(s => {
    const sess = s.sessions.find(x => x.id === sessId); if (!sess) return;
    if (!sess.bcast) sess.bcast = Object.assign({}, BCAST_DEFAULTS);
    sess.bcast.resetSec = clampSec(sec);
    sess.bcast.resetMin = sess.bcast.resetSec / 60;
    cascadeSession(s, sess.id);
  });
}
function setBcastFlashSec(sessId, sec) { setBcast(sessId, 'flashBreakSec', clampSec(sec)); }
function setBcastFlashPart(sessId, part, value) {
  const sess = S.sessions.find(x => x.id === sessId); if (!sess) return;
  const now = bcastFlashBreakSec(bcastCfg(sess));
  const m = part === 'm' ? (Number(value) || 0) : Math.floor(now / 60);
  const x = part === 's' ? (Number(value) || 0) : now % 60;
  setBcast(sessId, 'flashBreakSec', clampSec(m * 60 + x));
}
function setBcastAwardsSec(sessId, sec) {
  upd(s => {
    const sess = s.sessions.find(x => x.id === sessId); if (!sess) return;
    if (!sess.bcast) sess.bcast = Object.assign({}, BCAST_DEFAULTS);
    sess.bcast.awardsBreakSec = clampSec(sec);
    cascadeSession(s, sess.id);
  });
}
function setBcastAwardsPart(sessId, part, value) {
  upd(s => {
    const sess = s.sessions.find(x => x.id === sessId); if (!sess) return;
    if (!sess.bcast) sess.bcast = Object.assign({}, BCAST_DEFAULTS);
    const now = bcastAwardsSec(bcastCfg(sess));
    const m = part === 'm' ? (Number(value) || 0) : Math.floor(now / 60);
    const x = part === 's' ? (Number(value) || 0) : now % 60;
    sess.bcast.awardsBreakSec = clampSec(m * 60 + x);
    cascadeSession(s, sess.id);
  });
}
function setBcastResetPart(sessId, part, value) {
  upd(s => {
    const sess = s.sessions.find(x => x.id === sessId); if (!sess) return;
    if (!sess.bcast) sess.bcast = Object.assign({}, BCAST_DEFAULTS);
    const now = bcastResetSec(bcastCfg(sess));
    const m = part === 'm' ? (Number(value) || 0) : Math.floor(now / 60);
    const x = part === 's' ? (Number(value) || 0) : now % 60;
    sess.bcast.resetSec = clampSec(m * 60 + x);
    sess.bcast.resetMin = sess.bcast.resetSec / 60;
    cascadeSession(s, sess.id);
  });
}
function setPaCue(key, value) {
  upd(s => { if (!s.meet.paCues) s.meet.paCues = {}; s.meet.paCues[key] = value; });
}
function resetPaCues() {
  upd(s => { s.meet.paCues = {}; });
}

// ── COPY BROADCAST SETUP TO OTHER FINALS ──────────────────────────────
// A televised session is a lot of small decisions — seconds per diver, six
// named breaks, where the opening commercial sits, how long the ceremony runs.
// Almost always the next final on the sheet should run identically. This lifts
// the whole setup onto any other finals you pick, in the same order the meet
// runs, so nothing has to be retyped.
const BCAST_SHOW_KEYS = ['boardsCloseMin', 'introsOn', 'introSecPer', 'introFlatMin', 'resetSec', 'resetMin',
  'resetName', 'resetPos', 'resetSplitAfter', 'anthemSec', 'introMode', 'interleave', 'awardsMode', 'flashMin', 'ceremonyPrepMin', 'ceremonyMin',
  'awardsBreakSec', 'awardsBreakName', 'awardsBreakPos', 'flashBreakSec', 'flashBreakName',
  'resetComm', 'resetOwn', 'resetUsadSec', 'awardsBreakComm', 'awardsBreakOwn', 'awardsBreakUsadSec', 'flashBreakComm', 'flashBreakOwn', 'flashBreakUsadSec'];

// Every final in the meet, in running order.
function bcastAllFinals() {
  const out = [];
  const seen = {};
  (S.meet.days || []).forEach((d, di) => {
    S.sessions.filter(x => x.dayId === d.id)
      .sort((a, b) => (Number(a.warmupStartMinutes) || 0) - (Number(b.warmupStartMinutes) || 0))
      .forEach(sess => {
        seen[sess.id] = 1;
        (sess.events || []).forEach(ev => { if (isBcastEv(sess, ev)) out.push({ day: d, dayIdx: di, sess, ev }); });
      });
  });
  S.sessions.forEach(sess => {   // any block not attached to a day still shows up
    if (seen[sess.id]) return;
    (sess.events || []).forEach(ev => { if (isBcastEv(sess, ev)) out.push({ day: null, dayIdx: 99, sess, ev }); });
  });
  return out;
}
function bcastCopyState() {
  return Object.assign({ srcSessId: null, srcEvId: null, sel: {}, doShow: true, doEv: true, turnOn: true }, UI.bcastCopy || {});
}
function openBcastCopy(sessId, evId) {
  const sess = S.sessions.find(x => x.id === sessId);
  const eligible = (sess && sess.events || []).filter(e => isBcastEv(sess, e));
  UI.bcastCopy = { srcSessId: sessId, srcEvId: evId || (eligible[0] && eligible[0].id) || null, sel: {}, doShow: true, doEv: true, turnOn: true };
  UI.modal = 'bcast-copy'; render();
}
function setBcastCopy(field, value) { UI.bcastCopy = Object.assign(bcastCopyState(), { [field]: value }); render(); }
function toggleBcastCopyTarget(evId) {
  const st = bcastCopyState();
  st.sel = Object.assign({}, st.sel);
  if (st.sel[evId]) delete st.sel[evId]; else st.sel[evId] = true;
  UI.bcastCopy = st; render();
}
function bcastCopySelectAll(on) {
  const st = bcastCopyState();
  st.sel = {};
  if (on) bcastAllFinals().forEach(t => { if (t.ev.id !== st.srcEvId) st.sel[t.ev.id] = true; });
  UI.bcastCopy = st; render();
}

function renderBcastCopyModal() {
  const st = bcastCopyState();
  const src = S.sessions.find(x => x.id === st.srcSessId);
  if (!src) return '';
  const srcEvs = (src.events || []).filter(e => isBcastEv(src, e));
  const srcEv = srcEvs.find(e => e.id === st.srcEvId) || srcEvs[0];
  const all = bcastAllFinals();
  const targets = all.filter(t => t.ev.id !== (srcEv && srcEv.id));
  const c = bcastCfg(src);
  const selCt = targets.filter(t => st.sel[t.ev.id]).length;
  const onCt = targets.filter(t => st.sel[t.ev.id] && !bcastOn(t.sess)).length;

  const srcSpd = srcEv ? bcastEvSpd(srcEv) : 45;
  const srcBr = srcEv ? bcastBreaks(srcEv) : [];
  const brSummary = srcBr.length
    ? srcBr.slice(0, Math.max(0, srcBr.length - 1)).map(b => bmmss(brkSec(b, 0))).join(' · ') || 'no breaks'
    : 'no breaks';

  const evChips = srcEvs.length > 1
    ? `<div class="chiprow" style="margin-top:6px">${srcEvs.map(e =>
      `<button class="chip ${srcEv && e.id === srcEv.id ? 'on' : ''}" onclick="setBcastCopy('srcEvId','${e.id}')">${esc(evName(e))}</button>`).join('')}</div>
       <span class="bc-hint">Two finals in this block — pick whose clock and breaks get copied.</span>` : '';

  const rows = targets.map(t => {
    const on = st.sel[t.ev.id];
    const live = bcastOn(t.sess);
    const nR = bcastDives(t.ev);
    const nSrc = srcEv ? bcastDives(srcEv) : nR;
    return `<button class="bcc-row ${on ? 'on' : ''}" onclick="toggleBcastCopyTarget('${t.ev.id}')">
      <span class="bcc-box">${on ? '✓' : ''}</span>
      <span class="bcc-main"><span class="bcc-ev">${esc(evName(t.ev))}</span>
        <span class="bcc-meta">${t.day ? esc(shortDate(t.day.date)) + ' · ' : ''}${esc(sessLabelOf(t.sess, null))} · ${nR} rounds</span></span>
      <span class="bcc-tags">${live ? '' : '<span class="bcc-tag off">broadcast off</span>'}${nR !== nSrc ? `<span class="bcc-tag diff">${nR > nSrc ? 'more' : 'fewer'} rounds</span>` : ''}</span>
    </button>`;
  }).join('');

  const chk = (field, label, help) => `<label class="bcc-chk"><input type="checkbox" ${st[field] ? 'checked' : ''} onchange="setBcastCopy('${field}',this.checked)"/>
    <span><b>${label}</b>${help ? `<em>${help}</em>` : ''}</span></label>`;

  return `<div class="modal modal-sm" onclick="event.stopPropagation()">
    <div class="modal-hd"><div><span class="modal-title">Copy broadcast setup</span>
      <div style="font-size:11px;color:var(--tx3);margin-top:2px">From ${esc(srcEv ? evName(srcEv) : '')} · ${esc(sessLabelOf(src, null))}</div></div>
      <button class="modal-close" aria-label="Close" onclick="closeModal()">×</button></div>
    <div class="modal-body">
      ${evChips}
      <label class="fl" style="margin-top:${srcEvs.length > 1 ? '12' : '0'}px">What to copy</label>
      ${chk('doEv', 'Clock and breaks', `${srcSpd}s per diver · breaks between rounds: ${brSummary}`)}
      ${chk('doShow', 'Show settings', `Boards close ${c.boardsCloseMin} min · ${esc(c.resetName || 'Commercial break')} ${bmmss(bcastResetSec(c))} (${BCAST_RESET_POS_LABEL[bcastResetPos(c)].toLowerCase()}) · awards ${c.awardsMode === 'after' ? 'after each event' : 'at the end'}`)}
      ${chk('turnOn', 'Switch broadcast timing on where it is off', 'Leave unticked to copy the numbers without changing which sessions are on the broadcast clock')}

      <div class="fdiv" style="margin:14px 0 10px"></div>
      <div style="display:flex;align-items:baseline;gap:8px;margin-bottom:6px">
        <label class="fl" style="margin:0">Copy to</label>
        <span style="margin-left:auto;display:flex;gap:6px">
          <button class="bc-dp ghost" onclick="bcastCopySelectAll(true)">All finals</button>
          <button class="bc-dp ghost" onclick="bcastCopySelectAll(false)">None</button></span>
      </div>
      ${targets.length ? `<div class="bcc-list">${rows}</div>`
      : `<div style="font-size:12px;color:var(--tx3)">There are no other finals in this schedule yet.</div>`}
      ${targets.some(t => st.sel[t.ev.id] && bcastDives(t.ev) !== (srcEv ? bcastDives(srcEv) : 0))
      ? `<p class="bc-hint" style="margin-top:10px">Where an event has a different number of rounds, breaks are matched round by round — extra rounds repeat the last break, and any beyond the target's round count are dropped. Names and lengths are never invented.</p>` : ''}
      ${onCt ? `<p class="bc-hint warn" style="margin-top:8px">${onCt} of these ${onCt === 1 ? 'is' : 'are'} not on the broadcast clock yet. Switching ${onCt === 1 ? 'it' : 'them'} on re-times ${onCt === 1 ? 'that day' : 'those days'} around the show.</p>` : ''}
    </div>
    <div class="modal-foot"><button class="btn btn-sm" onclick="closeModal()">Cancel</button>
      <button class="btn btn-sm btn-p" ${selCt && (st.doEv || st.doShow) ? '' : 'disabled'} onclick="executeBcastCopy()">Copy to ${selCt || ''} ${selCt === 1 ? 'final' : 'finals'}</button></div>
  </div>`;
}

function executeBcastCopy() {
  const st = bcastCopyState();
  let n = 0, sw = 0, adj = 0;
  upd(s => {
    const src = s.sessions.find(x => x.id === st.srcSessId); if (!src) return;
    const srcEv = (src.events || []).find(e => e.id === st.srcEvId); if (!srcEv) return;
    const srcSpd = bcastEvSpd(srcEv);
    const srcBr = bcastBreaks(srcEv);
    const srcCfg = bcastCfg(src);
    const touched = {};

    s.sessions.forEach(sess => {
      (sess.events || []).forEach(ev => {
        if (!st.sel[ev.id] || ev.id === srcEv.id) return;
        if (!isBcastEv(sess, ev)) return;
        if (st.doEv) {
          if (!ev.bcast) ev.bcast = {};
          ev.bcast.spd = srcSpd;
          const nR = bcastDives(ev);
          if (nR !== srcBr.length) adj++;
          ev.bcast.breaks = Array.from({ length: nR }, (_, i) => {
            const b = srcBr[Math.min(i, srcBr.length - 1)] || { name: 'Break', sec: BCAST_BREAK_DEFAULT_SEC };
            return brkCarry({ name: b.name, sec: brkSec(b, BCAST_BREAK_DEFAULT_SEC), min: brkSec(b, BCAST_BREAK_DEFAULT_SEC) / 60 }, b);
          });
        }
        if (st.doShow) {
          if (!sess.bcast) sess.bcast = Object.assign({}, BCAST_DEFAULTS);
          BCAST_SHOW_KEYS.forEach(k => { sess.bcast[k] = srcCfg[k]; });
        }
        if (st.turnOn && !sess.bcast) sess.bcast = Object.assign({}, BCAST_DEFAULTS);
        if (st.turnOn && !sess.bcast.on) { sess.bcast.on = true; sw++; }
        n++;
        touched[sess.id] = 1;
      });
    });
    Object.keys(touched).forEach(id => cascadeSession(s, id));
  });
  closeModal();
  toast(`Broadcast setup copied to ${n} final${n === 1 ? '' : 's'}` +
    (sw ? ` · ${sw} session${sw === 1 ? '' : 's'} switched on` : '') +
    (adj ? ` · ${adj} matched round by round` : ''));
}

// ── PA CUE EDITOR MODAL ───────────────────────────────────────────────
const PA_CUE_LABELS = {
  boardsClose: ['Boards close', 'Read when warm-up ends and the deck clears.'],
  presentation: ['Athlete introductions', 'Read as the finalists are presented.'],

  presentationCont: ['Introductions after a mid-intro break', 'Only used when the break splits the introductions.'],
  anthem: ['National Anthem', 'Read right after the last finalist is introduced, while they are still standing. Only used when the anthem is on for a block.'],
  reset: ['Reset / commercial break', 'Standard wording follows where you place the break. Edit it here to lock in your own line everywhere.'],
  round: ['Start of each round', 'Read at the top of every round.'],
  break: ['During a break', 'Read at each named break between rounds.'],
  flash: ['Flash interviews', 'Read after the final dive.'],
  ceremonyPrep: ['Ceremony prep', 'Read while the awards area is set.'],
  awardsBreak: ['Break around the awards', 'Only used when an awards break is set.'],
  flashBreak: ['Break before flash interviews', 'Only used when the medals are held for the next block.'],
  ceremony: ['Awards ceremony', 'Read to open the medal presentation.'],
  finish: ['End of session', 'Read to close the session.'],
};
function renderPaCueModal() {
  const cues = paCues();
  const rows = Object.keys(PA_CUE_LABELS).map(k => {
    const [lbl, help] = PA_CUE_LABELS[k];
    const isCustom = (S.meet && S.meet.paCues && S.meet.paCues[k] != null && S.meet.paCues[k] !== PA_CUE_DEFAULTS[k]);
    return `<div class="pac-row">
      <div class="pac-hd"><span class="pac-lbl">${lbl}</span>${isCustom ? '<span class="pac-edited">Edited</span>' : ''}</div>
      <div class="pac-help">${help}</div>
      <textarea class="pac-ta" rows="2" onchange="setPaCue('${k}',this.value)">${esc(cues[k])}</textarea>
    </div>`;
  }).join('');
  return `<div class="modal modal-lg" onclick="event.stopPropagation()">
    <div class="modal-hd"><span class="modal-title">PA announcements</span><button class="modal-close" aria-label="Close" onclick="closeModal()">×</button></div>
    <div class="modal-body">
      <p class="bc-help" style="margin-bottom:14px">These are the lines the arena announcer reads. They print on the run-of-show next to the time each one is due. Edit any of them — you can use <code>{event}</code>, <code>{round}</code>, <code>{rounds}</code>, <code>{divers}</code>, <code>{break}</code> and <code>{meet}</code> and they fill in automatically.</p>
      ${rows}
    </div>
    <div class="modal-foot">
      <button class="btn btn-gh" onclick="askConfirm({title:'Reset announcements',message:'Put every PA line back to the standard wording?',confirmText:'Reset',onConfirm:resetPaCues})">Reset to standard</button>
      <div style="flex:1"></div>
      <button class="btn btn-p" onclick="closeModal()">Done</button>
    </div>
  </div>`;
}

// ── RUN-OF-SHOW RENDERER (screen preview + print) ─────────────────────
const BC_KIND_LABEL = {
  boardsclose: 'Boards', presentation: 'Intros', reset: 'Break', round: 'Round',
  break: 'Break', flash: 'Flash', ceremonyprep: 'Prep', ceremony: 'Awards', finish: 'End', handoff: 'Awards', introsdone: 'Intros',
  item: 'Show',
};
// The same sheet, twice. The crew copy carries the PA read and the cues under
// each element; the coaches' copy carries neither \u2014 a coach needs to know when
// their diver is on and how long the break is, not what the announcer says or
// when to roll tape. Dive order stays: it is the most useful thing on the page
// for a coach, and it is the same list that goes up at the desk.
function renderBcastSheet(timedSessions, opts) {
  opts = opts || {};
  const forCoaches = !!opts.forCoaches;
  const showCues = forCoaches ? false : (opts.showCues !== false);
  const cues = paCues();
  const meetName = esc(opts.title || (S.meet && S.meet.name) || 'USA Diving');
  const today = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });

  const sessHtml = sess => {
    const da = (sess.timing && sess.timing.deferredAwards) || null;
    // A block can appear here for two reasons: it runs on the broadcast clock,
    // or it is simply where an earlier block's medals are presented.
    const rows = ((sess.timing && sess.timing.bcastRows) || []).length
      ? sess.timing.bcastRows : (da ? da.rows : []);
    if (!rows.length) return '';
    const day = S.meet.days.find(d => d.id === sess.dayId);
    const evs = (sess.events || []).filter(e => isBcastEv(sess, e));
    const awardsOnly = !evs.length && da;
    const total = rows[rows.length - 1].endSec - rows[0].startSec;
    const body = rows.map(r => {
      const cue = showCues ? paCueFor(r, cues) : '';
      const per = r.kind === 'round' ? `${r.divers} × ${bmmss(r.perSec)}`
        : (r.kind === 'presentation' && r.perSec ? `${r.divers} × ${bmmss(r.perSec)}` : '');
      // The dive order used to live inside the Element cell, which is the narrowest
      // column on the page. Twelve names went down four hundred vertical pixels in
      // two cramped columns \u2014 every name broken over three lines \u2014 while the
      // three columns to its right sat empty for that row. It gets its own
      // full-width row now and reads across the page instead of down a gutter.
      const ord = bcastPresentHtml(r);
      return `<tr class="bcr k-${r.kind}">
        <td class="bcr-t">${bclock(r.startSec)}</td>
        <td class="bcr-k">${BC_KIND_LABEL[r.kind] || ''}</td>
        <td class="bcr-l">${esc(bcastRowLabel(r))}${bcNote(r, forCoaches) ? `<span class="bcr-note">${esc(bcNote(r, forCoaches))}</span>` : ''}${(!forCoaches && bcastInvOn() && r.inv && r.durSec > 0) ? `<span class="bcr-note">${esc(brkOwnText(r))}</span>` : ''}</td>
        <td class="bcr-p">${per}</td>
        <td class="bcr-d">${r.durSec ? bsec(r.durSec) : ''}</td>
        ${showCues ? `<td class="bcr-c">${esc(cue)}</td>` : ''}
      </tr>${ord ? `<tr class="bcr bcr-ordrow k-${r.kind}"><td colspan="${showCues ? 6 : 5}">${ord}</td></tr>` : ''}`;
    }).join('');
    return `<div class="bcs-sess">
      <div class="bcs-hd">
        <span class="bcs-badge">${awardsOnly ? 'Awards' : 'Broadcast'}</span>
        <span class="bcs-nm">${awardsOnly
      ? esc((typeof sessLabelOf === 'function' ? sessLabelOf(sess, null) : 'Next block') + ' — awards for ' + da.evNames)
      : esc(bcastBlockTitle(evs)) + (da ? ` <span class="bcs-plus">+ awards for ${esc(da.evNames)}</span>` : '')}</span>
        <span class="bcs-day">${day ? esc(fullDate(day.date)) : ''}</span>
        <span class="bcs-win">${bclockShort(rows[0].startSec)} – ${bclockShort(rows[rows.length - 1].endSec)} · ${bsec(total)}</span>
      </div>
      ${(() => { const iv = forCoaches ? null : bcastInventoryOf(rows); return iv ? `<div class="bcs-inv" style="font-size:9.5px;font-weight:600;margin:2px 0 4px">Commercial time ${iv.units} \u00d7 ${iv.unit}s units (${bmmss(iv.total)}) \u00b7 USA Diving ${+iv.usadUnits.toFixed(2)} units (${bmmss(iv.usad)}) \u00b7 Network ${+((iv.total - iv.usad) / iv.unit).toFixed(2)} units (${bmmss(iv.espn)})</div>` : ''; })()}
      <table class="bcs-tbl">
        <thead><tr><th>Time</th><th></th><th>Element</th><th>Per</th><th>Duration</th>${showCues ? '<th>PA announcement</th>' : ''}</tr></thead>
        <tbody>${body}</tbody>
      </table>
    </div>`;
  };

  // One day, one page. The sheet used to be a single running page and let the
  // printer break wherever it landed, so a day started halfway down whatever page
  // the day before happened to end on. Grouping by day and breaking between them
  // is the difference between a stack of paper you can hand out per day and one
  // you have to read to find your way into.
  const byDay = new Map();
  timedSessions.forEach(sess => {
    const html = sessHtml(sess);
    if (!html) return;
    if (!byDay.has(sess.dayId)) byDay.set(sess.dayId, []);
    byDay.get(sess.dayId).push(html);
  });
  const order = (S.meet.days || []).map(d => d.id);
  const dayIds = order.filter(id => byDay.has(id))
    .concat(Array.from(byDay.keys()).filter(id => order.indexOf(id) < 0));

  if (!dayIds.length) {
    return `<div class="bcs"><div class="pp-empty">No broadcast sessions in this scope yet. Turn on broadcast timing on a Senior finals session.</div></div>`;
  }
  const sub = forCoaches ? 'Run of show \u00b7 for coaches' : 'Broadcast run-of-show';
  const foot = forCoaches ? 'Run of show for coaches' : 'Broadcast run-of-show';
  const note = forCoaches ? 'Planned times \u2014 the show moves, so check the board on the day' : 'Times are seconds-accurate';
  const pages = dayIds.map((id, i) => {
    const day = (S.meet.days || []).find(d => d.id === id);
    return `<div class="bcs-page">
      <header class="bcs-phd"><div class="bcs-pmeet">${meetName}<span>${sub}</span></div>
        <div class="bcs-pday">${day ? esc(fullDate(day.date)) : ''}</div>
        <img class="bcs-plogo" src="../shared/images/logo-white-horizontal.png?v=202606250245" alt="USA Diving"/></header>
      <div class="bcs-body">${byDay.get(id).join('')}</div>
      <footer class="bcs-pft"><span>${meetName} \u00b7 ${foot}</span><span>${esc(typeof tzNote === 'function' ? tzNote() : '')} \u00b7 ${note} \u00b7 ${esc(today)}${dayIds.length > 1 ? ` \u00b7 day ${i + 1} of ${dayIds.length}` : ''}</span></footer>
    </div>`;
  }).join('');
  return `<div class="bcs" id="bcastSheet">${pages}</div>`;
}

/* Which copy the run-of-show is, is ONE setting. It shipped as two \u2014 one on the
   preview, one on the Generate screen \u2014 which meant choosing "coaches" in the
   place you happened to be standing did not change the place you weren't, and the
   Generate preview honoured neither. One value now, offered wherever the sheet is,
   so the choice reads the same from every direction.
   The caller does its own re-render: the Generate screen has its own. */
function bcastForCoaches() { return !!(AUD.broadcast && AUD.broadcast.forCoaches); }
function setBcastCopyFor(v) {
  const on = (v === 'coaches');
  if (AUD.broadcast) { AUD.broadcast.forCoaches = on; AUD.broadcast.showCues = !on; }
}
// The choice itself, so it is worded identically in all three places it appears.
function bcastCopyChips() {
  const c = bcastForCoaches(), after = arguments[0] || 'render()';
  const t = (k, l, tip) => `<button type="button" class="chip ${((k === 'coaches') === c) ? 'on' : ''}" title="${tip}" onclick="event.stopPropagation();setBcastCopyFor('${k}');${after}">${l}</button>`;
  return t('crew', 'Crew copy', 'Everything the show runs on \u2014 the PA read and the cues under each element. For the announcer, the producer and the deck.')
    + t('coaches', "Coaches' copy", 'Times, elements and dive order only. No PA read, no crew cues \u2014 the copy you send out.');
}
function bcastCopyNote() {
  return bcastForCoaches()
    ? "The copy you send out. A coach sees when each round goes, how long every break is, and the dive order \u2014 not what the announcer says or when to roll tape."
    : 'For the announcer, the producer and the deck. Includes the PA read and the cues underneath each element.';
}
function renderBcastPreviewModal() {
  const sess = S.sessions.find(x => x.id === UI.bcastSessId);
  if (!sess) return '';
  const timed = bcastSessScope(allTimed(), sess.id);
  // Which copy you are looking at is which copy prints. One preview, one button,
  // no way to email the crew's cue sheet to a coach by mistake.
  const coaches = bcastForCoaches();
  return `<div class="modal modal-lg" onclick="event.stopPropagation()">
    <div class="modal-hd"><span class="modal-title">Run-of-show</span><button class="modal-close" aria-label="Close" onclick="closeModal()">×</button></div>
    <div class="modal-body">
      <div class="chiprow" style="margin-bottom:6px">${bcastCopyChips()}</div>
      <p style="font-size:11.5px;color:var(--tx2);line-height:1.5;margin:0 0 12px">${bcastCopyNote()}</p>
      ${renderBcastSheet(timed, { forCoaches: coaches, showCues: !coaches })}
    </div>
    <div class="modal-foot"><button class="btn btn-gh" onclick="closeModal()">Close</button><div style="flex:1"></div>
      ${coaches ? '' : `<button class="btn" onclick="busy(this,exportBroadcast)">Run-of-show (.xlsx)</button>`}
      <button class="btn btn-p" onclick="printBroadcast(${coaches})">${coaches ? "Coaches' copy \u2014 Print / PDF" : 'Print / PDF'}</button></div>
  </div>`;
}

// ── PRINT ─────────────────────────────────────────────────────────────
function bcastScopeSessions() {
  const timed = genTimedForPreview(allTimed());
  return timed.filter(s => s.timing && ((bcastOn(s) && s.timing.bcastRows) || s.timing.deferredAwards));
}
// Previewing or printing one session must also pick up the block its awards
// were handed to, or the medals would be missing from the sheet.
function bcastSessScope(list, sessId) {
  return list.filter(s => s.id === sessId ||
    (s.timing && s.timing.deferredAwards && s.timing.deferredAwards.fromSessId === sessId));
}
/* Fitting a day onto the paper.

   A day that runs a page and a bit is the worst outcome: page two arrives half
   empty and the stack doubles. But squeezing a day that was always going to need
   two pages just makes it hard to read for nothing. So the sheet measures itself
   and tightens ONLY as far as tightening actually saves a page.

   Measuring works because the print window renders each page at the real printable
   width (10.3in \u2014 letter landscape less the 0.35in margins) on screen too, so
   what is measured is what prints. The inch probe converts to pixels at whatever
   the device does, rather than assuming 96.
*/
const BCAST_FIT_STEPS = ['bcs-fit1', 'bcs-fit2', 'bcs-fit3'];
const BCAST_FIT_FLOOR = 0.72;
// Letter, 0.35in margins, whichever way up the paper ends up.
const BCAST_PAGE_IN = { long: 10.3, short: 7.8 };
// Given the height a page comes out at under each density, pick which to use:
// the LOOSEST one that reaches the fewest pages.
function bcastFitLevel(heights, avail) {
  if (!avail || !heights || !heights.length) return 0;
  let best = 0, bestPages = Math.ceil(heights[0] / avail);
  for (let i = 1; i < heights.length; i++) {
    const n = Math.ceil(heights[i] / avail);
    if (n < bestPages) { bestPages = n; best = i; }
  }
  return best;
}
// What is left after the density steps is closed proportionally. Returns the
// scale to try, or 0 when the page is genuinely more than a page and should be
// left as two rather than shrunk into something nobody can read on deck.
function bcastFitZoom(h, avail, floor) {
  if (!h || !avail || h <= avail) return 0;
  const need = avail / h;
  return need >= (floor || BCAST_FIT_FLOOR) ? need * 0.985 : 0;
}
/* Fitting a day onto the paper.

   A day running a page and a bit is the worst outcome \u2014 page two arrives half
   empty and the stack doubles. But squeezing a day that was always going to need
   two pages makes it hard to read for nothing. So: reclaim whitespace with the
   density steps first, and only as far as that saves a page; then close whatever
   gap is left proportionally, down to a floor.

   THE PAGE IS MEASURED, NOT ASSUMED. This runs on beforeprint, where the document
   is already laid out for the real paper, so the page's own rendered width tells
   us which way up it is \u2014 the sheet asks for landscape but the print dialog can
   and does overrule it, and sizing for a page 2.5in taller than the one actually
   coming out is why a day that nearly fits still broke in two.

   Idempotent: everything is cleared first, so printing twice behaves the same as
   printing once. */
function bcastFitPages(doc) {
  if (!doc || !doc.body || !doc.querySelectorAll) return;
  const pages = Array.prototype.slice.call(doc.querySelectorAll('.bcs-page'));
  if (!pages.length) return;
  const probe = doc.createElement('div');
  probe.style.cssText = 'position:absolute;left:-9999px;top:0;visibility:hidden;width:1in;height:1in';
  doc.body.appendChild(probe);
  const ppi = (probe.getBoundingClientRect && probe.getBoundingClientRect().height) || 96;
  if (probe.parentNode) probe.parentNode.removeChild(probe);

  pages.forEach(pg => {
    const box = () => (pg.getBoundingClientRect ? pg.getBoundingClientRect() : { width: 0, height: 0 });
    BCAST_FIT_STEPS.forEach(c => pg.classList.remove(c));
    pg.style.zoom = '';

    const wIn = box().width / ppi;
    if (!wIn) return;                                   // nothing measurable, leave it alone
    const midIn = (BCAST_PAGE_IN.long + BCAST_PAGE_IN.short) / 2;
    const avail = (wIn > midIn ? BCAST_PAGE_IN.short : BCAST_PAGE_IN.long) * ppi;

    const heights = [box().height];
    BCAST_FIT_STEPS.forEach(c => { pg.classList.add(c); heights.push(box().height); });
    BCAST_FIT_STEPS.forEach(c => pg.classList.remove(c));
    const lvl = bcastFitLevel(heights, avail);
    for (let i = 0; i < lvl; i++) pg.classList.add(BCAST_FIT_STEPS[i]);

    if (box().height <= avail) return;
    if (!('zoom' in pg.style)) return;
    let z = bcastFitZoom(box().height, avail, BCAST_FIT_FLOOR);
    if (!z) return;                                     // more than a page; leave it readable
    for (let i = 0; i < 3; i++) {
      pg.style.zoom = String(Math.max(BCAST_FIT_FLOOR, z));
      const h = box().height;
      if (h <= avail) return;
      const next = z * (avail / h) * 0.99;
      if (next < BCAST_FIT_FLOOR) break;
      z = next;
    }
    if (box().height > avail) pg.style.zoom = '';       // could not reach it honestly
  });
  pages.forEach(pg => { try { bcastMarkLongSessions(pg, ppi); } catch (e) { } });
}

/* A session is kept in one piece (break-inside:avoid) so a short block never
   straddles two sheets. But a block that cannot fit in the space it would start
   in gets pushed whole to the next sheet, which left page 1 holding nothing but
   the banner. So any session too tall for its starting space is allowed to run
   on: the first one on a day's page is measured against the room under the
   banner, the rest against a whole sheet. Rows still stay whole, and the column
   headings repeat on the continuation page. Runs after the fit, on the page as it
   will print, and clears itself first so a second print behaves the same. */
function bcastMarkLongSessions(pg, ppi) {
  const sess = Array.prototype.slice.call(pg.querySelectorAll('.bcs-sess'));
  sess.forEach(el => el.classList.remove('bcs-long'));
  if (!sess.length || !pg.getBoundingClientRect) return;
  const pageW = pg.getBoundingClientRect().width / ppi;
  if (!pageW) return;
  const midIn = (BCAST_PAGE_IN.long + BCAST_PAGE_IN.short) / 2;
  const avail = (pageW > midIn ? BCAST_PAGE_IN.short : BCAST_PAGE_IN.long) * ppi;
  const hd = pg.querySelector('.bcs-phd');
  const z = parseFloat(pg.style.zoom) || 1;
  const hdH = hd ? hd.getBoundingClientRect().height : 0;
  sess.forEach((el, i) => {
    const room = (i === 0 ? avail - hdH - 24 * z : avail) - 4;
    if (el.getBoundingClientRect().height > room) el.classList.add('bcs-long');
  });
}

function printBroadcast(forCoaches) {
  const list = UI.bcastSessId ? bcastSessScope(allTimed(), UI.bcastSessId) : bcastScopeSessions();
  const title = (typeof genTitle === 'function' && genTitle()) || S.meet.name || 'USA Diving';
  // Called with no argument from the Generate screen, where the choice is a
  // setting; called with one from the preview, where it is what you are looking at.
  const coaches = (forCoaches === undefined) ? !!(AUD.broadcast && AUD.broadcast.forCoaches) : !!forCoaches;
  const showCues = coaches ? false : !(AUD.broadcast && AUD.broadcast.showCues === false);
  const html = renderBcastSheet(list, { title, showCues, forCoaches: coaches });
  const w = window.open('', '_blank');
  if (!w) { alert('Pop-up blocked — allow pop-ups for this site and try again'); return; }
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"/><title>${esc(title)} — ${coaches ? 'Run of show for coaches' : 'Broadcast run-of-show'}</title>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@500;700&display=swap" rel="stylesheet">
  <style>${BCAST_PRINT_CSS}</style></head><body>${html}</body></html>`);
  w.document.close();
  // The real measurement happens on beforeprint, when the document is laid out for
  // the paper that is actually coming out. Anything measured before that is a
  // guess about the print dialog.
  let fitted = false;
  try { w.onbeforeprint = () => { fitted = true; try { bcastFitPages(w.document); } catch (e) { } }; } catch (e) { }
  const go = () => setTimeout(() => {
    // Browsers without beforeprint still get a fit, from the screen layout, which
    // is rendered at the printable width for exactly this reason.
    if (!fitted) { try { bcastFitPages(w.document); } catch (e) { } }
    try { w.focus(); w.print(); } catch (e) { }
  }, 120);
  try {
    if (w.document.fonts && w.document.fonts.ready) w.document.fonts.ready.then(go, go);
    else setTimeout(go, 700);
  } catch (e) { setTimeout(go, 700); }
}

const BCAST_PRINT_CSS = `
*{box-sizing:border-box;margin:0;padding:0}
:root{--navy:#171F69;--red:#E31937;--pool:#009AC7;--sky:#8FC3EA;--gray:#5F6062}
html,body{background:#fff;font-family:'Inter',system-ui,sans-serif;color:#1a1c2e;-webkit-print-color-adjust:exact;print-color-adjust:exact}
@page{size:letter landscape;margin:0.35in}
.bcs-page{display:flex;flex-direction:column;break-after:page;page-break-after:always}
.bcs-page:last-child{break-after:auto;page-break-after:auto}
/* On screen the print window shows each page at the REAL printable width, so what
   the fitter measures is what comes out of the printer \u2014 and the window doubles
   as a page-accurate preview. */
@media screen{
  body{background:#EEF1F7;padding:18px 0}
  .bcs-page{width:10.3in;min-height:7.8in;margin:0 auto 18px;background:#fff;box-shadow:0 2px 12px rgba(23,31,105,.16)}
}
@media print{ .bcs-page{width:auto;min-height:0;margin:0;box-shadow:none} }

/* Three steps of tightening, applied only as far as they save a page. Cumulative:
   fit2 assumes fit1, fit3 assumes both. Nothing drops below 8px. */
.bcs-fit1 .bcs-tbl td{padding:2.5px 6px;font-size:10px}
.bcs-fit1 .bcs-body{padding:8px 14px 2px}
.bcs-fit1 .bcs-sess{margin-bottom:9px}
.bcs-fit1 .bcr-c{font-size:9px;line-height:1.28}
.bcs-fit1 .bcr-ordrow td{padding:3px 8px 5px}
.bcs-fit1 .bcs-phd{padding:8px 16px}
.bcs-fit1 .bcs-pmeet{font-size:14px}
.bcs-fit1 .bcs-plogo{height:24px}
.bcs-fit1 .bcs-pft{padding:5px 16px;margin-top:4px}
.bcs-fit2 .bcs-tbl td{padding:1.5px 5px;font-size:9.5px}
.bcs-fit2 .bcr-c{font-size:8.5px;line-height:1.22}
.bcs-fit2 .bcs-sess{margin-bottom:6px}
.bcs-fit2 .bcs-nm{font-size:12px}
.bcs-fit2 .bcr-ord-l{columns:150px}
.bcs-fit2 .bcr-ord-l li{font-size:8.5px;line-height:1.35}
.bcs-fit3 .bcs-tbl td{padding:1px 4px;font-size:9px}
.bcs-fit3 .bcr-c{font-size:8px;line-height:1.18}
.bcs-fit3 .bcr-t{width:76px}
.bcs-fit3 .bcr-p,.bcs-fit3 .bcr-d{width:66px;font-size:9px}
.bcs-fit3 .bcr-note{font-size:8px}
.bcs-fit3 .bcr-ord-l{columns:135px}
.bcs-fit3 .bcr-ord-l li{font-size:8px;line-height:1.3}
.bcs-pday{font-size:10.5px;font-weight:700;color:var(--sky);letter-spacing:.02em;white-space:nowrap}
.bcs-phd{background:var(--navy);color:#fff;padding:11px 18px;display:flex;align-items:center;justify-content:space-between;position:relative}
.bcs-phd::after{content:'';position:absolute;left:0;right:0;bottom:0;height:3px;background:var(--pool)}
.bcs-pmeet{font-size:16px;font-weight:800;line-height:1.15}
.bcs-pmeet span{display:block;font-size:9.5px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:var(--sky);margin-top:2px}
.bcs-plogo{height:30px}
.bcs-body{padding:12px 16px 4px}
.bcs-sess{margin-bottom:14px;break-inside:avoid;page-break-inside:avoid}
.bcs-sess.bcs-long{break-inside:auto;page-break-inside:auto}
.bcs-long .bcs-hd,.bcs-long .bcs-inv{break-after:avoid;page-break-after:avoid}
.bcs-tbl thead{display:table-header-group}
.bcs-tbl tr{break-inside:avoid;page-break-inside:avoid}
.bcs-hd{display:flex;align-items:center;gap:9px;flex-wrap:wrap;padding-bottom:4px;margin-bottom:5px;border-bottom:2px solid var(--navy)}
.bcs-badge{font-size:8px;font-weight:800;letter-spacing:.07em;text-transform:uppercase;background:var(--pool);color:#fff;padding:2px 7px;border-radius:4px}
.bcs-nm{font-size:13px;font-weight:800;color:var(--navy)}
.bcs-day{font-size:10.5px;font-weight:600;color:var(--gray)}
.bcs-win{margin-left:auto;font-family:'JetBrains Mono',monospace;font-size:11px;font-weight:700;color:var(--navy)}
.bcs-tbl{width:100%;border-collapse:collapse}
.bcs-tbl th{background:#F2F4F8;color:var(--navy);font-size:8px;font-weight:800;letter-spacing:.07em;text-transform:uppercase;text-align:left;padding:4px 7px;border-bottom:1px solid #D9DEE8}
.bcs-tbl td{padding:4px 7px;font-size:10.5px;vertical-align:top;border-bottom:1px solid #EDF0F5}
.bcr-t{font-family:'JetBrains Mono',monospace;font-weight:700;color:var(--navy);white-space:nowrap;width:88px}
.bcr-k{font-size:7.5px;font-weight:800;letter-spacing:.05em;text-transform:uppercase;color:var(--gray);width:52px}
.bcr-l{font-weight:700;color:#1a1c2e}
.bcr-note{display:block;font-size:8.5px;font-weight:500;color:var(--gray);margin-top:1px}
.bcr-p,.bcr-d{font-family:'JetBrains Mono',monospace;font-size:10px;white-space:nowrap;width:76px;color:#33374d}
.bcr-c{font-size:9.5px;color:#33374d;line-height:1.35;font-style:italic}
.bcr.k-round{background:#EAF6FB}
.bcr.k-round .bcr-l{color:var(--navy)}
.bcr.k-break,.bcr.k-reset{background:#FFF6F8}
.bcr.k-break .bcr-l,.bcr.k-reset .bcr-l{color:var(--red)}
.bcr.k-ceremony,.bcr.k-ceremonyprep,.bcr.k-flash{background:#F5F2FA}
.bcr.k-boardsclose,.bcr.k-presentation{background:#F2F4F8}
.bcr.k-item{background:#FFFBEF}
.bcr.k-item .bcr-l{color:#8A6100}
.bcr.k-finish{background:var(--navy)}
.bcr.k-finish td{color:#fff;font-weight:800}
.bcs-pft{display:flex;justify-content:space-between;padding:8px 18px;border-top:2px solid var(--navy);font-size:9px;color:var(--gray);margin-top:6px}
.bcr.k-handoff td{background:#F5F2FA;color:var(--navy);font-style:italic}
.bcr.k-introsdone td{background:#EAF6FB;color:var(--navy);font-style:italic}
.bcs-plus{font-weight:600;color:var(--pool);font-size:11px}
.bcr-ord{margin-top:4px;padding-top:4px;border-top:1px dashed #C8D0DE}
.bcr-ordrow td{padding:5px 10px 7px;border-top:none}
.bcr-ordrow .bcr-ord{margin-top:0;padding-top:0;border-top:none}
.bcr-ord-ev{font-size:8px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:var(--pool);margin:3px 0 2px}
/* Column WIDTH, not count: the list fills whatever width the page gives it. */
.bcr-ord-l{margin:0;padding:0;list-style:none;columns:165px;column-gap:18px}
.bcr-ord-l li{font-size:9px;font-weight:600;line-height:1.45;break-inside:avoid;color:#1a1c2e;padding-left:15px;text-indent:-15px}
.bcr-ord-l li b{font-family:'JetBrains Mono',monospace;font-weight:700;color:var(--navy);margin-right:4px}
.bcr-ord-l li span{font-weight:500;color:var(--gray)}
.pp-empty{padding:40px;text-align:center;color:var(--gray)}
`;

// ── XLSX EXPORT ───────────────────────────────────────────────────────
async function exportBroadcast() {
  const list = UI.bcastSessId ? bcastSessScope(allTimed(), UI.bcastSessId) : bcastScopeSessions();
  if (!list.length) { toast('No broadcast sessions to export'); return; }
  if (typeof ExcelJS === 'undefined') { toast('Excel engine not loaded — use Print / PDF'); return; }
  const title = (typeof genTitle === 'function' && genTitle()) || S.meet.name || 'USA Diving';
  const cues = paCues();
  const N = 'FF171F69', P = 'FF009AC7', R = 'FFE31937', W = 'FFFFFFFF', SKY = 'FFEAF6FB', PK = 'FFFFF6F8', GR = 'FFF2F4F8', LAV = 'FFF5F2FA', ITM = 'FFFFFBEF';
  try {
    const wb = new ExcelJS.Workbook(); wb.creator = 'USA Diving'; wb.created = new Date();
    const ws = wb.addWorksheet('Run of Show', { views: [{ state: 'frozen', ySplit: 3 }] });
    ws.columns = [{ width: 14 }, { width: 9 }, { width: 42 }, { width: 14 }, { width: 12 }, { width: 66 }];
    const fill = a => ({ type: 'pattern', pattern: 'solid', fgColor: { argb: a } });
    const thin = { style: 'thin', color: { argb: 'FFD9DEE8' } };
    const BORD = { top: thin, left: thin, bottom: thin, right: thin };

    ws.mergeCells('A1:F1');
    const t1 = ws.getCell('A1'); t1.value = title; t1.font = { bold: true, size: 16, color: { argb: N } }; ws.getRow(1).height = 26;
    ws.mergeCells('A2:F2');
    const t2 = ws.getCell('A2'); t2.value = 'Broadcast Run-of-Show · Senior Finals · times are seconds-accurate · ' + new Date().toLocaleDateString();
    t2.font = { size: 10, color: { argb: 'FF666666' } }; ws.getRow(2).height = 16;

    const hr = ws.addRow(['Time', 'Type', 'Element', 'Per diver', 'Duration', 'PA announcement']); hr.height = 20;
    hr.eachCell(c => { c.fill = fill(N); c.font = { bold: true, size: 10, color: { argb: W } }; c.alignment = { horizontal: 'left', vertical: 'middle' }; c.border = BORD; });

    const band = (text, bg) => { const r = ws.addRow([text]); ws.mergeCells(`A${r.number}:F${r.number}`); const c = r.getCell(1); c.fill = fill(bg); c.font = { bold: true, size: 11, color: { argb: W } }; c.alignment = { vertical: 'middle' }; r.height = 18; };

    list.forEach(sess => {
      const rows = (sess.timing.bcastRows || []).length ? sess.timing.bcastRows
        : ((sess.timing.deferredAwards && sess.timing.deferredAwards.rows) || []);
      if (!rows.length) return;
      const day = S.meet.days.find(d => d.id === sess.dayId);
      const evs = (sess.events || []).filter(e => isBcastEv(sess, e));
      const da2 = sess.timing.deferredAwards;
      const nmLine = (evs.length ? bcastBlockTitle(evs) : (typeof sessLabelOf === 'function' ? sessLabelOf(sess, null) : ''))
        + (da2 ? (evs.length ? '  +  ' : '  ') + 'AWARDS FOR ' + da2.evNames : '');
      const total = rows[rows.length - 1].endSec - rows[0].startSec;
      band(`${day ? String(fullDate(day.date)).toUpperCase() : ''}  ·  ${nmLine.toUpperCase()}  ·  ${bclockShort(rows[0].startSec)}–${bclockShort(rows[rows.length - 1].endSec)}  (${bsec(total)})`, N);
      rows.forEach(r => {
        const bg = r.kind === 'round' ? SKY : (r.kind === 'break' || r.kind === 'reset') ? PK
          : (r.kind === 'ceremony' || r.kind === 'ceremonyprep' || r.kind === 'flash') ? LAV
            : r.kind === 'item' ? ITM
              : r.kind === 'finish' ? N : GR;
        const per = r.kind === 'round' || (r.kind === 'presentation' && r.perSec) ? `${r.divers} × ${bmmss(r.perSec)}` : '';
        const row = ws.addRow([bclock(r.startSec), BC_KIND_LABEL[r.kind] || '', bcastRowLabel(r), per, r.durSec ? bsec(r.durSec) : '', paCueFor(r, cues)]);
        row.eachCell({ includeEmpty: true }, (c, i) => {
          c.border = BORD; c.fill = fill(bg);
          c.font = { size: 10, bold: i === 1 || i === 3, color: { argb: r.kind === 'finish' ? W : 'FF1A1C2E' } };
          c.alignment = { vertical: 'top', wrapText: i === 6 };
        });
        if (r.kind === 'round') row.getCell(3).font = { size: 10, bold: true, color: { argb: N } };
        if (r.kind === 'break' || r.kind === 'reset') row.getCell(3).font = { size: 10, bold: true, color: { argb: R } };
        // The introductions carry the dive order, so the producer's copy and
        // the printed run-of-show read the same names in the same order.
        if (r.kind === 'presentation') {
          const groups = bcastPresentGroups(r);
          const many = groups.length > 1;
          groups.forEach(g => {
            const lines = (many ? [evName(g.ev).toUpperCase()] : [])
              .concat(g.rows.map(x => `    ${x.no}.  ${x.name}${x.club ? '  —  ' + x.club : ''}`));
            lines.forEach((txt, li) => {
              const hdr = many && li === 0;
              const nr = ws.addRow(['', '', txt, '', '', '']);
              nr.eachCell({ includeEmpty: true }, c => {
                c.border = BORD; c.fill = fill(GR);
                c.font = { size: hdr ? 9 : 9.5, bold: hdr, color: { argb: hdr ? P : 'FF33374D' } };
                c.alignment = { vertical: 'top' };
              });
            });
          });
        }
      });
      ws.addRow([]);
    });
    const fr = ws.addRow(['USA Diving · ' + title + ' · Broadcast run-of-show']);
    ws.mergeCells(`A${fr.number}:F${fr.number}`); fr.getCell(1).font = { size: 9, color: { argb: 'FF888888' } };
    await xlsxSave(wb, `${title.replace(/[^a-z0-9]/gi, '-')}-broadcast-run-of-show.xlsx`, 'Broadcast run-of-show downloaded');
  } catch (e) { console.error('[broadcast xlsx]', e); toast('Export failed — use Print / PDF'); }
}
