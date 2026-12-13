// Copyright (c) 2026 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * @file Re-hydration from a placeholder to a normal node.
 *
 * Installing a definition set is what decides whether a node is a placeholder: a collection loaded
 * without the node package marks the affected nodes, and installing the lookup that carries the
 * package again turns them back into normal nodes without touching the stored document — position,
 * user name, control values and connections all survive.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { Collection } from '../../src/micro_otter/nodes/html/js/data/collection.js';

/** Runtime type of the constant node, always resolvable. */
const CONSTANT_TYPE = {
    title: { en: 'Constant' },
    color: '#123456',
    defaultWidth: 180,
    inputs: [],
    outputs: [{ id: 'value', name: { en: 'Value' }, outputType: 'float' }],
    controls: [],
};

/**
 * Runtime type of the `hello.greet` node the second lookup provides.
 * @returns {object} Runtime node type stub with one input and one control.
 */
function createHelloType() {
    return {
        title: { en: 'Greet' },
        color: '#654321',
        defaultWidth: 200,
        inputs: [{ id: 'volume', name: { en: 'Volume' }, allowedTypes: ['float'] }],
        outputs: [],
        controls: [
            {
                id: 'volume',
                type: 'number',
                label: { en: 'Volume' },
                defaultValue: 3,
            },
        ],
    };
}

/**
 * Build the lookup of one definition set.
 * @param {boolean} withHello - Whether the `hello` package is part of this definition set.
 * @returns {(typeId: string) => object|null} Resolver.
 */
function createLookup(withHello) {
    return (typeId) => {
        if (typeId === 'core.constant') {
            return CONSTANT_TYPE;
        }
        if (typeId === 'hello.greet' && withHello) {
            return createHelloType();
        }
        return null;
    };
}

/**
 * Collection with a greeting node fed by a constant node.
 * @returns {Collection} Collection with one graph, two nodes and one connection.
 */
function createCollection() {
    return new Collection({
        id: '33333333-3333-4333-8333-333333333333',
        title: 'Placeholder Recovery',
        deviceRuntimeId: 'general',
        targetId: 'esp32',
        graphs: [
            {
                id: 'graph-main',
                name: 'Main',
                nodes: [
                    { id: '1', type: 'core.constant', x: 0, y: 0, controlValues: {} },
                    {
                        id: '2',
                        type: 'hello.greet',
                        x: 320,
                        y: 40,
                        width: 260,
                        userName: { en: 'My Greeting' },
                        // `legacy` is not a control of the definition: hydration keeps the value of
                        // the controls the definition still declares and drops the rest.
                        controlValues: { volume: 9, legacy: 1 },
                    },
                ],
                connections: [{ fromNode: '1', fromIndex: 0, toNode: '2', toIndex: 0 }],
            },
        ],
    });
}

describe('Collection placeholder recovery', () => {
    it('marks a node whose package is not installed, and keeps its connection', () => {
        const collection = createCollection();
        collection.setNodeTypeDefinitionLookup(createLookup(false));

        const graph = collection.getGraphs()['graph-main'];
        const node = graph.getNode('2');

        assert.equal(node.isDefinitionMissing(), true);
        assert.deepEqual(node.inputs, []);
        assert.deepEqual(node.controls, []);
        assert.equal(graph.getConnections().length, 1);
    });

    it('turns the node back into a normal node when the package is installed', () => {
        const collection = createCollection();
        collection.setNodeTypeDefinitionLookup(createLookup(false));

        collection.setNodeTypeDefinitionLookup(createLookup(true));

        const graph = collection.getGraphs()['graph-main'];
        const node = graph.getNode('2');

        assert.equal(node.isDefinitionMissing(), false);
        assert.deepEqual(
            node.inputs.map((input) => input.id),
            ['volume']
        );
        assert.deepEqual(
            node.controls.map((control) => control.id),
            ['volume']
        );
        assert.deepEqual(node.controlValues, { volume: 9 });
        assert.deepEqual(node.typeName, { en: 'Greet' });
        assert.equal(node.color, '#654321');
    });

    it('keeps the stored document of the node across the recovery', () => {
        const collection = createCollection();
        collection.setNodeTypeDefinitionLookup(createLookup(false));
        collection.setNodeTypeDefinitionLookup(createLookup(true));

        const node = collection.getGraphs()['graph-main'].getNode('2');

        assert.equal(node.x, 320);
        assert.equal(node.y, 40);
        assert.equal(node.width, 260);
        assert.deepEqual(node.userName, { en: 'My Greeting' });
        assert.deepEqual(node.toData().controlValues, { volume: 9 });
        assert.equal(collection.getGraphs()['graph-main'].getConnections().length, 1);
    });

    it('marks the node again when the lookup is replaced by one without the package', () => {
        const collection = createCollection();
        collection.setNodeTypeDefinitionLookup(createLookup(true));
        const graph = collection.getGraphs()['graph-main'];
        assert.equal(graph.getNode('2').isDefinitionMissing(), false);

        collection.setNodeTypeDefinitionLookup(createLookup(false));

        assert.equal(graph.getNode('2').isDefinitionMissing(), true);
        // The ports hydrated by the earlier pass stay on the node, but nothing draws a connector
        // row for them while the flag is set; the stored document is untouched either way.
        assert.deepEqual(graph.getNode('2').toData().controlValues, { volume: 9 });
    });
});
