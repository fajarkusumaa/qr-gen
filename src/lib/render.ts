import QRCode from "qrcode";
import { displayUrl } from "./links";

export type ErrorLevel = "L" | "M" | "Q" | "H";

export interface RenderOptions {
  size: number;
  ecl: ErrorLevel;
  fg: string;
  bg: string;
  caption: boolean;
}

export const CAPTION_RATIO = 0.11;
const CAPTION_FONT = '"JetBrains Mono Variable", ui-monospace, monospace';

export function outputHeight(opts: Pick<RenderOptions, "size" | "caption">): number {
  return opts.caption ? opts.size + Math.round(opts.size * CAPTION_RATIO) : opts.size;
}

function toBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG encoding failed"))), "image/png"),
  );
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ctx.measureText(text.slice(0, mid) + "…").width <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return text.slice(0, lo) + "…";
}

const NAME_FONT = '"Inter Variable", Inter, system-ui, sans-serif';
const fontsReady = new Map<string, Promise<unknown>>();

function loadFont(font: string): Promise<unknown> {
  let p = fontsReady.get(font);
  if (!p) {
    p = document.fonts?.load(font).catch(() => undefined) ?? Promise.resolve();
    fontsReady.set(font, p);
  }
  return p;
}

/**
 * Render one QR code as a PNG. With `opts.caption`, a strip under the code shows `name`
 * (in the sans font) or, for unnamed links, the shortened URL (in the mono font).
 */
export async function renderQrPng(url: string, opts: RenderOptions, name = ""): Promise<Blob> {
  const qr = document.createElement("canvas");
  await QRCode.toCanvas(qr, url, {
    width: opts.size,
    margin: 4,
    errorCorrectionLevel: opts.ecl,
    color: { dark: opts.fg, light: opts.bg },
  });
  if (!opts.caption) return toBlob(qr);

  const strip = outputHeight(opts) - opts.size;
  const label = name.trim();
  const font = label
    ? `600 ${Math.round(strip * 0.42)}px ${NAME_FONT}`
    : `500 ${Math.round(strip * 0.4)}px ${CAPTION_FONT}`;
  await loadFont(font);

  const out = document.createElement("canvas");
  out.width = opts.size;
  out.height = opts.size + strip;
  const ctx = out.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available");
  ctx.fillStyle = opts.bg;
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(qr, 0, 0);
  ctx.fillStyle = opts.fg;
  ctx.font = font;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const pad = Math.round(opts.size * 0.06);
  // Sit slightly above the strip's centre: the QR's quiet zone already adds white space above.
  ctx.fillText(fitText(ctx, label || displayUrl(url), opts.size - pad * 2), opts.size / 2, opts.size + strip * 0.4);
  return toBlob(out);
}
