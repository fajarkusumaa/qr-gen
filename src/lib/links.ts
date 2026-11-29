export const MAX_LINKS = 500;

export interface LinkLine {
  /** 1-based line number in the editor. */
  line: number;
  text: string;
  valid: boolean;
  /** Characters at the start of `text` that hold the name and its separator (0 when unnamed). */
  prefixLength: number;
}

export interface LinkEntry {
  url: string;
  /** Optional label typed before the URL, e.g. "Spring Sale | https://…". */
  name: string;
}

export interface ParsedLinks {
  /** Every editor line, including blank ones, so the gutter stays aligned. */
  lines: LinkLine[];
  /** Valid links in input order, capped at MAX_LINKS. */
  links: LinkEntry[];
  validCount: number;
  invalidLines: number[];
}

const NAME_SEPARATOR = /[\s,;|:\-–—]+$/;

/**
 * Split one editor line into an optional name and the URL.
 * The URL starts at the first "http(s)://" that begins a token (so "?to=https://…" inside a URL doesn't count);
 * failing that, it is the last whitespace-separated token.
 * Accepts "Name | https://…", "Name, https://…", "Name https://…" or just the URL.
 */
export function splitLine(raw: string): { name: string; url: string; prefixLength: number } {
  const trimmedEnd = raw.replace(/\s+$/, "");
  const leading = trimmedEnd.length - trimmedEnd.trimStart().length;
  const text = trimmedEnd.slice(leading);

  let urlStart = -1;
  const scheme = /(^|[\s,;|:\-–—(])(https?:\/\/)/i.exec(text);
  if (scheme) urlStart = scheme.index + scheme[1].length;
  else {
    const space = text.search(/\s\S*$/);
    if (space >= 0) urlStart = space + 1;
  }
  if (urlStart <= 0) return { name: "", url: text, prefixLength: 0 };

  const name = text.slice(0, urlStart).replace(NAME_SEPARATOR, "").trim();
  return { name, url: text.slice(urlStart), prefixLength: leading + urlStart };
}

export function isValidUrl(value: string): boolean {
  if (!value || /\s/.test(value)) return false;
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") && url.hostname.includes(".");
  } catch {
    return false;
  }
}

export function parseLinks(text: string): ParsedLinks {
  const lines: LinkLine[] = [];
  const valid: LinkEntry[] = [];
  const invalidLines: number[] = [];

  text.split(/\r?\n/).forEach((raw, i) => {
    if (!raw.trim()) {
      lines.push({ line: i + 1, text: raw, valid: true, prefixLength: 0 });
      return;
    }
    const { name, url, prefixLength } = splitLine(raw);
    const ok = isValidUrl(url);
    lines.push({ line: i + 1, text: raw, valid: ok, prefixLength: ok ? prefixLength : 0 });
    if (ok) valid.push({ url, name });
    else invalidLines.push(i + 1);
  });

  return { lines, links: valid.slice(0, MAX_LINKS), validCount: valid.length, invalidLines };
}

/** Make a label safe as a file name on Windows, macOS and Linux. Returns "" if nothing usable is left. */
export function safeFileStem(name: string): string {
  return name
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+|[. ]+$/g, "")
    .slice(0, 80)
    .trim();
}

const RESERVED_WINDOWS = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

/**
 * File name for every link: the link's name when it has one, else qr-001 style by position.
 * Clashes (case-insensitive, as on Windows/macOS) get " (2)", " (3)" … appended.
 */
export function assignFileNames(links: LinkEntry[]): string[] {
  const used = new Set<string>();
  return links.map((link, i) => {
    let stem = safeFileStem(link.name);
    if (!stem || RESERVED_WINDOWS.test(stem)) stem = fileName(i, links.length).replace(/\.png$/, "");
    let candidate = stem;
    for (let n = 2; used.has(candidate.toLowerCase()); n++) candidate = `${stem} (${n})`;
    used.add(candidate.toLowerCase());
    return `${candidate}.png`;
  });
}

export function padNumber(n: number, width: number): string {
  return String(n).padStart(width, "0");
}

export function lineNumberWidth(lineCount: number): number {
  return Math.max(2, String(lineCount).length);
}

/** "1 invalid · line 07", "3 invalid · lines 07, 09, 12", "8 invalid · lines 01, 02, 03 +5 more" */
export function describeInvalid(invalidLines: number[], lineCount: number): string {
  const n = invalidLines.length;
  if (n === 0) return "";
  const width = lineNumberWidth(lineCount);
  const shown = invalidLines.slice(0, 3).map((l) => padNumber(l, width)).join(", ");
  const more = n > 3 ? ` +${n - 3} more` : "";
  return `${n} invalid · line${n > 1 ? "s" : ""} ${shown}${more}`;
}

export function fileName(index: number, total: number): string {
  return `qr-${padNumber(index + 1, Math.max(3, String(total).length))}.png`;
}

/** Shorter form for cards and captions: drops the scheme, "www." and a lone trailing slash. */
export function displayUrl(url: string): string {
  return url.replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/$/, "");
}

function detectDelimiter(firstLine: string): string {
  const candidates = [",", ";", "\t"];
  let best = ",";
  let bestCount = 0;
  for (const d of candidates) {
    const count = firstLine.split(d).length - 1;
    if (count > bestCount) {
      best = d;
      bestCount = count;
    }
  }
  return best;
}

export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const delimiter = detectDelimiter(src.split(/\r?\n/, 1)[0] ?? "");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"' && cell === "") {
      quoted = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

const NAME_HEADER = /^(name|nama|label|title|judul|filename|file name|nama file)$/i;

/**
 * Pull links (and names) out of a CSV: per row, the first cell that looks like a URL.
 * The name comes from a header-labelled column ("name", "nama", "label", …) if there is one,
 * otherwise from the row's first other non-empty cell.
 * If no cell anywhere looks like a URL, fall back to the first column (minus a header row), unnamed.
 */
export function extractLinksFromCsv(text: string): LinkEntry[] {
  const rows = parseCsv(text);
  const looksLikeUrl = (c: string) => /^https?:\/\//i.test(c.trim());
  const header = rows[0] && !rows[0].some(looksLikeUrl) ? rows[0] : null;
  const nameCol = header ? header.findIndex((c) => NAME_HEADER.test(c.trim())) : -1;

  const found: LinkEntry[] = [];
  for (const row of rows) {
    const urlCol = row.findIndex(looksLikeUrl);
    if (urlCol < 0) continue;
    const name =
      nameCol >= 0 && nameCol !== urlCol
        ? (row[nameCol] ?? "")
        : (row.find((c, i) => i !== urlCol && c.trim() && !looksLikeUrl(c)) ?? "");
    found.push({ url: row[urlCol].trim(), name: name.replace(/\s+/g, " ").trim() });
  }
  if (found.length) return found;
  return rows
    .slice(1)
    .map((r) => ({ url: (r[0] ?? "").trim(), name: "" }))
    .filter((l) => l.url);
}

/** One editor line for a link: "Name | https://…" or just the URL. */
export function formatLine(link: LinkEntry): string {
  return link.name ? `${link.name} | ${link.url}` : link.url;
}

export function hexToRgb(hex: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function luminance([r, g, b]: [number, number, number]): number {
  const ch = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
}

/** WCAG contrast ratio, or null if either colour isn't a #RRGGBB hex. */
export function contrastRatio(a: string, b: string): number | null {
  const ra = hexToRgb(a);
  const rb = hexToRgb(b);
  if (!ra || !rb) return null;
  const [hi, lo] = [luminance(ra), luminance(rb)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Scanners expect dark modules on a light background, with decent contrast. */
export function colorWarning(fg: string, bg: string): string {
  const ra = hexToRgb(fg);
  const rb = hexToRgb(bg);
  if (!ra || !rb) return "";
  if (luminance(ra) > luminance(rb)) return "Light-on-dark codes don't scan on some phones.";
  const ratio = contrastRatio(fg, bg) ?? 21;
  if (ratio < 4) return "Low contrast — some scanners may fail to read these codes.";
  return "";
}
