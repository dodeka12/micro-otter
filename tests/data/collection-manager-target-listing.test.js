// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

// CollectionManager.listTargetsForRuntime(): the collection target listing is unfiltered.
//
// A design-time collection may name any target its runtime offers, whatever board happens to be
// connected; whether the flashed image can run the collection is judged at deploy. This file pins
// the listing order and the removal of the image filter, so a re-introduced filter is visible.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { CollectionManager } from '../../src/micro_otter/nodes/html/js/data/collection-manager.js';

/**
 * A collection store double the manager can hold without IndexedDB.
 * @returns {object} The store stub.
 */
function createCollectionStoreStub() {
    return {
        async getCollection() {
            return null;
        },
        async saveCollection() {},
        async deleteCollection() {},
        async listCollections() {
            return [];
        },
        async clearCollections() {},
    };
}

/**
 * A runtime double offering the given targets, plus its build-base ids.
 * @param {Array<{ id: string, name: string, buildBaseTargetId: string }>} targets - The targets.
 * @returns {object} The runtime.
 */
function createRuntime(targets) {
    return {
        getAvailableTargets: () =>
            targets.map((target) => ({
                id: target.id,
                displayName: target.name,
                buildBaseTargetId: target.buildBaseTargetId,
            })),
    };
}

/**
 * Build a manager over one runtime catalogue.
 * @param {Record<string, object>} runtimes - Runtimes by id.
 * @returns {CollectionManager} The manager.
 */
function createManager(runtimes) {
    return new CollectionManager({
        collectionStore: createCollectionStoreStub(),
        defaultDeviceRuntimeId: 'general',
        runtimeCollection: {
            getRuntime: (runtimeId) => runtimes[runtimeId] ?? null,
        },
    });
}

/** Two shipped targets whose build bases differ, in runtime order. */
const RUNTIME_TARGETS = [
    { id: 'esp32_wroom', name: 'ESP32 WROOM', buildBaseTargetId: 'esp32_wroom' },
    { id: 'esp32_s3', name: 'ESP32 S3', buildBaseTargetId: 'esp32_s3' },
];

describe('CollectionManager.listTargetsForRuntime', () => {
    it('lists every runtime target in runtime order, then the user targets', () => {
        const manager = createManager({ general: createRuntime(RUNTIME_TARGETS) });
        manager.setUserTargets([{ id: 'my-board', name: 'My board' }]);

        assert.deepEqual(manager.listTargetsForRuntime('general'), [
            { id: 'esp32_wroom', name: 'ESP32 WROOM' },
            { id: 'esp32_s3', name: 'ESP32 S3' },
            { id: 'my-board', name: 'My board' },
        ]);
    });

    it('lists a user target only once when it duplicates a runtime target', () => {
        const manager = createManager({ general: createRuntime(RUNTIME_TARGETS) });
        manager.setUserTargets([{ id: 'esp32_s3', name: 'My S3' }]);

        assert.deepEqual(
            manager.listTargetsForRuntime('general').map((target) => target.id),
            ['esp32_wroom', 'esp32_s3']
        );
    });

    it('falls back to the user targets for an unknown runtime', () => {
        const manager = createManager({ general: createRuntime(RUNTIME_TARGETS) });
        manager.setUserTargets([{ id: 'my-board', name: 'My board' }]);

        assert.deepEqual(manager.listTargetsForRuntime('missing'), [
            { id: 'my-board', name: 'My board' },
        ]);
    });

    it('no longer exposes the image-compatibility setters', () => {
        const manager = createManager({ general: createRuntime(RUNTIME_TARGETS) });

        assert.equal(typeof manager.setImageCompatibility, 'undefined');
        assert.equal(typeof manager.setAllowedWebTargetIds, 'undefined');
    });
});
