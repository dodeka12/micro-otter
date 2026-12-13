// Copyright (c) 2026 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only
// Regenerate the shipped demo documents through the real loader and the node writer.
//
// A demo file is a normal collection document, so it must be written by the code that saves a
// collection — not by hand and not by an earlier build. This tool reads every demo through
// `Collection.fromData()` and writes `Collection.toData()` back, which keeps the file in the
// current stored shape: one record per node with the nine authored keys and no definition
// snapshot. The undo history is dropped (Locked Decision 8), because a demo has no history worth
// shipping and `demo-collection-library.ts` discards it on insert anyway.
//
// The tool imports the TypeScript data layer, so it runs with the repository's `tsx` loader:
// `node --import tsx tools/regenerate-demo-documents.mjs`. `npm run check:demo-documents` runs it
// and fails the build when a committed document has drifted from the writer.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import { Collection } from '../src/micro_otter/nodes/html/js/data/collection.js';

const ROOT = process.cwd();

/**
 * The demo folder the tool rewrites: the `demo/` subfolder of the collection graphs root the
 * device manifest declares, which the app always ships under `graphs`.
 */
const DEMO_DIR = path.join(ROOT, 'src', 'micro_otter', 'nodes', 'device', 'graphs', 'demo');

/** The generated catalogue in that folder; it is not a collection document. */
const CATALOG_FILE = 'catalog.json';

/**
 * List the demo documents the folder ships, sorted so the run order is stable across machines.
 *
 * @returns {string[]} Sibling `.json` file names, the catalogue itself excluded.
 */
export function listDemoDocuments() {
    return fs
        .readdirSync(DEMO_DIR, { withFileTypes: true })
        .filter((entry) => entry.isFile() && entry.name !== CATALOG_FILE)
        .map((entry) => entry.name)
        .filter((name) => name.toLowerCase().endsWith('.json'))
        .sort((left, right) => left.localeCompare(right, 'en'));
}

/**
 * Serialise a collection document exactly as it is committed: four-space indent, one trailing
 * newline, no history.
 *
 * @param {object} collectionData - Result of `Collection.toData()`.
 * @returns {string} The file text.
 */
export function serializeCollectionDocument(collectionData) {
    return `${JSON.stringify({ ...collectionData, history: null }, null, 4)}\n`;
}

/**
 * Rewrite one demo document through the loader and the writer.
 *
 * The file is only written when its text changed, so a no-op run leaves the working tree clean
 * and `check:demo-documents` can rely on `git diff --exit-code`.
 *
 * @param {string} fileName - Demo file name inside the demo folder.
 * @returns {{file: string, before: number, after: number, written: boolean}} Byte counts before
 *   and after the rewrite, and whether the file was written.
 */
export function regenerateDemoDocument(fileName) {
    const documentPath = path.join(DEMO_DIR, fileName);
    const current = fs.readFileSync(documentPath, 'utf-8');
    const collection = Collection.fromData(JSON.parse(current));
    const text = serializeCollectionDocument(collection.toData());
    collection.dispose();

    if (text !== current) {
        fs.writeFileSync(documentPath, text);
    }

    return {
        file: fileName,
        before: Buffer.byteLength(current, 'utf-8'),
        after: Buffer.byteLength(text, 'utf-8'),
        written: text !== current,
    };
}

/**
 * Rewrite every shipped demo document.
 *
 * @returns {Array<{file: string, before: number, after: number, written: boolean}>} One result per
 *   document, in folder order.
 */
export function regenerateDemoDocuments() {
    if (!fs.existsSync(DEMO_DIR)) {
        throw new Error(`demo folder not found: ${path.relative(ROOT, DEMO_DIR)}`);
    }

    return listDemoDocuments().map((fileName) => regenerateDemoDocument(fileName));
}

/**
 * Rewrite the demo folder and print one summary line.
 *
 * @returns {Array<{file: string, before: number, after: number, written: boolean}>} The per-document
 *   results, so a caller can report or assert on them.
 */
export function main() {
    const results = regenerateDemoDocuments();
    const changed = results.filter((result) => result.written);
    const bytesBefore = results.reduce((total, result) => total + result.before, 0);
    const bytesAfter = results.reduce((total, result) => total + result.after, 0);
    const detail = results
        .map((result) => `${result.file} ${result.before} → ${result.after} bytes`)
        .join(', ');
    console.log(
        `demo documents: ${changed.length} of ${results.length} rewritten (${bytesBefore} → ${bytesAfter} bytes) — ${detail}`
    );
    return results;
}

// The file also exports the pieces a test drives, so the rewrite only runs when this module is the
// entry point.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    main();
}
