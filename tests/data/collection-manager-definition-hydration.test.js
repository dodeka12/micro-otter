// Copyright (c) 2026 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * @file Runtime-driven definition hydration on the manager load path.
 *
 * Covers the two manager-specific situations of hydration: the runtime that is active when
 * a collection loads decides what its nodes hydrate to (so switching runtimes across loads
 * re-hydrates them), and a collection whose runtime is missing loads untouched instead of
 * throwing.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { indexedDB } from 'fake-indexeddb';

import { CollectionStore } from '../../src/micro_otter/nodes/html/js/data/collection-store.js';
import { CollectionManager } from '../../src/micro_otter/nodes/html/js/data/collection-manager.js';

const DB_NAME = 'micro-otter-collections';
const COLLECTION_ID = '223e4567-e89b-42d3-a456-426614174301';

globalThis.indexedDB = indexedDB;

/**
 * Drop the shared test database so every case starts from an empty store.
 * @returns {Promise<void>} Resolves when the delete request settled.
 */
function deleteDatabase() {
    return new Promise((resolve) => {
        const request = indexedDB.deleteDatabase(DB_NAME);
        request.onsuccess = () => resolve();
        request.onerror = () => resolve();
        request.onblocked = () => resolve();
    });
}

/**
 * Runtime stub whose demo node defaults its mode control to the given value.
 * @param {string} defaultMode - Default of the `mode` control.
 * @returns {object} Runtime with a `getNodeType()` method.
 */
function createRuntime(defaultMode) {
    return {
        getNodeType(typeId) {
            if (typeId !== 'demo-node') {
                return null;
            }
            return {
                title: { en: 'Demo Node' },
                icon: 'demo-icon',
                color: '#123456',
                defaultWidth: 200,
                minWidth: 180,
                maxWidth: 260,
                inputs: [{ id: 'in', name: { en: 'Input' }, allowedTypes: ['number'] }],
                outputs: [{ id: 'out', name: { en: 'Output' }, outputType: 'number' }],
                controls: [
                    {
                        id: 'mode',
                        type: 'dropdown',
                        label: { en: 'Mode' },
                        defaultValue: defaultMode,
                        options: ['auto', 'manual'],
                    },
                ],
            };
        },
    };
}

/**
 * Runtime collection stub that hands out one runtime for the `general` runtime id.
 * @param {object|null} runtime - Runtime to hand out, or `null` for a missing runtime.
 * @returns {{ getRuntime: (runtimeId: string) => object|null }} Runtime collection stub.
 */
function createRuntimeCollection(runtime) {
    return {
        getRuntime(runtimeId) {
            return runtime && runtimeId === 'general' ? runtime : null;
        },
    };
}

/**
 * Store one collection whose single node carries no definition-derived state.
 * @param {CollectionStore} store - Store to write into.
 * @returns {Promise<void>} Resolves when the record is written.
 */
async function storeSnapshotlessCollection(store) {
    const adapter = await store.getAdapter();
    await adapter.put({
        id: COLLECTION_ID,
        title: 'Hydration Load',
        targetId: 'generic_micropython',
        deviceRuntimeId: 'general',
        version: {
            major: 3,
            minor: 0,
            patch: 0,
            dirty: { major: false, minor: false, patch: false },
        },
        graphs: [
            {
                id: 'graph-1',
                name: 'Graph 1',
                triggerIntervalMs: 100,
                highlightColor: '#16a34a',
                nodes: [
                    {
                        id: 'node-1',
                        type: 'demo-node',
                        x: 0,
                        y: 0,
                        width: 140,
                        height: 90,
                        inputs: [],
                        outputs: [],
                        controls: [],
                        controlValues: {},
                        inputDefaults: {},
                    },
                ],
                connections: [],
                nodeCounter: 1,
                viewportConfig: { translateX: 0, translateY: 0, scale: 1 },
            },
        ],
        activeGraphIdx: 0,
    });
}

/**
 * Read the single node of the first graph of a collection.
 * @param {object} collection - Loaded collection.
 * @returns {object} The node.
 */
function readLoadedNode(collection) {
    return collection.getGraphArray()[0].getNodes()[0];
}

test('loadCollection hydrates the nodes through the collection runtime', async () => {
    await deleteDatabase();

    const store = new CollectionStore();
    await storeSnapshotlessCollection(store);

    const manager = new CollectionManager({
        collectionStore: store,
        runtimeCollection: createRuntimeCollection(createRuntime('auto')),
    });
    const loaded = await manager.loadCollection(COLLECTION_ID);

    assert.ok(loaded, 'Expected the collection to load');
    const node = readLoadedNode(loaded);
    assert.deepEqual(node.typeName, { en: 'Demo Node' });
    assert.equal(node.icon, 'demo-icon');
    assert.deepEqual(
        node.controls.map((control) => control.id),
        ['mode']
    );
    assert.deepEqual(node.controlValues, { mode: 'auto' });
});

test('a runtime switch re-hydrates the nodes on the next load', async () => {
    await deleteDatabase();

    const store = new CollectionStore();
    await storeSnapshotlessCollection(store);

    const firstLoad = await new CollectionManager({
        collectionStore: store,
        runtimeCollection: createRuntimeCollection(createRuntime('auto')),
    }).loadCollection(COLLECTION_ID);
    assert.deepEqual(readLoadedNode(firstLoad).controlValues, { mode: 'auto' });

    const secondLoad = await new CollectionManager({
        collectionStore: store,
        runtimeCollection: createRuntimeCollection(createRuntime('manual')),
    }).loadCollection(COLLECTION_ID);

    assert.deepEqual(readLoadedNode(secondLoad).controlValues, { mode: 'manual' });
    assert.equal(secondLoad.getVersionString(), '3.0.0');
});

test('loadCollection loads a collection whose runtime is missing without hydrating it', async () => {
    await deleteDatabase();

    const store = new CollectionStore();
    await storeSnapshotlessCollection(store);

    const manager = new CollectionManager({
        collectionStore: store,
        runtimeCollection: createRuntimeCollection(null),
    });

    const loaded = await manager.loadCollection(COLLECTION_ID);

    assert.ok(loaded, 'Expected the collection to load without a runtime');
    assert.deepEqual(readLoadedNode(loaded).controls, []);
    assert.deepEqual(readLoadedNode(loaded).controlValues, {});
    assert.equal(loaded.getVersionString(), '3.0.0');
});

test('loadCollection discards an unknown collection id', async () => {
    await deleteDatabase();

    const store = new CollectionStore();
    const manager = new CollectionManager({
        collectionStore: store,
        runtimeCollection: createRuntimeCollection(createRuntime('auto')),
    });

    assert.equal(await manager.loadCollection('923e4567-e89b-42d3-a456-426614174399'), null);
    assert.equal(await manager.loadCollection(''), null);
});
