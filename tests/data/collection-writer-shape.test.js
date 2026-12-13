// Copyright (c) 2026 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * @file The persisted shape of a whole collection document.
 *
 * A guard rather than a snapshot: it asserts the node key set exactly and refuses any
 * definition key anywhere in a serialized node, so the snapshot cannot creep back in one field
 * at a time. It also reloads a slim document to prove hydration restores the ports the document
 * no longer stores, and that the connections survive that.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { Collection } from '../../src/micro_otter/nodes/html/js/data/collection.js';
import { createNodeDefinitionLookup } from '../../src/micro_otter/nodes/html/js/data/node-definition-resolver.js';

const COLLECTION_ID = '123e4567-e89b-42d3-a456-426614174000';

const PERSISTED_KEYS = [
    'id',
    'type',
    'userName',
    'x',
    'y',
    'width',
    'collapsed',
    'controlValues',
    'inputDefaults',
];

const DEFINITION_KEYS = [
    'typeName',
    'title',
    'icon',
    'color',
    'height',
    'inputs',
    'outputs',
    'controls',
];

/**
 * Serialized size bound for one node of the fixture.
 *
 * The fixture node measures 143 bytes; the bound leaves room for a longer user name or a second
 * control value and still fails long before a definition snapshot would fit.
 */
const NODE_BYTE_BOUND = 200;

const NODE_DEFINITIONS = {
    'core.constant': {
        title: { en: 'Constant' },
        icon: 'mdi:alpha-c-box',
        color: '#123456',
        defaultWidth: 180,
        controls: [{ id: 'value', type: 'number', label: { en: 'Value' }, defaultValue: 0 }],
        outputs: [{ id: 'out0', name: { en: 'Value' }, outputType: 'float' }],
    },
    'core.print': {
        title: { en: 'Print' },
        color: '#654321',
        defaultWidth: 200,
        controls: [{ id: 'title', type: 'text', label: { en: 'Title' }, defaultValue: '' }],
        inputs: [{ id: 'in0', name: { en: 'Value' }, allowedTypes: ['float'] }],
    },
};

/**
 * Definition lookup for the two node types of the fixture.
 * @returns {(typeId: string) => object | null} Resolver for
 *   `Collection.setNodeTypeDefinitionLookup()`.
 */
function createLookup() {
    return createNodeDefinitionLookup({
        getNodeType: (typeId) => NODE_DEFINITIONS[typeId] ?? null,
    });
}

/**
 * A two-node document written the way an earlier build wrote it: every node still carries the
 * definition snapshot, which the writer has to drop.
 * @returns {Collection} Collection with a definition lookup installed.
 */
function createCollection() {
    const collection = Collection.fromData({
        id: COLLECTION_ID,
        title: 'Writer Shape',
        targetId: 'generic',
        deviceRuntimeId: 'general',
        graphs: [
            {
                id: 'graph-1',
                name: 'Graph 1',
                triggerIntervalMs: 100,
                highlightColor: '#16a34a',
                nodes: [
                    {
                        id: 'node-1',
                        type: 'core.constant',
                        typeName: { en: 'Constant' },
                        icon: 'mdi:alpha-c-box',
                        color: '#123456',
                        x: 0,
                        y: 0,
                        width: 180,
                        height: 140,
                        inputs: [],
                        outputs: [{ id: 'out0', name: { en: 'Value' }, outputType: 'float' }],
                        controls: [
                            { id: 'value', type: 'number', label: { en: 'Value' }, default: 0 },
                        ],
                        controlValues: { value: 7 },
                        inputDefaults: {},
                        collapsed: false,
                    },
                    {
                        id: 'node-2',
                        type: 'core.print',
                        typeName: { en: 'Print' },
                        color: '#654321',
                        x: 260,
                        y: 0,
                        width: 200,
                        height: 140,
                        inputs: [{ id: 'in0', name: { en: 'Value' }, allowedTypes: ['float'] }],
                        outputs: [],
                        controls: [
                            { id: 'title', type: 'text', label: { en: 'Title' }, default: '' },
                        ],
                        controlValues: { title: 'Value' },
                        inputDefaults: {},
                        collapsed: true,
                    },
                ],
                connections: [{ fromNode: 'node-1', fromIndex: 0, toNode: 'node-2', toIndex: 0 }],
                nodeCounter: 2,
                viewportConfig: { translateX: 0, translateY: 0, scale: 1 },
            },
        ],
        activeGraphIdx: 0,
    });

    collection.setNodeTypeDefinitionLookup(createLookup());
    return collection;
}

/**
 * Collect every key of a serialized node record, looking inside nested objects but never inside
 * the two value maps: their keys are user data, and a control may legitimately be called
 * `title` or `value`.
 * @param {object} value - Record to walk.
 * @param {string[]} keys - Accumulator.
 * @returns {string[]} Keys found, outermost first.
 */
function collectNodeKeys(value, keys = []) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return keys;
    }

    Object.entries(value).forEach(([key, entry]) => {
        if (key === 'controlValues' || key === 'inputDefaults') {
            return;
        }
        keys.push(key);
        collectNodeKeys(entry, keys);
    });

    return keys;
}

describe('Collection document node shape', () => {
    it('writes the nine persisted keys for every node', () => {
        const nodes = createCollection().toData().graphs[0].nodes;

        assert.equal(nodes.length, 2);
        nodes.forEach((node) => {
            assert.deepEqual(Object.keys(node), PERSISTED_KEYS, `keys of node '${node.id}'`);
        });
    });

    it('writes no definition key anywhere in a node', () => {
        const nodes = createCollection().toData().graphs[0].nodes;

        nodes.forEach((node) => {
            const nestedKeys = collectNodeKeys(node);
            DEFINITION_KEYS.forEach((key) => {
                assert.equal(
                    nestedKeys.includes(key),
                    false,
                    `node '${node.id}' still writes '${key}'`
                );
            });
        });
    });

    it('keeps one serialized node below the recorded size bound', () => {
        const [node] = createCollection().toData().graphs[0].nodes;
        const bytes = JSON.stringify(node).length;

        assert.ok(
            bytes < NODE_BYTE_BOUND,
            `serialized node grew to ${bytes} bytes, bound is ${NODE_BYTE_BOUND}`
        );
    });

    it('reloads a slim document with its ports and connections', () => {
        const stored = JSON.parse(JSON.stringify(createCollection().toData()));

        const reloaded = Collection.fromData(stored);
        reloaded.setNodeTypeDefinitionLookup(createLookup());

        const graph = reloaded.getGraphArray()[0];
        assert.deepEqual(graph.getConnections(), [
            { fromNode: 'node-1', fromIndex: 0, toNode: 'node-2', toIndex: 0 },
        ]);
        assert.equal(graph.getNode('node-1').outputs.length, 1);
        assert.equal(graph.getNode('node-2').inputs.length, 1);
        assert.equal(graph.getNode('node-2').controls.length, 1);
        assert.deepEqual(graph.getNode('node-2').controlValues, { title: 'Value' });
    });
});
