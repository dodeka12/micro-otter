// Copyright (c) 2026 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * @file The in-memory placeholder flag of a node.
 *
 * A node whose type no installed definition provides is a placeholder: it keeps its identity,
 * geometry and stored values but must not claim ports. The flag lives in memory only — it is never
 * part of the written document — and definition hydration decides it, so installing a definition is
 * also the recovery.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import NodeData from '../../src/micro_otter/nodes/html/js/data/node-data.js';
import { NodeGraph } from '../../src/micro_otter/nodes/html/js/data/node-graph.js';

/** Keys of one written node document (the slim-writer contract of phase 2). */
const STORED_NODE_KEYS = [
    'collapsed',
    'controlValues',
    'id',
    'inputDefaults',
    'type',
    'userName',
    'width',
    'x',
    'y',
];

/**
 * Lookup that resolves nothing, standing in for a runtime without the node package.
 * @returns {null} No definition.
 */
function noDefinition() {
    return null;
}

/**
 * Lookup that resolves the `hello.greet` type only.
 * @param {string} typeId - Node type id to resolve.
 * @returns {object|null} Runtime node type or `null`.
 */
function helloLookup(typeId) {
    if (typeId !== 'hello.greet') {
        return null;
    }
    return {
        title: { en: 'Greet' },
        color: '#334455',
        defaultWidth: 200,
        inputs: [{ id: 'name', name: { en: 'Name' }, allowedTypes: ['string'] }],
        outputs: [{ id: 'out', name: { en: 'Out' }, outputType: 'string' }],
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

describe('NodeData placeholder flag', () => {
    it('defaults to a normal node', () => {
        const node = new NodeData({ id: '1', type: 'hello.greet' });

        assert.equal(node.isDefinitionMissing(), false);
    });

    it('never reaches the written document', () => {
        const node = new NodeData({ id: '1', type: 'hello.greet', x: 5, y: 6 });
        node.setDefinitionMissing(true);

        const data = node.toData();

        assert.deepEqual(Object.keys(data).sort(), STORED_NODE_KEYS);
        assert.equal('definitionMissing' in data, false);
    });

    it('survives an in-memory copy', () => {
        const node = new NodeData({ id: '1', type: 'hello.greet' });
        node.setDefinitionMissing(true);

        const copy = new NodeData(node.toInternalData());

        assert.equal(copy.isDefinitionMissing(), true);
    });

    it('is cleared when a definition snapshot is applied', () => {
        const node = new NodeData({ id: '1', type: 'hello.greet' });
        node.setDefinitionMissing(true);

        const changed = node.applyDefinitionSnapshot({ color: '#112233' });

        assert.equal(changed, true);
        assert.equal(node.isDefinitionMissing(), false);
    });

    it('is cleared even by an empty snapshot, because a snapshot only exists for a resolved type', () => {
        const node = new NodeData({ id: '1', type: 'hello.greet' });
        node.setDefinitionMissing(true);

        node.applyDefinitionSnapshot({});

        assert.equal(node.isDefinitionMissing(), false);
    });

    it('can be unmarked explicitly', () => {
        const node = new NodeData({ id: '1', type: 'hello.greet' });
        node.setDefinitionMissing(true);
        node.setDefinitionMissing(false);

        assert.equal(node.isDefinitionMissing(), false);
    });
});


describe('NodeGraph placeholder marking', () => {
    it('marks a node whose type does not resolve but keeps its identity and values', () => {
        const graph = new NodeGraph({
            id: 'graph-placeholder',
            nodes: [
                {
                    id: '1',
                    type: 'hello.greet',
                    x: 12,
                    y: 34,
                    width: 210,
                    userName: { en: 'My Greeting' },
                    controlValues: { volume: 7 },
                },
            ],
        });
        graph.setNodeTypeDefinitionLookup(noDefinition);

        const changed = graph.hydrateNodesFromDefinitions();

        const node = graph.getNode('1');
        assert.deepEqual(changed, ['1']);
        assert.equal(node.isDefinitionMissing(), true);
        assert.equal(node.x, 12);
        assert.equal(node.y, 34);
        assert.equal(node.width, 210);
        assert.deepEqual(node.userName, { en: 'My Greeting' });
        assert.deepEqual(node.controlValues, { volume: 7 });
        assert.deepEqual(node.inputs, []);
        assert.deepEqual(node.outputs, []);
        assert.deepEqual(node.controls, []);
    });

    it('does not mark the function-graph node types, which no package can provide', () => {
        const graph = new NodeGraph({
            id: 'graph-function',
            nodes: [
                { id: '1', type: 'graph.function.input' },
                { id: '2', type: 'function_graph.g1' },
            ],
        });
        graph.setNodeTypeDefinitionLookup(noDefinition);

        graph.hydrateNodesFromDefinitions();

        assert.equal(graph.getNode('1').isDefinitionMissing(), false);
        assert.equal(graph.getNode('2').isDefinitionMissing(), false);
    });

    it('reports the id only on the pass that flips the state', () => {
        const graph = new NodeGraph({
            id: 'graph-mark-once',
            nodes: [{ id: '1', type: 'hello.greet' }],
        });
        graph.setNodeTypeDefinitionLookup(noDefinition);

        assert.deepEqual(graph.hydrateNodesFromDefinitions(), ['1']);
        assert.deepEqual(graph.hydrateNodesFromDefinitions(), []);
    });

    it('leaves every node alone when no lookup is installed', () => {
        const graph = new NodeGraph({
            id: 'graph-no-lookup',
            nodes: [{ id: '1', type: 'hello.greet' }],
        });

        assert.deepEqual(graph.hydrateNodesFromDefinitions(), []);
        assert.equal(graph.getNode('1').isDefinitionMissing(), false);
    });

    it('clears the mark and restores the ports once the type resolves', () => {
        const graph = new NodeGraph({
            id: 'graph-recover',
            nodes: [{ id: '1', type: 'hello.greet', controlValues: { volume: 4 } }],
        });
        graph.setNodeTypeDefinitionLookup(noDefinition);
        graph.hydrateNodesFromDefinitions();
        assert.equal(graph.getNode('1').isDefinitionMissing(), true);

        graph.setNodeTypeDefinitionLookup(helloLookup);
        const changed = graph.hydrateNodesFromDefinitions();

        const node = graph.getNode('1');
        assert.deepEqual(changed, ['1']);
        assert.equal(node.isDefinitionMissing(), false);
        assert.deepEqual(
            node.inputs.map((input) => input.id),
            ['name']
        );
        assert.deepEqual(
            node.outputs.map((output) => output.id),
            ['out']
        );
        assert.equal(node.controlValues.volume, 4);
    });

    it('marks a node materialised through addNode()', () => {
        const graph = new NodeGraph({ id: 'graph-add' });
        graph.setNodeTypeDefinitionLookup(noDefinition);

        const node = graph.addNode({ type: 'hello.greet' });

        assert.equal(node.isDefinitionMissing(), true);
    });
});
