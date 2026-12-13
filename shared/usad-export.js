/* USA Diving export helper: tidy CSV and branded Excel for every table in the HP apps.
 *
 *   USADX.csv(fileName, header, rows)
 *     UTF-8 with a byte-order mark (so Excel reads accents), CRLF line ends, every
 *     field quoted only when it needs to be. Plain data: no title rows, so it imports cleanly.
 *
 *   USADX.xlsx(fileName, sheets)  ->  Promise
 *     sheets: [{ name, title, subtitle, header: [...], rows: [[...]], cols?: [{ w, fmt }], notes?: [...] }]
 *     fmt: 'text' | 'int' | any Excel number format such as '0.00', '0.0%' or '#,##0'. Numbers stay numbers so staff can sort and sum.
 *     Each sheet gets the USA Diving logo bar, a navy header row, banded rows, frozen headings,
 *     filters and print setup (landscape, fit to width, repeated header row).
 *
 * ExcelJS is vendored under shared/vendor and loaded only when someone downloads.
 */
(function () {
  const NAVY = 'FF171F69', POOL = 'FF009AC7', SKY = 'FFE6F2FA', RULE = 'FFD5DCE8', INK = 'FF1B2033', MUTED = 'FF5B6478';
  const here = (document.currentScript && document.currentScript.src) || '';
  const base = here ? here.replace(/[^/]*$/, '') : '../shared/';

  function cell(v) {
    if (v == null) return '';
    const s = String(v);
    return /[",\r\n]/.test(s) || /^\s|\s$/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function csvText(header, rows) {
    return '﻿' + [header, ...rows].map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
  }
  function save(name, blob) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 800);
  }
  function safe(s) { return String(s || 'export').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim(); }

  let _lib = null;
  function lib() {
    if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
    return _lib || (_lib = new Promise((ok, bad) => {
      const s = document.createElement('script'); s.src = base + 'vendor/exceljs-4.4.0.min.js';
      s.onload = () => ok(window.ExcelJS); s.onerror = () => { _lib = null; bad(new Error('The Excel library did not load. Try again, or use CSV.')); };
      document.head.appendChild(s);
    }));
  }
  let _logo = null;
  function logo() {
    return _logo || (_logo = fetch(base + 'images/logo-white-horizontal.png').then(r => r.ok ? r.arrayBuffer() : null).catch(() => null));
  }

  const asNum = v => (typeof v === 'number' ? v : (typeof v === 'string' && /^[+-]?\d+(\.\d+)?$/.test(v.trim()) ? Number(v) : null));
  function guessFmt(rows, j) {
    let n = 0, num = 0, dec = 0;
    for (const r of rows) { const v = r[j]; if (v === '' || v == null) continue; n++; const x = asNum(v); if (x != null) { num++; const d = (String(v).split('.')[1] || '').length; dec = Math.max(dec, d); } }
    if (!n || num / n < 0.9) return 'text';
    return dec === 0 ? 'int' : dec === 1 ? '0.0' : '0.00';
  }
  function width(header, rows, j) {
    let w = String(header[j] ?? '').length;
    for (let i = 0; i < Math.min(rows.length, 400); i++) w = Math.max(w, String(rows[i][j] ?? '').length);
    return Math.max(8, Math.min(48, w + 3));
  }

  async function xlsx(fileName, sheets) {
    const X = await lib(); const img = await logo();
    const wb = new X.Workbook(); wb.creator = 'USA Diving'; wb.created = new Date();
    const used = new Set();
    for (const sh of sheets) {
      let nm = safe(sh.name).replace(/[\[\]]/g, '').slice(0, 31) || 'Sheet'; let k = 2;
      while (used.has(nm.toLowerCase())) nm = safe(sh.name).slice(0, 27) + ' ' + k++;
      used.add(nm.toLowerCase());
      const header = sh.header || [], rows = sh.rows || [], nc = Math.max(header.length, 1);
      const ws = wb.addWorksheet(nm, { views: [{ state: 'frozen', ySplit: 5, showGridLines: false }],
        pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 } },
        headerFooter: { oddFooter: '&L&8USA Diving · ' + safe(sh.title || nm) + '&R&8Page &P of &N' } });
      const cols = header.map((h, j) => ({ w: (sh.cols && sh.cols[j] && sh.cols[j].w) || width(header, rows, j), fmt: (sh.cols && sh.cols[j] && sh.cols[j].fmt) || guessFmt(rows, j) }));
      ws.columns = cols.map(c => ({ width: c.w }));
      const last = ws.getColumn(nc).letter;
      // Row 1: navy bar with the logo. Row 2: title on navy. Row 3: subtitle. Row 4: pool stripe. Row 5: headings.
      ws.getRow(1).height = img ? 30 : 8; ws.getRow(2).height = 26; ws.getRow(3).height = 18; ws.getRow(4).height = 4;
      const fill = (r, argb) => { for (let c = 1; c <= nc; c++) ws.getCell(r, c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb } }; };
      fill(1, NAVY); fill(2, NAVY); fill(4, POOL);
      if (img) { const id = wb.addImage({ buffer: img, extension: 'png' }); ws.addImage(id, { tl: { col: 0.1, row: 0.22 }, ext: { width: 107, height: 26 }, editAs: 'absolute' }); }
      ws.mergeCells(`A2:${last}2`);
      const t = ws.getCell('A2'); t.value = (img ? '' : 'USA DIVING  ·  ') + (sh.title || nm);
      t.font = { name: 'Barlow Condensed', size: 16, bold: true, color: { argb: 'FFFFFFFF' } }; t.alignment = { vertical: 'middle', indent: 1 };
      ws.mergeCells(`A3:${last}3`);
      const s2 = ws.getCell('A3');
      s2.value = [sh.subtitle, 'Downloaded ' + new Date().toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })].filter(Boolean).join('  ·  ');
      s2.font = { name: 'Inter', size: 9, italic: true, color: { argb: MUTED } }; s2.alignment = { vertical: 'middle', indent: 1 };
      const hr = ws.getRow(5); hr.height = 22;
      header.forEach((h, j) => {
        const c = hr.getCell(j + 1); c.value = h;
        c.font = { name: 'Inter', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
        c.alignment = { vertical: 'middle', horizontal: cols[j].fmt === 'text' ? 'left' : 'right', wrapText: true, indent: cols[j].fmt === 'text' ? 1 : 0 };
        c.border = { bottom: { style: 'medium', color: { argb: POOL } } };
      });
      rows.forEach((r, i) => {
        const row = ws.getRow(6 + i);
        for (let j = 0; j < nc; j++) {
          const c = row.getCell(j + 1), f = cols[j].fmt; let v = r[j];
          if (v === '' || v == null) v = null;
          else if (f !== 'text') { const x = asNum(v); if (x != null) v = x; }
          c.value = v;
          if (typeof v === 'number') c.numFmt = f === 'int' ? '0' : f === 'text' ? 'General' : f;
          c.font = { name: 'Inter', size: 10, color: { argb: INK } };
          c.alignment = { vertical: 'top', horizontal: typeof v === 'number' ? 'right' : 'left', indent: typeof v === 'number' ? 0 : 1, wrapText: f === 'text' && String(v || '').length > 60 };
          c.border = { bottom: { style: 'hair', color: { argb: RULE } } };
          if (i % 2 === 1) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SKY } };
        }
      });
      if (header.length && rows.length) ws.autoFilter = { from: { row: 5, column: 1 }, to: { row: 5 + rows.length, column: nc } };
      ws.pageSetup.printTitlesRow = '5:5';
      if (sh.notes && sh.notes.length) {
        let r0 = 7 + rows.length;
        for (const n of sh.notes) { ws.mergeCells(r0, 1, r0, nc); const c = ws.getCell(r0, 1); c.value = n; c.font = { name: 'Inter', size: 9, color: { argb: MUTED } }; c.alignment = { wrapText: true, vertical: 'top' }; ws.getRow(r0).height = Math.min(60, 14 * Math.ceil(String(n).length / Math.max(40, nc * 12))); r0++; }
      }
    }
    const buf = await wb.xlsx.writeBuffer();
    save(safe(fileName).replace(/\.xlsx$/i, '') + '.xlsx', new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  }
  function csv(fileName, header, rows) {
    save(safe(fileName).replace(/\.csv$/i, '') + '.csv', new Blob([csvText(header, rows)], { type: 'text/csv;charset=utf-8' }));
  }
  window.USADX = { csv, csvText, xlsx, safe };
})();
