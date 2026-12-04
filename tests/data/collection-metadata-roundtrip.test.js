// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * @file Round-trip guard for the collection `metadata` block: the exported document, the
 * deserialiser that every import, database-restore and clone path funnels through, and the key set a
 * reader of an exported file may rely on.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { Collection } from '../../src/micro_otter/nodes/html/js/data/collection.js';
import { generateUuidV4 } from '../../src/micro_otter/nodes/html/js/data/uuid.js';

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const viewDir = path.join(repoRoot, 'src', 'micro_otter', 'nodes', 'html', 'js', 'views');

/** The metadata keys in the order the stored block writes them. */
const METADATA_KEYS = ['description', 'tags', 'author', 'licence', 'licenceUrl', 'source'];

/** The empty block, spelled out so a lost or added key fails the comparison. */
const EMPTY_METADATA = {
    description: '',
    tags: [],
    author: '',
    licence: '',
    licenceUrl: '',
    source: '',
};

/** A complete block: every text field filled and a two-entry tag list. */
const FILLED_METADATA = {
    description: 'Blink the on-board LED three times, then wait for a second.',
    tags: ['basics', 'gpio'],
    author: 'Micro-Otter Examples',
    licence: 'GPL-3.0-only',
    licenceUrl: 'https://www.gnu.org/licenses/gpl-3.0.html',
    source: 'Adapted from the MicroPython quick reference.',
};

/**
 * The view files that turn a stored document back into a collection: the JSON import, the database
 * restore and the manual backup selection. All three must deserialise, never rebuild field by field.
 */
const IMPORT_VIEW_FILES = [
    'workspace-view.ts',
    'db-restore-dialog-view.ts',
    'manual-collection-selection-dialog-view.ts',
];

/**
 * Build a collection carrying a metadata block.
 * @param {object} [metadata] The block to store; defaults to {@link FILLED_METADATA}.
 * @returns {Collection} A fresh collection with one empty graph.
 */
function createCollection(metadata = FILLED_METADATA) {
    return new Collection({
        id: generateUuidV4(),
        title: 'Round-trip Collection',
        graphs: [{ id: 'graph-1', name: 'Graph 1', nodes: [], connections: [] }],
        metadata: { ...metadata, tags: [...metadata.tags] },
    });
}

/**
 * Write a document to JSON text and read it back, exactly what an export file and its import do.
 * @param {object} data The stored document.
 * @returns {object} The document as a reader receives it.
 */
function writeAndRead(data) {
    return JSON.parse(JSON.stringify(data));
}

/**
 * Read one view source file.
 * @param {string} fileName The base name inside the views directory.
 * @returns {string} The file contents.
 */
function readViewSource(fileName) {
    return readFileSync(path.join(viewDir, fileName), 'utf8');
}

describe('Collection metadata round trip', () => {
    it('restores every field from the exported document', () => {
        const exported = writeAndRead(createCollection().toData());
        const restored = Collection.fromData(exported);

        assert.deepEqual(restored.getMetadata(), FILLED_METADATA);
    });

    it('writes the six keys at the top level of the exported document', () => {
        const exported = writeAndRead(createCollection().toData());

        assert.equal(typeof exported.metadata, 'object');
        assert.ok(!Array.isArray(exported.metadata), 'metadata must be a block, not a list');
        assert.deepEqual(Object.keys(exported.metadata), METADATA_KEYS);
    });

    it('keeps the block byte-identical through clone() and a second cycle', () => {
        const exported = writeAndRead(createCollection().toData());
        const firstPass = JSON.stringify(exported.metadata);

        const cloned = Collection.fromData(exported).clone();
        assert.deepEqual(cloned.getMetadata(), FILLED_METADATA);

        const secondPass = JSON.stringify(writeAndRead(cloned.toData()).metadata);
        assert.equal(secondPass, firstPass);
    });

    it('exports all six keys for an empty block, and reads a missing block back as empty', () => {
        const exported = createCollection(EMPTY_METADATA).toData();

        assert.deepEqual(exported.metadata, EMPTY_METADATA);
        assert.deepEqual(Object.keys(exported.metadata), METADATA_KEYS);
        assert.deepEqual(Collection.fromData(exported).getMetadata(), EMPTY_METADATA);

        const withoutBlock = writeAndRead(exported);
        delete withoutBlock.metadata;
        assert.deepEqual(Collection.fromData(withoutBlock).getMetadata(), EMPTY_METADATA);
    });

    it('deserialises imported, restored and cloned records through Collection.fromData', () => {
        for (const fileName of IMPORT_VIEW_FILES) {
            const source = readViewSource(fileName);

            assert.match(
                source,
                /Collection\.fromData\(/,
                `${fileName} must deserialise a stored collection through Collection.fromData()`
            );
            assert.doesNotMatch(
                source,
                /new Collection\s*\(/,
                `${fileName} must not rebuild an imported collection field by field: a hand-written ` +
                    'import silently drops the metadata block. If this view legitimately creates a ' +
                    'fresh collection, keep that call out of the import path and narrow this check to it.'
            );
        }
    });
});
