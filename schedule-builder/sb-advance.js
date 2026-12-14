/* ═══════════════════════════════════════════════════════════════════════
   ADVANCEMENT — who moves on, read from the official results
   ───────────────────────────────────────────────────────────────────────
   Drop the DiveMeets results PDF for a qualifier or a prelim and this lists
   who advances to the next round under the meet's own published rules, with
   the reason beside every name. A person confirms the list. Nothing here
   moves a block, changes an entry count or tells DiveMeets anything.

   It is not a second results analyzer. It leans on what is already built:
     • the rule numbers come from the meet Format (sb-format.js, S.meet.format):
       top N of the qualifier, "or the qualifying score", 12 finalists, up to
       N extra non-U.S., up to N extra 10-meter juniors, minimum DD per event;
     • the PDF is read with the dive-order importer's reader (sb-announcer.js:
       annPdfSheetLines, annReadSheetTitle, annSplitPair, annSplitClub);
     • the next round is found with the same links the timing uses
       (qualifierEventFor / matchingFinalsEvents).

   What the meet tells us beyond the rules, kept at the top of the schedule so
   day and meet locks never block it (same reasoning as S.volunteers):

     S.advance = {
       list:   { at, sections:[{ name, counts }], athletes:[{ name, key, g, sec, ev:{'1m','3m','10m'} }] },
       status: { [nameKey]: 'nonus' | 'dual' | 'us' },     // citizenship / sport nationality
       intlAt: ISO time the international list was last loaded (null = never)
       res:    { [eventId]: { file, meet, title, at, rows:[{ place, exh, name, club, pair, dd, total }] } },
       ok:     { [eventId]: { at, names:[...], next } },    // confirmed lists
       ages:   { [nameKey]: age }, agesAt,                  // from the DiveMeets Event CSV
       out:    { [eventId]: { [rowKey]: { at, note } } }    // declared not attending
     }

   "Junior" for the 10-meter DD exception is decided by AQUA age (Mike, Dec 2026),
   looked up in membership by the member number on the DiveMeets Event CSV. Without
   ages it falls back to the Junior High Performance Squad section and says so.

   Rules, per the 2026 Winter Nationals documents (Qualifier Criteria;
   Advancement & Event Format):

   Qualifier → Prelim. The top N advance, or anyone who meets the Table 1
   score. Athletes already qualified for that event (on the qualified list,
   in a section ticked "counts as already qualified"; every section on the
   DiveMeets list, Approved Petitions included, is ticked by default) may dive for extra
   competition; they keep their place but are skipped when the N are counted.
   International divers receive a place and advance from a top-N place, but
   do not displace a U.S. diver: the next U.S. diver moves up for each one.

   Prelim → Final. Walk the results in order until N U.S. divers/teams are in.
   Inside the top N: dual citizens declared for another country (and U.S.
   citizens declared for Puerto Rico) advance and each adds a U.S. diver, no
   cap; non-U.S. citizens advance up to the cap, highest-placing first; on
   10-meter, juniors not meeting the DD advance up to their own cap.

   Anything the sheet cannot settle (a tie at the cut, an exhibition row, a
   DD below the minimum) is flagged and stops confirmation until a person has
   looked at it.
═══════════════════════════════════════════════════════════════════════ */

// ── STORAGE ───────────────────────────────────────────────────────────
function advS() {
  if (!S.advance || typeof S.advance !== 'object') S.advance = {};
  const a = S.advance;
  if (!a.status) a.status = {};
  if (!a.res) a.res = {};
  if (!a.ok) a.ok = {};
  return a;
}
function advRead() { return (S && S.advance) || {}; }
function advSave(fn) {
  // Like upd(), but S.advance lives outside the sessions, so a lock never
  // refuses it. Undo still works.
  if (typeof pushUndo === 'function') pushUndo();
  fn(advS());
  if (typeof saveS === 'function') saveS();
  if (S.currentLibraryId && typeof scheduleSave === 'function') scheduleSave();
  render();
}

// ── NAMES ─────────────────────────────────────────────────────────────
// "Lopez Arevalo, Valentina", "Valentina Lopez Arevalo", "O'Meara" and
// "OMeara" must all land on the same key. Letters only, first name first.
function advKey(name) {
  let s = String(name || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
  if (s.includes(',')) { const i = s.indexOf(','); s = s.slice(i + 1) + ' ' + s.slice(0, i); }
  return s.toLowerCase().replace(/[^a-z]/g, '');
}
function advDisplay(name) {
  const s = String(name || '').replace(/\s+/g, ' ').trim();
  if (!s.includes(',')) return s;
  const i = s.indexOf(',');
  return (s.slice(i + 1).trim() + ' ' + s.slice(0, i).trim()).trim();
}
const ADV_APP_COLS = [[/^1\s*-?\s*m(eter|etre)?$/i, '1m'], [/^3\s*-?\s*m(eter|etre)?$/i, '3m'], [/^(platform|10\s*-?\s*m(eter|etre)?|tower)$/i, '10m']];
function advAppOf(ev) {
  if (!ev) return '';
  if (isPlatform(ev.apparatus)) return '10m';
  const a = String(ev.apparatus || '').toLowerCase().replace(/[^0-9a-z]/g, '');
  return a.startsWith('1') ? '1m' : a.startsWith('3') ? '3m' : '';
}

// ── THE QUALIFIED LIST (pasted from the DiveMeets qualification page) ──
// Select all on the page and paste. Tables copy as tab-separated cells, so
// an empty cell is still a cell and every X stays in its column. A section
// title is any short line that is not a table row ("National Team", "Junior
// High Performance Squad", "Approved Petitions" ...). A heading row names the
// sex and the column order ("Women  1 Meter  3 Meter  Platform").
function advParseList(text) {
  const lines = String(text || '').replace(/\r/g, '').split('\n');
  const sections = [], athletes = [], problems = [];
  let sec = '', g = '', cols = null, titles = [];
  const secOf = name => { if (!sections.some(s => s.name === name)) sections.push({ name, counts: true }); return name; };
  for (const raw of lines) {
    const line = raw.replace(/\u00a0/g, ' ');
    if (!line.trim()) continue;
    const cells = line.split('\t').map(c => c.trim());
    const first = cells[0];
    // Heading row: Women / Men followed by board names. A section title is the
    // last short line before it that reads like a title (the Non-U.S. section
    // has a "Divers must:" preamble between its title and its table).
    const sexHead = /^(women|men|girls|boys)$/i.test(first);
    const appCells = cells.slice(1).map(c => (ADV_APP_COLS.find(([re]) => re.test(c)) || [])[1] || null);
    if (sexHead && appCells.some(Boolean)) {
      const t = titles.filter(x => !/:$/.test(x) && !/^[a-z]\.\s/i.test(x)).pop();
      if (t) sec = secOf(t);
      titles = [];
      g = /^(women|girls)$/i.test(first) ? 'Women' : 'Men';
      cols = appCells;
      if (!sec) sec = secOf('Qualified');
      continue;
    }
    // Athlete row: "Last, First" then one cell per board.
    if (cells.length > 1 && /,/.test(first) && cells.slice(1).every(c => c === '' || /^x$/i.test(c))) {
      titles = [];
      if (!cols || !g) { problems.push(`"${first}" came before any Women/Men heading row.`); continue; }
      const ev = {};
      cells.slice(1).forEach((c, i) => { if (/^x$/i.test(c) && cols[i]) ev[cols[i]] = true; });
      athletes.push({ name: advDisplay(first).replace(/\s*\*+$/, ''), key: advKey(first.replace(/\*/g, '')), g, sec, ev });
      continue;
    }
    // A name with no tab after it means the copy lost the table's cells.
    if (cells.length === 1 && /^[^,]{2,40},\s*\S/.test(first) && cols && /\s{2,}|\sX(\s|$)/i.test(first)) {
      problems.push(`"${first}" lost its columns in the copy. Copy straight from the page in a browser.`);
      continue;
    }
    // Possible section title: short, one cell, not page furniture.
    if (cells.filter(Boolean).length === 1 && first.length <= 60
        && !/^(home|search|enter diver|login|sign in|divemeets|\u2191)/i.test(first)) titles.push(first);
  }
  // Drop sections that ended up with nobody in them (page headings, menus).
  const used = new Set(athletes.map(a => a.sec));
  return { sections: sections.filter(s => used.has(s.name)), athletes, problems };
}
// A browser copy of the DiveMeets page puts the table on the clipboard twice:
// as plain text, where an empty cell simply vanishes (so "X" under Platform
// can't be told from "X" under 1 Meter), and as HTML, where every cell is
// kept. Read the HTML: each table row becomes one tab-separated line with its
// empty cells, and text outside tables (section titles) becomes its own line.
// DiveMeets IDs read from the list page's profile links ("/Profile/51090"),
// handed to advLoadList with the text.
let ADV_HTML_IDS = null;
function advHtmlToTsv(html) {
  const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
  ADV_HTML_IDS = {};
  doc.querySelectorAll('a[href*="/Profile/"]').forEach(a => {
    const m = /\/Profile\/(\d+)/.exec(a.getAttribute('href') || ''); const t = a.textContent.trim();
    if (m && /,/.test(t)) ADV_HTML_IDS[advKey(t)] = m[1];
  });
  const out = [], seen = new Set();
  // DiveMeets lays the list out as Bootstrap grid rows (div.row), not a
  // table, with a hidden "compressed" copy of every cell for phones. A row is
  // a <tr> or a div.row; its cells are its visible child cells.
  const hidden = el => /compressedsize/.test(el.className || '') || /display:\s*none/i.test(el.getAttribute('style') || '');
  const rowOf = el => el && el.closest('tr, div.row');
  const walk = doc.createTreeWalker(doc.body || doc.documentElement, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = walk.nextNode())) {
    const el = n.parentElement;
    if (el && el.closest('script, style, noscript, .modal')) continue;
    const row = rowOf(el);
    if (row) {
      if (seen.has(row)) continue;
      seen.add(row);
      const cells = Array.from(row.children).filter(c => /^(td|th|div)$/i.test(c.tagName) && !hidden(c));
      const line = cells.map(c => c.textContent.replace(/\s+/g, ' ').trim()).join('\t');
      if (line.replace(/\t/g, '').trim()) out.push(line);
    } else {
      if (el && el.closest('[style*="display: none"], [style*="display:none"]')) continue;
      const t = n.textContent.replace(/\s+/g, ' ').trim();
      if (t) out.push(t);
    }
  }
  return out.join('\n');
}
function advListPaste(e) {
  const html = e.clipboardData && e.clipboardData.getData('text/html');
  if (!html || !/<tr[\s>]|class="[^"]*\brow\b/i.test(html)) return; // plain text paste: leave it
  e.preventDefault();
  advLoadList(advHtmlToTsv(html));
}
function advLoadList(text) {
  const p = advParseList(text);
  if (!p.athletes.length) {
    const lost = /\n\[?X\]?(\(.*\))?\s*\n/.test('\n' + text + '\n');
    UI.advMsg = { bad: true, lines: [lost
      ? 'This copy lost the table: each X landed on its own line, so there is no telling which board it belongs to. Paste straight from the DiveMeets page open in Chrome, Safari or Edge, or save that page (Cmd+S / Ctrl+S) and drop the .html file in the drop zone.'
      : 'No athletes were read. On the DiveMeets qualification page: select all, copy, and paste it here.'] };
    render(); return;
  }
  if (p.problems.length) { UI.advMsg = { bad: true, lines: p.problems.slice(0, 8) }; render(); return; }
  advSave(a => {
    const old = (a.list && a.list.sections) || [];
    // Keep a section's "counts" choice if it was set before.
    p.sections.forEach(s => { const o = old.find(x => x.name === s.name); if (o) s.counts = o.counts; });
    a.list = { at: new Date().toISOString(), sections: p.sections, athletes: p.athletes };
    if (ADV_HTML_IDS) { a.dmIds = Object.assign({}, ADV_HTML_IDS, a.dmIds || {}); }
  });
  ADV_HTML_IDS = null;
  UI.advPaste = null;
  UI.advMsg = { bad: false, lines: [`${p.athletes.length} athletes read from ${p.sections.length} section${p.sections.length === 1 ? '' : 's'}: ${p.sections.map(s => s.name).join(', ')}.`] };
  render();
}
function advSetSectionCounts(name, on) {
  advSave(a => { const s = ((a.list && a.list.sections) || []).find(x => x.name === name); if (s) s.counts = !!on; });
}
function advListed(key, app) {
  const L = advRead().list; if (!L) return [];
  return (L.athletes || []).filter(x => x.key === key && (!app || x.ev[app]));
}
// Approved Petitions on DiveMeets holds three kinds of names: real pre-meet
// petitions, internationals staff entered by hand, and qualifier advancers
// staff add once confirmed. Only the first are already qualified, and the
// list can't tell them apart, so a petition listing never makes a diver
// "already qualified" on its own: staff mark the real ones per athlete and
// board (S.advance.prePet["key|app"]). Internationals are settled by the
// international list either way.
function advPetitionListed(key, app) { return advListed(key, app).some(x => /petition/i.test(x.sec)); }
function advPrePet(key, app) { return !!((advRead().prePet || {})[key + '|' + app]); }
function advSetPrePet(key, app, on) { advSave(a => { a.prePet = a.prePet || {}; if (on) a.prePet[key + '|' + app] = { at: new Date().toISOString() }; else delete a.prePet[key + '|' + app]; }); }
function advPrequalified(key, app) {
  const L = advRead().list; if (!L) return null;
  if (advPrePet(key, app)) return { sec: 'pre-meet petition, marked by staff', staff: true };
  const counts = new Set((L.sections || []).filter(s => s.counts).map(s => s.name));
  const hits = advListed(key, app).filter(x => counts.has(x.sec) && !/petition/i.test(x.sec));
  return hits.find(x => !/petition/i.test(x.sec)) || hits[0] || null;
}
const ADV_JUNIOR_MAX_AGE = 18;
// DiveMeets "EventCSV_Report": DM ID#, Diver Last, Diver First, Age, Org #, Team, ...
function advParseEntryCsv(text) {
  const out = {};
  const rows = String(text || '').replace(/^\ufeff/, '').replace(/\r/g, '').split('\n').filter(l => l.trim());
  if (!rows.length) return out;
  const head = rows[0].split(',').map(h => h.trim().toLowerCase());
  const iL = head.indexOf('diver last'), iF = head.indexOf('diver first'), iA = head.indexOf('age'), iO = head.indexOf('org #');
  if (iL < 0 || iF < 0 || iA < 0) return null;
  rows.slice(1).forEach(l => {
    const c = l.split(',').map(x => x.trim());
    const age = Number(c[iA]);
    if (c[iL] && !isNaN(age) && age > 0) out[advKey(c[iL] + ', ' + c[iF])] = { age, member: iO >= 0 ? c[iO] : '' };
  });
  return out;
}
function advMeetYear() {
  const d = ((S.meet && S.meet.days) || []).map(x => x.date).filter(Boolean).sort()[0];
  const y = d ? Number(String(d).slice(0, 4)) : NaN;
  return isNaN(y) ? new Date().getFullYear() : y;
}
// AQUA age = meet year minus birth year (birth month ignored), from the
// membership table by USA Diving member number (the CSV's "Org #"). The CSV's
// own Age is today's age, which can be a year short of the AQUA age, so it is
// used only for divers the membership table cannot answer, and marked.
async function advAquaAges(entries) {
  const ids = [...new Set(Object.values(entries).map(e => e.member).filter(x => /^\d+$/.test(x)))];
  const birth = {};
  if (ids.length && typeof nq === 'function') {
    try {
      const r = await nq(`SELECT member_id::text, max(extract(year from birth_date))::int FROM membership.members WHERE member_id::text = ANY(string_to_array($1, ',')) AND birth_date IS NOT NULL GROUP BY 1`, [ids.join(',')]);
      (r.rows || []).forEach(row => { birth[String(row[0])] = Number(row[1]); });
    } catch (e) { /* fall back to the CSV ages below */ }
  }
  const y = advMeetYear(), out = {};
  Object.entries(entries).forEach(([k, e]) => {
    const by = birth[e.member];
    out[k] = by ? { age: y - by, src: 'aqua' } : { age: e.age, src: 'csv' };
  });
  return out;
}
function advCsvRows(text) {
  const rows = String(text || '').replace(/^﻿/, '').replace(/\r/g, '').split('\n').filter(l => l.trim()).map(l => l.split(',').map(x => x.trim()));
  return { head: (rows[0] || []).map(h => h.toLowerCase()), rows: rows.slice(1) };
}
async function advLoadAges(fileList) {
  const files = Array.from(fileList || []).filter(f => /\.csv$/i.test(f.name));
  if (!files.length) { toast('Drop the DiveMeets CSV reports.'); return; }
  const ages = {}, reg = {}, msgs = [], dmIds = {};
  for (const f of files) {
    const text = await f.text();
    const { head, rows } = advCsvRows(text);
    const col = n => head.indexOf(n);
    if (col('diver last') >= 0 && col('age') >= 0) {
      // EventCSV / Diver Coach of Record report.
      const a = advParseEntryCsv(text) || {};
      Object.assign(ages, a);
      const iD = col('dm id#'), iL = col('diver last'), iF = col('diver first'), iT = col('team'), iCL = col('coach last'), iCF = col('coach first'), iE = col('event');
      rows.forEach(c => {
        const k = advKey(c[iL] + ', ' + c[iF]);
        const r = reg[k] || (reg[k] = { dm: c[iD] || '', first: c[iF] || '', last: c[iL] || '', team: c[iT] || '', coach: [c[iCF], c[iCL]].filter(Boolean).join(' '), events: [] });
        if (iE >= 0 && c[iE] && !r.events.includes(c[iE])) r.events.push(c[iE]);
      });
      msgs.push(`${f.name}: ${rows.length} entries.`);
    } else if (head.some(h => /email/.test(h))) {
      // Email reports: only the DiveMeets ID and name are read; the email
      // column is never touched. Coach reports (Start/End dates) are skipped.
      const iD = col('dm id#'), iL = col('last'), iF = col('first');
      const coach = /coach/i.test(f.name) || (col('start') >= 0 && col('end') >= 0);
      if (!coach && iD >= 0 && iL >= 0 && iF >= 0) {
        rows.forEach(c => { if (/^\d+$/.test(c[iD] || '')) dmIds[advKey(c[iL] + ', ' + c[iF])] = c[iD]; });
        msgs.push(`${f.name}: DiveMeets IDs read; email addresses ignored.`);
      } else msgs.push(`${f.name}: skipped. Advancement does not use email addresses.`);
    } else {
      UI.advMsg = { bad: true, lines: [`${f.name}: not a DiveMeets report this panel knows (Event CSV, Diver Coach of Record).`] }; render(); return;
    }
  }
  if (Object.keys(dmIds).length) advSave(a => { a.dmIds = Object.assign({}, dmIds, a.dmIds || {}); });
  let aqMsg = '';
  if (Object.keys(ages).length) {
    const aq = await advAquaAges(ages);
    const nAq = Object.values(aq).filter(x => x.src === 'aqua').length;
    advSave(a => { a.ages = Object.assign(a.ages || {}, aq); a.agesAt = new Date().toISOString(); a.reg = Object.assign(a.reg || {}, reg); });
    aqMsg = `AQUA age from membership for ${nAq} of ${Object.keys(aq).length} divers.` + (nAq < Object.keys(aq).length ? ' The rest use the age on the entry report, which can be a year short; they are marked.' : '');
  }
  UI.advMsg = { bad: false, lines: msgs.concat(aqMsg ? [aqMsg] : []) };
  render();
}
function advAgeRec(key) { const a = (advRead().ages || {})[key]; return a == null ? null : (typeof a === 'number' ? { age: a, src: 'csv' } : a); }
function advAgeOf(key) { const a = advAgeRec(key); return a ? a.age : null; }
// Junior for the 10-meter DD exception: by age when ages are loaded.
function advIsJunior(key) {
  const age = advAgeOf(key);
  if (age != null) return age <= ADV_JUNIOR_MAX_AGE;
  return advIsJuniorSquad(key);
}
function advIsJuniorSquad(key) {
  const L = advRead().list; if (!L) return false;
  return (L.athletes || []).some(x => x.key === key && /junior\s+high\s+performance|jhps/i.test(x.sec));
}

// ── INTERNATIONAL AND DUAL-CITIZEN LIST ───────────────────────────────
// One athlete per line. Anything after a tab (or " - ") is read for the
// status: "dual", "declared" or "Puerto Rico" make a non-displacing dual
// citizen; otherwise the athlete is a non-U.S. citizen.
function advParseIntl(text) {
  const out = [];
  String(text || '').replace(/\r/g, '').split('\n').forEach(raw => {
    const line = raw.replace(/ /g, ' ').trim();
    if (!line) return;
    let cells = line.split('\t').map(c => c.trim()).filter(Boolean);
    if (cells.length === 1 && /\s*[-–]\s+(dual|declared|non|puerto)/i.test(line)) { const i = line.search(/\s*[-–]\s+(dual|declared|non|puerto)/i); cells = [line.slice(0, i).trim(), line.slice(i).replace(/^\s*[-–]\s*/, '')]; }
    else if (cells.length === 1 && / [-–] /.test(line)) cells = line.split(/ [-–] /).map(c => c.trim());
    const name = cells[0];
    const rest = cells.slice(1).join(' ');
    if (!/[A-Za-z]{2}/.test(name)) return;
    if (/^(name|athlete|diver)$/i.test(name)) return; // a header row
    const kind = /\b(us|u\.s\.|usa|united states)\b/i.test(rest) && !/dual|puerto/i.test(rest) ? 'us'
      : /dual|declared|puerto\s*rico/i.test(rest) ? 'dual' : 'nonus';
    out.push({ name: advDisplay(name), key: advKey(name), kind, note: rest });
  });
  return out;
}
function advLoadIntl(text) {
  const list = advParseIntl(text);
  if (!list.length) { toast('No names were read. Paste one athlete per line.'); return; }
  advSave(a => {
    list.forEach(x => { a.status[x.key] = x.kind; });
    a.intlAt = new Date().toISOString();
    a.intlNames = Object.assign(a.intlNames || {}, Object.fromEntries(list.map(x => [x.key, x.name + (x.note ? ' (' + x.note + ')' : '')])));
  });
  UI.advIntlPaste = null;
  const n = k => list.filter(x => x.kind === k).length;
  UI.advMsg = { bad: false, lines: [`${list.length} athlete${list.length === 1 ? "" : "s"} read: ${n('nonus')} non-U.S., ${n('dual')} dual citizen${n('dual') === 1 ? '' : 's'} declared for another country.`] };
  render();
}
function advNoIntl() { advSave(a => { a.intlAt = new Date().toISOString(); }); }
function advSetStatus(key, kind) { advSave(a => { a.status[key] = kind; }); }
// An explicit status wins; otherwise a name in the list's "Non-U.S. Citizens"
// section is non-U.S. Anyone else is U.S. until somebody says otherwise.
function advStatusOf(key) {
  const st = (advRead().status || {})[key];
  if (st) return st;
  const L = advRead().list;
  if (L && (L.athletes || []).some(x => x.key === key && ADV_NONUS_SEC.test(x.sec))) return 'nonus';
  return 'us';
}
const ADV_NONUS_SEC = /non\s*-?\s*u\.?\s*s\.?\s*citizen/i;

// ── READING A RESULTS SHEET ───────────────────────────────────────────
// DiveMeets "Event Results" printout:
//   2026 USA Diving Winter Nationals Qualifier   ( 12/09/26 - 12/10/26 )
//   570 Event : Senior Women Platform (Final)
//   Place Diver                                   DD      Total
//   -    Luisa Fragoeiro Arco (Tennesse Aquatics Diving)  14.70  273.45  E
//   1    Bailey Monette (Minnesota Diving Academy)        14.00  247.40
// A qualifier is printed as a "Final" of the qualifier meet, so the round is
// taken from the event this sheet is dropped on, never from the title.
// A prelim prints Preliminary and Total columns (a semi or final may print
// more round columns): the last number is the Total, which the places follow.
const ADV_ROW = /^(T?\d{1,3}|-|–)\s+(\S.*?)\s+(\d{1,2}\.\d{1,2})\s+((?:\d{1,4}\.\d{1,2}\s+)*\d{1,4}\.\d{1,2})(?:\s+([A-Z]{1,3}))?$/;
function advParseResults(lines) {
  const unranked = [];
  let meet = '', title = '', titleMeta = null;
  const rows = [], problems = [];
  let inTable = false;
  for (const ln of lines) {
    const t = String(ln.text || ln || '').replace(/\s+/g, ' ').trim();
    if (!t) continue;
    if (!meet && /^\d{4}\s.+/.test(t) && !/Event\s*:/i.test(t)) meet = t.replace(/\(\s*\d{2}\/\d{2}\/\d{2}.*$/, '').trim();
    const em = t.match(/\bEvent\s*:\s*(.+)$/i);
    if (em) {
      if (title && rows.length) { problems.push('This printout holds more than one event. Print each event on its own.'); break; }
      title = em[1].trim();
      titleMeta = typeof annReadSheetTitle === 'function' ? annReadSheetTitle(title) : null;
      continue;
    }
    if (/^Place\s+Diver/i.test(t)) { inTable = true; continue; }
    if (!inTable) continue;
    if (/^(www\.|Page\b|Meet Sponsored|USA DIVING$)/i.test(t)) continue;
    const m = t.match(ADV_ROW);
    const um = !m && t.match(/^(?:T?\d{1,3}|-|–)?\s*([A-Za-z].*?)\s+(DQ|SCR|SC|WD|DNS|DNF|Scratch(?:ed)?|Disqualified|Withdr\w*)\b/i);
    if (um) { unranked.push({ name: um[1].replace(/\s*\(.*\)\s*$/, '').trim(), mark: um[2].toUpperCase() }); continue; }
    if (!m) {
      // A diver-looking line that does not fit is a read failure, not furniture.
      if (/^(T?\d{1,3}|-)\s+[A-Za-z]/.test(t)) problems.push(`Could not read the line "${t}".`);
      continue;
    }
    const people = (typeof annSplitPair === 'function' ? annSplitPair(m[2]) : [m[2]]).map(p => typeof annSplitClub === 'function' ? annSplitClub(p) : { name: p, club: '' });
    const exh = m[1] === '-' || m[1] === '–' || m[5] === 'E';
    rows.push({
      place: exh ? null : Number(String(m[1]).replace(/^T/, '')),
      tie: /^T/.test(m[1]),
      exh, flag: m[5] || '',
      name: people.map(p => p.name).join(' / '),
      names: people.map(p => p.name),
      club: [...new Set(people.map(p => p.club).filter(Boolean))].join(' / '),
      pair: people.length > 1,
      dd: Number(m[3]), total: Number(m[4].trim().split(/\s+/).pop()),
    });
  }
  if (!title) problems.push('No "Event :" title line was found. Is this a DiveMeets Event Results printout?');
  // Places must run 1, 2, 3 ... (a tie repeats a place and skips the next).
  const placed = rows.filter(r => r.place != null);
  placed.forEach((r, i) => {
    if (i === 0) { if (r.place !== 1) problems.push(`The first place read is ${r.place}, not 1. A diver line was missed.`); return; }
    const p = placed[i - 1];
    if (r.place === p.place) { if (Math.abs(r.total - p.total) > 0.001) problems.push(`Two divers share ${r.place}th with different totals.`); }
    else if (r.place !== i + 1) problems.push(`Place ${r.place} follows place ${p.place}. A diver line was missed.`);
    if (r.total > p.total + 0.001) problems.push(`${r.name} (${r.place}) scored more than ${p.name} (${p.place}). The sheet did not read in order.`);
  });
  return { meet, title, titleMeta, rows, problems, unranked };
}
// A combined session's Event Results printout (e.g. synchro men's platform and
// women's 3m) prints one "Event :" section per event. Split it into one line
// list per event, each led by the meet heading, so each reads like its own PDF.
// A page break that repeats the same event heading stays in that event.
function advSplitResultSections(lines) {
  const txt = l => String(l.text || l || '').replace(/\s+/g, ' ').trim();
  const head = lines.find(l => /^\d{4}\s.+/.test(txt(l)) && !/Event\s*:/i.test(txt(l)));
  const secs = []; let cur = null;
  for (const l of lines) {
    const em = txt(l).match(/\bEvent\s*:\s*(.+)$/i);
    if (em) {
      const t = em[1].trim();
      cur = secs.find(x => x.title === t) || null;
      if (!cur) { cur = { title: t, lines: head ? [head] : [] }; secs.push(cur); }
    }
    if (cur) cur.lines.push(l);
  }
  return secs.length > 1 ? secs.map(x => x.lines) : [lines];
}
// The sheet must be the same sex, board and synchro as the event it was dropped on.
function advSheetFits(meta, ev) {
  if (!meta || !ev) return 'The sheet title could not be read.';
  if (Boolean(meta.synchro) !== (ev.style === 'Synchronized')) return `The sheet is ${meta.synchro ? '' : 'not '}synchro; ${evName(ev)} is ${ev.style === 'Synchronized' ? '' : 'not '}synchro.`;
  const sx = s => /^(women|girls|female)/i.test(s || '') ? 'f' : /^(men|boys|male)/i.test(s || '') ? 'm' : '';
  if (sx(meta.gender) && sx(ev.gender) && sx(meta.gender) !== sx(ev.gender)) return `The sheet is ${meta.gender}; ${evName(ev)} is ${ev.gender}.`;
  if (meta.apparatus && !sameApparatus(meta.apparatus === 'Platform' ? '10-Meter' : meta.apparatus, ev.apparatus) && !(isPlatform(meta.apparatus) && isPlatform(ev.apparatus)))
    return `The sheet is ${meta.apparatus}; ${evName(ev)} is ${ev.apparatus}.`;
  return '';
}
async function advImport(evId, fileList) {
  const f = Array.from(fileList || []).find(x => /\.pdf$/i.test(x.name) || x.type === 'application/pdf');
  if (!f) { UI.advMsg = { bad: true, lines: ['That was not a PDF. Drop the DiveMeets Event Results printout.'] }; render(); return; }
  const ev = advFindEvent(evId); if (!ev) return;
  UI.advBusy = true; UI.advMsg = null; render();
  try {
    const lines = await annPdfSheetLines(f);
    const parts = advSplitResultSections(lines);
    if (parts.length > 1 && advParseResults(parts[0]).rows.length) {
      // Combined results: each event goes to the event here that fits it (this one first).
      const log = [];
      for (const part of parts) await advResultsSection(f, part, log, ev);
      UI.advMsg = { bad: log.some(l => /not loaded|fits/.test(l)), lines: log };
      UI.advBusy = false; render(); return;
    }
    const p = advParseResults(lines);
    const mis = p.title ? advSheetFits(p.titleMeta, ev) : '';
    const st = !p.rows.length ? advStartFromLines(lines) : null;
    if (st && (st.multi || !st.err)) {
      const log = [];
      (st.multi || [st]).forEach(x => advRouteStart(f, x, log, ev));
      UI.advMsg = { bad: log.some(l => /not loaded|fits no/.test(l)), lines: log };
    } else if (p.problems.length || mis || !p.rows.length) {
      UI.advMsg = { bad: true, lines: [`${f.name}: nothing was loaded.`].concat(p.problems.length ? p.problems : mis ? [mis] : ['No divers were read.']) };
    } else {
      const resObj = { file: f.name, meet: p.meet, title: p.title, at: new Date().toISOString(), rows: p.rows, unranked: p.unranked || [] };
      advSave(a => advPutRes(a, evId, resObj));
      UI.advMsg = { bad: false, lines: [`${f.name}: ${p.rows.length} ${p.rows[0].pair ? 'teams' : 'divers'} read from "${p.title}"${p.meet ? ' (' + p.meet + ')' : ''}.`] };
      const mr = await advToMeetResults(ev, resObj); if (mr) UI.advMsg.lines.push(mr);
    }
  } catch (e) {
    UI.advMsg = { bad: true, lines: [`${f.name}: ${e.message || 'could not be read'}`] };
  }
  UI.advBusy = false;
  render();
}
// Several results PDFs at once (straight from the SharePoint folder): each is
// placed on the one event whose sex, board and synchro agree with its title,
// the qualifier when the sheet comes from a qualifier meet, else the prelim.
async function advImportMany(fileList) {
  const files = Array.from(fileList || []).filter(x => /\.pdf$/i.test(x.name) || x.type === 'application/pdf');
  if (!files.length) { UI.advMsg = { bad: true, lines: ['Drop DiveMeets Event Results PDFs.'] }; render(); return; }
  UI.advBusy = true; UI.advMsg = null; render();
  const log = [];
  for (const f of files) {
    try {
      const lines = await annPdfSheetLines(f);
      const p = advParseResults(lines);
      if (!p.rows.length) {
        const st = advStartFromLines(lines);
        if (st.err && !st.meta) { log.push(`${f.name}: not loaded. ${p.problems[0] && /Event :/.test(p.problems[0]) ? 'Not read as results or as a start list: ' + st.err : (p.problems[0] || st.err)}`); continue; }
        (st.multi || [st]).forEach(x => { const ev = advRouteStart(f, x, log); if (ev && ev.round !== 'Final') UI.advEv = ev.id; });
        continue;
      }
      for (const part of advSplitResultSections(lines)) await advResultsSection(f, part, log);
    } catch (e) { log.push(`${f.name}: ${e.message || 'could not be read'}`); }
  }
  UI.advBusy = false;
  UI.advMsg = { bad: log.some(l => /not loaded|fits/.test(l)), lines: log };
  render();
}
// One event's results (a whole PDF, or one section of a combined one): put it on
// the one event here whose sex, board and synchro agree (prefer: the event it was
// dropped on, when it fits), the qualifier for a qualifier meet, else the prelim.
async function advResultsSection(f, lines, log, prefer) {
  const p = advParseResults(lines);
  const nm = p.title ? `${f.name} (${p.title})` : f.name;
  if (p.problems.length || !p.rows.length) { log.push(`${nm}: not loaded. ${p.problems[0] || 'No divers were read.'}`); return null; }
  const want = /qualifier/i.test(p.meet) ? 'Qualifier' : 'Prelim';
  const hits = prefer && !advSheetFits(p.titleMeta, prefer) ? [prefer] : advAllEvents().map(x => x.ev).filter(ev => !advSheetFits(p.titleMeta, ev) && ev.round === want);
  if (hits.length !== 1) { log.push(`${nm}: ${hits.length ? 'fits ' + hits.length + ' events' : 'fits no ' + want.toLowerCase()} here. Drop it on its event below.`); return null; }
  const ev = hits[0];
  const resObj = { file: f.name, meet: p.meet, title: p.title, at: new Date().toISOString(), rows: p.rows, unranked: p.unranked || [] };
  advSave(a => advPutRes(a, ev.id, resObj));
  log.push(`${nm}: ${p.rows.length} read onto ${evName(ev)}.`);
  const mr = await advToMeetResults(ev, resObj); if (mr) log.push(mr);
  UI.advEv = ev.id;
  return ev;
}
function advDropMany(e) { e.preventDefault(); e.stopPropagation(); try { e.currentTarget.classList.remove('ann-dz-over'); } catch (x) { } advDropAny(e.dataTransfer && e.dataTransfer.files); }
function advDrop(e, evId) { e.preventDefault(); e.stopPropagation(); try { e.currentTarget.classList.remove('ann-dz-over'); } catch (x) { } advImport(evId, e.dataTransfer && e.dataTransfer.files); }
function advPick(input, evId) { advImport(evId, input.files); input.value = ''; }

// ── WATCH LIST (start list in, results not yet) ───────────────────────
// The DiveMeets dive order (start list) for a qualifier or prelim, read the
// same way the announcer reads it: names and clubs only. Before the results
// come in it shows who on that list needs a decision or a check, so staff
// see it coming instead of meeting it at the cut.
function advStartFromLines(lines) {
  // The title repeats at the top of every page: one event, several sections.
  const secs = [];
  annParseSheetSections(lines).filter(s => s.boards.some(b => b.rows.length)).forEach(s => {
    const id = (s.meta.dmEventId || '') + '|' + s.meta.title;
    const prev = secs.find(x => (x.meta.dmEventId || '') + '|' + x.meta.title === id);
    if (prev) prev.boards = prev.boards.concat(s.boards); else secs.push(s);
  });
  if (!secs.length) return { err: 'No divers were read.' };
  const text = lines.map(l => String(l.text || l || '')).join(' ');
  const qual = /qualifier/i.test(text);
  const dd = advStartDDs(lines);
  const one = sec => {
    const o = annSheetToOrder(sec);
    if (o.problems.length) return { err: o.problems[0], meta: sec.meta };
    return { meta: sec.meta, qual, rows: o.rows.map(r => { const x = r.pair ? null : dd[advKey(r.name)]; return { no: r.no, name: r.name, club: r.club, pair: !!r.pair, dd: x ? x.dd : null, nDives: x ? x.n : 0, below10: x ? x.low : 0 }; }) };
  };
  // A combined start order (two events in one session, e.g. synchro men's 3m
  // and women's platform) prints one section per event: each goes to its own.
  return secs.length === 1 ? one(secs[0]) : { multi: secs.map(one) };
}
// Put one start-list section on its event: a qualifier or prelim gets a watch
// list, a final gets its dive order in the announcer script. Returns the
// event it went to, or null; adds a line to log either way.
function advRouteStart(f, st, log, prefer) {
  const name = st.meta ? st.meta.title : '';
  if (st.err) { log.push(`${f.name}${name ? ' (' + name + ')' : ''}: not loaded. ${st.err}`); return null; }
  if (st.meta && st.meta.round === 'Final' && !st.qual) {
    const nx = prefer && prefer.round === 'Prelim' ? advNextEvent(prefer) : null;
    const finEv = nx && !advSheetFits(st.meta, nx) ? nx : advFinalsTarget(st.meta);
    if (!finEv) { log.push(`${f.name} (${name}): a finals start list that fits no single final here. Drop it on its prelim below.`); return null; }
    advFinalOrderMsg(f, finEv, advPutFinalOrder(f, st, finEv)).forEach(l => log.push(l));
    return finEv;
  }
  const ev = prefer && prefer.round === (st.qual ? 'Qualifier' : 'Prelim') && !advSheetFits(st.meta, prefer) ? prefer : advStartTarget(st);
  if (!ev) { log.push(`${f.name} (${name}): start list fits no single ${st.qual ? 'qualifier' : 'prelim'} here. Drop it on its event below.`); return null; }
  advPutStart(ev.id, f, st);
  log.push(`${f.name}: start list, ${st.rows.length} ${st.rows[0] && st.rows[0].pair ? 'teams' : 'divers'} on ${evName(ev)}. Watch list below.`);
  return ev;
}
// The dive order prints each diver's list under their name: a row of dive
// codes, then a row of DDs ("3.4 3.5 3.0 ..."). The DDs add up to the list DD.
function advStartDDs(lines) {
  const out = {}; let cur = null;
  for (const ln of lines) {
    const t = String(ln.text || ln || '').replace(/\s+/g, ' ').trim();
    if (!t) continue;
    if (annReadSheetTitle(t)) { cur = null; continue; }
    // Platform lists print the height after each DD: "1.8 10m 2.8 10m ...".
    if (/^\d\.\d(\s+(\d\.\d|\d{1,2}(\.\d)?\s?m))*$/i.test(t)) {
      if (cur) {
        const dds = t.match(/\b\d\.\d\b(?!\s?m)/gi) || [];
        const hts = t.match(/\b\d{1,2}(?:\.\d)?\s?m\b/gi) || [];
        cur.dd = Math.round((cur.dd + dds.reduce((a, v) => a + Number(v), 0)) * 10) / 10; cur.n += dds.length;
        hts.forEach(h => { if (Number(h.replace(/[^\d.]/g, '')) < 10) cur.low++; });
      }
      continue;
    }
    const d = annParseDiverLine(t);
    if (d && !d.pair) { cur = out[advKey(d.name)] = { dd: 0, n: 0, low: 0 }; }
  }
  Object.keys(out).forEach(k => { if (!out[k].n) delete out[k]; });
  return out;
}
function advPutStart(evId, f, s) {
  advSave(a => { a.start = a.start || {}; a.start[evId] = { file: f.name, at: new Date().toISOString(), rows: s.rows }; });
}
// Where a start list lands when dropped on the big drop zone.
function advStartTarget(s) {
  const want = s.qual ? 'Qualifier' : 'Prelim';
  const hits = advAllEvents().map(x => x.ev).filter(ev => ev.round === want && !advSheetFits(s.meta, ev));
  return hits.length === 1 ? hits[0] : null;
}
function advWatch(evId) {
  const ev = advFindEvent(evId); const s = (advRead().start || {})[evId];
  if (!ev || !s) return null;
  const A = advRead(), R = advRules(ev), reg = A.reg || {};
  const people = [];
  s.rows.forEach(r => (r.pair ? r.name.split(/\s+and\s+/) : [r.name]).forEach(n => people.push({ name: n.trim(), club: r.club, key: advKey(n), dd: r.pair ? null : (r.dd == null ? null : r.dd), below10: r.below10 || 0 })));
  const tower = R.app === '10m' && !R.synchro;
  people.forEach(p => {
    p.st = advStatusOf(p.key);
    p.pre = R.q ? advPrequalified(p.key, R.app) : null;
    p.age = advAgeOf(p.key); p.ageRec = advAgeRec(p.key);
    p.jr = tower && advIsJunior(p.key);
    p.pet = R.q && p.st === 'us' && !p.pre && advPetitionListed(p.key, R.app);
    p.dm = (reg[p.key] || {}).dm || (A.dmIds || {})[p.key] || '';
    p.onList = !!(A.list && advListed(p.key).length);
  });
  const us = people.filter(p => p.st === 'us'), nonus = people.filter(p => p.st === 'nonus'), dual = people.filter(p => p.st === 'dual');
  const chasing = R.q ? us.filter(p => !p.pre) : us;
  return { ev, R, s, people, us, nonus, dual, chasing, tower,
    pre: people.filter(p => p.pre), jr: people.filter(p => p.jr), pet: people.filter(p => p.pet),
    noDm: people.filter(p => !p.dm), noAge: people.filter(p => p.age == null) };
}
function advWatchHTML(evId) {
  const W = advWatch(evId); if (!W) return '';
  const { R, s } = W, e = esc;
  const nm = (list, f) => list.map(p => `<span class="adv-wn">${e(p.name)}${f ? ' <span class="adv-club">' + e(f(p)) + '</span>' : ''}</span>`).join('');
  const unit = R.synchro ? 'teams' : 'divers';
  const nTeams = s.rows.length;
  // The spots, stated from the meet Format only.
  let spots;
  if (R.q) {
    const n = W.chasing.length;
    spots = n <= R.n
      ? `<b>${n} U.S. ${n === 1 ? 'diver' : 'divers'} for ${R.n} spots: every U.S. diver who completes the qualifier goes through.</b>`
      : `<b>${n} U.S. divers for ${R.n} spots</b>${R.score != null ? `, plus anyone who scores ${R.score} or more` : ''}.`;
    if (W.pre.length) spots += ` ${W.pre.length} already qualified ${W.pre.length === 1 ? 'is' : 'are'} left out of that count.`;
  } else {
    const usTeams = R.synchro ? s.rows.filter(r => (r.pair ? r.name.split(/\s+and\s+/) : [r.name]).every(n => advStatusOf(advKey(n)) === 'us')).length : W.us.length;
    spots = usTeams <= R.n
      ? `<b>${usTeams} U.S. ${unit} for ${R.n} final places: every U.S. ${R.synchro ? 'team' : 'diver'} who completes the prelim makes the final.</b>`
      : `<b>${usTeams} U.S. ${unit} for ${R.n} final places.</b>`;
    if (R.capNonUS != null && W.nonus.length) spots += ` ${W.nonus.length} non-U.S.: ${W.nonus.length > R.capNonUS ? `at most ${R.capNonUS} can make the final` : `within the cap of ${R.capNonUS}, so placing alone decides`}.`;
    if (W.dual.length) spots += ` ${W.dual.length} declared dual: placed as U.S., each one in brings in another U.S. diver.`;
  }
  const line = (t, body, cls) => `<div class="adv-wl ${cls || ''}"><div class="adv-wt">${t}</div><div class="adv-wb">${body}</div></div>`;
  const parts = [];
  parts.push(line('Spots', spots));
  parts.push(line(`Non-U.S. (${W.nonus.length})`, W.nonus.length ? nm(W.nonus, p => p.club) + `<div class="adv-hint">${R.q ? 'They advance on their own placing and never take a U.S. spot.' : 'Capped in the final per the Format.'}</div>` : '<span class="adv-hint">None on the start list.</span>'));
  parts.push(line(`Declared dual (${W.dual.length})`, W.dual.length ? nm(W.dual, p => p.club) + '<div class="adv-hint">U.S. citizens: placed like any U.S. diver, and each one who places in brings in another U.S. diver.</div>' : '<span class="adv-hint">None.</span>'));
  if (R.q) parts.push(line(`Already qualified (${W.pre.length})`, W.pre.length ? nm(W.pre, p => p.pre.sec) + '<div class="adv-hint">May dive; never take a spot.</div>' : '<span class="adv-hint">None on the qualified list.</span>'));
  if (W.tower) {
    const ageTxt = p => p.age != null ? 'AQUA ' + p.age + (p.ageRec && p.ageRec.src === 'csv' ? '?' : '') : 'Jr HP Squad';
    const ddTxt = p => p.dd != null ? ' · DD ' + p.dd.toFixed(1) + (p.below10 ? ` · ${p.below10} not from 10m` : '') : '';
    const low = R.dd != null ? W.jr.filter(p => p.dd != null && p.dd < R.dd - 1e-9) : [];
    const ok = W.jr.filter(p => !low.includes(p) && p.dd != null);
    const noDD = W.jr.filter(p => p.dd == null);
    let body = '';
    if (W.jr.length) {
      if (R.dd != null) body += `<div><b class="adv-need">Below the ${R.dd.toFixed(1)} DD (${low.length}):</b> ${low.length ? nm(low, p => ageTxt(p) + ddTxt(p)) : '<span class="adv-hint">none</span>'}</div>`;
      if (ok.length) body += `<div><b>At or above${R.dd != null ? ' ' + R.dd.toFixed(1) : ''} (${ok.length}):</b> ${nm(ok, p => ageTxt(p) + ddTxt(p))}</div>`;
      if (noDD.length) body += `<div><b>DD not read (${noDD.length}):</b> ${nm(noDD, ageTxt)} <span class="adv-hint">${W.jr.every(p => p.dd == null) ? 'Drop the start list again to read the DDs from the dive lists.' : ''}</span></div>`;
      body += `<div class="adv-hint">${R.q ? `Below the DD: they need the junior exception at the championships (all dives from 10-meter, no more than two voluntaries).` : `Juniors below the DD are capped at ${R.capJr} in the final; the rest are placed like any U.S. diver.`} DD = the total of the list on the start list. "?" = age from the DiveMeets CSV, not yet checked against membership.</div>`;
    } else body = '<span class="adv-hint">None found' + (W.noAge.length ? ' among divers with an age loaded' : '') + '.</span>';
    parts.push(line(`Juniors, AQUA ${ADV_JUNIOR_MAX_AGE} or under (${W.jr.length})`, body, low.length || noDD.length ? 'warn' : ''));
  }
  if (R.q) parts.push(line(`U.S. on Approved Petitions (${W.pet.length})`, W.pet.length
    ? W.pet.map(p => `<span class="adv-wn">${e(p.name)} ${advPrePet(p.key, R.app) ? '<span class="adv-club">pre-meet petition</span>' : `<button class="vol-mini" title="Only if petitioned in before the qualifier: then they don't take a spot" onclick="advSetPrePet(${e(JSON.stringify(p.key))},'${R.app}',true)">Pre-meet petition</button>`}</span>`).join('') + '<div class="adv-hint">Unless marked as a pre-meet petition, they compete for a spot like anyone else.</div>'
    : '<span class="adv-hint">None.</span>', W.pet.some(p => !advPrePet(p.key, R.app)) ? 'warn' : ''));
  const gaps = [];
  if (W.noDm.length) gaps.push(`<div><b>No DiveMeets ID (${W.noDm.length}):</b> ${W.noDm.map(p => e(p.name)).join(', ')}</div>`);
  if (W.noAge.length) gaps.push(`<div><b>No age (${W.noAge.length}):</b> ${W.noAge.map(p => e(p.name)).join(', ')}</div>`);
  // A prelim field is the qualified list plus the confirmed qualifier
  // advancers; anyone else on its start list needs a look.
  let notOnList = [];
  if (!R.q && advRead().list) {
    const okNames = new Set();
    Object.values(advRead().ok || {}).forEach(o => (o.names || []).forEach(n => okNames.add(advKey(n))));
    notOnList = W.people.filter(p => !p.onList && !okNames.has(p.key));
  }
  if (notOnList.length) gaps.push(`<div><b>Not on the qualified list or a confirmed qualifier list (${notOnList.length}):</b> ${notOnList.map(p => e(p.name)).join(', ')} <span class="adv-hint">(a name spelled differently, or an entry to check)</span></div>`);
  const fix = W.noDm.length || W.noAge.length ? '<div class="adv-hint">Drop the DiveMeets Event CSV for IDs and ages; an ID can also be typed once results are in.</div>' : '';
  parts.push(line('Missing', gaps.length ? gaps.join('') + fix : '<span class="adv-hint">Every diver has a DiveMeets ID and an age.</span>', gaps.length ? 'warn' : ''));
  return `<div class="adv-watch">
    <div class="adv-head"><div><b>Watch list</b>: ${nTeams} ${unit} on the start list <span class="adv-hint">(${e(s.file)}, ${e(new Date(s.at).toLocaleString())})</span>
      <div class="adv-hint">Before the results. Statuses come from the lists loaded in setup; nothing here decides who advances.</div></div>
      <span style="flex:1"></span><button class="chip" onclick="advClearStart('${evId}')">Remove start list</button></div>
    ${parts.join('')}
  </div>`;
}
function advClearStart(evId) { advSave(a => { if (a.start) delete a.start[evId]; }); }

// ── FINALS DIVE ORDER INTO THE ANNOUNCER SCRIPT ───────────────────────
// One place for the finals order. Confirming a prelim list writes a DRAFT
// order onto the final in the announcer script: the finalists in reverse
// order of their prelim finish. Dropping the official DiveMeets finals start
// list here replaces it, and any difference from the draft is listed so a
// change never goes by quietly. Stored where the announcer already keeps it
// (sess.announcer.order / .imports on the session the final dives in), so
// the announcer screen, the broadcast block and the printed script read it.
function advSessOf(evId) { return (S.sessions || []).find(s => (s.events || []).some(e => e.id === evId)) || null; }
function advFinalOrderRec(finalId) { const s = advSessOf(finalId); return s && s.announcer && (s.announcer.imports || {})[finalId] || null; }
function advDraftFinalRows(evId) {
  const C = advCompute(evId); if (!C) return [];
  const adv = C.res.rows.map((r, i) => ({ r, d: C.D.rows[i] })).filter(x => x.d.adv);
  adv.sort((a, b) => b.r.total - a.r.total);
  return adv.reverse().map((x, i) => ({ no: i + 1, name: (x.r.names || [x.r.name]).join(' and '), club: x.r.club || '' }));
}
// Write rows onto the final. Not behind the day lock: the order is meet-day
// paperwork, like volunteers and advancement.
function advWriteFinalOrder(finalId, rows, rec) {
  const sess = advSessOf(finalId); if (!sess) return false;
  advSave(() => {
    const a = annEnsure(sess);
    a.order = a.order || {}; a.order[finalId] = annOrderToText(rows);
    if (a.clubs) delete a.clubs[finalId];
    a.imports = a.imports || {}; a.imports[finalId] = rec;
  });
  return true;
}
function advSendDraftOrder(evId, quiet) {
  const C = advCompute(evId); if (!C || !C.next || C.ev.round !== 'Prelim') return;
  const cur = advFinalOrderRec(C.next.id);
  if (cur && !cur.draft) { if (!quiet) toast('The official finals start list is already in the script; the draft was not written.', 5000); return; }
  const rows = advDraftFinalRows(evId); if (!rows.length) return;
  advWriteFinalOrder(C.next.id, rows, { file: 'Draft from prelim results', label: 'DRAFT: reverse order of prelim finish', at: new Date().toISOString(), count: rows.length, pair: false, boards: 1, draft: true, source: 'advancement', fromFile: (C.res || {}).file || '' });
  if (!quiet) toast(`Draft finals order (${rows.length}) written to the announcer script for ${evName(C.next)}`);
}
// The official finals start list: names only (the script reads names).
function advFinalsTarget(meta) {
  const hits = [];
  (S.sessions || []).forEach(s => (s.events || []).forEach(ev => { if (ev.round === 'Final' && !advSheetFits(meta, ev)) hits.push(ev); }));
  return hits.length === 1 ? hits[0] : null;
}
function advPutFinalOrder(f, st, finalEv) {
  const prev = advFinalOrderRec(finalEv.id);
  const sess = advSessOf(finalEv.id);
  const prevNames = prev && prev.draft && sess ? annParseOrder(sess.announcer.order[finalEv.id] || '').map(x => advKey(x.name)) : null;
  const rows = st.rows.map(r => ({ no: r.no, name: r.name, club: r.club }));
  const diff = [];
  if (prevNames) {
    const now = rows.map(r => advKey(r.name));
    rows.forEach((r, i) => { const j = prevNames.indexOf(now[i]); if (j < 0) diff.push(`${r.name} is in the official order but not the draft`); else if (j !== i) diff.push(`${r.name}: ${advOrd(i + 1)} (draft ${advOrd(j + 1)})`); });
    prevNames.forEach((k, j) => { if (!now.includes(k)) diff.push(`Draft ${advOrd(j + 1)} is not in the official order`); });
  }
  advWriteFinalOrder(finalEv.id, rows, { file: f.name, label: st.meta.title, at: new Date().toISOString(), count: rows.length, pair: Boolean(st.rows[0] && st.rows[0].pair), boards: 1, dmEventId: st.meta.dmEventId || '', source: 'advancement', replacedDraft: !!prevNames, diff });
  return { rows, diff, replacedDraft: !!prevNames };
}
function advFinalOrderMsg(f, finalEv, r) {
  return [`${f.name}: official finals order, ${r.rows.length} ${r.rows.length === 1 ? 'diver' : 'divers'}, now in the announcer script for ${evName(finalEv)}.`]
    .concat(r.replacedDraft ? (r.diff.length ? ['Differs from the draft (reverse prelim finish):'].concat(r.diff.map(d => '• ' + d)) : ['Same order as the draft.']) : []);
}
// Shown on a prelim event once its list is confirmed.
function advFinalOrderHTML(evId) {
  const C = advCompute(evId); if (!C || !C.next || C.ev.round !== 'Prelim') return '';
  const rec = advFinalOrderRec(C.next.id);
  const sess = advSessOf(C.next.id);
  const names = rec && sess ? annParseOrder(sess.announcer.order[C.next.id] || '') : [];
  const head = !rec ? `<span class="adv-need">Not in the announcer script yet.</span> <button class="chip" onclick="advSendDraftOrder('${evId}')">Write the draft order</button>`
    : rec.draft ? `<b>Draft</b>: reverse order of prelim finish. Drop the DiveMeets finals start list here to replace it. <button class="chip" onclick="advSendDraftOrder('${evId}')">Rewrite the draft</button>`
    : `<b>Official</b> from ${esc(rec.file)} (${esc(new Date(rec.at).toLocaleString())}).${rec.replacedDraft ? (rec.diff && rec.diff.length ? ` <span class="adv-need">Differs from the draft:</span> ${rec.diff.map(esc).join('; ')}.` : ' Same order as the draft.') : ''}`;
  return `<div class="adv-hand"><div class="adv-sh">Finals dive order (announcer script)</div><div class="adv-hint">${head}</div>
    ${names.length ? `<div class="adv-hint" style="margin-top:4px">${names.map((x, i) => `${i + 1}. ${esc(x.name)}`).join(' &nbsp; ')}</div>` : ''}</div>`;
}


// ── SETUP FILE ────────────────────────────────────────────────────────
// Everything loaded for a meet (lists, statuses, DiveMeets IDs, ages, results,
// declines, wording), saved as one file a colleague can drop into their own
// copy, or into next season's schedule. Events are matched by sex, board,
// round and style, never by id, so a file moves between schedules.
function advEvDesc(ev) { return { gender: ev.gender, apparatus: ev.apparatus, round: ev.round, style: ev.style || 'Individual' }; }
function advEvByDesc(d) {
  const hits = advAllEvents().map(x => x.ev).filter(ev => ev.gender === d.gender && ev.round === d.round && (ev.style || 'Individual') === d.style && sameApparatus(ev.apparatus, d.apparatus));
  return hits.length === 1 ? hits[0] : null;
}
function advBundle() {
  const A = advRead();
  const byId = id => { const ev = advFindEvent(id); return ev ? advEvDesc(ev) : null; };
  const res = Object.entries(A.res || {}).map(([id, r]) => ({ ev: byId(id), r })).filter(x => x.ev);
  const per = m => Object.entries(m || {}).map(([id, o]) => ({ ev: byId(id), o })).filter(x => x.ev && Object.keys(x.o).length);
  const out = per(A.out);
  const B = { kind: 'usad-advancement-setup', v: 1, meet: (S.meet && S.meet.name) || '', saved: new Date().toISOString(),
    list: A.list || null, status: A.status || {}, intlAt: A.intlAt || null, intlNames: A.intlNames || null,
    ages: A.ages || {}, agesAt: A.agesAt || null, reg: A.reg || {}, res, out, exh: per(A.exh), acc: per(A.acc), prePet: A.prePet || {}, dmIds: A.dmIds || {}, notice: A.notice || null,
    start: Object.entries(A.start || {}).map(([id, o]) => ({ ev: byId(id), o })).filter(x => x.ev) };
  return B;
}
function advSaveBundle() {
  const blob = new Blob([JSON.stringify(advBundle(), null, 1)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
  a.download = 'advancement-setup-' + String((S.meet && S.meet.name) || 'meet').replace(/[^A-Za-z0-9]+/g, '-').toLowerCase() + '.json'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
// Merge a setup file in. What this schedule already has is kept: results on
// an event, a pasted list, or a status someone set here are not overwritten.
async function advLoadBundle(B, fileName) {
  if (!B || B.kind !== 'usad-advancement-setup') { UI.advMsg = { bad: true, lines: [`${fileName}: not an Advancement setup file.`] }; render(); return; }
  const lines = [], miss = [];
  let nRes = 0, nOut = 0;
  advSave(a => {
    if (B.list && !a.list) { a.list = B.list; lines.push(`Qualified list: ${B.list.athletes.length} athletes.`); }
    const st = B.status || {}; let nSt = 0;
    Object.keys(st).forEach(k => { if (!a.status[k]) { a.status[k] = st[k]; nSt++; } });
    if (B.intlAt && !a.intlAt) { a.intlAt = B.intlAt; a.intlNames = B.intlNames || a.intlNames; }
    if (nSt) lines.push(`International / dual-citizen status for ${nSt} athletes.`);
    a.reg = Object.assign({}, B.reg || {}, a.reg || {});
    a.ages = Object.assign({}, B.ages || {}, a.ages || {});
    if (B.agesAt && !a.agesAt) a.agesAt = B.agesAt;
    if (Object.keys(B.reg || {}).length) lines.push(`DiveMeets IDs, teams and coaches for ${Object.keys(B.reg).length} divers; ages for ${Object.keys(B.ages || {}).length}.`);
    (B.res || []).forEach(x => { const ev = advEvByDesc(x.ev); if (!ev) { miss.push(`${x.ev.gender} ${x.ev.apparatus} ${x.ev.round}`); return; } if (!a.res[ev.id]) { a.res[ev.id] = x.r; nRes++; } });
    (B.out || []).forEach(x => { const ev = advEvByDesc(x.ev); if (!ev) return; a.out = a.out || {}; a.out[ev.id] = Object.assign({}, x.o, a.out[ev.id] || {}); nOut += Object.keys(x.o).length; });
    if (B.notice && !a.notice) a.notice = B.notice;
    ['exh', 'acc'].forEach(f => (B[f] || []).forEach(x => { const ev = advEvByDesc(x.ev); if (!ev) return; a[f] = a[f] || {}; a[f][ev.id] = Object.assign({}, x.o, a[f][ev.id] || {}); }));
    a.prePet = Object.assign({}, B.prePet || {}, a.prePet || {});
    a.dmIds = Object.assign({}, B.dmIds || {}, a.dmIds || {});
    (B.start || []).forEach(x => { const ev = advEvByDesc(x.ev); if (!ev) return; a.start = a.start || {}; if (!a.start[ev.id]) a.start[ev.id] = x.o; });
  });
  if (nRes) lines.push(`Results for ${nRes} event${nRes === 1 ? '' : 's'}.`);
  if (nOut) lines.push(`${nOut} declared not attending.`);
  if (miss.length) lines.push(`No single matching event here for: ${miss.join(', ')}.`);
  // Ages from the entry report are a year short for some divers: look up
  // AQUA age from membership when the file carries member numbers.
  if (B.members && Object.keys(B.members).length) {
    const entries = {};
    Object.entries(B.members).forEach(([k, m]) => { entries[k] = { member: m, age: ((B.ages || {})[k] || {}).age }; });
    const aq = await advAquaAges(entries);
    const nAq = Object.values(aq).filter(x => x.src === 'aqua').length;
    advSave(a => { Object.entries(aq).forEach(([k, v]) => { if (v.src === 'aqua' || !a.ages[k]) a.ages[k] = v; }); });
    lines.push(`AQUA age from membership for ${nAq} of ${Object.keys(aq).length} divers.`);
  }
  UI.advMsg = { bad: !!miss.length, lines: [`${fileName}:`].concat(lines) };
  render();
}
// One drop zone for everything: results PDFs, DiveMeets CSVs, setup files.
async function advDropAny(fileList) {
  const files = Array.from(fileList || []);
  const pdf = files.filter(f => /\.pdf$/i.test(f.name) || f.type === 'application/pdf');
  const csv = files.filter(f => /\.csv$/i.test(f.name));
  const json = files.filter(f => /\.json$/i.test(f.name));
  const html = files.filter(f => /\.html?$/i.test(f.name));
  for (const f of html) advLoadList(advHtmlToTsv(await f.text()));
  if (!pdf.length && !csv.length && !json.length && !html.length) { UI.advMsg = { bad: true, lines: ['Drop DiveMeets results PDFs, DiveMeets CSV reports, or an Advancement setup file.'] }; render(); return; }
  for (const f of json) { try { await advLoadBundle(JSON.parse(await f.text()), f.name); } catch (e) { UI.advMsg = { bad: true, lines: [`${f.name}: ${e.message}`] }; render(); } }
  if (csv.length) await advLoadAges(csv);
  if (pdf.length) await advImportMany(pdf);
}

// ── MEET RESULTS ──────────────────────────────────────────────────────
// A results PDF read here is also written to Meet Results (hp_results.manual_results),
// so results are loaded once (Mike, Dec 2026). The meet name follows the PDF and is
// matched to a meet already in Meet Results when only "Championships"/"Nationals"
// wording differs. A new upload for the same event and round replaces the old rows
// (they are kept, marked removed). Detailed dive-by-dive results are loaded separately.
async function advToMeetResults(ev, res) {
  if (typeof nq !== 'function' || !res || !res.rows || !res.rows.length) return '';
  const meetPdf = String(res.meet || (S.meet && S.meet.name) || '').trim();
  const year = +((meetPdf.match(/\b(20\d\d)\b/) || [])[1] || (typeof scheduleYear === 'function' ? scheduleYear() : new Date().getFullYear()));
  const norm = (x) => String(x || '').toLowerCase().replace(/championships?/g, '').replace(/nationals?/g, 'national').replace(/[^a-z0-9]/g, '');
  let meet = meetPdf;
  try {
    const have = await nq('SELECT DISTINCT meet_name FROM hp_results.manual_results WHERE meet_year = $1 AND removed_at IS NULL', [String(year)]);
    const hit = have.rows.map(r => r.meet_name).find(m => norm(m) === norm(meetPdf)); if (hit) meet = hit;
  } catch (e) { return 'Meet Results not updated: ' + (e.message || e); }
  const event = String(res.title || evName(ev)).replace(/\s*\((Final|Prelims?|Preliminary|Semi-?finals?|Qualifier)[^)]*\)\s*$/i, '').trim();
  const qual = ev.round === 'Qualifier' || /qualifier/i.test(meetPdf);
  const round = qual ? 'Final' : (ev.round === 'Final' ? 'Final' : 'Prelim');
  const order = round === 'Prelim' || qual ? 1 : 2;
  const by = 'Schedule Builder (Advancement upload)';
  const note = `DiveMeets results PDF "${res.file}" uploaded in Schedule Builder ${new Date().toISOString().slice(0, 10)}.`;
  try {
    await nq(`UPDATE hp_results.manual_results SET removed_at = now() WHERE removed_at IS NULL AND meet_name = $1 AND meet_year = $2 AND event_name = $3 AND round_label = $4`, [meet, String(year), event, round]);
    const rows = res.rows.concat(res.unranked || []).filter(r => r && r.name);
    for (let i = 0; i < rows.length; i += 60) {
      const ch = rows.slice(i, i + 60), vals = [], P = [];
      ch.forEach(r => { const b0 = P.length; vals.push('(' + Array.from({ length: 13 }, (_, j) => '$' + (b0 + j + 1)).join(',') + ')');
        const nm = (r.names && r.names.length ? r.names : [r.name]).join(' / ');
        P.push(meet, String(year), event, round, String(order), r.exh ? 'E' : (r.place != null ? String(r.place) : (r.mark || null)), nm, r.club || null,
          r.total != null ? String(r.total) : null, r.dd != null ? String(r.dd) : null, r.total != null ? String(r.total) : null, note, by); });
      await nq(`INSERT INTO hp_results.manual_results (meet_name, meet_year, event_name, round_label, round_order, place, diver_name, team_name, round_score, dd, total_score, source_note, entered_by) VALUES ${vals.join(',')}`, P);
    }
    return `Also saved to Meet Results: ${meet}, ${event} ${round.toLowerCase()} (${rows.length}).`;
  } catch (e) { return 'Meet Results not updated: ' + (e.message || e); }
}

// ── UPLOAD LOG ────────────────────────────────────────────────────────
// Every results sheet put on an event is logged with what it replaced, so a
// wrong drop can be rolled back in one click. Last 30 kept.
function advPutRes(a, evId, res) {
  a.log = a.log || [];
  const ev = advFindEvent(evId);
  a.log.push({ at: res.at, file: res.file, evId, ev: ev ? evName(ev) : evId, n: res.rows.length, prev: a.res[evId] || null, prevOk: a.ok[evId] || null });
  if (a.log.length > 30) a.log.splice(0, a.log.length - 30);
  a.res[evId] = res;
  delete a.ok[evId];
}
function advUndoUpload(i) {
  const A = advRead(), L = A.log || [], x = L[i]; if (!x) return;
  const cur = (A.res || {})[x.evId];
  if (!cur || cur.at !== x.at) { toast('A later sheet replaced this one; undo that first.'); return; }
  advSave(a => {
    if (x.prev) a.res[x.evId] = x.prev; else delete a.res[x.evId];
    if (x.prevOk) a.ok[x.evId] = x.prevOk; else delete a.ok[x.evId];
    a.log.splice(i, 1);
  });
  toast(`${x.file} removed from ${x.ev}`);
}
function advLogHTML() {
  const L = advRead().log || []; if (!L.length) return '';
  const A = advRead();
  return `<details class="adv-redrop adv-log"><summary>Upload log (${L.length})</summary><table class="adv-tbl"><tbody>
    ${L.map((x, i) => ({ x, i })).reverse().map(({ x, i }) => { const live = ((A.res || {})[x.evId] || {}).at === x.at;
      return `<tr><td class="adv-club">${esc(new Date(x.at).toLocaleString())}</td><td>${esc(x.file)}</td><td>${esc(x.ev)}</td><td>${x.n} rows${x.prev ? ' (replaced ' + esc(x.prev.file) + ')' : ''}</td><td>${live ? `<button class="vol-mini" onclick="advUndoUpload(${i})">Undo</button>` : '<span class="adv-club">replaced</span>'}</td></tr>`; }).join('')}
  </tbody></table></details>`;
}

// ── DECK VIEW AND COACH CALL SHEET ────────────────────────────────────
// Read-only pages, sized for a phone. A snapshot: reopen to refresh.
function advStatusOfRow(evId, r, d) {
  const acc = advAcc(evId, advRowKey(r));
  if (d.kind === 'declined') return ['Not attending', 'no'];
  if (!d.adv) return null;
  if (acc.yes) return [acc.entered ? 'Accepted · entered' : 'Accepted', 'yes'];
  return [d.repl ? 'Invited (replacement)' : 'Waiting to hear', 'wait'];
}
function advOpenPage(title, body) {
  const css = 'body{font:15px/1.4 -apple-system,Arial,sans-serif;margin:0;padding:14px;color:#111}h1{font-size:18px;margin:0 0 2px}h2{font-size:15px;margin:18px 0 6px;border-bottom:1px solid #ddd;padding-bottom:3px}.sub{color:#666;font-size:12px}.r{display:flex;justify-content:space-between;gap:8px;padding:6px 0;border-bottom:1px solid #f0f0f0}.n{font-weight:600}.c{color:#666;font-size:12px}.s{font-size:12px;font-weight:700;white-space:nowrap}.yes{color:#1a7f37}.no{color:#999}.wait{color:#b45309}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #eee;padding:6px 4px;text-align:left;vertical-align:top;font-size:13px}th{font-size:11px;color:#666}';
  const w = window.open('', '_blank'); if (!w) { toast('Allow pop-ups to open this'); return; }
  w.document.write(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${css}</style></head><body><h1>${esc(title)}</h1><div class="sub">${esc((S.meet && S.meet.name) || '')} · as of ${esc(new Date().toLocaleString())}</div>${body}</body></html>`);
  w.document.close();
}
function advDeckView() {
  const A = advRead();
  const body = advAllEvents().filter(x => (A.res || {})[x.ev.id]).map(x => {
    const C = advCompute(x.ev.id); if (!C) return '';
    const ok = (A.ok || {})[x.ev.id];
    const rows = C.res.rows.map((r, i) => ({ r, d: C.D.rows[i] })).map(({ r, d }) => { const st = advStatusOfRow(x.ev.id, r, d); if (!st) return '';
      return `<div class="r"><div><div class="n">${esc(r.name)}</div><div class="c">${esc(r.club)} · ${esc(d.why)}</div></div><div class="s ${st[1]}">${esc(st[0])}</div></div>`; }).join('');
    return `<h2>${esc(evName(x.ev))} → ${esc(C.next ? evName(C.next) : '')}</h2><div class="sub">${ok ? 'Confirmed' : 'Not yet confirmed'}</div>${rows}`;
  }).join('');
  advOpenPage('Advancement · deck view', body || '<p>No results loaded yet.</p>');
}
function advCoachSheet() {
  const A = advRead(), by = {};
  advAllEvents().filter(x => (A.ok || {})[x.ev.id]).forEach(x => advHandoff(x.ev.id).filter(h => !h.acc.yes).forEach(h => {
    const k = h.coach || '(no coach on the reports)'; (by[k] = by[k] || []).push(h);
  }));
  const coaches = Object.keys(by).sort();
  const body = coaches.length ? `<table><thead><tr><th>Coach</th><th>Club</th><th>Diver</th><th>Invited to</th><th>DiveMeets ID</th></tr></thead><tbody>${coaches.map(c => by[c].map((h, i) => `<tr><td>${i ? '' : `<b>${esc(c)}</b>`}</td><td>${esc(h.team)}</td><td>${esc(h.name)}${h.repl ? ' (replacement)' : ''}</td><td>${esc(h.event)}</td><td>${esc(h.dm || '')}</td></tr>`).join('')).join('')}</tbody></table>` : '<p>Nobody is waiting on an answer.</p>';
  advOpenPage('Coach call sheet · invites still waiting', body);
}
// ── EVENTS THAT FEED ANOTHER ROUND ────────────────────────────────────
function advAllEvents() {
  const out = [];
  (S.sessions || []).forEach(sess => {
    if (sess.isPractice) return;
    (sess.events || []).forEach(ev => {
      if (ev.style === 'Custom Block') return;
      if (ev.round !== 'Qualifier' && ev.round !== 'Prelim') return;
      const next = advNextEvent(ev);
      if (!next) return;
      out.push({ ev, sess, next });
    });
  });
  return out;
}
function advFindEvent(evId) {
  for (const sess of S.sessions || []) for (const ev of sess.events || []) if (ev.id === evId) return ev;
  return null;
}
function advNextEvent(ev) {
  if (ev.round === 'Qualifier') {
    for (const sess of S.sessions || []) for (const p of sess.events || []) {
      if (p.round === 'Prelim' && p.style !== 'Synchronized' && qualifierEventFor(p) === ev) return p;
    }
    return null;
  }
  if (ev.round === 'Prelim') return (matchingFinalsEvents(S, ev) || [])[0] || null;
  return null;
}

// ── THE RULES ─────────────────────────────────────────────────────────
// The format row whose numbers apply. A qualifier has the same board and sex
// as the prelim it feeds; fmtRowFor reads both the same way.
function advRules(ev) {
  const f = fmt() || {};
  const row = fmtRowFor(ev) || {};
  const q = ev.round === 'Qualifier';
  return {
    q,
    n: q ? (fmtNum(f.qualTopN) || 0) : (fmtNum(f.finalists) || 12),
    score: q && f.qualOrScore ? fmtNum(row.score) : null,
    dd: fmtNum(row.dd),
    capNonUS: q ? null : (fmtNum(f.extraNonUS) || 0),
    capJr: (!q && advAppOf(ev) === '10m' && ev.style !== 'Synchronized') ? (fmtNum(f.extraJunior10m) || 0) : 0,
    app: advAppOf(ev),
    synchro: ev.style === 'Synchronized',
  };
}
function advOrd(n) { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
// A team takes the strongest restriction of its two divers.
function advRowStatus(r) {
  const ks = (r.names || [r.name]).map(advKey);
  const st = ks.map(advStatusOf);
  return st.includes('nonus') ? 'nonus' : st.includes('dual') ? 'dual' : 'us';
}
// Pure: rows + rules + lookups in, one decision per row out.
//   look.status(row) → 'us' | 'nonus' | 'dual'
//   look.pre(row)    → the list entry that already qualifies this diver, or null
//   look.junior(row) → true for a junior (Junior HP Squad) diver
function advDecide(rows, R, look) {
  const order = rows.map((r, i) => ({ r, i })).sort((a, b) => b.r.total - a.r.total || (a.r.place || 999) - (b.r.place || 999) || a.i - b.i);
  const out = new Array(rows.length);
  let us = 0, rank = 0, nNonUS = 0, nJr = 0, lastUSTotal = null;
  const flags = [];
  for (const { r, i } of order) {
    const st = look.status(r);
    const pre = R.q ? look.pre(r) : null;
    const jr = look.junior(r);
    const scoreOK = R.score != null && r.total >= R.score - 1e-9;
    const ddLow = R.dd != null && r.dd < R.dd - 1e-9;
    const d = { st, pre: !!pre, jr, adv: false, why: '', warn: '', kind: '' };
    out[i] = d;
    // Declared not attending: off the list and not counted, so the next
    // eligible diver moves up (as the Junior Results Audit does).
    const decRec = look.declined ? look.declined(r) : null;
    const declined = !!decRec;
    const decWhy = 'Declared not attending' + (decRec && decRec.why ? ': ' + decRec.why : '');
    // DiveMeets prints international and dual-citizen divers as E. For them
    // the E only marks that they don't displace a U.S. diver: they are always
    // ranked on their placing and advance like any non-displacing diver.
    // Staff decide "rank it / keep as exhibition" for a U.S. diver's E only.
    const exhRule = r.exh ? (st !== 'us' ? 'rank' : look.exh ? look.exh(r) : null) : null; // 'rank' | 'exh' | null
    if (exhRule === 'exh') { d.kind = 'exh'; d.why = 'Exhibition only (staff decision): not ranked'; continue; }
    if (declined && pre) { d.kind = 'declined'; d.why = decWhy; continue; }
    if (pre) {
      d.kind = 'pre';
      d.why = `Already qualified (${pre.sec}); does not take a spot`;
      // Advancers from a qualifier are often added to the list as petitions
      // afterwards; a list pasted after that would skip the very people who
      // earned the spots. Make a person look.
      if (r.exh) d.warn = (d.warn ? d.warn + '; ' : '') + 'Exhibition on the sheet';
      continue;
    }
    rank++;
    // A decline frees a U.S. place only. The diver keeps their actual placing
    // in the count, so nobody behind them (a foreign diver above all) rises
    // into a top-N position they did not earn. CCE ruling (f), Dec 2026:
    // foreign divers are never moved into a qualifying position as a
    // replacement; they advance only on their actual placement.
    if (declined) { d.kind = 'declined'; d.why = decWhy; continue; }
    const jrNoDD = !R.q && R.capJr && jr && ddLow;
    const nonDisp = st !== 'us' || jrNoDD;
    if (!nonDisp) {
      if (us < R.n) { us++; lastUSTotal = r.total; d.adv = true; d.kind = 'place'; d.why = R.q ? `Spot ${us} of ${R.n}` : `U.S. ${R.synchro ? 'team' : 'finalist'} ${us} of ${R.n}`; }
      else if (lastUSTotal != null && Math.abs(r.total - lastUSTotal) < 1e-6) { d.kind = 'tie'; d.why = `Tied with the last U.S. place at ${r.total.toFixed(2)}`; d.warn = 'Tie at the cut: the rulebook decides'; }
      else if (scoreOK) { d.adv = true; d.kind = 'score'; d.why = `Qualifying score ${r.total.toFixed(2)} (needs ${R.score})`; }
      else { d.kind = 'out'; d.why = R.q && R.score != null ? `Outside the top ${R.n}; below ${R.score}` : `Outside the top ${R.n} U.S.`; }
      if (d.adv && ddLow && R.app === '10m' && jr) d.warn = `List DD ${r.dd.toFixed(1)}: junior exception, so all dives from 10-meter with no more than two voluntaries, or meet ${R.dd.toFixed(1)}`;
      else if (d.adv && ddLow) d.warn = R.q ? `List DD ${r.dd.toFixed(1)}; must meet ${R.dd.toFixed(1)} at the championships` : `List DD ${r.dd.toFixed(1)} is below the ${R.dd.toFixed(1)} minimum`;
    } else {
      const within = rank <= R.n;
      const label = st === 'dual' ? 'Dual citizen (U.S. citizen)' : st === 'nonus' ? 'Non-U.S.' : 'Junior below the DD on 10-meter';
      // A declared dual citizen is placed as a U.S. diver would be (non-U.S.
      // divers ahead of them don't push them out), advances, and never takes
      // a U.S. place: the U.S. count carries on behind them.
      const dualIn = st === 'dual' && (within || us < R.n || scoreOK);
      if (st === 'dual' && !dualIn && lastUSTotal != null && Math.abs(r.total - lastUSTotal) < 1e-6) { d.kind = 'tie'; d.why = `${label}: tied with the last U.S. place at ${r.total.toFixed(2)}`; d.warn = 'Tie at the cut: the rulebook decides'; }
      else if (dualIn) { d.adv = true; d.kind = 'extra'; d.why = `${label}, ${advOrd(rank)}: advances and brings in another U.S. ${R.synchro ? 'team' : 'diver'}`; }
      else if (within && st === 'nonus' && (R.capNonUS == null || nNonUS < R.capNonUS)) { nNonUS++; d.adv = true; d.kind = 'extra'; d.why = `${label}, ${advOrd(rank)}: advances${R.capNonUS != null ? `, extra ${nNonUS} of ${R.capNonUS}` : ' without displacing a U.S. diver'}`; }
      else if (within && st === 'us' && jrNoDD && nJr < R.capJr) { nJr++; d.adv = true; d.kind = 'extra'; d.why = `${label} (${r.dd.toFixed(1)} of ${R.dd.toFixed(1)}), ${advOrd(rank)}: extra ${nJr} of ${R.capJr}`; }
      else if (scoreOK && R.q) { d.adv = true; d.kind = 'score'; d.why = `${label}; qualifying score ${r.total.toFixed(2)}`; }
      else { d.kind = 'out'; d.why = within ? `${label}, ${advOrd(rank)}: beyond the ${st === 'nonus' ? R.capNonUS : R.capJr} allowed` : `${label}, outside the top ${R.n}`; }
    }
    if (r.exh && !exhRule) d.warn = (d.warn ? d.warn + '; ' : '') + 'Marked exhibition (E) on the sheet: rank it or keep it as exhibition';
  }
  // A tie on the last place means the people tied with it need a ruling too.
  const ties = out.filter(d => d.kind === 'tie').length;
  if (ties) flags.push(`${ties} tied at the cut line`);
  const warns = out.filter(d => d.warn).length;
  return { rows: out, flags, warns, advancing: out.filter(d => d.adv).length, usIn: us, short: us < R.n };
}
function advCompute(evId) {
  const ev = advFindEvent(evId); if (!ev) return null;
  const res = (advRead().res || {})[evId]; if (!res) return null;
  const R = advRules(ev);
  const look = {
    status: advRowStatus,
    pre: r => r.pair ? null : advPrequalified(advKey(r.name), R.app),
    junior: r => !r.pair && advIsJunior(advKey(r.name)),
  };
  const outs = ((advRead().out || {})[evId]) || {};
  const exhs = ((advRead().exh || {})[evId]) || {};
  look.exh = r => exhs[advRowKey(r)] || null;
  const D = advDecide(res.rows, R, Object.assign({ declined: r => outs[advRowKey(r)] || null }, look));
  // Who is in only because someone ahead declined: compare with no declines.
  if (Object.keys(outs).length) {
    const base = advDecide(res.rows, R, look);
    const gone = res.rows.filter((r, i) => base.rows[i].adv && D.rows[i].kind === 'declined').map(r => r.name);
    D.rows.forEach((d, i) => { if (d.adv && !base.rows[i].adv) { d.repl = true; d.why += ` \u2014 replacement${gone.length ? ' (' + gone.join(', ') + ' declined)' : ''}`; } });
  }
  return { ev, res, R, D, next: advNextEvent(ev) };
}

// ── CONFIRM, PRINT, CSV ───────────────────────────────────────────────
function advBlockers(C) {
  const b = [];
  const A = advRead();
  if (!A.intlAt) b.push('Load the international list (or say there are none) so nobody is counted as U.S. by default.');
  if (C.R.q && !A.list) b.push('Load the qualified list so prequalified divers are not counted toward the top ' + C.R.n + '.');
  if (C.D.flags.length) b.push(...C.D.flags.map(f => f.charAt(0).toUpperCase() + f.slice(1) + '. Settle it before confirming.'));
  if (!C.R.n) b.push('The meet Format has no number advancing for this round.');
  return b;
}
function advConfirm(evId) {
  const C = advCompute(evId); if (!C) return;
  const b = advBlockers(C);
  if (b.length) { toast(b[0], 5000); return; }
  const go = () => {
    advSave(a => {
      a.ok[evId] = { at: new Date().toISOString(), next: C.next ? evName(C.next) : '', names: C.res.rows.filter((r, i) => C.D.rows[i].adv).map(r => r.name) };
    });
    advSyncField(evId);
    advSendDraftOrder(evId, true);
  };
  if (C.D.warns) askConfirm({ title: 'Confirm with warnings?', message: `${C.D.warns} row${C.D.warns === 1 ? ' has' : 's have'} a warning. Confirm only once each has been checked.`, confirmText: 'Confirm', onConfirm: go });
  else go();
}
// What the next round's field in the schedule should be after this list.
// Qualifier -> prelim: the prelim's "advancing in" box = advancers not already
// entered in that prelim on DiveMeets (when the Event CSV is loaded), since
// entered divers are already in the registered count. Prelim -> final: the
// final's field = everyone advancing (can be more than 12 with extras).
function advFieldPlan(evId) {
  const C = advCompute(evId); if (!C || !C.next) return null;
  const adv = C.D.rows.filter(d => d.adv).length;
  if (C.ev.round === 'Qualifier') {
    const H = advHandoff(evId);
    const known = Object.keys(advRead().reg || {}).length > 0;
    const want = known ? H.filter(h => !h.already).length : adv;
    return { ev: C.next, field: 'advanceIn', want, have: advanceInTyped(C.next), adv, entered: known ? H.length - want : null };
  }
  if (C.ev.round === 'Prelim') return { ev: C.next, field: 'final', want: adv, have: Number(C.next.finalDivers || 0), adv };
  return null;
}
function advSyncField(evId, quiet) {
  const P = advFieldPlan(evId); if (!P || P.want === P.have) return;
  const id = P.ev.id;
  upd(st => (st.sessions || []).forEach(se => (se.events || []).forEach(e => {
    if (e.id !== id) return;
    if (P.field === 'advanceIn') e.advanceIn = P.want;
    else { e.projectedDivers = P.want; e.finalDivers = P.want; e.numberOfDivers = P.want; e.autoFinals = false; }
  })));
  if (typeof scheduleSave === 'function') scheduleSave();
  if (!quiet) toast(`${evName(P.ev)}: ${P.field === 'advanceIn' ? '+' + P.want + ' advancing in' : P.want + ' in the final'}; timing updated`);
}
function advFieldHTML(evId) {
  const P = advFieldPlan(evId); if (!P) return '';
  const what = P.field === 'advanceIn'
    ? `${esc(evName(P.ev))}: ${P.adv} going through${P.entered ? `, ${P.entered} already entered there on DiveMeets` : ''}, so <b>+${P.want} advancing in</b>`
    : `${esc(evName(P.ev))}: <b>${P.want} in the final</b>`;
  return P.want === P.have
    ? `<div class="adv-hint">Schedule: ${what}. The schedule already has this.</div>`
    : `<div class="adv-chg">Schedule: ${what}; the schedule has ${P.field === 'advanceIn' ? '+' + P.have : P.have}. <button class="chip" onclick="advSyncField('${evId}')">Update the schedule</button></div>`;
}
function advSetExh(evId, rowKey, v) {
  advSave(a => { a.exh = a.exh || {}; a.exh[evId] = a.exh[evId] || {}; if (v) a.exh[evId][rowKey] = v; else delete a.exh[evId][rowKey]; });
}
// The athlete's answer and the DiveMeets entry, per event and row:
// S.advance.acc[evId][rowKey] = { yes: time accepted, entered: time entered on DiveMeets }.
function advAcc(evId, rk) { return (((advRead().acc || {})[evId]) || {})[rk] || {}; }
function advSetAcc(evId, rk, field, on) {
  advSave(a => { a.acc = a.acc || {}; a.acc[evId] = a.acc[evId] || {}; const x = a.acc[evId][rk] = a.acc[evId][rk] || {};
    if (on) x[field] = new Date().toISOString(); else delete x[field];
    if (!Object.keys(x).length) delete a.acc[evId][rk]; });
}
function advRowKey(r) { return (r.names || [r.name]).map(advKey).join('+'); }
function advDecline(evId, rowKey, on) {
  advSave(a => {
    if (!a.out) a.out = {};
    if (!a.out[evId]) a.out[evId] = {};
    if (on) a.out[evId][rowKey] = { at: new Date().toISOString() };
    else delete a.out[evId][rowKey];
  });
}
function advSetDeclineWhy(evId, rowKey, why) {
  advSave(a => { const o = ((a.out || {})[evId] || {})[rowKey]; if (o) { if (String(why || '').trim()) o.why = String(why).trim(); else delete o.why; } });
}
// Where every confirmed list stands: who is going, who answered, who is
// entered on DiveMeets, and who still needs a call.
function advTracker() {
  const A = advRead();
  return advAllEvents().filter(x => (A.ok || {})[x.ev.id] && (A.res || {})[x.ev.id]).map(x => {
    const C = advCompute(x.ev.id); if (!C) return null;
    const H = advHandoff(x.ev.id);
    const declined = C.res.rows.filter((r, i) => C.D.rows[i].kind === 'declined').map(r => r.name);
    const acc = H.filter(h => h.acc.yes), ent = H.filter(h => h.acc.entered || h.already);
    const waiting = H.filter(h => !h.acc.yes).map(h => h.name + (h.repl ? ' (replacement)' : ''));
    const notEntered = H.filter(h => h.acc.yes && !(h.acc.entered || h.already)).map(h => h.name);
    return { ev: x.ev, next: C.next, going: H.length, acc: acc.length, declined, ent: ent.length, waiting, notEntered };
  }).filter(Boolean);
}
function advTrackerHTML() {
  const T = advTracker(); if (!T.length) return '';
  const lbl = ev => `${ev.style === 'Synchronized' ? 'Synchro ' : ''}${ev.gender} ${ev.apparatus} ${ev.round.toLowerCase()}`;
  return `<div class="adv-trk"><div class="adv-trk-h"><div class="adv-sh">Where each confirmed list stands</div><div class="adv-btns" style="margin:0"><button class="chip" onclick="advCoachSheet()">Coach call sheet</button><button class="chip" onclick="advDeckView()">Deck view (phone)</button></div></div>
    <table class="adv-tbl"><thead><tr><th>Event</th><th>Going</th><th>Accepted</th><th>Not attending</th><th>Entered on DiveMeets</th><th>Still to hear from</th><th>Accepted, not yet entered</th></tr></thead><tbody>
    ${T.map(t => `<tr class="adv-trk-r" onclick="UI.advEv='${t.ev.id}';UI.advMsg=null;render()" title="Open this event">
      <td><b>${esc(lbl(t.ev))}</b></td><td>${t.going}</td><td>${t.acc}</td>
      <td>${t.declined.length}${t.declined.length ? `<div class="adv-club">${esc(t.declined.join(', '))}</div>` : ''}</td>
      <td>${t.ent} of ${t.going}</td>
      <td>${t.waiting.length ? `<span class="adv-need">${t.waiting.length}</span><div class="adv-club">${esc(t.waiting.join(', '))}</div>` : '<span class="adv-acc">none</span>'}</td>
      <td>${t.notEntered.length ? `<span class="adv-need">${t.notEntered.length}</span><div class="adv-club">${esc(t.notEntered.join(', '))}</div>` : '<span class="adv-acc">none</span>'}</td></tr>`).join('')}
    </tbody></table></div>`;
}
// After a list is confirmed, declines change who goes. What to send out now.
function advChanges(evId, C) {
  const ok = (advRead().ok || {})[evId]; if (!ok) return null;
  const now = C.res.rows.filter((r, i) => C.D.rows[i].adv).map(r => r.name);
  return { invite: now.filter(n => !ok.names.includes(n)), withdrawn: ok.names.filter(n => !now.includes(n)) };
}
// ── AFTER CONFIRMATION: DIVEMEETS STEP AND INVITATIONS ────────────────
// DiveMeets names the next event like the entry reports do:
// "Senior Women Platform - Prelim", "Synchronized Men 3m - Prelim".
function advDmEventLabel(ev) {
  if (!ev) return '';
  const app = isPlatform(ev.apparatus) ? 'Platform' : advAppOf(ev);
  const lvl = ev.style === 'Synchronized' ? 'Synchronized' : (/^senior/i.test(ev.level || '') || !ev.level ? 'Senior' : ev.level);
  return `${lvl} ${ev.gender} ${app} - ${ev.round}`;
}
// The post for the coaches' group chat (Mike's WhatsApp wording, Dec 2026):
// one per event, listing everyone going through, numbered as DiveMeets placed them.
const ADV_NOTICE_DEFAULT = "The following athletes have been notified by email that they have qualified for the National Championship in the {eventName} event, given that they meet the advancement criteria:\n\n{list}\n\nAny athlete who does not plan to register for the National Championship must notify us as soon as possible. Athletes have been added to the Qualification List and must pay the registration fee for the event (the late fee has been waived)";
function advNotice(evId) {
  const C = advCompute(evId); if (!C) return '';
  return advFill(advRead().notice || ADV_NOTICE_DEFAULT, advNoticeVars(C));
}
function advSetNotice(v) { advSave(a => { a.notice = v; }); }
// "Women's Platform", "Men's 3-Meter", "Men's Synchronized 3-Meter".
function advEventName(ev) {
  if (!ev) return '';
  const app = isPlatform(ev.apparatus) ? 'Platform' : ev.apparatus;
  return `${ev.gender}'s ${ev.style === 'Synchronized' ? 'Synchronized ' : ''}${app}`;
}
// The results lines for the notice: every diver on the sheet down to the last
// one going through (already-qualified divers above that line included, as on
// Mike's list), minus anyone who declared not attending.
function advNoticeList(C) {
  let last = -1;
  C.D.rows.forEach((d, i) => { if (d.adv) last = i; });
  return C.res.rows.slice(0, last + 1).filter((r, i) => C.D.rows[i].kind !== 'declined').map(r =>
    `${r.exh ? '•' : (r.tie ? 'T' : '') + r.place} ${r.dd.toFixed(2)} ${(r.names || [r.name]).join(' / ')}${r.club ? ' (' + r.club + ')' : ''} ${r.total.toFixed(2)}${r.exh ? ' E' : ''}`).join('\n');
}
function advNoticeVars(C, h) {
  return Object.assign({}, h || {}, { meet: (S.meet && S.meet.name) || '', from: evName(C.ev), eventName: advEventName(C.next || C.ev), list: advNoticeList(C) });
}
function advFill(t, x) { return String(t).replace(/\{(\w+)\}/g, (m, k) => x[k] != null ? x[k] : m); }
// The short reason shown on a bubble; the full reason (d.why) is its tooltip.
function advTag(d) {
  if (d.repl) return 'Replacement';
  if (d.kind === 'place') return /finalist|team/.test(d.why) ? 'Top U.S.' : 'Top ' + (d.why.match(/of (\d+)/) || [])[1];
  if (d.kind === 'score') return 'Score';
  if (d.kind === 'extra') return d.st === 'dual' ? 'Dual citizen' : d.st === 'nonus' ? 'International' : 'Junior DD';
  return '';
}
function advBubble(d) {
  const t = advTag(d); if (!t) return '';
  return `<span class="adv-bub ${d.repl ? 'repl' : d.kind}" title="${esc(d.why)}">${esc(t)}</span>`;
}
// For the Entries panel: who is arriving in this prelim/final from a confirmed
// earlier round, and why. A bubble with the count; hover lists every diver
// with the reason, click opens Advancement.
function advBubbleHTML(ev) {
  if (!ev || !S.advance || !S.advance.ok) return '';
  const lines = [];
  for (const evId of Object.keys(S.advance.ok)) {
    const C = advCompute(evId);
    if (!C || C.next !== ev) continue;
    C.res.rows.forEach((r, i) => { const d = C.D.rows[i]; if (d.adv) lines.push(`${(r.names || [r.name]).join(' / ')}: ${d.why}`); });
  }
  if (!lines.length) return '';
  return `<button class="adv-bub list" title="${esc(lines.join('\n'))}" onclick="openAdvancement()">${lines.length} confirmed · why?</button>`;
}
function advHandoff(evId) {
  const C = advCompute(evId); if (!C) return [];
  const A = advRead(), reg = A.reg || {};
  const nextLbl = advDmEventLabel(C.next);
  return C.res.rows.map((r, i) => ({ r, d: C.D.rows[i] })).filter(x => x.d.adv).flatMap(x => (x.r.names || [x.r.name]).map(n => {
    const k = advKey(n), g = reg[k] || {};
    const already = (g.events || []).includes(nextLbl);
    return { name: n, key: k, first: g.first || n.split(' ')[0], last: g.last || '', dm: g.dm || (A.dmIds || {})[k] || '', team: g.team || x.r.club, coach: g.coach || '',
      rk: advRowKey(x.r), acc: advAcc(evId, advRowKey(x.r)), event: nextLbl, already, repl: !!x.d.repl, tag: advTag(x.d), why: x.d.why };
  }));
}
function advSetDm(key, v) {
  v = String(v || '').trim();
  if (v && !/^\d+$/.test(v)) { toast('A DiveMeets ID is digits only.'); return; }
  advSave(a => { a.dmIds = a.dmIds || {}; if (v) a.dmIds[key] = v; else delete a.dmIds[key]; });
}
function advCopy(text, what) {
  try { navigator.clipboard.writeText(text); toast(what + ' copied'); } catch (e) { toast('Could not copy'); }
}
function advHandoffCsv(evId) {
  const C = advCompute(evId);
  const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const lines = [['DiveMeets ID', 'Diver', 'Team', 'Event', 'Already entered', 'Replacement', 'Coach', 'Why'].join(',')];
  advHandoff(evId).forEach(h => lines.push([h.dm, h.name, h.team, h.event, h.already ? 'Yes' : '', h.repl ? 'Yes' : '', h.coach, h.why].map(q).join(',')));
  const blob = new Blob([lines.join('\n')], { type: 'text/csv' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'advancers-' + String(evName(C.ev)).replace(/[^A-Za-z0-9]+/g, '-').toLowerCase() + '.csv'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function advHandoffHTML(evId) {
  const H = advHandoff(evId); if (!H.length) return '';
  const missing = H.filter(h => !h.dm).length;
  return `<div class="adv-hand">
    ${advFieldHTML(evId)}
    <div class="adv-sh">Enter them on DiveMeets</div>
    <div class="adv-hint">For each: type the DiveMeets ID, pick <b>${esc(H[0].event)}</b>, confirm. ${missing ? `<span class="adv-need">${missing} without a DiveMeets ID: drop the Event CSV in step 3.</span>` : ''}</div>
    <table class="adv-tbl"><thead><tr><th>DiveMeets ID</th><th>Diver</th><th>Event</th><th>Coach</th><th>Accepted</th><th>Entered on DiveMeets</th></tr></thead><tbody>
    ${H.map((h, i) => `<tr><td>${h.dm ? `<button class="chip" title="Copy" onclick="advCopy('${esc(h.dm)}','ID')">${esc(h.dm)}</button>` : `<input class="vol-in adv-dmin" inputmode="numeric" placeholder="Type ID" title="Not on the DiveMeets reports loaded: type the ID from the athlete's DiveMeets profile" onchange="advSetDm(${esc(JSON.stringify(h.key))},this.value)"/>`}</td>
      <td><b>${esc(h.name)}</b> ${h.tag ? `<span class="adv-bub ${h.repl ? 'repl' : ''}" title="${esc(h.why)}">${esc(h.tag)}</span>` : ''}<div class="adv-club">${esc(h.team)}</div></td>
      <td>${esc(h.event)}${h.already ? '<div class="adv-hint">already entered</div>' : ''}</td>
      <td>${esc(h.coach)}</td>
      <td><input type="checkbox" ${h.acc.yes ? 'checked' : ''} onchange="advSetAcc('${evId}',${esc(JSON.stringify(h.rk))},'yes',this.checked)"/></td>
      <td><input type="checkbox" ${h.acc.entered || h.already ? 'checked' : ''} ${h.already ? 'disabled title="Already entered in that event on the DiveMeets report"' : ''} onchange="advSetAcc('${evId}',${esc(JSON.stringify(h.rk))},'entered',this.checked)"/></td></tr>`).join('')}
    </tbody></table>
    <div class="adv-btns"><button class="chip" onclick="advCopy(${esc(JSON.stringify(H.map(h => h.dm).filter(Boolean).join('\n')))},'IDs')">Copy all IDs</button><button class="chip" onclick="advCopy(advNotice('${evId}'),'Group-chat post')" title="The coaches' group-chat post with the results lines filled in">Copy group-chat post</button><button class="chip" onclick="advHandoffCsv('${evId}')">Download list (CSV)</button></div>
    <details class="adv-redrop"><summary>Group-chat post wording</summary>
      <div class="adv-hint">{list} fills in the results lines down to the last diver going through; {eventName} {meet} {from}</div>
      <textarea class="adv-ta" style="min-height:150px" onchange="advSetNotice(this.value)">${esc(advRead().notice || ADV_NOTICE_DEFAULT)}</textarea>
    </details>
  </div>`;
}
function advUnconfirm(evId) { advSave(a => { delete a.ok[evId]; }); }
function advClearResults(evId) {
  askConfirm({ title: 'Remove these results?', message: 'The sheet and any confirmation for this event are removed. You can undo with Cmd+Z.', confirmText: 'Remove', danger: true,
    onConfirm: () => advSave(a => { delete a.res[evId]; delete a.ok[evId]; }) });
}
function advCsv(evId) {
  const C = advCompute(evId); if (!C) return;
  const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const lines = [['Event', 'Place', 'Diver', 'Club', 'DD', 'Total', 'Status', 'Advances', 'Reason', 'Check'].join(',')];
  C.res.rows.forEach((r, i) => { const d = C.D.rows[i]; lines.push([evName(C.ev), r.exh ? 'E' : r.place, r.name, r.club, r.dd.toFixed(2), r.total.toFixed(2), ADV_ST_L[d.st], d.adv ? (d.repl ? 'Yes (replacement)' : 'Yes') : d.kind === 'pre' ? 'Already qualified' : d.kind === 'tie' ? 'Tie' : d.kind === 'declined' ? 'Not attending' : 'No', d.why, d.warn].map(q).join(',')); });
  const blob = new Blob([lines.join('\n')], { type: 'text/csv' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
  a.download = `advancement-${String(evName(C.ev)).replace(/[^A-Za-z0-9]+/g, '-').toLowerCase()}.csv`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function advPrint(evId) {
  const C = advCompute(evId); if (!C) return;
  const e = esc, ok = (advRead().ok || {})[evId];
  const adv = C.res.rows.map((r, i) => ({ r, d: C.D.rows[i] })).filter(x => x.d.adv);
  const title = (S.meet && S.meet.name) || 'USA Diving';
  const body = `<h1>${e(title)}</h1><h2>${e(evName(C.ev))}: advancing to ${e(C.next ? evName(C.next) : 'the next round')}</h2>
    <p class="sub">From ${e(C.res.file)}${C.res.meet ? ', ' + e(C.res.meet) : ''}. ${ok ? 'Confirmed ' + e(new Date(ok.at).toLocaleString()) + '.' : '<b>Not yet confirmed.</b>'}</p>
    <table><thead><tr><th>Place</th><th>Diver</th><th>Club</th><th>Total</th><th>Reason</th></tr></thead><tbody>
    ${adv.map(x => `<tr><td>${x.r.exh ? 'E' : x.r.place}</td><td>${e(x.r.name)}</td><td>${e(x.r.club)}</td><td>${x.r.total.toFixed(2)}</td><td>${e(x.d.why)}${x.d.warn ? `<br><i>${e(x.d.warn)}</i>` : ''}</td></tr>`).join('')}
    </tbody></table><p class="sub">${adv.length} advancing. Rules from the meet Format: ${C.R.q ? `top ${C.R.n}${C.R.score != null ? ` or ${C.R.score}` : ''}, prequalified divers skipped` : `${C.R.n} U.S. finalists${C.R.capNonUS ? `, up to ${C.R.capNonUS} non-U.S.` : ''}${C.R.capJr ? `, up to ${C.R.capJr} juniors below the DD` : ''}, declared dual citizens added`}.</p>`;
  const css = 'body{font:12px/1.4 Arial,sans-serif;color:#000;margin:24px}h1{font-size:16px;margin:0}h2{font-size:14px;margin:4px 0 8px}.sub{color:#333;margin:6px 0}table{border-collapse:collapse;width:100%;margin-top:8px}th,td{border:1px solid #999;padding:4px 6px;text-align:left;vertical-align:top}th{background:#eee}.np{position:fixed;top:10px;right:10px}@media print{.np{display:none}}';
  const w = window.open('', '_blank'); if (!w) { toast('Allow pop-ups to print'); return; }
  w.document.write(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${e(evName(C.ev))} advancement</title><style>${css}</style></head><body><button class="np" onclick="window.print()">Print</button>${body}</body></html>`);
  w.document.close();
}

// ── THE PANEL ─────────────────────────────────────────────────────────
const ADV_ST_L = { us: 'U.S.', nonus: 'Non-U.S.', dual: 'Dual (declared other)' };
function openAdvancement(evId) {
  UI.barMenu = false;
  UI.modal = 'advance';
  if (evId) UI.advEv = evId;
  UI.advMsg = null;
  render();
}
// Once the setup is in, it shrinks to one line: the meet's job from here on
// is dropping results, so the events and their lists get the room.
function advSetupStripHTML() {
  const A = advRead(), L = A.list;
  const nIntl = Object.values(A.status || {}).filter(v => v !== 'us').length;
  const counting = (L.sections || []).filter(x => x.counts).length;
  return `<div class="adv-strip">
    <span class="adv-strip-t">Setup</span>
    <span><b>${L.athletes.length}</b> on the qualified list <span class="adv-hint">(${counting} of ${(L.sections || []).length} sections count)</span></span>
    <span><b>${nIntl}</b> non-U.S. or dual</span>
    <span>${A.agesAt ? `<b>${Object.keys(A.ages || {}).length}</b> divers with IDs and ages` : '<span class="adv-need">No DiveMeets reports</span>'}</span>
    <span class="adv-strip-b"><button class="chip" onclick="advDeckView()">Deck view</button><button class="chip" onclick="UI.advSetupOpen=true;render()">Edit setup</button><button class="chip" title="Everything loaded here in one file, for a colleague or next season." onclick="advSaveBundle()">Save setup file</button></span>
  </div>`;
}
function advSetupHTML() {
  const A = advRead(), L = A.list;
  const listLine = L
    ? `<b>${L.athletes.length}</b> athletes, loaded ${esc(new Date(L.at).toLocaleString())}`
    : '<span class="adv-need">Not loaded</span>';
  const secs = L ? (L.sections || []).map(s => `<label class="adv-sec"><input type="checkbox" ${s.counts ? 'checked' : ''} onchange="advSetSectionCounts(${esc(JSON.stringify(s.name))},this.checked)"/> ${esc(s.name)} <span>${L.athletes.filter(a => a.sec === s.name).length}</span></label>`).join('') : '';
  const nIntl = Object.values(A.status || {}).filter(v => v !== 'us').length;
  const intlLine = A.intlAt ? `<b>${nIntl}</b> non-U.S. or dual, loaded ${esc(new Date(A.intlAt).toLocaleString())}` : '<span class="adv-need">Not loaded</span>';
  return `<div class="adv-setup">
    <div class="adv-step"><div class="adv-sh">1 · Qualified list</div><div class="adv-sl">${listLine}</div>
      ${secs ? `<div class="adv-hint">Ticked sections count as already qualified: those divers may dive the qualifier but never take a spot.</div><div class="adv-secs">${secs}</div>` : ''}
      ${UI.advPaste != null ? `<textarea class="adv-ta" id="adv-list-ta" onpaste="advListPaste(event)" placeholder="On the DiveMeets qualification list page in your browser: Ctrl+A (Cmd+A), Ctrl+C, then paste here. It is read as soon as you paste. A saved copy of the page (.html) can also be dropped in the drop zone."></textarea>
        <div class="adv-btns"><button class="btn btn-p btn-sm" onclick="advLoadList(document.getElementById('adv-list-ta').value)">Read the list</button><button class="btn btn-sm" onclick="UI.advPaste=null;render()">Cancel</button></div>`
        : `<button class="chip" onclick="UI.advPaste='';render()">${L ? 'Replace' : 'Paste the list'}…</button>`}
    </div>
    <div class="adv-step"><div class="adv-sh">2 · International and dual citizens</div><div class="adv-sl">${intlLine}</div>
      ${UI.advIntlPaste != null ? `<textarea class="adv-ta" id="adv-intl-ta" placeholder="One athlete per line. After a tab: the country, or &quot;dual&quot; / &quot;Puerto Rico&quot; for a declared dual citizen."></textarea>
        <div class="adv-btns"><button class="btn btn-p btn-sm" onclick="advLoadIntl(document.getElementById('adv-intl-ta').value)">Read the list</button><button class="btn btn-sm" onclick="UI.advIntlPaste=null;render()">Cancel</button></div>`
        : `<div class="adv-btns"><button class="chip" onclick="UI.advIntlPaste='';render()">${A.intlAt ? 'Add more' : 'Paste the list'}…</button>${A.intlAt ? '' : `<button class="chip" onclick="advNoIntl()">There are none</button>`}</div>`}
      <div class="adv-hint">Any diver can also be changed on the results below.</div>
    </div>
    <div class="adv-step"><div class="adv-sh">3 · DiveMeets reports (ages, IDs, coaches)</div>
      <div class="adv-sl">${A.agesAt ? `<b>${Object.keys(A.ages || {}).length}</b> divers, loaded ${esc(new Date(A.agesAt).toLocaleString())}` : 'Not loaded: juniors are taken from the Junior HP Squad list'}</div>
      <div class="adv-hint">Drop the Event CSV and Diver Coach of Record reports (or a setup file) in the drop zone below: they give DiveMeets IDs, coaches and ages. Email reports are not used. Junior = AQUA age ${ADV_JUNIOR_MAX_AGE} or under (meet year minus birth year, from membership by the CSV's member number).</div>
    </div>
  </div>`;
}
function advEventHTML(evId) {
  const ev = advFindEvent(evId);
  if (!ev) return `<div class="adv-hint" style="padding:30px;text-align:center">Choose an event above.</div>`;
  const next = advNextEvent(ev);
  const res = (advRead().res || {})[evId];
  const drop = `<div class="ann-dz adv-dz" ondragover="annDragOver(event)" ondragleave="annDragLeave(event)" ondrop="advDrop(event,'${evId}')">
      <div style="font-weight:700;color:var(--navy)">${UI.advBusy ? 'Reading…' : `Drop the DiveMeets results PDF for ${esc(evName(ev))}`}</div>
      <div class="adv-hint">The Event Results printout. One event per file.</div>
      <div class="adv-btns adv-btns-c"><button class="chip" onclick="this.nextElementSibling.click()">Choose file…</button><input type="file" accept="application/pdf,.pdf" style="display:none" onchange="advPick(this,'${evId}')"/></div>
    </div>`;
  if (!res) return advWatchHTML(evId) + drop.replace('Drop the DiveMeets results PDF for', (advRead().start || {})[evId] ? 'Drop the results PDF for' : 'Drop the results PDF, or the start list, for').replace('The Event Results printout. One event per file.', 'The Event Results printout, or the dive order (start list) for a watch list before results. One event per file.');
  const C = advCompute(evId);
  const ok = (advRead().ok || {})[evId];
  const blockers = advBlockers(C);
  const rows = C.res.rows.map((r, i) => {
    const d = C.D.rows[i];
    const key = r.pair ? null : advKey(r.name);
    const sel = key ? `<select class="adv-st" onchange="advSetStatus('${key}',this.value)" ${ok ? 'disabled' : ''}>${Object.entries(ADV_ST_L).map(([k, l]) => `<option value="${k}" ${d.st === k ? 'selected' : ''}>${l}</option>`).join('')}</select>` : esc(ADV_ST_L[d.st]);
    const rk = advRowKey(r);
    const canOut = d.adv || d.kind === 'declined' || d.kind === 'tie';
    const acc = advAcc(evId, rk);
    const accBtn = d.adv ? (acc.yes
      ? `<span class="adv-acc">Accepted ✓</span> <button class="vol-mini" title="Undo accepted" onclick="advSetAcc('${evId}',${esc(JSON.stringify(rk))},'yes',false)">Undo</button>`
      : `<button class="vol-mini adv-yes" title="The athlete accepted the spot" onclick="advSetAcc('${evId}',${esc(JSON.stringify(rk))},'yes',true)">Accepted</button>`) : '';
    const outBtn0 = canOut && !acc.yes ? `<button class="vol-mini" title="${d.kind === 'declined' ? 'Undo: attending after all' : 'Declares not attending: the next eligible diver moves up'}" onclick="advDecline('${evId}',${esc(JSON.stringify(rk))},${d.kind === 'declined' ? 'false' : 'true'})">${d.kind === 'declined' ? 'Undo' : 'Not attending'}</button>` : '';
    const outBtn = `<div class="adv-act">${accBtn}${outBtn0}</div>`;
    // Petition listing: say so, and let staff mark a real pre-meet petition.
    const C0 = C, app0 = C0 && C0.R.app, k0 = advKey(r.name);
    const pet = C0 && C0.R.q && !r.pair && app0 && advPetitionListed(k0, app0) && d.st === 'us';
    const petHTML = !pet ? '' : advPrePet(k0, app0)
      ? `<div class="adv-hint">On Approved Petitions; marked as a pre-meet petition. <button class="vol-mini" onclick="advSetPrePet(${esc(JSON.stringify(k0))},'${app0}',false)">Undo</button></div>`
      : `<div class="adv-hint">On Approved Petitions, so counted as earning a spot here (added after the qualifier). <button class="vol-mini" title="Only if this athlete was petitioned in before the qualifier: then they don't take a spot" onclick="advSetPrePet(${esc(JSON.stringify(k0))},'${app0}',true)">It was a pre-meet petition</button></div>`;
    const decHTML = d.kind !== 'declined' ? '' : `<div style="margin-top:3px"><input class="vol-in adv-why" placeholder="Reason (optional), e.g. injured, not travelling" value="${esc((((advRead().out || {})[evId] || {})[rk] || {}).why || '')}" onchange="advSetDeclineWhy('${evId}',${esc(JSON.stringify(rk))},this.value)"/></div>`;
    const exhV = r.exh ? (((advRead().exh || {})[evId]) || {})[rk] : null;
    const exhHTML = !r.exh || ok ? '' : d.st !== 'us' ? `<div class="adv-hint">E on the sheet: ${d.st === 'dual' ? 'dual citizen' : 'international'}, ranked on placing.</div>` : exhV
      ? `<div class="adv-hint">${exhV === 'rank' ? 'E on the sheet; ranked by staff decision.' : ''} <button class="vol-mini" onclick="advSetExh('${evId}',${esc(JSON.stringify(rk))},null)">Undo</button></div>`
      : `<div class="adv-btns" style="margin-top:3px"><button class="vol-mini" onclick="advSetExh('${evId}',${esc(JSON.stringify(rk))},'rank')">Rank it</button><button class="vol-mini" onclick="advSetExh('${evId}',${esc(JSON.stringify(rk))},'exh')">Keep as exhibition</button></div>`;
    const cls = d.adv ? (d.repl ? 'in repl' : 'in') : d.kind === 'pre' ? 'pre' : d.kind === 'tie' ? 'tie' : 'outr';
    return `<tr class="adv-r ${cls}"><td>${r.exh ? 'E' : r.place}</td><td><b>${esc(r.name)}</b><div class="adv-club">${esc(r.club)}</div></td><td>${r.dd.toFixed(1)}</td><td>${r.total.toFixed(2)}</td><td>${sel}${d.jr ? `<div style="margin-top:3px"><span class="adv-tag" style="white-space:nowrap">${advAgeOf(advKey(r.name)) != null ? 'AQUA ' + advAgeOf(advKey(r.name)) + (advAgeRec(advKey(r.name)).src === 'csv' ? '?' : '') : 'Jr HPS'}</span></div>` : ''}</td>
      <td><span class="adv-res">${d.adv ? (acc.yes ? 'Accepted' : d.repl ? 'Invited' : 'Advances') : d.kind === 'pre' ? 'Already in' : d.kind === 'tie' ? 'Tie' : d.kind === 'declined' ? 'Not attending' : d.kind === 'exh' ? 'Exhibition' : 'Out'}</span> ${advBubble(d)} ${esc(d.why)}${d.warn ? `<div class="adv-warn">${esc(d.warn)}</div>` : ''}${decHTML}${exhHTML}${petHTML}</td><td>${outBtn}</td></tr>`;
  }).join('');
  const R = C.R;
  const rule = R.q ? `Top ${R.n}${R.score != null ? ` or a score of ${R.score}` : ''}; prequalified divers skipped; internationals do not displace a U.S. diver.`
    : `${R.n} U.S. ${R.synchro ? 'teams' : 'divers'}; declared dual citizens added without a cap${R.capNonUS ? `; up to ${R.capNonUS} non-U.S.` : ''}${R.capJr ? `; up to ${R.capJr} juniors below the ${R.dd} DD` : ''}.`;
  return `<div class="adv-head">
      <div><b>${C.D.advancing}</b> advance to <b>${esc(next ? evName(next) : 'the next round')}</b>${C.D.short ? ` <span class="adv-warn">only ${C.D.usIn} U.S. on the sheet</span>` : ''}
        <div class="adv-hint">${esc(rule)} From the meet Format. Sheet: ${esc(res.file)}${res.meet ? ', ' + esc(res.meet) : ''}.</div></div>
      <span style="flex:1"></span>
      <button class="chip" onclick="advPrint('${evId}')">Print</button><button class="chip" onclick="advCsv('${evId}')">CSV</button>
      <button class="chip" onclick="advClearResults('${evId}')">Remove sheet</button>
      ${ok ? `<span class="adv-ok">Confirmed ${esc(new Date(ok.at).toLocaleString())}</span><button class="chip" onclick="advUnconfirm('${evId}')">Reopen</button>`
        : `<button class="btn btn-p btn-sm" ${blockers.length ? 'disabled' : ''} onclick="advConfirm('${evId}')">Confirm list</button>`}
    </div>
    ${(() => { const ch = advChanges(evId, C); return ch && (ch.invite.length || ch.withdrawn.length) ? `<div class="adv-block adv-chg"><b>Changed since confirmed.</b>${ch.withdrawn.length ? ` Not going: ${esc(ch.withdrawn.join(', '))}.` : ''}${ch.invite.length ? ` <b>Invite: ${esc(ch.invite.join(', '))}.</b>` : ''} <button class="chip" onclick="advConfirm('${evId}')">Confirm the new list</button></div>` : ''; })()}
    ${(res.unranked || []).length ? `<div class="adv-unr"><b>Not ranked on the sheet:</b> ${res.unranked.map(u => esc(u.name) + ' (' + esc(u.mark) + ')').join(', ')}. They are left out of advancement.</div>` : ''}
    ${blockers.length && !ok ? `<div class="adv-block">${blockers.map(b => `<div>${esc(b)}</div>`).join('')}</div>` : ''}
    <table class="adv-tbl"><thead><tr><th>Place</th><th>Diver</th><th>DD</th><th>Total</th><th>Status</th><th>Result</th><th></th></tr></thead><tbody>${rows}</tbody></table>
    ${ok ? advHandoffHTML(evId) + advFinalOrderHTML(evId) : `<details class="adv-redrop"><summary>Drop a newer sheet</summary>${drop}</details>`}`;
}
function renderAdvModal() {
  const evs = advAllEvents();
  if (!UI.advEv || !evs.some(x => x.ev.id === UI.advEv)) UI.advEv = evs[0] ? evs[0].ev.id : null;
  const A = advRead();
  const chip = x => {
    const has = (A.res || {})[x.ev.id], ok = (A.ok || {})[x.ev.id], sl = !has && (A.start || {})[x.ev.id];
    const lbl = `${x.ev.style === 'Synchronized' ? 'Synchro ' : ''}${x.ev.gender} ${x.ev.apparatus}`;
    const Cx = has ? advCompute(x.ev.id) : null;
    const flag = Cx && (Cx.D.rows.some(d => d.kind === 'tie') || (has.unranked || []).length);
    return `<button class="evf-chip ${UI.advEv === x.ev.id ? 'on' : ''} ${ok ? 'adv-done' : has ? 'adv-has' : ''}" onclick="UI.advEv='${x.ev.id}';UI.advMsg=null;render()" title="${esc(evName(x.ev))} \u2192 ${esc(evName(x.next))}${ok ? ' (confirmed)' : has ? ' (results loaded)' : ''}">${esc(lbl)}${ok ? ' ✓' : has ? ' •' : sl ? ' <span class="adv-sl-m" title="Start list loaded: watch list">◦</span>' : ''}${flag ? ' <span class="adv-flag" title="Tie at the cut, or a DQ/scratch on the sheet">!</span>' : ''}</button>`;
  };
  const group = (round, label) => { const g = evs.filter(x => x.ev.round === round); return g.length ? `<div class="adv-evrow"><span class="adv-evlbl">${label}</span>${g.map(chip).join('')}</div>` : ''; };
  const ready = !!(A.list && A.intlAt);
  const setup = ready && !UI.advSetupOpen ? advSetupStripHTML() : advSetupHTML() + (ready ? `<div class="adv-btns" style="justify-content:flex-end;margin-top:-4px"><button class="chip" onclick="UI.advSetupOpen=false;render()">Done with setup</button></div>` : '');
  const msg = UI.advMsg ? `<div class="hours-note ${UI.advMsg.bad ? 'bad' : ''}">${UI.advMsg.lines.map(esc).join('<br>')}</div>` : '';
  const body = !fmt()
    ? `<p class="adv-hint">Add a meet Format first. Advancement uses its numbers (top N, qualifying scores, finalists, extras).</p><button class="btn" onclick="openFormat()">Open Format</button>`
    : !evs.length ? `<p class="adv-hint">No qualifier or prelim on this schedule feeds another round yet.</p>`
    : `${setup}${msg}<div class="ann-dz adv-dz adv-dzall ${ready ? 'big' : ''}" ondragover="annDragOver(event)" ondragleave="annDragLeave(event)" ondrop="advDropMany(event)"><div class="adv-dzt"><b>${UI.advBusy ? 'Reading…' : 'Drop DiveMeets results PDFs here'}</b><div class="adv-hint">One or many at once; each goes to its event. A start list (dive order) dropped before the results gives that event a watch list. DiveMeets CSV reports and setup files can be dropped here too.</div></div><div class="adv-dzb"><button class="chip" onclick="this.nextElementSibling.click()">Choose files…</button><input type="file" accept="application/pdf,.pdf,.csv,.json,.html,.htm" multiple style="display:none" onchange="advDropAny(this.files);this.value=''"/></div></div>${advLogHTML()}${advTrackerHTML()}<div class="adv-evs">${group('Qualifier', 'Qualifier \u2192 prelim')}${group('Prelim', 'Prelim \u2192 final')}</div>${advEventHTML(UI.advEv)}`;
  return `<div class="modal modal-xl adv-modal" onclick="event.stopPropagation()">
    <div class="modal-hd"><div><span class="modal-title">Advancement</span><div class="adv-hint">Drop the official results; get who advances under the meet's rules, with a reason for every name. A person confirms each list.</div></div>
      <button class="modal-close" aria-label="Close" onclick="UI.modal=null;render()">×</button></div>
    <div class="modal-body adv-body">${body}</div>
    <div class="modal-foot"><button class="btn btn-p" onclick="UI.modal=null;render()">Done</button></div>
  </div>`;
}
