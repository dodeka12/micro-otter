// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * @file Tests for the `wiring` block: key helpers, the normalisation table, write and delete
 * semantics, canonical equality, copying, and the `Collection` field with its event and its round
 * trip through `toData()` / `fromData()`.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { assertAppEventPayloadType } from '../../src/micro_otter/nodes/html/js/core/app-event.js';
import { Collection } from '../../src/micro_otter/nodes/html/js/data/collection.js';
import {
    WIRING_SCHEMA_VERSION,
    copyCollectionWiring,
    createCollectionWiringKey,
    createEmptyCollectionWiring,
    isSameCollectionWiring,
    normalizeCollectionWiring,
    readCollectionWiringNote,
    splitCollectionWiringKey,
    writeCollectionWiringNote,
} from '../../src/micro_otter/nodes/html/js/data/collection-wiring.js';
import { generateUuidV4 } from '../../src/micro_otter/nodes/html/js/data/uuid.js';

const GRAPH_ID = 'init-graph';
const NODE_ID = 'servo-1';
const CONTROL_ID = 'pinId';

/**
 * Build the empty block for assertions.
 * @returns {object} `{ version, notes: {} }`.
 */
function emptyBlock() {
    return { version: WIRING_SCHEMA_VERSION, notes: {} };
}

/**
 * Build a collection with one graph.
 * @returns {Collection} A fresh collection.
 */
function createCollection() {
    return new Collection({
        id: generateUuidV4(),
        title: 'Wiring Collection',
        graphs: [{ id: GRAPH_ID, name: 'Graph 1', nodes: [], connections: [] }],
    });
}

describe('wiring key helpers', () => {
    it('round-trips a graph id and a node id', () => {
        const uuid = generateUuidV4();
        const key = createCollectionWiringKey(uuid, 'graph-1');

        assert.equal(key, `${uuid}/graph-1`);
        assert.deepEqual(splitCollectionWiringKey(key), { graphId: uuid, nodeId: 'graph-1' });
    });

    it('trims both halves when building a key', () => {
        assert.equal(createCollectionWiringKey('  init-graph ', ' servo-1  '), 'init-graph/servo-1');
    });

    it('builds an empty key when a half is blank', () => {
        assert.equal(createCollectionWiringKey('', NODE_ID), '');
        assert.equal(createCollectionWiringKey(GRAPH_ID, '   '), '');
        assert.equal(createCollectionWiringKey(undefined, NODE_ID), '');
        assert.equal(createCollectionWiringKey(GRAPH_ID, null), '');
    });

    it('rejects a key that cannot be split into exactly two halves', () => {
        for (const key of ['', '/', 'init-graph/', '/servo-1', '  /  ', 'a/b/c', 42, null, undefined]) {
            assert.equal(
                splitCollectionWiringKey(key),
                null,
                `key ${JSON.stringify(key)} should be rejected`
            );
        }
    });

    it('splits a key whose halves only surround whitespace', () => {
        assert.deepEqual(splitCollectionWiringKey(' init-graph / servo-1 '), {
            graphId: 'init-graph',
            nodeId: 'servo-1',
        });
    });
});

describe('normalizeCollectionWiring', () => {
    it('reads an absent or unusable value as the empty block', () => {
        for (const value of [undefined, null, 'nonsense', 42, []]) {
            assert.deepEqual(
                normalizeCollectionWiring(value),
                { wiring: emptyBlock(), changed: true },
                `value ${JSON.stringify(value)} should load as the empty block`
            );
        }
    });

    it('accepts a valid block without reporting a change', () => {
        const block = {
            version: WIRING_SCHEMA_VERSION,
            notes: { [`${GRAPH_ID}/${NODE_ID}`]: { [CONTROL_ID]: 'GPIO 18' } },
        };

        assert.deepEqual(normalizeCollectionWiring(block), { wiring: block, changed: false });
    });

    it('resets a foreign version but keeps notes that normalise', () => {
        const { wiring, changed } = normalizeCollectionWiring({
            version: 7,
            notes: { [`${GRAPH_ID}/${NODE_ID}`]: { [CONTROL_ID]: 'GPIO 18' } },
        });

        assert.equal(changed, true);
        assert.equal(wiring.version, WIRING_SCHEMA_VERSION);
        assert.deepEqual(wiring.notes, { [`${GRAPH_ID}/${NODE_ID}`]: { [CONTROL_ID]: 'GPIO 18' } });
    });

    it('drops keys other than version and notes', () => {
        const { wiring, changed } = normalizeCollectionWiring({
            version: WIRING_SCHEMA_VERSION,
            notes: {},
            pins: { a: 1 },
        });

        assert.equal(changed, true);
        assert.deepEqual(wiring, emptyBlock());
    });

    it('reads a notes value that is not a plain object as empty notes', () => {
        for (const notes of ['nonsense', 42, [], null]) {
            assert.deepEqual(
                normalizeCollectionWiring({ version: WIRING_SCHEMA_VERSION, notes }),
                { wiring: emptyBlock(), changed: true },
                `notes ${JSON.stringify(notes)} should load as empty`
            );
        }
    });

    it('drops a node key it cannot address', () => {
        const { wiring, changed } = normalizeCollectionWiring({
            version: WIRING_SCHEMA_VERSION,
            notes: {
                '/servo-1': { [CONTROL_ID]: 'GPIO 18' },
                'init-graph/': { [CONTROL_ID]: 'GPIO 18' },
                'init-graph/servo-1/pin': { [CONTROL_ID]: 'GPIO 18' },
                [`${GRAPH_ID}/${NODE_ID}`]: { [CONTROL_ID]: 'GPIO 19' },
            },
        });

        assert.equal(changed, true);
        assert.deepEqual(wiring.notes, { [`${GRAPH_ID}/${NODE_ID}`]: { [CONTROL_ID]: 'GPIO 19' } });
    });

    it('drops a node key whose value is not a plain object', () => {
        const { wiring, changed } = normalizeCollectionWiring({
            version: WIRING_SCHEMA_VERSION,
            notes: { [`${GRAPH_ID}/${NODE_ID}`]: 'GPIO 18' },
        });

        assert.equal(changed, true);
        assert.deepEqual(wiring.notes, {});
    });

    it('drops controls with a blank id, a non-string value or empty text', () => {
        const { wiring, changed } = normalizeCollectionWiring({
            version: WIRING_SCHEMA_VERSION,
            notes: {
                [`${GRAPH_ID}/${NODE_ID}`]: {
                    '  ': 'GPIO 18',
                    [CONTROL_ID]: 42,
                    other: '   ',
                    kept: 'GPIO 19',
                },
            },
        });

        assert.equal(changed, true);
        assert.deepEqual(wiring.notes, { [`${GRAPH_ID}/${NODE_ID}`]: { kept: 'GPIO 19' } });
    });

    it('drops a node key that is left without controls', () => {
        const { wiring, changed } = normalizeCollectionWiring({
            version: WIRING_SCHEMA_VERSION,
            notes: { [`${GRAPH_ID}/${NODE_ID}`]: { [CONTROL_ID]: '  ' } },
        });

        assert.equal(changed, true);
        assert.deepEqual(wiring, emptyBlock());
    });

    it('trims note text and folds line breaks to one space', () => {
        const { wiring, changed } = normalizeCollectionWiring({
            version: WIRING_SCHEMA_VERSION,
            notes: {
                [`${GRAPH_ID}/${NODE_ID}`]: {
                    [CONTROL_ID]: '  Servo signal\r\non GPIO 18  ',
                },
            },
        });

        assert.equal(changed, true);
        assert.deepEqual(wiring.notes, {
            [`${GRAPH_ID}/${NODE_ID}`]: { [CONTROL_ID]: 'Servo signal on GPIO 18' },
        });
    });

    it('keeps the first of two keys that normalise to the same node key', () => {
        const { wiring, changed } = normalizeCollectionWiring({
            version: WIRING_SCHEMA_VERSION,
            notes: {
                [`${GRAPH_ID}/${NODE_ID}`]: { [CONTROL_ID]: 'GPIO 18' },
                [` ${GRAPH_ID}/${NODE_ID} `]: { [CONTROL_ID]: 'GPIO 19' },
            },
        });

        assert.equal(changed, true);
        assert.deepEqual(wiring.notes, { [`${GRAPH_ID}/${NODE_ID}`]: { [CONTROL_ID]: 'GPIO 18' } });
    });

    it('is idempotent for every malformed sample', () => {
        const samples = [
            undefined,
            null,
            42,
            [],
            {},
            { version: 7, notes: {} },
            { version: WIRING_SCHEMA_VERSION, notes: 'nonsense', extra: true },
            { version: WIRING_SCHEMA_VERSION, notes: { '/x': { a: 'b' } } },
            { version: WIRING_SCHEMA_VERSION, notes: { 'a/b': { '  ': 'GPIO 1' } } },
            { version: WIRING_SCHEMA_VERSION, notes: { 'a/b': { c: '  GPIO 2\r\n' } } },
            { version: WIRING_SCHEMA_VERSION, notes: { [` ${GRAPH_ID}/${NODE_ID} `]: { d: 7 } } },
        ];

        for (const sample of samples) {
            const first = normalizeCollectionWiring(sample);
            const second = normalizeCollectionWiring(first.wiring);

            assert.equal(
                second.changed,
                false,
                `second pass over ${JSON.stringify(sample)} should report no change`
            );
            assert.deepEqual(second.wiring, first.wiring);
        }
    });
});


describe('writeCollectionWiringNote', () => {
    it('sets a note without mutating the source block', () => {
        const source = createEmptyCollectionWiring();
        const next = writeCollectionWiringNote(source, GRAPH_ID, NODE_ID, CONTROL_ID, 'GPIO 18');

        assert.deepEqual(next, {
            version: WIRING_SCHEMA_VERSION,
            notes: { [`${GRAPH_ID}/${NODE_ID}`]: { [CONTROL_ID]: 'GPIO 18' } },
        });
        assert.deepEqual(source, emptyBlock());
    });

    it('overwrites an existing note and keeps the other controls of the node', () => {
        const source = {
            version: WIRING_SCHEMA_VERSION,
            notes: { [`${GRAPH_ID}/${NODE_ID}`]: { [CONTROL_ID]: 'GPIO 18', other: 'keep me' } },
        };
        const next = writeCollectionWiringNote(source, GRAPH_ID, NODE_ID, CONTROL_ID, 'GPIO 19');

        assert.deepEqual(next.notes[`${GRAPH_ID}/${NODE_ID}`], {
            [CONTROL_ID]: 'GPIO 19',
            other: 'keep me',
        });
        assert.equal(source.notes[`${GRAPH_ID}/${NODE_ID}`][CONTROL_ID], 'GPIO 18');
    });

    it('clears a control and drops the node key when it was the last note', () => {
        const source = {
            version: WIRING_SCHEMA_VERSION,
            notes: { [`${GRAPH_ID}/${NODE_ID}`]: { [CONTROL_ID]: 'GPIO 18' } },
        };

        assert.deepEqual(
            writeCollectionWiringNote(source, GRAPH_ID, NODE_ID, CONTROL_ID, '   '),
            emptyBlock()
        );
    });

    it('clears one control and keeps the node key while another note remains', () => {
        const source = {
            version: WIRING_SCHEMA_VERSION,
            notes: { [`${GRAPH_ID}/${NODE_ID}`]: { [CONTROL_ID]: 'GPIO 18', other: 'keep me' } },
        };
        const next = writeCollectionWiringNote(source, GRAPH_ID, NODE_ID, CONTROL_ID, '');

        assert.deepEqual(next.notes, { [`${GRAPH_ID}/${NODE_ID}`]: { other: 'keep me' } });
    });

    it('returns an unchanged copy for blank ids instead of throwing', () => {
        const source = {
            version: WIRING_SCHEMA_VERSION,
            notes: { [`${GRAPH_ID}/${NODE_ID}`]: { [CONTROL_ID]: 'GPIO 18' } },
        };

        for (const [graphId, nodeId, controlId] of [
            ['', NODE_ID, CONTROL_ID],
            [GRAPH_ID, '  ', CONTROL_ID],
            [GRAPH_ID, NODE_ID, '  '],
        ]) {
            const next = writeCollectionWiringNote(source, graphId, nodeId, controlId, 'GPIO 19');
            assert.deepEqual(next, source);
            assert.notEqual(next.notes, source.notes, 'the result must not share the source notes');
        }
    });

    it('folds a line break in the written text', () => {
        const next = writeCollectionWiringNote(
            null,
            GRAPH_ID,
            NODE_ID,
            CONTROL_ID,
            ' line one\r\nline two '
        );

        assert.equal(next.notes[`${GRAPH_ID}/${NODE_ID}`][CONTROL_ID], 'line one line two');
    });

    it('always carries the current version', () => {
        const next = writeCollectionWiringNote(
            { version: 9, notes: {} },
            GRAPH_ID,
            NODE_ID,
            CONTROL_ID,
            'x'
        );

        assert.equal(next.version, WIRING_SCHEMA_VERSION);
    });
});


describe('isSameCollectionWiring', () => {
    const left = {
        version: WIRING_SCHEMA_VERSION,
        notes: {
            [`${GRAPH_ID}/${NODE_ID}`]: { [CONTROL_ID]: 'GPIO 18', other: 'b' },
            'init-graph/led-1': { pin: 'GPIO 2' },
        },
    };

    it('compares equal regardless of key insertion order', () => {
        const right = {
            version: WIRING_SCHEMA_VERSION,
            notes: {
                'init-graph/led-1': { pin: 'GPIO 2' },
                [`${GRAPH_ID}/${NODE_ID}`]: { other: 'b', [CONTROL_ID]: 'GPIO 18' },
            },
        };

        assert.equal(isSameCollectionWiring(left, right), true);
    });

    it('reports differing text, a missing control and an extra node key', () => {
        assert.equal(
            isSameCollectionWiring(left, {
                version: WIRING_SCHEMA_VERSION,
                notes: {
                    [`${GRAPH_ID}/${NODE_ID}`]: { [CONTROL_ID]: 'GPIO 19', other: 'b' },
                    'init-graph/led-1': { pin: 'GPIO 2' },
                },
            }),
            false
        );
        assert.equal(
            isSameCollectionWiring(left, {
                version: WIRING_SCHEMA_VERSION,
                notes: {
                    [`${GRAPH_ID}/${NODE_ID}`]: { [CONTROL_ID]: 'GPIO 18' },
                    'init-graph/led-1': { pin: 'GPIO 2' },
                },
            }),
            false
        );
        assert.equal(
            isSameCollectionWiring(left, {
                version: WIRING_SCHEMA_VERSION,
                notes: { [`${GRAPH_ID}/${NODE_ID}`]: { [CONTROL_ID]: 'GPIO 18', other: 'b' } },
            }),
            false
        );
    });

    it('reports a foreign version as different', () => {
        assert.equal(isSameCollectionWiring(left, { ...left, version: 2 }), false);
    });
});

describe('copyCollectionWiring', () => {
    it('copies both levels so a mutation cannot reach the source', () => {
        const source = {
            version: WIRING_SCHEMA_VERSION,
            notes: { [`${GRAPH_ID}/${NODE_ID}`]: { [CONTROL_ID]: 'GPIO 18' } },
        };
        const copy = copyCollectionWiring(source);

        copy.notes[`${GRAPH_ID}/${NODE_ID}`][CONTROL_ID] = 'GPIO 19';
        copy.notes['init-graph/led-1'] = { pin: 'GPIO 2' };

        assert.deepEqual(source.notes, { [`${GRAPH_ID}/${NODE_ID}`]: { [CONTROL_ID]: 'GPIO 18' } });
    });

    it('reads a missing block as the empty block', () => {
        assert.deepEqual(copyCollectionWiring(null), emptyBlock());
        assert.deepEqual(copyCollectionWiring(undefined), emptyBlock());
    });

    it('never shares a nested object between two copies', () => {
        const source = {
            version: WIRING_SCHEMA_VERSION,
            notes: { [`${GRAPH_ID}/${NODE_ID}`]: { [CONTROL_ID]: 'GPIO 18' } },
        };

        assert.notEqual(copyCollectionWiring(source).notes, copyCollectionWiring(source).notes);
    });
});

describe('readCollectionWiringNote', () => {
    const block = {
        version: WIRING_SCHEMA_VERSION,
        notes: { [`${GRAPH_ID}/${NODE_ID}`]: { [CONTROL_ID]: 'GPIO 18' } },
    };

    it('reads the stored text of one control', () => {
        assert.equal(readCollectionWiringNote(block, GRAPH_ID, NODE_ID, CONTROL_ID), 'GPIO 18');
    });

    it('reads an unknown node, control or blank id as empty text', () => {
        assert.equal(readCollectionWiringNote(block, GRAPH_ID, 'other-node', CONTROL_ID), '');
        assert.equal(readCollectionWiringNote(block, GRAPH_ID, NODE_ID, 'other-control'), '');
        assert.equal(readCollectionWiringNote(block, '', NODE_ID, CONTROL_ID), '');
        assert.equal(readCollectionWiringNote(null, GRAPH_ID, NODE_ID, CONTROL_ID), '');
    });
});


describe('Collection wiring block', () => {
    it('carries notes through toData() and fromData()', () => {
        const collection = new Collection({
            id: generateUuidV4(),
            title: 'Wiring Collection',
            graphs: [{ id: GRAPH_ID, name: 'Graph 1', nodes: [], connections: [] }],
            wiring: { notes: { [`${GRAPH_ID}/${NODE_ID}`]: { [CONTROL_ID]: ' GPIO 18 ' } } },
        });

        assert.deepEqual(collection.getWiring(), {
            version: WIRING_SCHEMA_VERSION,
            notes: { [`${GRAPH_ID}/${NODE_ID}`]: { [CONTROL_ID]: 'GPIO 18' } },
        });

        const stored = collection.toData();
        assert.deepEqual(stored.wiring.notes, {
            [`${GRAPH_ID}/${NODE_ID}`]: { [CONTROL_ID]: 'GPIO 18' },
        });

        const restored = Collection.fromData(stored);
        assert.equal(
            readCollectionWiringNote(restored.getWiring(), GRAPH_ID, NODE_ID, CONTROL_ID),
            'GPIO 18'
        );
    });

    it('stores a note and clears it again', () => {
        const collection = createCollection();

        collection.setWiringNote(GRAPH_ID, NODE_ID, CONTROL_ID, 'GPIO 18');
        assert.equal(
            readCollectionWiringNote(collection.getWiring(), GRAPH_ID, NODE_ID, CONTROL_ID),
            'GPIO 18'
        );

        collection.setWiringNote(GRAPH_ID, NODE_ID, CONTROL_ID, '');
        assert.deepEqual(collection.getWiring(), emptyBlock());
    });

    it('protects the stored block from a caller mutating what it read', () => {
        const collection = createCollection();
        collection.setWiringNote(GRAPH_ID, NODE_ID, CONTROL_ID, 'GPIO 18');

        const first = collection.getWiring();
        const second = collection.getWiring();
        first.notes[`${GRAPH_ID}/${NODE_ID}`][CONTROL_ID] = 'GPIO 19';

        assert.equal(second.notes[`${GRAPH_ID}/${NODE_ID}`][CONTROL_ID], 'GPIO 18');
        assert.equal(
            readCollectionWiringNote(collection.getWiring(), GRAPH_ID, NODE_ID, CONTROL_ID),
            'GPIO 18'
        );
    });

    it('emits one typed wiring event for a real change and none for a repeat', () => {
        const collection = createCollection();
        const received = [];
        collection.on('*', (event) => {
            if (event.name === 'wiring') {
                received.push(event);
            }
        });

        collection.setWiringNote(GRAPH_ID, NODE_ID, CONTROL_ID, 'GPIO 18');
        collection.setWiringNote(GRAPH_ID, NODE_ID, CONTROL_ID, 'GPIO 18');

        assert.equal(received.length, 1);
        const validated = assertAppEventPayloadType(
            received[0],
            'Collection.WiringChanged.v1',
            'Collection listener'
        );
        assert.equal(validated.detail.collectionId, collection.getId());
        assert.deepEqual(validated.detail.wiring.notes, {
            [`${GRAPH_ID}/${NODE_ID}`]: { [CONTROL_ID]: 'GPIO 18' },
        });

        validated.detail.wiring.notes[`${GRAPH_ID}/${NODE_ID}`][CONTROL_ID] = 'mutated';
        assert.equal(
            readCollectionWiringNote(collection.getWiring(), GRAPH_ID, NODE_ID, CONTROL_ID),
            'GPIO 18'
        );
    });

    it('leaves the version flags alone', () => {
        const collection = createCollection();
        const before = collection.getVersionString();

        collection.setWiringNote(GRAPH_ID, NODE_ID, CONTROL_ID, 'GPIO 18');

        assert.equal(collection.getVersionString(), before);
        assert.equal(collection.getVersion().isDirty(), false);
    });

    it('reports a missing block as a shape upgrade, never a repair', () => {
        const collection = createCollection();
        const stored = collection.toData();
        delete stored.wiring;

        const {
            normalizations,
            repairs,
            repairedData,
            collection: restored,
        } = Collection.fromDataWithRepair(stored);

        assert.deepEqual(repairs, []);
        assert.equal(normalizations.length, 1);
        assert.equal(normalizations[0].code, 'collection-wiring-shape-upgrade');
        assert.equal(normalizations[0].field, 'wiring');
        assert.equal(normalizations[0].previousValue, undefined);
        assert.deepEqual(repairedData.wiring, emptyBlock());
        assert.deepEqual(restored.getWiring(), emptyBlock());
    });

    it('reports no normalization for an untouched record', () => {
        const collection = createCollection();
        const stored = collection.toData();

        const { normalizations, repairs } = Collection.fromDataWithRepair(stored);

        assert.deepEqual(repairs, []);
        assert.deepEqual(normalizations, []);
    });
});

