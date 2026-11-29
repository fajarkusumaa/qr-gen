export const MAX_LINKS = 500;

export interface LinkLine {
  /** 1-based line number in the editor. */
  line: number;
  text: string;
  valid: boolean;
}

export interface ParsedLinks {
  /** Every editor line, including blank ones, so the gutter stays aligned. */
  lines: LinkLine[];
  /** Valid URLs in input order, capped at MAX_LINKS. */
  urls: string[];
  validCount: number;
  invalidLines: number[];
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
  const valid: string[] = [];
  const invalidLines: number[] = [];

  text.split(/\r?\n/).forEach((raw, i) => {
    const trimmed = raw.trim();
    const ok = trimmed === "" || isValidUrl(trimmed);
    lines.push({ line: i + 1, text: raw, valid: ok });
    if (!trimmed) return;
    if (ok) valid.push(trimmed);
    else invalidLines.push(i + 1);
  });

  return { lines, urls: valid.slice(0, MAX_LINKS), validCount: valid.length, invalidLines };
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

/**
 * Pull links out of a CSV: per row, the first cell that looks like a URL.
 * If no cell anywhere looks like one, fall back to the first column (minus a header row).
 */
export function extractLinksFromCsv(text: string): string[] {
  const rows = parseCsv(text);
  const looksLikeUrl = (c: string) => /^https?:\/\//i.test(c.trim());
  const found = rows
    .map((r) => r.find(looksLikeUrl)?.trim())
    .filter((c): c is string => Boolean(c));
  if (found.length) return found;
  return rows
    .slice(1)
    .map((r) => (r[0] ?? "").trim())
    .filter(Boolean);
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
