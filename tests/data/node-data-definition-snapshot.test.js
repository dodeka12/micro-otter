// Copyright (c) 2026 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * @file `NodeData.applyDefinitionSnapshot()`.
 *
 * Covers the state a definition snapshot writes into a node: the presentation and the
 * two connector lists are replaced rather than merged, the control list follows the
 * definition, a control key missing from the stored values is filled from the
 * definition's default, and a resized node keeps its width.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import NodeData from '../../src/micro_otter/nodes/html/js/data/node-data.js';
import {
    buildControlValuesForRuntimeSnapshot,
    buildRuntimeNodeTypeSnapshot,
} from '../../src/micro_otter/nodes/html/js/data/runtime-node-definition-migration.js';

/**
 * Build the definition snapshot of one runtime node type, completing the control values
 * exactly as the hydration path does.
 * @param {object} node - Node whose current values seed the snapshot.
 * @param {object} nodeType - Runtime node type the snapshot comes from.
 * @param {string} typeId - Node type id of the snapshot.
 * @returns {object} Snapshot for `applyDefinitionSnapshot()`.
 */
function buildSnapshot(node, nodeType, typeId = node.type) {
    const snapshot = buildRuntimeNodeTypeSnapshot(nodeType, typeId);
    return {
        ...snapshot,
        controlValues: buildControlValuesForRuntimeSnapshot(
            snapshot.controls,
            node.controlValues,
            node.controls
        ),
    };
}

/**
 * Runtime node type with two dropdown controls.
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
        inputs: [{ id: 'in0', name: { en: 'In 1' }, allowedTypes: ['number'] }],
        outputs: [{ id: 'out0', name: { en: 'Out' }, outputType: 'number' }],
        controls: [
            {
                id: 'mode',
                type: 'dropdown',
                label: { en: 'Mode' },
                defaultValue: 'auto',
                options: ['auto', 'manual'],
            },
            {
                id: 'unit',
                type: 'dropdown',
                label: { en: 'Unit' },
                defaultValue: 'celsius',
                options: ['celsius', 'fahrenheit'],
            },
        ],
    };
}

describe('NodeData.applyDefinitionSnapshot', () => {
    it('fills every control default into an empty value map', () => {
        const node = new NodeData({ id: 'node-1', type: 'demo.node' });

        node.applyDefinitionSnapshot(buildSnapshot(node, createRuntimeType()));

        assert.deepEqual(node.controlValues, { mode: 'auto', unit: 'celsius' });
    });

    it('keeps stored values and adds only the missing control keys', () => {
        const node = new NodeData({
            id: 'node-2',
            type: 'demo.node',
            controls: [
                { id: 'mode', type: 'dropdown', label: 'Mode', options: ['auto', 'manual'] },
            ],
            controlValues: { mode: 'manual' },
        });

        node.applyDefinitionSnapshot(buildSnapshot(node, createRuntimeType()));

        assert.deepEqual(node.controlValues, { mode: 'manual', unit: 'celsius' });
    });

    it('replaces presentation, connectors and controls instead of merging them', () => {
        const node = new NodeData({
            id: 'node-3',
            type: 'demo.node',
            typeName: { en: 'Stale Name' },
            icon: 'icons/stale_24dp.svg',
            color: '#000000',
            inputs: [
                { id: 'in0', name: 'In 1' },
                { id: 'stale', name: 'Stale In' },
            ],
            outputs: [
                { id: 'out0', name: 'Out' },
                { id: 'staleOut', name: 'Stale Out' },
            ],
            controls: [
                { id: 'stale', type: 'text', label: 'Stale Control' },
                { id: 'mode', type: 'dropdown', label: 'Mode', options: ['auto', 'manual'] },
            ],
            controlValues: { stale: 'x' },
            inputDefaults: { in0: 1, stale: 2 },
        });

        node.applyDefinitionSnapshot(buildSnapshot(node, createRuntimeType()));

        assert.deepEqual(node.typeName, { en: 'Demo Node' });
        assert.equal(node.icon, 'icons/demo_24dp.svg');
        assert.equal(node.color, '#123456');
        assert.deepEqual(
            node.inputs.map((input) => input.id),
            ['in0']
        );
        assert.deepEqual(
            node.outputs.map((output) => output.id),
            ['out0']
        );
        assert.deepEqual(
            node.controls.map((control) => control.id),
            ['mode', 'unit']
        );
        assert.deepEqual(node.inputDefaults, { in0: 1 });
    });

    it('keeps the width of a resized node', () => {
        const node = new NodeData({
            id: 'node-4',
            type: 'demo.node',
            width: 300,
        });

        node.applyDefinitionSnapshot(buildSnapshot(node, createRuntimeType()));

        assert.equal(node.width, 300);
    });

    it('reports no change when the same snapshot is applied twice', () => {
        const node = new NodeData({ id: 'node-5', type: 'demo.node' });
        const snapshot = buildSnapshot(node, createRuntimeType());

        assert.equal(node.applyDefinitionSnapshot(snapshot), true);
        assert.equal(node.applyDefinitionSnapshot(snapshot), false);
    });
});
