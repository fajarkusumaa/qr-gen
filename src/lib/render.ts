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

let fontReady: Promise<unknown> | null = null;

export async function renderQrPng(url: string, opts: RenderOptions): Promise<Blob> {
  const qr = document.createElement("canvas");
  await QRCode.toCanvas(qr, url, {
    width: opts.size,
    margin: 4,
    errorCorrectionLevel: opts.ecl,
    color: { dark: opts.fg, light: opts.bg },
  });
  if (!opts.caption) return toBlob(qr);

  const strip = outputHeight(opts) - opts.size;
  const fontSize = Math.round(strip * 0.4);
  fontReady ??= document.fonts?.load(`500 ${fontSize}px ${CAPTION_FONT}`).catch(() => undefined);
  await fontReady;

  const out = document.createElement("canvas");
  out.width = opts.size;
  out.height = opts.size + strip;
  const ctx = out.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available");
  ctx.fillStyle = opts.bg;
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(qr, 0, 0);
  ctx.fillStyle = opts.fg;
  ctx.font = `500 ${fontSize}px ${CAPTION_FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const pad = Math.round(opts.size * 0.06);
  // Sit slightly above the strip's centre: the QR's quiet zone already adds white space above.
  ctx.fillText(fitText(ctx, displayUrl(url), opts.size - pad * 2), opts.size / 2, opts.size + strip * 0.4);
  return toBlob(out);
}
