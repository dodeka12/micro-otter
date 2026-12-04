// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only
// Generate the demo catalogue from the demo folder itself.
//
// The catalogue is the only list of shipped demo collections, and it is never written by hand: a
// demo is added by adding its exported collection to `device/graphs/demo/`, and `npm run
// generate:demo-catalog` regenerates the list. Everything the shelf says about a demo — its title,
// tags and author — lives in that document's own Collection Settings, so this file carries file
// names only. `npm run check:demo-catalog` fails the build when the committed list has drifted from
// the folder.

import fs from 'fs';
import path from 'path';

const ROOT = process.cwd();

/**
 * The demo folder the catalogue lists. It is the `demo/` subfolder of the collection graphs root the
 * device manifest declares, which the app always ships under `graphs`.
 */
const DEMO_DIR = path.join(ROOT, 'src', 'micro_otter', 'nodes', 'device', 'graphs', 'demo');

/** The generated catalogue itself; it is not a demo document. */
const CATALOG_FILE = 'catalog.json';

/**
 * Catalogue shape the app understands; must agree with `DemoCatalog` in
 * `html/js/data/demo-collection-library.ts`.
 */
const SCHEMA_VERSION = 2;

/**
 * File the welcome dialog offers on first run. It is a normal demo file: dropping it silently
 * promotes the first demo in alphabetical order instead of leaving the dialog with nothing to open.
 */
const STARTER_FILE = 'welcome.json';

/**
 * List the demo documents the folder ships, sorted so the file is stable across machines.
 * @returns {string[]} Sibling `.json` file names, catalogue itself excluded.
 */
export function listDemoFiles() {
    return fs
        .readdirSync(DEMO_DIR, { withFileTypes: true })
        .filter((entry) => entry.isFile() && entry.name !== CATALOG_FILE)
        .map((entry) => entry.name)
        .filter((name) => name.toLowerCase().endsWith('.json'))
        .sort((left, right) => left.localeCompare(right, 'en'));
}

/**
 * Build the catalogue record for a demo folder listing.
 * @param {string[]} files - Demo file names, in catalogue order.
 * @returns {object} The catalogue record.
 */
export function buildCatalog(files) {
    const starter = files.includes(STARTER_FILE) ? STARTER_FILE : (files[0] ?? null);
    return { schemaVersion: SCHEMA_VERSION, starter, demos: files };
}

/**
 * Serialise a catalogue exactly as it is committed: four-space indent, one trailing newline.
 * @param {object} catalog - Catalogue record.
 * @returns {string} The file text.
 */
export function serializeCatalog(catalog) {
    return `${JSON.stringify(catalog, null, 4)}\n`;
}

/**
 * Regenerate `catalog.json`. The file is only written when its text changed, so a no-op run leaves
 * the working tree clean.
 * @returns {{files: string[], starter: string|null, written: boolean}} What was found and written.
 */
export function generateDemoCatalog() {
    if (!fs.existsSync(DEMO_DIR)) {
        throw new Error(`demo folder not found: ${path.relative(ROOT, DEMO_DIR)}`);
    }

    const files = listDemoFiles();
    const catalog = buildCatalog(files);
    const catalogPath = path.join(DEMO_DIR, CATALOG_FILE);
    const text = serializeCatalog(catalog);
    const current = fs.existsSync(catalogPath) ? fs.readFileSync(catalogPath, 'utf-8') : null;

    if (current !== text) {
        fs.writeFileSync(catalogPath, text);
    }
    return { ...catalog, written: current !== text };
}

const result = generateDemoCatalog();
console.log(
    `demo catalog: ${result.demos.length} demo(s), starter ${
        result.starter ?? 'none'
    }${result.written ? '' : ' (unchanged)'}`
);
