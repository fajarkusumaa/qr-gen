# Batchcode — bulk QR generator

Paste up to 500 links (or import a CSV) and get a PNG QR code for each one, individually or as a ZIP. Everything runs in the browser; no links are uploaded anywhere.

Built with [Astro](https://astro.build) from the `bulk-qr-generator.pen` design.

## Features

- Line-numbered link editor with live validation (invalid lines are highlighted)
- Optional name per link — `Spring Sale | https://acme.co/spring-sale` (also `,` `-` `:` or just a space before the URL).
  The name becomes the download file name (`Spring Sale.png`) and the caption; unnamed links fall back to `qr-001.png` and the URL.
  Clashing names get ` (2)`, ` (3)` …; characters not allowed in file names are removed.
- CSV / TXT import — finds the URL column automatically (`,` `;` or tab delimited), and picks up a `name` / `nama` / `label` column
- PNG size 512 / 1024 / 2048 px, error correction L / M / Q / H, custom colours with a contrast warning
- Optional caption strip printed under each code (the name, or the URL if unnamed)
- Per-code download, “Download all” or “Select” a subset as a ZIP (includes a `links.csv` manifest: file, name, url)

## Development

Requires Node `>=22.23.4` (see `.nvmrc`).

```sh
npm install
npm run dev        # http://localhost:4321
npm run build      # static site in dist/
```

## Tests

```sh
npx playwright install chromium   # first time only
npm test                          # unit (Vitest) + end-to-end (Playwright)
```

The end-to-end suite builds the site, generates codes in Chromium, downloads the PNGs/ZIP and decodes every QR to check it points at the right URL.
