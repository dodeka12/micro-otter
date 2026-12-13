// Copyright (c) 2026 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * @file Hydration of a materialised node from its definition.
 *
 * Covers the `NodeGraph` side of hydration: `addNode()` and `restoreNode()` complete a
 * node when a lookup is installed, a graph without a lookup keeps its empty nodes, the
 * hydration emits no graph event, and the quiet runner restores the previous event state
 * so a nested hydration cannot re-enable events on its way out.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { NodeGraph } from '../../src/micro_otter/nodes/html/js/data/node-graph.js';

/**
 * Runtime node type the definition lookup resolves.
 * @returns {object} Runtime node type stub.
 */
function createRuntimeType() {
    return {
        title: { en: 'Demo Node' },
        icon: 'icons/demo_24dp.svg',
        color: '#123456',
        defaultWidth: 200,
        minWidth: 120,
        maxWidth: 320,
        inputs: [
            { id: 'in0', name: { en: 'In 1' }, allowedTypes: ['number'] },
            { id: 'in1', name: { en: 'In 2' }, allowedTypes: ['number'] },
        ],
        outputs: [{ id: 'out0', name: { en: 'Out' }, outputType: 'number' }],
        controls: [
            {
                id: 'mode',
                type: 'dropdown',
                label: { en: 'Mode' },
                defaultValue: 'auto',
                options: ['auto', 'manual'],
            },
        ],
    };
}

/**
 * Definition lookup that answers with the demo type only.
 * @param {string} typeId - Node type id to resolve.
 * @returns {object|null} Runtime node type or `null`.
 */
function demoLookup(typeId) {
    return typeId === 'demo.node' ? createRuntimeType() : null;
}

describe('NodeGraph definition hydration', () => {
    it('completes a node added through addNode() when a lookup is installed', () => {
        const graph = new NodeGraph({ id: 'graph-hydrate' });
        graph.setNodeTypeDefinitionLookup(demoLookup);

        const node = graph.addNode({ type: 'demo.node' });

        assert.deepEqual(node.typeName, { en: 'Demo Node' });
        assert.equal(node.icon, 'icons/demo_24dp.svg');
        assert.equal(node.color, '#123456');
        assert.deepEqual(
            node.inputs.map((input) => input.id),
            ['in0', 'in1']
        );
        assert.deepEqual(
            node.outputs.map((output) => output.id),
            ['out0']
        );
        assert.deepEqual(
            node.controls.map((control) => control.id),
            ['mode']
        );
        assert.deepEqual(node.controlValues, { mode: 'auto' });
        assert.deepEqual(node.inputDefaults, {});
    });

    it('leaves a node added without a lookup empty', () => {
        const graph = new NodeGraph({ id: 'graph-plain' });

        const node = graph.addNode({ type: 'demo.node' });

        assert.deepEqual(node.inputs, []);
        assert.deepEqual(node.outputs, []);
        assert.deepEqual(node.controls, []);
        assert.deepEqual(node.controlValues, {});
    });

    it('completes a node restored through restoreNode()', () => {
        const graph = new NodeGraph({ id: 'graph-restore' });
        graph.setNodeTypeDefinitionLookup(demoLookup);

        const node = graph.restoreNode({ id: '7', type: 'demo.node' });

        assert.equal(node.id, '7');
        assert.deepEqual(
            node.controls.map((control) => control.id),
            ['mode']
        );
        assert.deepEqual(node.controlValues, { mode: 'auto' });
    });

    it('emits no node-updated event while hydrating', () => {
        const graph = new NodeGraph({
            id: 'graph-quiet',
            nodes: [{ id: '1', type: 'demo.node' }],
        });
        const emitted = [];
        graph.on('node-updated', (event) => emitted.push(event.name));

        graph.setNodeTypeDefinitionLookup(demoLookup);
        graph.hydrateNodesFromDefinitions();

        const node = graph.getNode('1');
        assert.deepEqual(
            node.controls.map((control) => control.id),
            ['mode']
        );
        assert.deepEqual(emitted, []);
    });

    it('marks a node whose type does not resolve as a placeholder', () => {
        const graph = new NodeGraph({
            id: 'graph-unknown',
            nodes: [{ id: '1', type: 'missing.node', inputs: [], outputs: [], controls: [] }],
        });
        graph.setNodeTypeDefinitionLookup(demoLookup);

        assert.deepEqual(graph.hydrateNodesFromDefinitions(), ['1']);

        const node = graph.getNode('1');
        assert.equal(node.isDefinitionMissing(), true);
        assert.deepEqual(node.inputs, []);
        assert.deepEqual(node.controls, []);
    });

    it('keeps events disabled when hydration runs inside a disableEvents() block', () => {
        const graph = new NodeGraph({
            id: 'graph-nested',
            nodes: [{ id: '1', type: 'demo.node' }],
        });
        graph.setNodeTypeDefinitionLookup(demoLookup);
        const emitted = [];
        graph.on('node-updated', (event) => emitted.push(event.name));

        graph.disableEvents();
        graph.hydrateNodesFromDefinitions();
        graph.updateNode('1', { x: 42 });

        assert.deepEqual(emitted, [], 'Expected events to stay disabled after nested hydration');
    });

    it('re-enables events when hydration is the outer call', () => {
        const graph = new NodeGraph({
            id: 'graph-restore-events',
            nodes: [{ id: '1', type: 'demo.node' }],
        });
        graph.setNodeTypeDefinitionLookup(demoLookup);
        const emitted = [];
        graph.on('node-updated', (event) => emitted.push(event.name));

        graph.hydrateNodesFromDefinitions();
        graph.updateNode('1', { x: 42 });

        assert.deepEqual(emitted, ['node-updated']);
    });
});
