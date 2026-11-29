import { describe, expect, it } from "vitest";
import {
  MAX_LINKS,
  assignFileNames,
  colorWarning,
  contrastRatio,
  describeInvalid,
  displayUrl,
  extractLinksFromCsv,
  fileName,
  formatLine,
  isValidUrl,
  lineNumberWidth,
  parseCsv,
  parseLinks,
  safeFileStem,
  splitLine,
} from "../../src/lib/links";

describe("isValidUrl", () => {
  it.each([
    "https://acme.co/spring-sale",
    "http://acme.co",
    "https://wa.me/6281234567890",
    "https://instagram.com/acme.co?ref=qr#top",
  ])("accepts %s", (url) => expect(isValidUrl(url)).toBe(true));

  it.each([
    "htp//acme.co/broken",
    "acme.co/no-scheme",
    "ftp://acme.co/file",
    "javascript:alert(1)",
    "https://localhost",
    "https://acme.co/has space",
    "",
  ])("rejects %s", (url) => expect(isValidUrl(url)).toBe(false));
});

const urlsOf = (text: string) => parseLinks(text).links.map((l) => l.url);

describe("parseLinks", () => {
  it("keeps every line for the gutter but only counts non-blank ones", () => {
    const parsed = parseLinks("https://a.co/1\n\n  https://a.co/2  \nhtp//bad\n");
    expect(parsed.lines).toHaveLength(5);
    expect(parsed.links).toEqual([
      { url: "https://a.co/1", name: "" },
      { url: "https://a.co/2", name: "" },
    ]);
    expect(parsed.validCount).toBe(2);
    expect(parsed.invalidLines).toEqual([4]);
    expect(parsed.lines[1].valid).toBe(true);
  });

  it("handles Windows line endings", () => {
    expect(urlsOf("https://a.co/1\r\nhttps://a.co/2")).toEqual(["https://a.co/1", "https://a.co/2"]);
  });

  it("caps the URL list at MAX_LINKS but reports the full valid count", () => {
    const text = Array.from({ length: MAX_LINKS + 20 }, (_, i) => `https://a.co/${i}`).join("\n");
    const parsed = parseLinks(text);
    expect(parsed.links).toHaveLength(MAX_LINKS);
    expect(parsed.validCount).toBe(MAX_LINKS + 20);
  });

  it("keeps duplicates — each line becomes its own file", () => {
    expect(urlsOf("https://a.co\nhttps://a.co")).toHaveLength(2);
  });

  it("reads a name typed before the link", () => {
    const parsed = parseLinks("Spring Sale | https://acme.co/spring\nMenu Makan Siang https://acme.co/lunch\nhttps://acme.co/wifi");
    expect(parsed.links).toEqual([
      { name: "Spring Sale", url: "https://acme.co/spring" },
      { name: "Menu Makan Siang", url: "https://acme.co/lunch" },
      { name: "", url: "https://acme.co/wifi" },
    ]);
    // The backdrop colours "Spring Sale | " — the name plus its separator.
    expect(parsed.lines[0].prefixLength).toBe("Spring Sale | ".length);
    expect(parsed.lines[2].prefixLength).toBe(0);
  });

  it("marks a line invalid when the part after the name isn't a URL", () => {
    const parsed = parseLinks("Spring Sale | acme.co/spring\nJust a name");
    expect(parsed.links).toEqual([]);
    expect(parsed.invalidLines).toEqual([1, 2]);
  });
});

describe("splitLine", () => {
  it.each([
    ["Spring Sale | https://a.co/x", "Spring Sale", "https://a.co/x"],
    ["Spring Sale, https://a.co/x", "Spring Sale", "https://a.co/x"],
    ["Spring Sale - https://a.co/x", "Spring Sale", "https://a.co/x"],
    ["Promo: https://a.co/x", "Promo", "https://a.co/x"],
    ["Wi-Fi|https://a.co/x", "Wi-Fi", "https://a.co/x"],
    ["  Toko Jakarta    https://a.co/x  ", "Toko Jakarta", "https://a.co/x"],
    ["https://a.co/x", "", "https://a.co/x"],
    ["Redirect https://a.co/?to=https://b.co", "Redirect", "https://a.co/?to=https://b.co"],
    ["https://a.co/?to=https://b.co", "", "https://a.co/?to=https://b.co"],
  ])("%s", (line, name, url) => {
    expect(splitLine(line)).toMatchObject({ name, url });
  });
});

describe("assignFileNames", () => {
  it("uses names where given and numbers the rest by position", () => {
    expect(
      assignFileNames([
        { name: "Spring Sale", url: "https://a.co/1" },
        { name: "", url: "https://a.co/2" },
        { name: "Toko Jakarta", url: "https://a.co/3" },
      ]),
    ).toEqual(["Spring Sale.png", "qr-002.png", "Toko Jakarta.png"]);
  });

  it("de-duplicates clashing names case-insensitively", () => {
    const links = ["Menu", "menu", "Menu"].map((name) => ({ name, url: "https://a.co" }));
    expect(assignFileNames(links)).toEqual(["Menu.png", "menu (2).png", "Menu (3).png"]);
  });

  it("strips characters that aren't allowed in file names", () => {
    expect(safeFileStem('Promo: 50% / "Big" Sale?')).toBe("Promo 50% Big Sale");
    expect(safeFileStem("  trailing dots... ")).toBe("trailing dots");
    expect(assignFileNames([{ name: "???", url: "https://a.co" }])).toEqual(["qr-001.png"]);
    expect(assignFileNames([{ name: "CON", url: "https://a.co" }])).toEqual(["qr-001.png"]);
  });

  it("caps very long names", () => {
    expect(safeFileStem("x".repeat(200))).toHaveLength(80);
  });
});

describe("describeInvalid", () => {
  it("matches the design copy for one bad line", () => {
    expect(describeInvalid([7], 13)).toBe("1 invalid · line 07");
  });
  it("lists up to three lines then summarises", () => {
    expect(describeInvalid([1, 2, 3, 9, 10], 12)).toBe("5 invalid · lines 01, 02, 03 +2 more");
  });
  it("pads to the gutter width", () => {
    expect(describeInvalid([7], 120)).toBe("1 invalid · line 007");
  });
  it("is empty with no invalid lines", () => {
    expect(describeInvalid([], 3)).toBe("");
  });
});

describe("naming and display", () => {
  it("pads file names to at least three digits", () => {
    expect(fileName(0, 12)).toBe("qr-001.png");
    expect(fileName(11, 12)).toBe("qr-012.png");
    expect(fileName(0, 1500)).toBe("qr-0001.png");
  });
  it("sizes the gutter for the line count", () => {
    expect(lineNumberWidth(9)).toBe(2);
    expect(lineNumberWidth(100)).toBe(3);
  });
  it("shortens URLs for cards and captions", () => {
    expect(displayUrl("https://acme.co/spring-sale")).toBe("acme.co/spring-sale");
    expect(displayUrl("http://www.acme.co/")).toBe("acme.co");
  });
});

describe("CSV import", () => {
  it("parses quoted cells with commas and escaped quotes", () => {
    expect(parseCsv('name,url\n"Acme, Inc","https://a.co/?q=""x"""\n')).toEqual([
      ["name", "url"],
      ["Acme, Inc", 'https://a.co/?q="x"'],
    ]);
  });

  it("finds the URL column wherever it is, with names", () => {
    const csv = "name,link,notes\nSpring,https://acme.co/spring,promo\nLunch,https://acme.co/lunch,\n";
    expect(extractLinksFromCsv(csv)).toEqual([
      { name: "Spring", url: "https://acme.co/spring" },
      { name: "Lunch", url: "https://acme.co/lunch" },
    ]);
  });

  it("uses a labelled name column even when it comes after the URL", () => {
    const csv = "id,url,nama\n1,https://a.co/1,Toko Jakarta\n2,https://a.co/2,\n";
    expect(extractLinksFromCsv(csv)).toEqual([
      { name: "Toko Jakarta", url: "https://a.co/1" },
      { name: "", url: "https://a.co/2" },
    ]);
  });

  it("detects semicolon and tab delimiters", () => {
    expect(extractLinksFromCsv("a;https://a.co/1\nb;https://a.co/2")).toEqual([
      { name: "a", url: "https://a.co/1" },
      { name: "b", url: "https://a.co/2" },
    ]);
    expect(extractLinksFromCsv("a\thttps://a.co/1")).toEqual([{ name: "a", url: "https://a.co/1" }]);
  });

  it("falls back to the first column, skipping the header, when nothing looks like a URL", () => {
    expect(extractLinksFromCsv("url\nacme.co/a\nacme.co/b")).toEqual([
      { name: "", url: "acme.co/a" },
      { name: "", url: "acme.co/b" },
    ]);
  });

  it("strips a BOM and reads a plain list of links", () => {
    expect(extractLinksFromCsv("﻿https://a.co/1\r\nhttps://a.co/2\r\n")).toEqual([
      { name: "", url: "https://a.co/1" },
      { name: "", url: "https://a.co/2" },
    ]);
  });

  it("round-trips through the editor format", () => {
    const links = extractLinksFromCsv("name,url\nSpring Sale,https://a.co/1\n,https://a.co/2");
    const text = links.map(formatLine).join("\n");
    expect(text).toBe("Spring Sale | https://a.co/1\nhttps://a.co/2");
    expect(parseLinks(text).links).toEqual(links);
  });
});

describe("colour checks", () => {
  it("computes WCAG contrast", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 0);
    expect(contrastRatio("#nothex", "#FFFFFF")).toBeNull();
  });
  it("is quiet for the default dark-on-white", () => {
    expect(colorWarning("#0E0F12", "#FFFFFF")).toBe("");
  });
  it("warns about inverted and low-contrast codes", () => {
    expect(colorWarning("#FFFFFF", "#000000")).toMatch(/Light-on-dark/);
    expect(colorWarning("#BBBBBB", "#FFFFFF")).toMatch(/Low contrast/);
  });
});
