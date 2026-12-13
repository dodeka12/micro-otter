// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { AppEventEmitter } from '../../src/micro_otter/nodes/html/js/core/app-event-emitter.js';
import NodeData from '../../src/micro_otter/nodes/html/js/data/node-data.js';
import { GraphPanelView } from '../../src/micro_otter/nodes/html/js/views/graph-panel-view.js';

class GraphStub extends AppEventEmitter {
    constructor(node) {
        super();
        this.id = 'graph-1';
        this.node = node;
        this.updateCalls = [];
    }

    getName() {
        return 'Graph 1';
    }

    getNodeIds() {
        return [this.node.getId()];
    }

    getNodes() {
        return [this.node];
    }

    getNode(nodeId) {
        return nodeId === this.node.getId() ? this.node : null;
    }

    getConnections() {
        return [];
    }

    updateNode(nodeId, patch) {
        if (nodeId !== this.node.getId()) {
            return null;
        }

        this.updateCalls.push({ nodeId, patch });
        Object.assign(this.node, patch);
        return this.node;
    }
}

describe('GraphPanelView node width and startup writes', () => {
    it('does not emit startup model writes during GraphPanelView construction', () => {
        const node = new NodeData({
            id: 'node-startup',
            type: 'core.math',
            typeName: { en: 'Legacy Name' },
            controls: [],
            controlValues: {},
            inputs: [],
            outputs: [],
            inputDefaults: {},
        });

        const graph = new GraphStub(node);

        const runtime = {
            getNodeType(typeId) {
                if (typeId !== 'core.math') {
                    return null;
                }
                return {
                    title: { en: 'Math' },
                    icon: 'icons/calculate_24dp.svg',
                    color: '#6b8b9e',
                    inputs: [{ id: 'in0', name: { en: 'In 1' } }],
                    outputs: [{ id: 'out0', name: { en: 'Out' }, outputType: 'number' }],
                    controls: [
                        {
                            id: 'operation',
                            type: 'dropdown',
                            label: { en: 'Operation' },
                            defaultValue: 'add',
                            options: [{ value: 'add', label: { en: 'Add' } }],
                        },
                    ],
                };
            },
            getDeviceTarget() {
                return {
                    capabilityToPins: {},
                    generalCapabilities: {},
                    metadata: {},
                };
            },
        };

        const view = new GraphPanelView({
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

        assert.equal(
            graph.updateCalls.length,
            0,
            'Expected no startup graph.updateNode writes during constructor path'
        );

        view.dispose();
    });

    it('uses runtime width metadata when creating dropped nodes', () => {
        class DropGraphStub extends AppEventEmitter {
            constructor() {
                super();
                this.id = 'graph-drop';
                this.addedNodes = [];
            }

            getName() {
                return 'Graph Drop';
            }

            getNodeIds() {
                return [];
            }

            getNodes() {
                return [];
            }

            getConnections() {
                return [];
            }

            getNode() {
                return null;
            }

            addNode(node) {
                this.addedNodes.push(node);
                return node;
            }
        }

        const graph = new DropGraphStub();

        const runtime = {
            getNodeType(typeId) {
                if (typeId !== 'core.resizable') {
                    return null;
                }

                return {
                    title: { en: 'Resizable' },
                    icon: 'icons/resize_24dp.svg',
                    color: '#667788',
                    controls: [],
                    inputs: [],
                    outputs: [],
                    defaultWidth: 60,
                    minWidth: 90,
                    maxWidth: 180,
                };
            },
            getDeviceTarget() {
                return {
                    capabilityToPins: {},
                    generalCapabilities: {},
                    metadata: {},
                };
            },
        };

        const view = new GraphPanelView({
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

        view.getCanvasPosScreenFromEvent = () => ({ x: 10, y: 20 });
        view.screenToWorld = () => ({ x: 100, y: 200 });
        view.clampToGrid = (x, y) => ({ x, y });
        view.syncNodeUisFromGraph = () => {};
        view.renderPanel = () => {};

        view.handleDrop({
            preventDefault: () => {},
            dataTransfer: {
                getData: () => JSON.stringify({ nodeTypeId: 'core.resizable' }),
            },
        });

        assert.equal(graph.addedNodes.length, 1);
        assert.equal(graph.addedNodes[0].width, 90);

        view.dispose();
    });

    it('applies keyboard-style width resize through shared clamped update path', () => {
        const node = new NodeData({
            id: 'node-keywidth',
            type: 'core.keywidth',
            typeName: { en: 'Keyboard Width' },
            width: 150,
            controls: [],
            controlValues: {},
            inputs: [],
            outputs: [],
            inputDefaults: {},
        });

        const graph = new GraphStub(node);

        const runtime = {
            getNodeType(typeId) {
                if (typeId !== 'core.keywidth') {
                    return null;
                }

                return {
                    title: { en: 'Keyboard Width' },
                    icon: 'icons/keywidth.svg',
                    color: '#557799',
                    controls: [],
                    inputs: [],
                    outputs: [],
                    defaultWidth: 150,
                    minWidth: 120,
                    maxWidth: 180,
                };
            },
            getDeviceTarget() {
                return {
                    capabilityToPins: {},
                    generalCapabilities: {},
                    metadata: {},
                };
            },
        };

        const view = new GraphPanelView({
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

        view.renderPanel = () => {};
        graph.updateCalls.length = 0;
        view.selection.addToSelection('node-keywidth');

        view._resizeSelectedNodeWidths(50);

        assert.equal(node.width, 180);
        assert.ok(graph.updateCalls.length >= 1);
        assert.equal(graph.updateCalls[0].patch.width, 180);

        view.dispose();
    });
});
