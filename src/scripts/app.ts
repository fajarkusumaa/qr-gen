import JSZip from "jszip";
import {
  MAX_LINKS,
  assignFileNames,
  colorWarning,
  describeInvalid,
  displayUrl,
  extractLinksFromCsv,
  formatLine,
  lineNumberWidth,
  padNumber,
  parseLinks,
  type LinkEntry,
} from "../lib/links";
import { outputHeight, renderQrPng, type ErrorLevel, type RenderOptions } from "../lib/render";

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing #${id}`);
  return node as T;
}

const form = el<HTMLFormElement>("generator-form");
const editor = el<HTMLDivElement>("editor");
const backdrop = el<HTMLDivElement>("editor-backdrop");
const textarea = el<HTMLTextAreaElement>("links");
const warnIcon = el<HTMLTemplateElement>("warn-icon");
const validCount = el<HTMLSpanElement>("valid-count");
const invalidSummary = el<HTMLSpanElement>("invalid-summary");
const csvInput = el<HTMLInputElement>("csv-input");
const colorWarningEl = el<HTMLParagraphElement>("color-warning");
const captionSwitch = el<HTMLButtonElement>("caption-switch");
const generateBtn = el<HTMLButtonElement>("generate-btn");
const generateLabel = el<HTMLSpanElement>("generate-label");

const emptyState = el<HTMLDivElement>("empty-state");
const toolbar = el<HTMLDivElement>("toolbar");
const resultsTitle = el<HTMLHeadingElement>("results-title");
const progressBar = el<HTMLDivElement>("progress-bar");
const progressFill = el<HTMLSpanElement>("progress-fill");
const summaryHint = el<HTMLParagraphElement>("summary-hint");
const selectBtn = el<HTMLButtonElement>("select-btn");
const selectLabel = el<HTMLSpanElement>("select-label");
const zipBtn = el<HTMLButtonElement>("zip-btn");
const zipLabel = el<HTMLSpanElement>("zip-label");
const grid = el<HTMLUListElement>("grid");
const cardTemplate = el<HTMLTemplateElement>("card-template");
const announcer = el<HTMLParagraphElement>("announcer");

const HEX = /^#[0-9a-f]{6}$/i;

/* ---------------- Link editor ---------------- */

let currentLinks: LinkEntry[] = [];

function renderEditor(): void {
  const parsed = parseLinks(textarea.value);
  const width = lineNumberWidth(parsed.lines.length);
  editor.style.setProperty("--digits", String(width));

  const frag = document.createDocumentFragment();
  for (const line of parsed.lines) {
    const row = document.createElement("div");
    row.className = line.valid ? "row" : "row is-invalid";
    const no = document.createElement("span");
    no.className = "no";
    no.textContent = padNumber(line.line, width);
    const text = document.createElement("span");
    text.className = "text";
    if (line.prefixLength) {
      // Colour only — weight changes would shift glyph widths and misalign the textarea on top.
      const name = document.createElement("span");
      name.className = "name";
      name.textContent = line.text.slice(0, line.prefixLength);
      text.append(name, line.text.slice(line.prefixLength));
    } else {
      text.textContent = line.text;
    }
    row.append(no, text);
    if (!line.valid) {
      const warn = document.createElement("span");
      warn.className = "warn";
      warn.append(warnIcon.content.cloneNode(true));
      row.append(warn);
    }
    frag.append(row);
  }
  backdrop.replaceChildren(frag);

  currentLinks = parsed.links;
  const over = parsed.validCount > MAX_LINKS;
  validCount.textContent = over
    ? `${parsed.validCount} valid · first ${MAX_LINKS} used`
    : `${parsed.validCount} valid`;
  validCount.classList.toggle("is-zero", parsed.validCount === 0);
  invalidSummary.textContent = describeInvalid(parsed.invalidLines, parsed.lines.length);
  updateGenerateButton();
}

textarea.addEventListener("input", renderEditor);

textarea.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    form.requestSubmit();
  }
});

// The editor box is taller than its text when there are few lines; clicks in the blank area focus the textarea.
editor.addEventListener("mousedown", (e) => {
  if (e.target === textarea) return;
  e.preventDefault();
  textarea.focus();
  const end = textarea.value.length;
  textarea.setSelectionRange(end, end);
});

csvInput.addEventListener("change", async () => {
  const file = csvInput.files?.[0];
  csvInput.value = "";
  if (!file) return;
  const links = extractLinksFromCsv(await file.text());
  if (!links.length) {
    announce(`No links found in ${file.name}.`);
    return;
  }
  const existing = textarea.value.replace(/\s+$/, "");
  textarea.value = (existing ? existing + "\n" : "") + links.map(formatLine).join("\n");
  renderEditor();
  announce(`Imported ${links.length} link${links.length === 1 ? "" : "s"} from ${file.name}.`);
});

/* ---------------- Options ---------------- */

interface ColorControl {
  picker: HTMLInputElement;
  hex: HTMLInputElement;
  value: string;
}

const colors: Record<"fg" | "bg", ColorControl> = {
  fg: { picker: el("fg-picker"), hex: el("fg-hex"), value: "#0E0F12" },
  bg: { picker: el("bg-picker"), hex: el("bg-hex"), value: "#FFFFFF" },
};

function normalizeHex(raw: string): string | null {
  let v = raw.trim();
  if (!v.startsWith("#")) v = "#" + v;
  if (/^#[0-9a-f]{3}$/i.test(v)) v = "#" + [...v.slice(1)].map((c) => c + c).join("");
  return HEX.test(v) ? v.toUpperCase() : null;
}

function colorsValid(): boolean {
  return Object.values(colors).every((c) => c.hex.getAttribute("aria-invalid") !== "true");
}

function updateColorWarning(): void {
  const msg = colorWarning(colors.fg.value, colors.bg.value);
  colorWarningEl.textContent = msg;
  colorWarningEl.hidden = !msg;
}

for (const control of Object.values(colors)) {
  control.picker.addEventListener("input", () => {
    control.value = control.picker.value.toUpperCase();
    control.hex.value = control.value;
    control.hex.removeAttribute("aria-invalid");
    updateColorWarning();
    updateGenerateButton();
  });
  control.hex.addEventListener("input", () => {
    const v = normalizeHex(control.hex.value);
    if (v) {
      control.value = v;
      control.picker.value = v.toLowerCase();
      control.hex.removeAttribute("aria-invalid");
    } else {
      control.hex.setAttribute("aria-invalid", "true");
    }
    updateColorWarning();
    updateGenerateButton();
  });
  control.hex.addEventListener("blur", () => {
    control.hex.value = control.value;
    control.hex.removeAttribute("aria-invalid");
    updateGenerateButton();
  });
}

captionSwitch.addEventListener("click", () => {
  const on = captionSwitch.getAttribute("aria-checked") !== "true";
  captionSwitch.setAttribute("aria-checked", String(on));
});

function radioValue(name: string): string {
  const field = form.elements.namedItem(name) as RadioNodeList | null;
  return field?.value ?? "";
}

function readOptions(): RenderOptions {
  return {
    size: Number(radioValue("size")) || 1024,
    ecl: (radioValue("ecl") || "M") as ErrorLevel,
    fg: colors.fg.value,
    bg: colors.bg.value,
    caption: captionSwitch.getAttribute("aria-checked") === "true",
  };
}

function updateGenerateButton(): void {
  const n = currentLinks.length;
  generateLabel.textContent = n ? `Generate ${n} QR code${n === 1 ? "" : "s"}` : "Generate QR codes";
  generateBtn.disabled = n === 0 || !colorsValid();
}

/* ---------------- Results ---------------- */

interface Item {
  url: string;
  /** The link's label from the editor ("" when unnamed). */
  label: string;
  /** Download file name, e.g. "Spring Sale.png" or "qr-003.png". */
  file: string;
  card: HTMLLIElement;
  checkbox: HTMLInputElement;
  blob?: Blob;
  objectUrl?: string;
}

let items: Item[] = [];
let runId = 0;
let running = false;
let selecting = false;

function announce(message: string): void {
  announcer.textContent = "";
  requestAnimationFrame(() => (announcer.textContent = message));
}

function clearResults(): void {
  for (const item of items) if (item.objectUrl) URL.revokeObjectURL(item.objectUrl);
  items = [];
  grid.replaceChildren();
}

function createCard(link: LinkEntry, file: string): Item {
  const card = (cardTemplate.content.firstElementChild as HTMLLIElement).cloneNode(true) as HTMLLIElement;
  const q = <T extends Element>(sel: string) => card.querySelector(sel) as T;
  const shown = displayUrl(link.url);
  const title = q<HTMLParagraphElement>(".url");
  title.textContent = link.name || shown;
  title.title = link.url;
  title.classList.toggle("is-named", Boolean(link.name));
  q<HTMLParagraphElement>(".file").textContent = "Generating…";
  q<HTMLImageElement>(".qr-img").alt = `QR code for ${link.name ? `${link.name} (${shown})` : shown}`;
  const download = q<HTMLAnchorElement>(".dl--ready");
  download.download = file;
  download.setAttribute("aria-label", `Download ${file}`);
  const checkbox = q<HTMLInputElement>(".pick input");
  checkbox.setAttribute("aria-label", `Select ${file} (${shown})`);
  checkbox.addEventListener("change", updateZipButton);
  return { url: link.url, label: link.name, file, card, checkbox };
}

function readyItems(): Item[] {
  return items.filter((i) => i.blob);
}

function setProgress(done: number, total: number): void {
  const ready = readyItems().length;
  const failed = done - ready;
  resultsTitle.textContent = `${ready} of ${total} code${total === 1 ? "" : "s"} ready`;
  progressBar.setAttribute("aria-valuemax", String(total));
  progressBar.setAttribute("aria-valuenow", String(done));
  progressFill.style.setProperty("--p", total ? String(done / total) : "0");
  if (failed) resultsTitle.textContent += ` · ${failed} failed`;
}

function updateZipButton(): void {
  if (selecting) {
    const count = items.filter((i) => i.checkbox.checked).length;
    zipLabel.textContent = `Download ${count} selected (.zip)`;
    zipBtn.disabled = count === 0;
  } else {
    zipLabel.textContent = "Download all (.zip)";
    zipBtn.disabled = running || readyItems().length === 0;
  }
}

function setSelecting(on: boolean): void {
  selecting = on;
  grid.classList.toggle("is-selecting", on);
  selectBtn.setAttribute("aria-pressed", String(on));
  selectLabel.textContent = on ? "Cancel" : "Select";
  if (!on) for (const item of items) item.checkbox.checked = false;
  updateZipButton();
}

selectBtn.addEventListener("click", () => setSelecting(!selecting));

async function generate(): Promise<void> {
  const links = currentLinks.slice();
  if (!links.length || !colorsValid()) return;
  const opts = readOptions();
  const id = ++runId;
  running = true;

  setSelecting(false);
  clearResults();
  emptyState.hidden = true;
  toolbar.hidden = false;
  selectBtn.disabled = true;

  const total = links.length;
  const files = assignFileNames(links);
  const named = links.filter((l) => l.name).length;
  const stem = (f: string) => f.replace(/\.png$/, "");
  const naming =
    named === total
      ? "named from your labels"
      : named > 0
        ? `${named} named, ${total - named} numbered`
        : `named ${total > 1 ? `${stem(files[0])} … ${stem(files[total - 1])}` : stem(files[0])}`;
  const caption = opts.caption ? (named ? " · with caption" : " · with URL caption") : "";
  summaryHint.textContent = `PNG · ${opts.size} × ${outputHeight(opts)}${caption} · ${naming}`;

  items = links.map((link, i) => createCard(link, files[i]));
  grid.replaceChildren(...items.map((i) => i.card));
  setProgress(0, total);
  updateZipButton();
  announce(`Generating ${total} QR code${total === 1 ? "" : "s"}…`);

  for (const [i, item] of items.entries()) {
    if (id !== runId) return;
    const q = <T extends Element>(sel: string) => item.card.querySelector(sel) as T;
    try {
      const blob = await renderQrPng(item.url, opts, item.label);
      if (id !== runId) return;
      item.blob = blob;
      item.objectUrl = URL.createObjectURL(blob);
      q<HTMLImageElement>(".qr-img").src = item.objectUrl;
      q<HTMLAnchorElement>(".dl--ready").href = item.objectUrl;
      q<HTMLParagraphElement>(".file").textContent = `${item.file} · ${opts.size}px`;
      item.card.dataset.state = "ready";
    } catch {
      q<HTMLParagraphElement>(".file").textContent = "Too long to encode";
      item.card.dataset.state = "error";
    }
    setProgress(i + 1, total);
  }

  running = false;
  selectBtn.disabled = readyItems().length === 0;
  updateZipButton();
  const ready = readyItems().length;
  announce(
    ready === total
      ? `All ${total} QR code${total === 1 ? "" : "s"} are ready.`
      : `${ready} of ${total} QR codes are ready. ${total - ready} could not be encoded.`,
  );
}

form.addEventListener("submit", (e) => {
  e.preventDefault();
  void generate();
});

/* ---------------- ZIP download ---------------- */

function csvCell(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function saveBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

zipBtn.addEventListener("click", async () => {
  const chosen = selecting ? items.filter((i) => i.checkbox.checked && i.blob) : readyItems();
  if (!chosen.length) return;
  zipBtn.disabled = true;
  zipLabel.textContent = "Zipping…";
  try {
    const zip = new JSZip();
    for (const item of chosen) zip.file(item.file, item.blob as Blob);
    const rows = chosen.map((i) => [i.file, i.label, i.url].map(csvCell).join(","));
    zip.file("links.csv", ["file,name,url", ...rows].join("\n") + "\n");
    // PNGs are already compressed, so storing them is as small as deflating and much faster.
    const blob = await zip.generateAsync({ type: "blob", compression: "STORE" });
    const stamp = new Date().toISOString().slice(0, 16).replace(/[-:]/g, "").replace("T", "-");
    saveBlob(blob, `batchcode-qr-${stamp}.zip`);
    announce(`Downloaded ${chosen.length} QR code${chosen.length === 1 ? "" : "s"} as a ZIP file.`);
  } catch {
    announce("Couldn't build the ZIP file. Try again.");
  } finally {
    updateZipButton();
  }
});

renderEditor();
updateColorWarning();
