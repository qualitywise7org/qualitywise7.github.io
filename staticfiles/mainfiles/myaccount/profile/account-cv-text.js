// ============================================================
// Gets the text of a CV file in the browser, as lines in reading order.
//   PDF  -> pdf.js 3.11.174 (text positions + link annotations)
//   DOCX -> mammoth 1.8.0 (paragraphs, list items, table rows, links)
// Both libraries load only when a CV is read, from a CDN with a fixed
// version and an integrity hash. The file never leaves the browser here.
// Link targets are added to the line they sit on, so a "LinkedIn" label
// that links to the profile still gives the parser the URL.
// ============================================================

const PDFJS = {
  src: "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js",
  integrity: "sha384-/1qUCSGwTur9vjf/z9lmu/eCUYbpOTgSjmpbMQZ1/CtX2v/WcAIKqRv+U1DUCG6e",
  worker: "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js",
  workerIntegrity: "sha384-SnzOobpRMLXZ52iJvZm/C0fYw0OQemTXzTjIsdsfMcrCtCEe9qgzxTd3RSklO5x2",
};
const MAMMOTH = {
  src: "https://cdn.jsdelivr.net/npm/mammoth@1.8.0/mammoth.browser.min.js",
  integrity: "sha384-/cXAMbzovUIKbBERjPmR3SnPTh8siWr5lsvFYj1Uq4XP0yaJUZJmsh0YXyGv5P0y",
};
// OCR for scanned CVs (pages that are only a picture). Tesseract.js runs in the
// browser; its script and worker are checked against these hashes. The engine
// (WebAssembly) and the English model are then fetched by Tesseract.js itself
// from jsDelivr, about 5 MB the first time.
const TESSERACT = {
  src: "https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js",
  integrity: "sha384-2BQ3U3OdKOb0Uczxqr41I9UvZkzr4V9Hv8uSzMMZAlmhsFClvdZX5wi5fDCzG+tM",
  worker: "https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/worker.min.js",
  workerIntegrity: "sha384-iUyp1FxLBc4DYaSwxT1/G6elMdSh3vvQffNSmMiySoXDpk2XfS9ZcM4RjPSiqiw3",
};
const MAX_PAGES = 6;
const OCR_MAX_PAGES = 3;
const OCR_MIN_CHARS = 30; // a page with less real text than this is treated as a scan
const OCR_MIN_CONFIDENCE = 35;

// ---- pure: PDF text items -> lines ------------------------------------------------
// items: pdf.js text items { str, transform: [a,b,c,d,x,y], width, height, fontName }
// links: [{ url, rect: [x1,y1,x2,y2] }]   pageWidth: viewport width in PDF units
// Returns the lines as text.
export function pdfPageLines(items, links = [], pageWidth = 595, boldFonts = new Set()) {
  return pdfPageItems(items, links, pageWidth, boldFonts).map((l) => l.text);
}

// Same, as { text, bold, size, gap }: bold when most of the line is in a bold
// font, size = the biggest font on the line, gap = space above the line in
// line heights (null at the top of a column).
export function pdfPageItems(items, links = [], pageWidth = 595, boldFonts = new Set()) {
  const parts = [];
  for (const it of items || []) {
    const text = String(it.str || "");
    if (!text.trim()) continue;
    const t = it.transform || [1, 0, 0, 1, 0, 0];
    const size = Math.abs(it.height || Math.hypot(t[2], t[3]) || 10) || 10;
    parts.push({ text, x: t[4], y: t[5], w: Math.max(0, it.width || text.length * size * 0.5), size, bold: boldFonts.has(it.fontName) });
  }
  parts.sort((a, b) => b.y - a.y || a.x - b.x);

  // rows: parts on the same baseline
  const rows = [];
  for (const p of parts) {
    const row = rows.find((r) => Math.abs(r.y - p.y) <= Math.max(2, Math.min(r.size, p.size) * 0.45));
    if (row) {
      row.parts.push(p);
      row.size = Math.max(row.size, p.size);
    } else rows.push({ y: p.y, size: p.size, parts: [p] });
  }
  rows.sort((a, b) => b.y - a.y);

  // segments: runs of a row separated by a wide gap (columns, right-aligned dates)
  for (const r of rows) {
    r.parts.sort((a, b) => a.x - b.x);
    // Letter-spaced text (design tools often write one letter per item): the
    // space between letters is wide, so only a clearly wider gap is a word break.
    const singles = r.parts.filter((p) => p.text.trim().length === 1).length;
    let wordGap = r.size * 0.15;
    if (r.parts.length >= 4 && singles >= r.parts.length * 0.6) {
      const gaps = [];
      for (let i = 1; i < r.parts.length; i++) gaps.push(r.parts[i].x - (r.parts[i - 1].x + r.parts[i - 1].w));
      gaps.sort((a, b) => a - b);
      wordGap = Math.max(gaps[Math.floor(gaps.length / 2)] * 1.8, r.size * 0.2);
    }
    r.segs = [];
    let seg = null;
    for (const p of r.parts) {
      const gap = seg ? p.x - seg.x2 : 0;
      if (!seg || gap > Math.max(14, r.size * 2.2, wordGap * 1.5)) {
        seg = { x: p.x, x2: p.x + p.w, text: p.text, y: r.y, size: p.size, chars: 0, boldChars: 0 };
        r.segs.push(seg);
      } else {
        const joiner = gap > wordGap && !/\s$/.test(seg.text) && !/^\s/.test(p.text) ? " " : "";
        seg.text += joiner + p.text;
        seg.x2 = Math.max(seg.x2, p.x + p.w);
        seg.size = Math.max(seg.size, p.size);
      }
      const n = p.text.replace(/\s/g, "").length;
      seg.chars += n;
      if (p.bold) seg.boldChars += n;
    }
    for (const s of r.segs) s.text = s.text.replace(/\s+/g, " ").trim();
  }

  // links: add each URL to the segment it covers
  const extra = [];
  for (const l of links || []) {
    const url = linkText(l.url);
    if (!url) continue;
    const [x1, y1, x2, y2] = l.rect || [0, 0, 0, 0];
    let best = null;
    let bestOverlap = 0;
    for (const r of rows) {
      if (r.y < Math.min(y1, y2) - r.size * 0.5 || r.y > Math.max(y1, y2) + r.size * 0.2) continue;
      for (const s of r.segs) {
        const overlap = Math.min(s.x2, Math.max(x1, x2)) - Math.max(s.x, Math.min(x1, x2));
        if (overlap > bestOverlap) { best = s; bestOverlap = overlap; }
      }
    }
    if (best) {
      if (!containsUrl(best.text, url)) best.text += " " + url;
    } else extra.push(url);
  }

  // two columns? Many rows that start, or continue after a gap, at the same x.
  const colX = findColumn(rows, pageWidth);
  const toLines = (list) => {
    const out = [];
    let prev = null;
    for (const r of list) {
      const text = r.segs.map((s) => s.text).filter(Boolean).join(" | ");
      if (!text) continue;
      const chars = r.segs.reduce((a, s) => a + s.chars, 0);
      const bold = chars > 0 && r.segs.reduce((a, s) => a + s.boldChars, 0) >= chars * 0.6;
      const size = Math.max(...r.segs.map((s) => s.size));
      const gap = prev ? Math.round(((prev.y - r.y) / Math.max(size, prev.size)) * 100) / 100 : null;
      out.push({ text, bold, size: Math.round(size * 10) / 10, gap });
      prev = { y: r.y, size };
    }
    return out;
  };
  const extraLines = extra.map((text) => ({ text, bold: false, size: 0, gap: null }));
  if (colX === null) return [...toLines(rows), ...extraLines];
  const left = [];
  const right = [];
  for (const r of rows) {
    const l = r.segs.filter((s) => s.x < colX - 4);
    const rt = r.segs.filter((s) => s.x >= colX - 4);
    if (l.length) left.push({ segs: l, y: r.y });
    if (rt.length) right.push({ segs: rt, y: r.y });
  }
  return [...toLines(left), ...toLines(right), ...extraLines];
}

// Page numbers, and header / footer lines repeated on several pages, are
// removed (kept once, where they first appear).
const PAGE_NO = /^(?:page\s*)?\d{1,2}(?:\s*(?:of|\/)\s*\d{1,2})?$|^page\s+\d{1,2}\b/i;
export function cleanPages(pages) {
  const norm = (t) => t.toLowerCase().replace(/\d+/g, "#").replace(/\s+/g, " ").trim();
  const edge = (lines) => [...lines.slice(0, 3), ...lines.slice(-3)];
  const count = new Map();
  if (pages.length > 1) {
    for (const p of pages) for (const k of new Set(edge(p).map((l) => norm(l.text)))) count.set(k, (count.get(k) || 0) + 1);
  }
  const seen = new Set();
  const out = [];
  pages.forEach((p, pi) => {
    const edges = new Set(edge(p));
    let first = pi > 0;
    for (const l of p) {
      const t = l.text.trim();
      if (PAGE_NO.test(t)) continue;
      const k = norm(t);
      if (edges.has(l) && (count.get(k) || 0) >= 2) {
        if (seen.has(k)) continue;
        seen.add(k);
      }
      out.push(first ? { ...l, gap: null } : l); // no gap across a page break
      first = false;
    }
  });
  return out;
}

function findColumn(rows, pageWidth) {
  if (rows.length < 8) return null;
  const buckets = new Map();
  for (const r of rows) {
    for (const s of r.segs) {
      if (s.x < pageWidth * 0.25 || s.x > pageWidth * 0.72) continue;
      const k = Math.round(s.x / 8);
      const b = buckets.get(k) || { x: s.x, n: 0 };
      b.x = Math.min(b.x, s.x);
      b.n++;
      buckets.set(k, b);
    }
  }
  let best = null;
  for (const [k, b] of buckets) {
    const n = b.n + (buckets.get(k - 1)?.n || 0) + (buckets.get(k + 1)?.n || 0);
    if (!best || n > best.n) best = { x: Math.min(b.x, buckets.get(k - 1)?.x ?? Infinity), n };
  }
  if (!best) return null;
  const x = best.x;
  const near = (s) => Math.abs(s.x - x) <= 10;
  const hits = rows.filter((r) => r.segs.some(near)).length;
  let chars = 0;
  let rightChars = 0;
  let leftSegs = 0;
  let crossing = 0;
  for (const r of rows) for (const s of r.segs) {
    chars += s.text.length;
    if (s.x >= x - 4) rightChars += s.text.length;
    else {
      leftSegs++;
      if (s.x2 > x + 2) crossing++; // text that runs into the "right column": it's one column
    }
  }
  const leftChars = chars - rightChars;
  if (hits >= Math.max(4, rows.length * 0.3) && rightChars >= chars * 0.2 && leftChars >= chars * 0.1 && crossing <= leftSegs * 0.1) return x;
  return null;
}

// What a link annotation adds to the text: web links as they are, the address of
// a mailto: link, the number of a tel: link.
export function linkText(url) {
  const u = String(url || "").trim();
  if (/^https?:\/\//i.test(u)) return u;
  if (/^mailto:/i.test(u)) return decodeURIComponent(u.slice(7).split("?")[0]);
  if (/^tel:/i.test(u)) return u.slice(4);
  return "";
}

function containsUrl(text, url) {
  const strip = (s) => String(s).toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/+$/, "");
  return text.toLowerCase().replace(/https?:\/\//g, "").replace(/www\./g, "").includes(strip(url));
}

// ---- browser: loading the libraries ------------------------------------------------
const loaded = new Map();
function loadScript(src, integrity) {
  if (!loaded.has(src)) {
    loaded.set(src, new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.integrity = integrity;
      s.crossOrigin = "anonymous";
      s.referrerPolicy = "no-referrer";
      s.onload = () => resolve();
      s.onerror = () => {
        loaded.delete(src);
        reject(new Error("Couldn't load the CV reader. Check your connection and try again."));
      };
      document.head.appendChild(s);
    }));
  }
  return loaded.get(src);
}

// Worker scripts are fetched and checked against their hash, then started from a blob URL.
const verified = new Map();
function verifiedBlobUrl(url, integrity) {
  if (!verified.has(url)) {
    verified.set(url, (async () => {
      const res = await fetch(url, { mode: "cors", credentials: "omit", referrerPolicy: "no-referrer" });
      if (!res.ok) throw new Error("Couldn't load the CV reader. Check your connection and try again.");
      const buf = await res.arrayBuffer();
      const digest = await crypto.subtle.digest("SHA-384", buf);
      const b64 = btoa(String.fromCharCode(...new Uint8Array(digest)));
      if ("sha384-" + b64 !== integrity) throw new Error("The CV reader failed a safety check, so it wasn't used.");
      return URL.createObjectURL(new Blob([buf], { type: "text/javascript" }));
    })().catch((err) => {
      verified.delete(url);
      throw err;
    }));
  }
  return verified.get(url);
}

const realChars = (lines) => lines.reduce((n, l) => n + l.text.replace(/[^\p{L}\p{N}]/gu, "").length, 0);

async function pdfLines(buffer, onProgress) {
  await loadScript(PDFJS.src, PDFJS.integrity);
  const lib = window.pdfjsLib;
  if (!lib) throw new Error("The CV reader didn't start.");
  lib.GlobalWorkerOptions.workerSrc = await verifiedBlobUrl(PDFJS.worker, PDFJS.workerIntegrity);
  // isEvalSupported:false closes CVE-2024-4367 in this pdf.js version.
  const pdf = await lib.getDocument({ data: new Uint8Array(buffer), isEvalSupported: false, disableFontFace: true, useSystemFonts: false }).promise;
  const pages = [];
  let ocrPages = 0;
  try {
    const scans = [];
    for (let n = 1; n <= Math.min(pdf.numPages, MAX_PAGES); n++) {
      const page = await pdf.getPage(n);
      const viewport = page.getViewport({ scale: 1 });
      const [content, annots] = await Promise.all([page.getTextContent(), page.getAnnotations().catch(() => [])]);
      const links = annots.filter((a) => a.subtype === "Link" && (a.url || a.unsafeUrl)).map((a) => ({ url: a.url || a.unsafeUrl, rect: a.rect }));
      const lines = pdfPageItems(content.items, links, viewport.width, await boldFontsOf(page, content.items));
      pages.push(lines);
      if (realChars(lines) < OCR_MIN_CHARS && scans.length < OCR_MAX_PAGES) scans.push({ index: pages.length - 1, page });
    }
    if (scans.length) {
      let read = [];
      try {
        read = await ocrPdfPages(scans.map((s) => s.page), onProgress);
      } catch (err) {
        // OCR is a fallback: without it the page simply stays empty
        console.warn("CV OCR failed:", err && err.message);
      }
      read.forEach((lines, i) => {
        if (realChars(lines) > realChars(pages[scans[i].index])) {
          pages[scans[i].index] = lines;
          ocrPages++;
        }
      });
    }
  } finally {
    pdf.destroy();
  }
  return { lines: cleanPages(pages), ocrPages };
}

// ---- OCR -------------------------------------------------------------------------------
// Tesseract lines ({ text, confidence, bbox: { x0, y0, x1, y1 } }, grouped in
// blocks) -> { text, bold, size, gap }. Low-confidence lines are dropped. The
// first line of each new block gets a wide gap, so entries split there.
export function ocrLinesToItems(blocks) {
  const out = [];
  blocks.forEach((lines, bi) => {
    let prev = null;
    for (const l of lines) {
      const text = String(l.text || "").replace(/\s+/g, " ").trim();
      if (!text || (l.confidence ?? 100) < OCR_MIN_CONFIDENCE) continue;
      const b = l.bbox || { x0: 0, y0: 0, x1: 0, y1: 0 };
      const size = Math.max(1, b.y1 - b.y0);
      let gap = null;
      if (prev) gap = Math.round(((b.y0 - prev.y0) / Math.max(size, prev.size)) * 100) / 100;
      else if (bi > 0 && out.length) gap = 3;
      out.push({ text, bold: false, size, gap });
      prev = { y0: b.y0, size };
    }
  });
  return out;
}

async function ocrPdfPages(pdfPages, onProgress) {
  await loadScript(TESSERACT.src, TESSERACT.integrity);
  if (!window.Tesseract) throw new Error("The scanned-CV reader didn't start.");
  const workerPath = await verifiedBlobUrl(TESSERACT.worker, TESSERACT.workerIntegrity);
  let current = 0;
  const report = (progress) => onProgress && onProgress({ stage: "ocr", page: current + 1, pages: pdfPages.length, progress });
  report(0);
  const worker = await window.Tesseract.createWorker("eng", 1, {
    workerPath,
    workerBlobURL: false,
    logger: (m) => { if (m.status === "recognizing text") report(m.progress || 0); },
  });
  const out = [];
  try {
    for (current = 0; current < pdfPages.length; current++) {
      const page = pdfPages[current];
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(4, 2000 / base.width) }); // ~2000 px wide is enough for OCR
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport }).promise;
      const { data } = await worker.recognize(canvas, {}, { blocks: true });
      const blocks = (data.blocks || []).map((b) => (b.paragraphs || []).flatMap((p) => p.lines || []));
      out.push(ocrLinesToItems(blocks));
      canvas.width = canvas.height = 0;
    }
  } finally {
    await worker.terminate();
  }
  return out;
}

// Real font names ("Arial-BoldMT") are only known after the page's drawing
// commands are loaded. Bold = the name says Bold / Black / Heavy / Semibold.
async function boldFontsOf(page, items) {
  const bold = new Set();
  try {
    await page.getOperatorList();
    for (const id of new Set(items.map((i) => i.fontName).filter(Boolean))) {
      if (!page.commonObjs.has(id)) continue;
      const font = page.commonObjs.get(id);
      if (font && /bold|black|heavy|semibold|demi/i.test(`${font.name || ""} ${font.loadedName || ""}`)) bold.add(id);
    }
  } catch (_) {
    // without font names the lines are still read, only without bold
  }
  return bold;
}

// ---- browser: DOCX via mammoth's HTML ---------------------------------------------------
const BLOCK = new Set(["P", "H1", "H2", "H3", "H4", "H5", "H6", "LI"]);
function blockText(el) {
  let text = "";
  const hrefs = [];
  (function walk(node) {
    for (const c of node.childNodes) {
      if (c.nodeType === 3) text += c.nodeValue;
      else if (c.nodeName === "BR") text += "\n";
      else if (c.nodeType === 1) {
        if (c.nodeName === "A" && c.getAttribute("href")) hrefs.push(c.getAttribute("href"));
        walk(c);
      }
    }
  })(el);
  const lines = text.split("\n").map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean);
  for (const h of hrefs) {
    const t = linkText(h);
    if (!t || containsUrl(lines.join(" "), t)) continue;
    if (lines.length) lines[lines.length - 1] += " " + t;
    else lines.push(t);
  }
  return lines;
}

export function htmlLines(html) {
  const doc = new DOMParser().parseFromString(String(html || ""), "text/html");
  const out = [];
  (function walk(node) {
    for (const el of node.children) {
      if (BLOCK.has(el.nodeName)) {
        const lines = blockText(el);
        if (el.nodeName === "LI" && lines.length) lines[0] = "• " + lines[0];
        out.push(...lines);
      } else if (el.nodeName === "TABLE") {
        for (const tr of el.querySelectorAll(":scope > tbody > tr, :scope > thead > tr, :scope > tr")) {
          const cells = [...tr.children].filter((c) => c.nodeName === "TD" || c.nodeName === "TH");
          const simple = cells.every((c) => c.querySelectorAll("p, li").length <= 1 && !c.querySelector("table"));
          if (simple) {
            const texts = cells.map((c) => blockText(c).join(" ")).filter(Boolean);
            if (texts.length) out.push(texts.join(" | "));
          } else for (const c of cells) walk(c);
        }
      } else walk(el);
    }
  })(doc.body);
  return out;
}

async function docxLines(buffer) {
  await loadScript(MAMMOTH.src, MAMMOTH.integrity);
  if (!window.mammoth) throw new Error("The CV reader didn't start.");
  const res = await window.mammoth.convertToHtml({ arrayBuffer: buffer }, { includeDefaultStyleMap: true, ignoreEmptyParagraphs: true });
  const body = htmlLines(res.value);
  // Many Word CVs keep the name and contact details in the page header, which
  // mammoth leaves out. Read word/header*.xml and footer*.xml ourselves.
  let header = [];
  let footer = [];
  try {
    const parts = await readZipEntries(buffer, (name) => /^word\/(header|footer)\d*\.xml$/.test(name));
    const domLines = (xml) => wordXmlLines(new DOMParser().parseFromString(xml, "application/xml"));
    for (const [name, xml] of [...parts.entries()].sort()) (name.includes("header") ? header : footer).push(...domLines(xml));
  } catch (_) {
    // headers are a bonus: the body is still read
  }
  const have = new Set(body.map((l) => l.toLowerCase()));
  const fresh = (list) => [...new Set(list)].filter((l) => !have.has(l.toLowerCase()) && !PAGE_NO.test(l.trim()));
  return [...fresh(header), ...body, ...fresh(footer)];
}

// Paragraphs of a WordprocessingML part (header, footer) as lines; tabs become " | ".
export function wordXmlLines(doc) {
  const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const out = [];
  for (const p of doc.getElementsByTagNameNS(W, "p")) {
    let text = "";
    const walk = (node) => {
      for (const c of node.childNodes) {
        if (c.namespaceURI === W && c.localName === "t") text += c.textContent;
        else if (c.namespaceURI === W && c.localName === "tab") text += " | ";
        else if (c.namespaceURI === W && (c.localName === "br" || c.localName === "cr")) text += "\n";
        else if (c.nodeType === 1 && !(c.namespaceURI === W && c.localName === "p")) walk(c);
      }
    };
    walk(p);
    for (const l of text.split("\n")) {
      const t = l.replace(/\s+/g, " ").replace(/^(\s*\|\s*)+|(\s*\|\s*)+$/g, "").trim();
      if (t) out.push(t);
    }
  }
  return out;
}

// Minimal ZIP reader (a .docx is a ZIP file): returns Map(name -> text) for the
// entries the filter picks. Uses the browser's DecompressionStream.
export async function readZipEntries(buffer, filter) {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("not a zip file");
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const out = new Map();
  const dec = new TextDecoder();
  for (let n = 0; n < count && p + 46 <= bytes.length; n++) {
    if (view.getUint32(p, true) !== 0x02014b50) break;
    const method = view.getUint16(p + 10, true);
    const size = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const local = view.getUint32(p + 42, true);
    const name = dec.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (!filter(name) || size > 2 * 1024 * 1024) continue;
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const data = bytes.subarray(start, start + size);
    if (method === 0) out.set(name, dec.decode(data));
    else if (method === 8) {
      const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      out.set(name, dec.decode(await new Response(stream).arrayBuffer()));
    }
  }
  return out;
}

// ---- main ----------------------------------------------------------------------------
export function cvKind(name) {
  const n = String(name || "").toLowerCase();
  if (n.endsWith(".pdf")) return "pdf";
  if (n.endsWith(".docx")) return "docx";
  if (n.endsWith(".doc")) return "doc";
  return "";
}

// { lines, kind, ocrPages }  Throws with a message for the user when the file can't be read.
// onProgress({ stage: "ocr", page, pages, progress }) while a scanned page is read.
export async function readCvText(file, { onProgress } = {}) {
  const kind = cvKind(file && file.name);
  if (kind !== "pdf" && kind !== "docx") {
    throw Object.assign(new Error("Auto-fill works with PDF and .docx files. Your CV is saved; fill the details below by hand, or upload a PDF to auto-fill."), { code: "unsupported" });
  }
  const buffer = await file.arrayBuffer();
  try {
    if (kind === "pdf") {
      const { lines, ocrPages } = await pdfLines(buffer, onProgress);
      return { lines, kind, ocrPages };
    }
    return { lines: await docxLines(buffer), kind, ocrPages: 0 };
  } catch (err) {
    if (err && err.name === "PasswordException") throw Object.assign(new Error("This PDF is password protected, so it can't be read."), { code: "password" });
    if (err && /Invalid PDF|corrupt|zip/i.test(err.message || "")) throw Object.assign(new Error("This file looks damaged, so it can't be read."), { code: "damaged" });
    throw err;
  }
}
