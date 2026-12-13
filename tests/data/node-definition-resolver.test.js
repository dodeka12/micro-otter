// Copyright (c) 2026 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * @file Resolution of the node definition behind a node type id.
 *
 * Covers the three sources of `createNodeDefinitionLookup()` and their precedence: a
 * generated function call node wins over a runtime type of the same id, a structural node
 * reads the owning graph's function signature (and resolves nothing without one), and
 * everything else goes to the runtime.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createNodeDefinitionLookup } from '../../src/micro_otter/nodes/html/js/data/node-definition-resolver.js';
import {
    FUNCTION_INPUT_NODE_TYPE,
    FUNCTION_OUTPUT_NODE_TYPE,
} from '../../src/micro_otter/nodes/html/js/data/graph-function-nodes.js';

/**
 * Build a runtime node type the lookup can resolve.
 * @param {string} titleEn - English title the definition carries.
 * @returns {Record<string, unknown>} Runtime node type stub.
 */
function createRuntimeType(titleEn = 'Runtime Node') {
    return {
        title: { en: titleEn },
        icon: 'icons/runtime_24dp.svg',
        color: '#123456',
        defaultWidth: 200,
        minWidth: 120,
        maxWidth: 320,
        inputs: [{ id: 'in', name: { en: 'In' }, allowedTypes: ['number'] }],
        outputs: [{ id: 'out', name: { en: 'Out' }, outputType: 'number' }],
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
 * Build a collection stub that lists the given function graphs.
 * @param {object[]} graphs - Function graph stubs.
 * @returns {{ getGraphArray: () => object[] }} Collection stub.
 */
function createCollection(graphs = []) {
    return { getGraphArray: () => graphs };
}

/**
 * Build a function graph stub with a declared signature.
 * @param {{ id?: string, name?: string, inputs?: object[], outputs?: object[] }} [options]
 *     Overrides for the graph id, name and signature ports.
 * @returns {object} Function graph stub.
 */
function createFunctionGraph({
    id = 'fn-1',
    name = 'Scale Values',
    inputs = [{ name: 'gain', types: ['float'] }],
    outputs = [{ name: 'result', types: ['float'] }],
} = {}) {
    const signature = { category: 'math', inputs, outputs };
    return {
        getId: () => id,
        getName: () => name,
        getExecutionType: () => 'function',
        getEnabled: () => true,
        getFunctionCategory: () => 'math',
        getFunctionSignature: () => signature,
    };
}

describe('node definition resolver', () => {
    it('resolves a package node type through getNodeType', () => {
        const runtimeType = createRuntimeType();
        const lookup = createNodeDefinitionLookup({
            getNodeType: (typeId) => (typeId === 'core.threshold' ? runtimeType : null),
        });

        assert.equal(lookup('core.threshold', null), runtimeType);
    });

    it('resolves a function_graph id from the collection over a runtime type of the same id', () => {
        const runtimeType = createRuntimeType('Shadowed Runtime Node');
        const collection = createCollection([createFunctionGraph()]);
        const lookup = createNodeDefinitionLookup({
            getNodeType: (typeId) => (typeId === 'function_graph.fn-1' ? runtimeType : null),
            collection,
        });

        const definition = lookup('function_graph.fn-1', null);

        assert.ok(definition, 'Expected the collection to provide the function node');
        assert.equal(definition.type, 'function_graph.fn-1');
        assert.notEqual(definition, runtimeType);
    });

    it('resolves a structural node from the graph function signature', () => {
        const lookup = createNodeDefinitionLookup({});
        const signature = {
            category: 'math',
            inputs: [{ name: 'gain', types: ['float'] }],
            outputs: [{ name: 'result', types: ['float'] }],
        };

        const inputNode = lookup(FUNCTION_INPUT_NODE_TYPE, {
            getFunctionSignature: () => signature,
        });

        assert.ok(inputNode, 'Expected the structural input node to resolve');
        assert.deepEqual(inputNode.title, { en: 'Function Input', de: 'Funktionseingang' });
        assert.deepEqual(inputNode.inputs, []);
        assert.equal(inputNode.outputs.length, 1);
        assert.equal(inputNode.outputs[0].id, 'in_0');
        assert.equal(inputNode.outputs[0].name, 'gain');
        assert.deepEqual(inputNode.outputs[0].allowedTypes, ['float']);

        const outputNode = lookup(FUNCTION_OUTPUT_NODE_TYPE, {
            getFunctionSignature: () => signature,
        });

        assert.ok(outputNode, 'Expected the structural output node to resolve');
        assert.equal(outputNode.inputs.length, 1);
        assert.equal(outputNode.inputs[0].id, 'out_0');
        assert.equal(outputNode.inputs[0].name, 'result');
        assert.deepEqual(outputNode.outputs, []);
    });

    it('resolves no structural node when the graph has no signature', () => {
        const lookup = createNodeDefinitionLookup({});

        assert.equal(lookup(FUNCTION_INPUT_NODE_TYPE, { getFunctionSignature: () => null }), null);
        assert.equal(lookup(FUNCTION_OUTPUT_NODE_TYPE, null), null);
    });

    it('resolves nothing for an unknown type id', () => {
        const lookup = createNodeDefinitionLookup({
            getNodeType: () => null,
            collection: createCollection([createFunctionGraph()]),
        });

        assert.equal(lookup('missing.node', null), null);
        assert.equal(lookup('function_graph.gone', null), null);
        assert.equal(lookup('', null), null);
    });

    it('does not throw when the runtime lookup is missing', () => {
        const lookup = createNodeDefinitionLookup({ getNodeType: null });

        assert.equal(lookup('core.threshold', null), null);
    });
});
