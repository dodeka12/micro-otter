// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * @file Tests that `CollectionStore` writes a shape upgrade back without asking: a record
 * stored before the `metadata` block existed gains it on the first load, silently and once,
 * and never appears in the startup repair list.
 */

import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { indexedDB } from 'fake-indexeddb';
import { CollectionStore } from '../../src/micro_otter/nodes/html/js/data/collection-store.js';
import { NodeGraph } from '../../src/micro_otter/nodes/html/js/data/node-graph.js';
import { generateUuidV4 } from '../../src/micro_otter/nodes/html/js/data/uuid.js';

globalThis.indexedDB = indexedDB;

const DB_NAME = 'micro-otter-collections';

/** The `wiring` block of a record that is already current: no notes, current version. */
const EMPTY_WIRING = { version: 1, notes: {} };

/** The `diagram` block of a record that is already current: no picture, current version. */
const EMPTY_DIAGRAM = { version: 1, fileName: '', caption: '', svg: '' };

/**
 * Delete the collections database so each test starts from an empty store.
 * @returns {Promise<void>} Resolves when the delete request settles.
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
 * Build a stored record in the shape an earlier app version wrote.
 *
 * A test that means "this record is already current" passes every block it carries; `wiring` is
 * conditional because an absent one is itself the shape upgrade under test, while `diagram`
 * defaults to the empty block for the same reason mirrored the other way: without it every
 * "already current" case would report a shape upgrade it did not ask for. A case that wants the
 * pre-diagram shape deletes the key from the returned record.
 * @param {{ id: string, metadata?: unknown, verifiedRun?: unknown, wiring?: unknown,
 *     diagram?: unknown, activeGraphIdx?: number }} options Record fields.
 * @returns {object} Stored record.
 */
function buildRecord({
    id,
    metadata,
    verifiedRun,
    wiring,
    diagram = EMPTY_DIAGRAM,
    activeGraphIdx = 0,
}) {
    const graph = new NodeGraph({ id: 'graph-1', name: 'Graph 1' });
    const record = {
        id,
        title: 'Legacy Collection',
        targetId: 'generic_micropython',
        deviceRuntimeId: 'general',
        version: { version_string: '0.0.0' },
        graphs: [graph.toData()],
        activeGraphIdx,
        diagram,
    };

    if (metadata !== undefined) {
        record.metadata = metadata;
    }

    if (verifiedRun !== undefined) {
        record.verifiedRun = verifiedRun;
    }

    if (wiring !== undefined) {
        record.wiring = wiring;
    }

    return record;
}

/**
 * Capture the app logger for the duration of one test.
 * @returns {{ calls: Array<object>, restore: () => void }} Captured calls and a restorer.
 */
function captureLogs() {
    const calls = [];
    const previous = globalThis.__microOtterLog;
    globalThis.__microOtterLog = {
        log: (component, eventName, level, payload) =>
            calls.push({ component, eventName, level, payload }),
    };

    return {
        calls,
        restore: () => {
            if (previous === undefined) {
                delete globalThis.__microOtterLog;
            } else {
                globalThis.__microOtterLog = previous;
            }
        },
    };
}

/**
 * Count the `put` calls the store makes from now on.
 * @param {object} adapter Store adapter to observe.
 * @returns {() => number} Reader for the current count.
 */
function countPuts(adapter) {
    const originalPut = adapter.put.bind(adapter);
    let count = 0;
    adapter.put = (record) => {
        count += 1;
        return originalPut(record);
    };
    return () => count;
}

/**
 * Read the `normalized-record` log entries from the captured calls.
 * @param {Array<object>} calls Captured logger calls.
 * @returns {Array<object>} Matching entries.
 */
function normalizationLogs(calls) {
    return calls.filter((call) => call.eventName === 'normalized-record');
}

describe('CollectionStore metadata normalization', () => {
    let logs;

    beforeEach(async () => {
        await deleteDatabase();
        logs = captureLogs();
    });

    afterEach(() => {
        logs.restore();
    });

    it('adds the block to a record stored without one, silently', async () => {
        const store = new CollectionStore();
        const adapter = await store.getAdapter();
        const recordId = generateUuidV4();
        await adapter.put(buildRecord({ id: recordId }));
        const putCount = countPuts(adapter);

        const collections = await store.listCollections();

        assert.equal(collections.length, 1);
        assert.deepEqual(collections[0].getMetadata(), {
            description: '',
            tags: [],
            author: '',
            licence: '',
            licenceUrl: '',
            source: '',
        });
        assert.equal(putCount(), 1);

        const persisted = await adapter.get(recordId);
        assert.deepEqual(persisted.metadata, {
            description: '',
            tags: [],
            author: '',
            licence: '',
            licenceUrl: '',
            source: '',
        });

        assert.deepEqual(store.getLastLoadRepairs(), []);

        const entries = normalizationLogs(logs.calls);
        assert.equal(entries.length, 1);
        assert.equal(entries[0].component, 'CollectionStore');
        assert.equal(entries[0].level, 'debug');
        assert.equal(entries[0].payload.collectionId, recordId);
        assert.equal(entries[0].payload.normalizations[0].code, 'metadata-added');
        assert.equal(entries[0].payload.normalizations[0].field, 'metadata');

        adapter.close();
    });

    it('normalizes a damaged block and still reports no repair', async () => {
        const store = new CollectionStore();
        const adapter = await store.getAdapter();
        const recordId = generateUuidV4();
        await adapter.put(
            buildRecord({
                id: recordId,
                metadata: {
                    description: 'Blink',
                    tags: 'basics',
                    licenceUrl: 'javascript:alert(1)',
                    bogus: 'dropped',
                },
            })
        );
        const putCount = countPuts(adapter);

        await store.listCollections();

        assert.equal(putCount(), 1);
        const persisted = await adapter.get(recordId);
        assert.equal(persisted.metadata.description, 'Blink');
        assert.deepEqual(persisted.metadata.tags, []);
        assert.equal(persisted.metadata.licenceUrl, '');
        assert.equal(Object.hasOwn(persisted.metadata, 'bogus'), false);
        assert.deepEqual(store.getLastLoadRepairs(), []);

        const entries = normalizationLogs(logs.calls);
        assert.equal(entries.length, 1);
        assert.equal(entries[0].payload.normalizations[0].code, 'metadata-normalized');

        adapter.close();
    });

    it('repairs and normalizes the same record without swallowing either', async () => {
        const store = new CollectionStore();
        const adapter = await store.getAdapter();
        const recordId = generateUuidV4();
        await adapter.put(buildRecord({ id: recordId, activeGraphIdx: 6 }));
        const putCount = countPuts(adapter);

        const collections = await store.listCollections();

        assert.equal(collections.length, 1);
        assert.equal(collections[0].getActiveGraphIdx(), 0);
        assert.equal(putCount(), 1);

        const persisted = await adapter.get(recordId);
        assert.equal(persisted.activeGraphIdx, 0);
        assert.equal(persisted.metadata.description, '');

        const repairs = store.getLastLoadRepairs();
        assert.equal(repairs.length, 1);
        assert.equal(repairs[0].collectionId, recordId);
        assert.equal(repairs[0].repairs.length, 1);
        assert.equal(repairs[0].repairs[0].field, 'activeGraphIdx');

        assert.ok(normalizationLogs(logs.calls).length >= 1);

        adapter.close();
    });

    it('reports nothing on a second load of the rewritten store', async () => {
        const store = new CollectionStore();
        const adapter = await store.getAdapter();
        await adapter.put(buildRecord({ id: generateUuidV4() }));

        await store.listCollections();

        logs.calls.length = 0;
        const putCount = countPuts(adapter);
        await store.listCollections();

        assert.equal(putCount(), 0);
        assert.deepEqual(store.getLastLoadRepairs(), []);
        assert.deepEqual(normalizationLogs(logs.calls), []);

        adapter.close();
    });

    it('does not re-write a record that already carries a valid block', async () => {
        const store = new CollectionStore();
        const adapter = await store.getAdapter();
        await adapter.put(
            buildRecord({
                id: generateUuidV4(),
                metadata: {
                    description: 'Blink an LED',
                    tags: ['basics', 'gpio'],
                    author: 'Christian',
                    licence: 'MIT',
                    licenceUrl: 'https://www.gnu.org/licenses/gpl-3.0.html',
                    source: 'Based on the Basics demo',
                },
                wiring: EMPTY_WIRING,
            })
        );
        const putCount = countPuts(adapter);

        await store.listCollections();

        assert.equal(putCount(), 0);
        assert.deepEqual(normalizationLogs(logs.calls), []);

        adapter.close();
    });

    it('upgrades the record through getCollection() too', async () => {
        const store = new CollectionStore();
        const adapter = await store.getAdapter();
        const recordId = generateUuidV4();
        await adapter.put(buildRecord({ id: recordId }));
        const putCount = countPuts(adapter);

        const collection = await store.getCollection(recordId);

        assert.equal(collection.getId(), recordId);
        assert.equal(putCount(), 1);

        const persisted = await adapter.get(recordId);
        assert.deepEqual(persisted.metadata, {
            description: '',
            tags: [],
            author: '',
            licence: '',
            licenceUrl: '',
            source: '',
        });
        assert.deepEqual(store.getLastLoadRepairs(), []);

        const entries = normalizationLogs(logs.calls);
        assert.equal(entries.length, 1);
        assert.equal(entries[0].payload.normalizations[0].code, 'metadata-added');

        adapter.close();
    });

    it('does not re-write a record that never carried a verified run', async () => {
        const store = new CollectionStore();
        const adapter = await store.getAdapter();
        const recordId = generateUuidV4();
        await adapter.put(
            buildRecord({
                id: recordId,
                metadata: {
                    description: 'Blink',
                    tags: [],
                    author: '',
                    licence: '',
                    licenceUrl: '',
                    source: '',
                },
                wiring: EMPTY_WIRING,
            })
        );
        const putCount = countPuts(adapter);

        await store.listCollections();

        assert.equal(putCount(), 0);
        assert.deepEqual(normalizationLogs(logs.calls), []);
        assert.deepEqual(store.getLastLoadRepairs(), []);
        const persisted = await adapter.get(recordId);
        assert.equal(Object.hasOwn(persisted, 'verifiedRun'), false);

        adapter.close();
    });

    it('drops a damaged verified run and still reports no repair', async () => {
        const store = new CollectionStore();
        const adapter = await store.getAdapter();
        const recordId = generateUuidV4();
        await adapter.put(
            buildRecord({
                id: recordId,
                metadata: {
                    description: 'Blink',
                    tags: [],
                    author: '',
                    licence: '',
                    licenceUrl: '',
                    source: '',
                },
                verifiedRun: { appVersion: '1.44.3', targetId: 'generic_micropython' },
            })
        );
        const putCount = countPuts(adapter);

        await store.listCollections();

        assert.equal(putCount(), 1);
        const persisted = await adapter.get(recordId);
        assert.equal(persisted.verifiedRun, null);
        assert.deepEqual(store.getLastLoadRepairs(), []);

        const entries = normalizationLogs(logs.calls);
        assert.equal(entries.length, 1);
        assert.equal(entries[0].level, 'debug');
        assert.equal(entries[0].payload.normalizations[0].code, 'verified-run-dropped');
        assert.equal(entries[0].payload.normalizations[0].field, 'verifiedRun');

        adapter.close();
    });

    it('keeps a valid verified run through a load', async () => {
        const store = new CollectionStore();
        const adapter = await store.getAdapter();
        const recordId = generateUuidV4();
        const verifiedRun = {
            verifiedAt: '2026-12-01T10:15:30.000Z',
            appVersion: '1.44.3.dev1+gbb05ead28.d20261128',
            deviceRuntimeId: 'general',
            targetId: 'generic_micropython',
            collectionVersion: '0.0.0',
            packages: [{ id: 'core', version: '0.46.5' }],
        };
        await adapter.put(
            buildRecord({
                id: recordId,
                metadata: {
                    description: 'Blink',
                    tags: [],
                    author: '',
                    licence: '',
                    licenceUrl: '',
                    source: '',
                },
                verifiedRun,
                wiring: EMPTY_WIRING,
            })
        );
        const putCount = countPuts(adapter);

        const collections = await store.listCollections();

        assert.equal(putCount(), 0);
        assert.deepEqual(normalizationLogs(logs.calls), []);
        assert.deepEqual(collections[0].getVerifiedRun(), verifiedRun);

        adapter.close();
    });

    it('adds the wiring block to a record stored without one, silently', async () => {
        const store = new CollectionStore();
        const adapter = await store.getAdapter();
        const recordId = generateUuidV4();
        await adapter.put(
            buildRecord({
                id: recordId,
                metadata: {
                    description: 'Blink',
                    tags: [],
                    author: '',
                    licence: '',
                    licenceUrl: '',
                    source: '',
                },
            })
        );
        const putCount = countPuts(adapter);

        await store.listCollections();

        assert.equal(putCount(), 1);
        assert.deepEqual(store.getLastLoadRepairs(), []);

        const persisted = await adapter.get(recordId);
        assert.deepEqual(persisted.wiring, EMPTY_WIRING);

        const entries = normalizationLogs(logs.calls);
        assert.equal(entries.length, 1);
        assert.equal(entries[0].payload.normalizations[0].code, 'collection-wiring-shape-upgrade');
        assert.equal(entries[0].payload.normalizations[0].field, 'wiring');

        adapter.close();
    });

    it('adds the diagram block to a record stored without one, silently', async () => {
        const store = new CollectionStore();
        const adapter = await store.getAdapter();
        const recordId = generateUuidV4();
        const record = buildRecord({
            id: recordId,
            metadata: {
                description: 'Blink',
                tags: [],
                author: '',
                licence: '',
                licenceUrl: '',
                source: '',
            },
            wiring: EMPTY_WIRING,
        });
        delete record.diagram;
        await adapter.put(record);
        const putCount = countPuts(adapter);

        await store.listCollections();

        assert.equal(putCount(), 1);
        assert.deepEqual(store.getLastLoadRepairs(), []);

        const persisted = await adapter.get(recordId);
        assert.deepEqual(persisted.diagram, EMPTY_DIAGRAM);

        const entries = normalizationLogs(logs.calls);
        assert.equal(entries.length, 1);
        assert.equal(entries[0].payload.normalizations[0].code, 'collection-diagram-shape-upgrade');
        assert.equal(entries[0].payload.normalizations[0].field, 'diagram');

        adapter.close();
    });
});
