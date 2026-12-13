// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { AppEventEmitter } from '../../src/micro_otter/nodes/html/js/core/app-event-emitter.js';
import NodeControlDropdown from '../../src/micro_otter/nodes/html/js/data/node-control-dropdown.js';
import { buildRuntimeNodeTypeSnapshot } from '../../src/micro_otter/nodes/html/js/data/runtime-node-definition-migration.js';
import { GraphPanelView } from '../../src/micro_otter/nodes/html/js/views/graph-panel-view.js';

/**
 * One runtime node type with a described dropdown and an undescribed control.
 *
 * The dropdown is a real control instance so the snapshot has to go through
 * `getOptions()` to carry the option descriptions.
 *
 * @returns {object} Runtime node type shaped like the app's runtime lookup.
 */
function buildNodeType() {
    return {
        title: { en: 'Array Set' },
        icon: '/runtime/node_pkgs/vars/icons/array-set_24dp.svg',
        color: '#6b8b9e',
        inputs: [{ id: 'in', name: { en: 'Array' } }],
        outputs: [{ id: 'out', name: { en: 'Array' }, outputType: 'array' }],
        controls: [
            new NodeControlDropdown({
                id: 'setType',
                type: 'dropdown',
                label: { en: 'Set Type' },
                description: { en: 'How values are written into the array.' },
                default: 'sin',
                options: [
                    {
                        value: 'sin',
                        label: { en: 'Sine' },
                        description: { en: 'Fills the range with a sine wave.' },
                    },
                    { value: 'set', label: { en: 'Set' } },
                ],
            }),
            {
                id: 'inplace',
                type: 'checkbox',
                label: { en: 'In Place' },
                defaultValue: true,
            },
        ],
    };
}

/**
 * Construct a graph panel view over an empty graph, enough to call its snapshot builder.
 *
 * @param {object} nodeType - Runtime node type returned by the runtime stub.
 * @returns {GraphPanelView} The view under test.
 */
function buildView(nodeType) {
    const graph = new AppEventEmitter();
    graph.id = 'graph-1';
    graph.getName = () => 'Graph 1';
    graph.getNodeIds = () => [];
    graph.getNodes = () => [];
    graph.getNode = () => null;
    graph.getConnections = () => [];

    const runtime = {
        getNodeType: (typeId) => (typeId === 'vars.array-set' ? nodeType : null),
        getDeviceTarget: () => ({
            capabilityToPins: {},
            generalCapabilities: {},
            metadata: {},
        }),
    };

    return new GraphPanelView({
        graph,
        collection: {
            getTargetId: () => null,
            getDeviceRuntimeId: () => 'general',
        },
        workspace: {
            runtimeCollection: {
                getRuntime: () => runtime,
                getActiveRuntime: () => runtime,
            },
            getUserTargetConfig: async () => null,
        },
    });
}

describe('runtime node type snapshot descriptions', () => {
    it('carries the control description and every option description', () => {
        const snapshot = buildRuntimeNodeTypeSnapshot(buildNodeType(), 'vars.array-set');
        const setType = snapshot.controls[0];

        assert.deepEqual(setType.description, { en: 'How values are written into the array.' });
        assert.deepEqual(setType.options[0].description, {
            en: 'Fills the range with a sine wave.',
        });
        assert.ok(!('description' in setType.options[1]));
    });

    it('emits no description key for a control that declares none', () => {
        const snapshot = buildRuntimeNodeTypeSnapshot(buildNodeType(), 'vars.array-set');

        assert.ok(!('description' in snapshot.controls[1]));
    });

    it('builds the same control record as the graph panel snapshot', () => {
        const nodeType = buildNodeType();
        const view = buildView(nodeType);

        try {
            const migrationControls = buildRuntimeNodeTypeSnapshot(nodeType, 'vars.array-set')
                .controls;
            const viewControls = view._buildNodeTypeSnapshot(nodeType, 'vars.array-set').controls;

            assert.deepEqual(
                viewControls,
                migrationControls,
                'both snapshot builders must emit the same control keys and values'
            );
        } finally {
            view.dispose();
        }
    });
});
