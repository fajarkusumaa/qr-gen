import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import JSZip from "jszip";
import jsQR from "jsqr";
import { PNG } from "pngjs";

const LINKS = ["https://acme.co/spring-sale", "https://acme.co/menu/lunch", "htp//acme.co/broken", "https://wa.me/6281234567890"];
const VALID = LINKS.filter((l) => l.startsWith("https://"));

function decode(buffer: Buffer): { text: string; width: number; height: number } {
  const png = PNG.sync.read(buffer);
  const result = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
  if (!result) throw new Error("QR code did not decode");
  return { text: result.data, width: png.width, height: png.height };
}

async function pasteLinks(page: Page, text: string) {
  await page.getByLabel("Links, one per line").fill(text);
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("validates links as you type", async ({ page }) => {
  const generate = page.locator("#generate-btn");
  await expect(generate).toBeDisabled();

  await pasteLinks(page, LINKS.join("\n"));
  await expect(page.locator("#valid-count")).toHaveText("3 valid");
  await expect(page.locator("#invalid-summary")).toHaveText("1 invalid · line 03");
  await expect(page.locator(".editor-backdrop .row.is-invalid")).toHaveCount(1);
  await expect(generate).toHaveText(/Generate 3 QR codes/);
  await expect(generate).toBeEnabled();
});

test("generates scannable PNGs and zips them", async ({ page }) => {
  await pasteLinks(page, LINKS.join("\n"));
  await page.getByRole("radio", { name: "512 px" }).check();
  await page.getByRole("switch", { name: "Print name under each code" }).click();
  await page.locator("#generate-btn").click();

  await expect(page.locator("#results-title")).toHaveText("3 of 3 codes ready");
  await expect(page.locator('.card[data-state="ready"]')).toHaveCount(3);
  await expect(page.locator("#summary-hint")).toHaveText("PNG · 512 × 512 · named qr-001 … qr-003");
  await expect(page.locator(".card .file").first()).toHaveText("qr-001.png · 512px");

  const single = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download qr-002.png" }).click();
  const one = await single;
  expect(one.suggestedFilename()).toBe("qr-002.png");
  expect(decode(await readFile(await one.path())).text).toBe(VALID[1]);

  const zipped = page.waitForEvent("download");
  await page.locator("#zip-btn").click();
  const download = await zipped;
  expect(download.suggestedFilename()).toMatch(/^batchcode-qr-\d{8}-\d{4}\.zip$/);

  const zip = await JSZip.loadAsync(await readFile(await download.path()));
  expect(Object.keys(zip.files).sort()).toEqual(["links.csv", "qr-001.png", "qr-002.png", "qr-003.png"]);
  for (const [i, url] of VALID.entries()) {
    const png = decode(await zip.file(`qr-00${i + 1}.png`)!.async("nodebuffer"));
    expect(png).toEqual({ text: url, width: 512, height: 512 });
  }
  expect(await zip.file("links.csv")!.async("string")).toBe(
    `file,name,url\n${VALID.map((u, i) => `qr-00${i + 1}.png,,${u}`).join("\n")}\n`,
  );
});

test("named links download under their names", async ({ page }) => {
  await pasteLinks(
    page,
    ["Spring Sale | https://acme.co/spring-sale", "Toko: Jakarta/Pusat https://acme.co/store", "https://acme.co/wifi", "spring sale, https://acme.co/dupe"].join("\n"),
  );
  await expect(page.locator("#valid-count")).toHaveText("4 valid");
  await expect(page.locator(".editor-backdrop .row .name")).toHaveCount(3);
  await page.locator("#generate-btn").click();

  await expect(page.locator('.card[data-state="ready"]')).toHaveCount(4);
  await expect(page.locator("#summary-hint")).toHaveText(
    "PNG · 1024 × 1137 · with caption · 3 named, 1 numbered",
  );
  await expect(page.locator(".card .url").first()).toHaveText("Spring Sale");

  const single = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download Spring Sale.png" }).click();
  expect((await single).suggestedFilename()).toBe("Spring Sale.png");

  const zipped = page.waitForEvent("download");
  await page.locator("#zip-btn").click();
  const zip = await JSZip.loadAsync(await readFile(await (await zipped).path()));
  expect(Object.keys(zip.files).sort()).toEqual([
    "Spring Sale.png",
    "Toko Jakarta Pusat.png",
    "links.csv",
    "qr-003.png",
    "spring sale (2).png",
  ]);
  const png = decode(await zip.file("Toko Jakarta Pusat.png")!.async("nodebuffer"));
  expect(png.text).toBe("https://acme.co/store");
  expect(await zip.file("links.csv")!.async("string")).toBe(
    [
      "file,name,url",
      "Spring Sale.png,Spring Sale,https://acme.co/spring-sale",
      "Toko Jakarta Pusat.png,Toko: Jakarta/Pusat,https://acme.co/store",
      "qr-003.png,,https://acme.co/wifi",
      "spring sale (2).png,spring sale,https://acme.co/dupe",
      "",
    ].join("\n"),
  );
});

test("caption adds a strip below the code and it still scans", async ({ page }) => {
  await pasteLinks(page, VALID[0]);
  await page.getByRole("radio", { name: "H 30%" }).check();
  await page.locator("#generate-btn").click();
  await expect(page.locator("#summary-hint")).toHaveText("PNG · 1024 × 1137 · with URL caption · named qr-001");
  await expect(page.locator(".card .url").first()).not.toHaveClass(/is-named/);

  const pending = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download qr-001.png" }).click();
  const png = decode(await readFile(await (await pending).path()));
  expect(png).toEqual({ text: VALID[0], width: 1024, height: 1137 });

  // The taller captioned image must fit inside the square preview, not get clipped by it.
  const fit = await page.locator(".card .qr-box").first().evaluate((box) => {
    const img = box.querySelector("img")!;
    return { box: box.clientHeight, img: img.clientHeight };
  });
  expect(fit.img).toBeLessThanOrEqual(fit.box);
});

test("select mode zips only the chosen codes", async ({ page }) => {
  await pasteLinks(page, VALID.join("\n"));
  await page.locator("#generate-btn").click();
  await expect(page.locator('.card[data-state="ready"]')).toHaveCount(3);

  await page.locator("#select-btn").click();
  await expect(page.locator("#zip-btn")).toBeDisabled();
  await page.getByLabel(/Select qr-003\.png/).check({ force: true });
  await expect(page.locator("#zip-label")).toHaveText("Download 1 selected (.zip)");

  const pending = page.waitForEvent("download");
  await page.locator("#zip-btn").click();
  const zip = await JSZip.loadAsync(await readFile(await (await pending).path()));
  expect(Object.keys(zip.files).sort()).toEqual(["links.csv", "qr-003.png"]);

  await page.locator("#select-btn").click();
  await expect(page.locator("#zip-label")).toHaveText("Download all (.zip)");
});

test("imports links from a CSV file", async ({ page }) => {
  await page.locator("#csv-input").setInputFiles({
    name: "links.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("name,url\nSpring,https://acme.co/spring\nLunch,https://acme.co/lunch\n"),
  });
  await expect(page.getByLabel("Links, one per line")).toHaveValue(
    "Spring | https://acme.co/spring\nLunch | https://acme.co/lunch",
  );
  await expect(page.locator("#valid-count")).toHaveText("2 valid");
});

test("rejects a malformed colour and warns on low contrast", async ({ page }) => {
  await pasteLinks(page, VALID[0]);
  const fg = page.getByRole("textbox", { name: "Foreground", exact: true });
  await fg.fill("#12");
  await expect(fg).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#generate-btn")).toBeDisabled();

  await fg.fill("#CCCCCC");
  await expect(page.locator("#generate-btn")).toBeEnabled();
  await expect(page.locator("#color-warning")).toHaveText(/Low contrast/);
});
