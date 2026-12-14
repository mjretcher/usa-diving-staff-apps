/* DiveMeets results PDFs: read them in the browser.
 *
 *   DMPDF.read(file)  ->  Promise<{ kind, meet, year, events, problems }>
 *
 * Two printouts are understood:
 *   Event Results           one event, one round: place, diver (club), D.D., total
 *   Event Detailed Results  one or more events: place, score, diver (club abbreviation), order,
 *                           then every dive: number, D.D., height, each judge, net, score
 * events: [{ title, round, rows: [{ place, exh, tie, name, names, club, dd, total, round, carry, order, dives }] }]
 * dives:  [{ n, dive, dd, height, judges: ['8.5', ...], net, score, run }]
 *
 * Every detailed row is checked: the dives must add up to the round, and each dive's score
 * must be net x D.D. Anything that does not is listed in problems and is not saved.
 * pdf.js 3.11.174 is vendored under shared/vendor/pdfjs and loaded only when a PDF is dropped.
 */
(function () {
  const here = (document.currentScript && document.currentScript.src) || '';
  const base = here ? here.replace(/[^/]*$/, '') : '../shared/';
  let _lib = null;
  function lib() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    return _lib || (_lib = new Promise((ok, bad) => {
      const s = document.createElement('script'); s.src = base + 'vendor/pdfjs/pdf.min.js';
      s.onload = () => { try { window.pdfjsLib.GlobalWorkerOptions.workerSrc = base + 'vendor/pdfjs/pdf.worker.min.js'; } catch (e) { } ok(window.pdfjsLib); };
      s.onerror = () => { _lib = null; bad(new Error('The PDF reader did not load.')); };
      document.head.appendChild(s);
    }));
  }

  // Text lines, top to bottom, words left to right.
  function linesFromItems(items) {
    const its = items.filter(i => String(i.str || '').trim()).sort((a, b) => a.y - b.y || a.x - b.x);
    const out = []; let cur = null;
    for (const it of its) { if (!cur || Math.abs(it.y - cur.y) > 3) { cur = { y: it.y, parts: [] }; out.push(cur); } cur.parts.push(it); }
    return out.map(l => l.parts.sort((a, b) => a.x - b.x).map(p => String(p.str).trim()).join(' ').replace(/\s+/g, ' ').trim());
  }
  async function lines(buf) {
    const L = await lib();
    const doc = await L.getDocument({ data: new Uint8Array(buf) }).promise;
    let out = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p); const vp = page.getViewport({ scale: 1 });
      const tc = await page.getTextContent();
      out = out.concat(linesFromItems(tc.items.map(i => ({ str: i.str, x: i.transform[4], y: vp.height - i.transform[5] }))));
    }
    try { doc.destroy(); } catch (e) { }
    return out;
  }

  const r2 = (v) => Math.round(v * 100) / 100;
  const ROUND = (s) => /semi/i.test(s) ? 'Semifinal' : /prelim/i.test(s) ? 'Prelim' : /final/i.test(s) ? 'Final' : /qualif/i.test(s) ? 'Qualifier' : s;
  function meetOf(t) { return String(t || '').replace(/\(\s*\d{1,2}\/\d{1,2}\/\d{2,4}.*$/, '').trim(); }
  // "Ana Smith (Club A) / Bo Lee (Club B)" -> people
  function people(s) {
    const parts = String(s).split(/\s+\/\s+|\s+-\s+(?=[A-Z][a-z])/);
    return parts.map(p => { const m = p.match(/^(.*?)\s*\(([^)]*)\)\s*$/); return m ? { name: m[1].trim(), club: m[2].trim() } : { name: p.trim(), club: '' }; });
  }

  // ---- Event Detailed Results ----
  function parseDetailed(L) {
    const problems = [], events = []; let meet = '', ev = null, cur = null;
    for (const t of L) {
      if (!meet && /^\d{4}\s/.test(t)) meet = meetOf(t);
      let m = t.match(/^\(\s*\d+\s*\)\s+(.+?)\s+(Prelim(?:inary|s)?|Semi-?\s?finals?|Finals?)\s*$/i);
      if (m) {
        const title = m[1].trim(), round = ROUND(m[2]);
        ev = events.find(e => e.title === title && e.round === round) || null;
        if (!ev) { ev = { title, round, rows: [] }; events.push(ev); }
        cur = null; continue;
      }
      m = t.match(/^(T?\d{1,3}|-|E)\s+(\d{1,4}\.\d{1,2})\s+(.+?)\s+(\d{1,3})$/);
      if (m && ev && /\(/.test(m[3])) {
        const ps = people(m[3]);
        cur = { place: /^\d+$/.test(m[1]) ? +m[1] : /^T\d/.test(m[1]) ? +m[1].slice(1) : null, tie: /^T/.test(m[1]), exh: m[1] === '-' || m[1] === 'E',
          name: ps.map(p => p.name).join(' / '), names: ps.map(p => p.name), club: [...new Set(ps.map(p => p.club).filter(Boolean))].join(' / '), abbr: true,
          total: +m[2], order: +m[4], dives: [] };
        ev.rows.push(cur); continue;
      }
      m = t.match(/^(\d{1,2})\s+(\d{3,4}[A-D])\s+(\d\.\d)\s+(\d+(?:\.\d)?)\s*[mM]\s+(.+)$/);
      if (m && cur) {
        const toks = m[5].split(/\s+/);
        if (toks.length < 5) { problems.push(`${ev.title} ${ev.round}: could not read a dive line for ${cur.name}: "${t}"`); continue; }
        const [, net, score, run, rp] = toks.slice(-5);
        const judges = toks.slice(0, -5).map(j => (j === '10.' ? '10.0' : j));
        cur.dives.push({ n: +m[1], dive: m[2], dd: +m[3], height: m[4] + 'm', judges, net: +net, score: +score, run: +run, rplace: rp });
      }
    }
    for (const e of events) for (const r of e.rows) {
      const sum = r2(r.dives.reduce((t, d) => t + d.score, 0));
      r.round = r.dives.length ? sum : null; r.dd = r2(r.dives.reduce((t, d) => t + d.dd, 0));
      r.carry = r.dives.length ? r2(r.total - sum) : null;
      if (!r.dives.length) problems.push(`${e.title} ${e.round}: no dives read for ${r.name}.`);
      r.dives.forEach(d => { if (Math.abs(r2(d.net * d.dd) - d.score) > 0.011) problems.push(`${e.title} ${e.round}: ${r.name} dive ${d.n} (${d.dive}) score ${d.score} is not net ${d.net} x D.D. ${d.dd}.`); });
      const last = r.dives.slice().reverse().find(d => d.run > 0); // a withdrawn diver's remaining dives print 0.00
      if (last && Math.abs(last.run - r.total) > 0.011 && Math.abs(last.run - sum) > 0.011) problems.push(`${e.title} ${e.round}: ${r.name}'s dives end at ${last.run}, not the score ${r.total}.`);
    }
    return { kind: 'detailed', meet, events, problems };
  }

  // ---- Event Results (summary) ----
  const ROW = /^(T?\d{1,3}|-|–)\s+(\S.*?)\s+(\d{1,2}\.\d{1,2})\s+((?:\d{1,4}\.\d{1,2}\s+)*\d{1,4}\.\d{1,2})(?:\s+([A-Z]{1,3}))?$/;
  function parseSummary(L) {
    const problems = [], rows = []; let meet = '', title = '', inTable = false, cols = [];
    for (const t of L) {
      if (!meet && /^\d{4}\s.+/.test(t) && !/Event\s*:/i.test(t)) meet = meetOf(t);
      const em = t.match(/\bEvent\s*:\s*(.+)$/i);
      if (em) { if (title && rows.length) { problems.push('This printout holds more than one event. Print each event on its own.'); break; } title = em[1].trim(); continue; }
      if (/^Place\s+Diver/i.test(t)) { inTable = true; cols = t.split(/\s+/).slice(2); continue; }
      if (!inTable || /^(www\.|Page\b|Meet Sponsored|USA DIVING$)/i.test(t)) continue;
      const m = t.match(ROW);
      if (!m) { const um = t.match(/^(?:T?\d{1,3}|-|–)?\s*([A-Za-z].*?)\s+(DQ|SCR|WD|DNS|DNF|Scratch(?:ed)?|Withdr\w*)\b/i);
        if (um) { const ps = people(um[1]); rows.push({ place: null, mark: um[2].toUpperCase(), exh: false, name: ps.map(p => p.name).join(' / '), names: ps.map(p => p.name), club: ps.map(p => p.club).filter(Boolean).join(' / '), dd: null, total: null, round: null }); }
        else if (/^(T?\d{1,3}|-)\s+[A-Za-z]/.test(t)) problems.push(`Could not read the line "${t}".`);
        continue; }
      const ps = people(m[2]); const nums = m[4].trim().split(/\s+/).map(Number);
      const total = nums[nums.length - 1];
      // Round columns print the running total after each round (Preliminary, Final ...), then Total.
      // The round's own score is the last running total minus the one before it.
      const run = nums.slice(0, -1);
      const round = !run.length ? total : run.length === 1 ? run[0] : r2(run[run.length - 1] - run[run.length - 2]);
      rows.push({ place: /^T?\d/.test(m[1]) ? +String(m[1]).replace(/^T/, '') : null, tie: /^T/.test(m[1]), exh: m[1] === '-' || m[1] === '–' || m[5] === 'E',
        name: ps.map(p => p.name).join(' / '), names: ps.map(p => p.name), club: [...new Set(ps.map(p => p.club).filter(Boolean))].join(' / '), dd: +m[3], total, round, carry: r2(total - round), nums });
    }
    if (!title) problems.push('No "Event :" line was found.');
    const rm = title.match(/\(([^)]+)\)\s*$/);
    const ev = { title: title.replace(/\s*\([^)]*\)\s*$/, '').trim(), round: rm ? ROUND(rm[1]) : 'Final', rows };
    const placed = rows.filter(r => r.place != null);
    placed.forEach((r, i) => { if (i && r.place !== placed[i - 1].place && r.place !== i + 1) problems.push(`${ev.title}: place ${r.place} follows place ${placed[i - 1].place}. A diver line was missed.`); });
    return { kind: 'summary', meet, events: rows.length ? [ev] : [], problems };
  }

  async function read(file) {
    const L = await lines(await file.arrayBuffer());
    const head = L.slice(0, 12).join(' ');
    const res = /Detailed Results/i.test(head) || L.some(t => /^Dive\s+DD\s+Level/i.test(t)) ? parseDetailed(L) : parseSummary(L);
    // A qualifier meet prints its only round as "Final".
    if (/qualifier/i.test(res.meet)) res.events.forEach(e => { e.round = 'Final'; });
    res.year = +((res.meet.match(/\b(20\d\d)\b/) || [])[1] || new Date().getFullYear());
    res.file = file.name;
    if (!res.events.length && !res.problems.length) res.problems.push('No results were read. Is this a DiveMeets Event Results or Event Detailed Results printout?');
    return res;
  }
  window.DMPDF = { read, lines, parseDetailed, parseSummary, linesFromItems };
})();
