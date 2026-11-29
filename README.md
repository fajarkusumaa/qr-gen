# Batchcode — bulk QR generator

Paste up to 500 links (or import a CSV) and get a PNG QR code for each one, individually or as a ZIP. Everything runs in the browser; no links are uploaded anywhere.

Built with [Astro](https://astro.build) from the `bulk-qr-generator.pen` design.

## Features

- Line-numbered link editor with live validation (invalid lines are highlighted)
- CSV / TXT import — finds the URL column automatically (`,` `;` or tab delimited)
- PNG size 512 / 1024 / 2048 px, error correction L / M / Q / H, custom colours with a contrast warning
- Optional URL caption strip printed under each code
- Per-code download, “Download all” or “Select” a subset as a ZIP (includes a `links.csv` manifest)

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
