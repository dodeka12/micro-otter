// Copyright (c) 2026 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * @file A placeholder node blocks transpilation.
 *
 * When the active runtime provides no definition for a node's type, the transpiler cannot generate
 * code for it: validation raises a `GraphValidationError` that names the type, and nothing is
 * emitted. The same graph transpiles as soon as the definition is installed, so the placeholder
 * check is the only thing standing in the way.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
    GRAPH_VALIDATION_MESSAGE_IDS,
    GraphValidationError,
    Transpiler,
} from '../../src/micro_otter/nodes/html/js/proc/transpiler.js';

class MockNodeData {
    constructor({ id, type, inputs = [], outputs = [], controls = [], controlValues = {} }) {
        this.id = id;
        this.type = type;
        this.title = type;
        this.inputs = inputs;
        this.outputs = outputs;
        this.controls = controls;
        this.controlValues = controlValues;
        this.inputDefaults = {};
    }
    getId() {
        return this.id;
    }
    getType() {
        return this.type;
    }
}

class MockGraph {
    constructor(id, name) {
        this.id = id;
        this.name = name;
        this.nodes = new Map();
        this.connections = [];
    }
    getId() {
        return this.id;
    }
    getName() {
        return this.name;
    }
    getTriggerInterval() {
        return 100;
    }
    getExecutionType() {
        return 'continuous';
    }
    getEnabled() {
        return true;
    }
    getNodes() {
        const result = {};
        this.nodes.forEach((node, id) => {
            result[id] = node;
        });
        return result;
    }
    addNode(id, node) {
        this.nodes.set(id, node);
    }
    getConnections() {
        return this.connections.slice();
    }
}

class MockCollection {
    constructor() {
        this.graphs = new Map();
    }
    getId() {
        return 'placeholder-collection';
    }
    getVersion() {
        return { major: 1, minor: 0, patch: 0 };
    }
    getVersionString() {
        return '1.0.0';
    }
    getTitle() {
        return 'Placeholder Nodes';
    }
    getGraphs() {
        const result = {};
        this.graphs.forEach((graph, id) => {
            result[id] = graph;
        });
        return result;
    }
    addGraph(id, graph) {
        this.graphs.set(id, graph);
    }
}

class MockRuntime {
    constructor() {
        this.defs = new Map();
    }
    addNodeDefinition(type, definition) {
        this.defs.set(type, definition);
    }
    getNodeType(type) {
        return this.defs.get(type) || null;
    }
}

/**
 * Build a runtime that provides no definition at all.
 * @returns {MockRuntime} Empty runtime.
 */
function emptyRuntime() {
    return new MockRuntime();
}

/**
 * Build a runtime that provides the `hello.greet` definition.
 * @returns {MockRuntime} Runtime with the greeting node.
 */
function greetRuntime() {
    const runtime = new MockRuntime();
    runtime.addNodeDefinition('hello.greet', {
        title: 'Greet',
        inputs: [],
        outputs: [],
        controls: [{ id: 'count', type: 'number', default: 1 }],
        implementations: { python: { type: 'regex', value: 'print("hello")' } },
    });
    return runtime;
}

/**
 * Build a collection with one graph holding one node.
 * @param {string} type Node type id.
 * @returns {{collection: MockCollection, graph: MockGraph}} The collection and its graph.
 */
function buildCollection(type) {
    const graph = new MockGraph('graph-1', 'Greeter');
    graph.addNode('node-1', new MockNodeData({ id: 'node-1', type, controlValues: { count: 1 } }));

    const collection = new MockCollection();
    collection.addGraph('graph-1', graph);
    return { collection, graph };
}

/**
 * Build a transpiler without a logger sink.
 * @returns {Transpiler} Transpiler instance.
 */
function buildTranspiler() {
    return new Transpiler({ logger: { log: () => {}, debug: () => {} } });
}

describe('transpiler placeholder nodes', () => {
    it('rejects a graph whose node type has no definition, naming the type', async () => {
        const { collection } = buildCollection('hello.greet');

        await assert.rejects(
            () => buildTranspiler().transpile(collection, { deviceRuntime: emptyRuntime() }),
            (error) => {
                assert.ok(
                    error instanceof GraphValidationError,
                    `expected a GraphValidationError, got ${error?.constructor?.name}`
                );
                assert.equal(error.messageId, GRAPH_VALIDATION_MESSAGE_IDS.nodeTypeMissing);
                assert.equal(error.details.nodeType, 'hello.greet');
                assert.equal(error.details.nodeId, 'node-1');
                assert.match(error.message, /Missing node definition for type: hello\.greet/);
                return true;
            }
        );
    });

    it('emits no code for a placeholder node', async () => {
        const { collection } = buildCollection('hello.greet');
        let result = null;

        await assert.rejects(async () => {
            result = await buildTranspiler().transpile(collection, {
                deviceRuntime: emptyRuntime(),
            });
        });

        assert.equal(result, null, 'the transpiler must not return partial output');
    });

    it('transpiles the same graph once the definition is installed', async () => {
        const { collection } = buildCollection('hello.greet');

        const result = await buildTranspiler().transpile(collection, {
            deviceRuntime: greetRuntime(),
        });

        assert.match(result.code, /async def greeter\(\):/);
        assert.match(result.code, /print\("hello"\)/);
    });
});
