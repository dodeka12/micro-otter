// Copyright (c) 2026 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * @file Transpilation of a collection that contains placeholder nodes.
 *
 * A node whose type the active runtime does not provide cannot become firmware, so the capability
 * gate that already runs before transpilation reports it - once per node, with the same message the
 * node's tooltip shows - and transpilation never starts. The function-graph-managed ids are
 * app-provided on purpose and stay unreported.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { CollectionManager } from '../../src/micro_otter/nodes/html/js/data/collection-manager.js';
import { Collection } from '../../src/micro_otter/nodes/html/js/data/collection.js';
import { DeviceTargetInfo } from '../../src/micro_otter/nodes/html/js/data/device-target.js';

/**
 * Collection store that holds nothing.
 * @returns {object} Store stub.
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
 * Runtime that provides one node type and no other.
 * @returns {object} Device-runtime stub.
 */
function makeRuntime() {
    return {
        getNodeType(typeId) {
            if (typeId === 'stdmo.emit') {
                return { title: 'Emit', inputs: [], outputs: [], controls: [] };
            }
            return null;
        },
        getDeviceTarget(targetId) {
            return new DeviceTargetInfo({ id: targetId, pinCapabilities: {} });
        },
    };
}

/**
 * Build a collection with one graph holding the given node types.
 * @param {string[]} typeIds Node type ids, one node each.
 * @returns {Collection} Collection under test.
 */
function makeCollection(typeIds) {
    return new Collection({
        id: '22222222-2222-4222-8222-222222222222',
        title: 'Placeholder Validation',
        deviceRuntimeId: 'general',
        targetId: 'esp32',
        graphs: [
            {
                id: 'graph-1',
                name: 'Graph 1',
                nodes: typeIds.map((type, index) => ({
                    id: `node-${index + 1}`,
                    type,
                    controlValues: {},
                })),
                connections: [],
            },
        ],
    });
}

/**
 * Build a manager whose transpiler records whether it ran.
 * @returns {{manager: CollectionManager, wasTranspiled: () => boolean}} Manager and the flag reader.
 */
function makeManager() {
    let transpiled = false;
    const manager = new CollectionManager({
        collectionStore: createCollectionStoreStub(),
        runtimeCollection: { getRuntime: () => makeRuntime() },
        transpiler: {
            async transpile() {
                transpiled = true;
                return { code: '# generated' };
            },
        },
    });
    return { manager, wasTranspiled: () => transpiled };
}

/** English message the placeholder node shows, used verbatim in the transpile error. */
const EXPECTED_PLACEHOLDER_MESSAGE =
    'Unknown node type "hello.greet". Node package "hello" is not installed or does not provide this type. Install the add-on, then reload the workspace.';

describe('CollectionManager placeholder validation', () => {
    it('reports one error per placeholder node and refuses to transpile', async () => {
        const { manager, wasTranspiled } = makeManager();
        const collection = makeCollection(['hello.greet']);

        const errors = await manager._validateCapabilitiesForTranspile(collection, makeRuntime());

        assert.deepEqual(errors, [`Graph 1 → node 'node-1' (hello.greet): ${EXPECTED_PLACEHOLDER_MESSAGE}`]);

        await assert.rejects(
            () => manager.transpileCollection(collection),
            /Capability validation failed before transpilation/
        );
        assert.equal(wasTranspiled(), false);
    });

    it('reports two placeholders as two errors, one per node', async () => {
        const { manager } = makeManager();
        const collection = makeCollection(['hello.greet', 'hello.greet']);

        const errors = await manager._validateCapabilitiesForTranspile(collection, makeRuntime());

        assert.equal(errors.length, 2);
        assert.ok(errors[0].includes("node 'node-1' (hello.greet)"));
        assert.ok(errors[1].includes("node 'node-2' (hello.greet)"));
    });

    it('reports nothing when every node type resolves', async () => {
        const { manager, wasTranspiled } = makeManager();
        const collection = makeCollection(['stdmo.emit']);

        const errors = await manager._validateCapabilitiesForTranspile(collection, makeRuntime());

        assert.deepEqual(errors, []);
        await manager.transpileCollection(collection);
        assert.equal(wasTranspiled(), true);
    });

    it('does not report the function-graph-managed ids, which no package provides', async () => {
        const { manager, wasTranspiled } = makeManager();
        const collection = makeCollection([
            'graph.function.input',
            'graph.function.output',
            'function_graph.graph-1',
        ]);

        const errors = await manager._validateCapabilitiesForTranspile(collection, makeRuntime());

        assert.deepEqual(errors, []);
        await manager.transpileCollection(collection);
        assert.equal(wasTranspiled(), true);
    });
});
