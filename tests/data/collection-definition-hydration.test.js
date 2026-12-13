// Copyright (c) 2026 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * @file Collection-level definition hydration.
 *
 * Covers the collection as the owner of the definition lookup: installing a lookup
 * hydrates every graph, a graph that enters the collection afterwards is hydrated on the
 * way in, a second install of the same lookup changes nothing, and none of it marks the
 * collection dirty or emits a change event (Locked Decision 3).
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { Collection } from '../../src/micro_otter/nodes/html/js/data/collection.js';
import { NodeGraph } from '../../src/micro_otter/nodes/html/js/data/node-graph.js';
import { createNodeDefinitionLookup } from '../../src/micro_otter/nodes/html/js/data/node-definition-resolver.js';

const COLLECTION_ID = '123e4567-e89b-42d3-a456-426614174101';

/**
 * Runtime node type the lookup resolves.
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
        inputs: [{ id: 'in0', name: { en: 'In' }, allowedTypes: ['number'] }],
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
 * Build the definition lookup over the demo type.
 * @returns {(typeId: string, graph: object) => object | null} Node definition resolver.
 */
function createLookup() {
    const runtimeType = createRuntimeType();
    return createNodeDefinitionLookup({
        getNodeType: (typeId) => (typeId === 'demo.node' ? runtimeType : null),
    });
}

/**
 * Stored record with two graphs that still carry snapshot-less nodes.
 * @returns {object} Stored collection record.
 */
function createStoredCollection() {
    return {
        id: COLLECTION_ID,
        title: 'Hydration Collection',
        targetId: 'generic_micropython',
        deviceRuntimeId: 'general',
        version: {
            major: 1,
            minor: 0,
            patch: 0,
            dirty: { major: false, minor: false, patch: false },
        },
        graphs: [
            {
                id: 'graph-1',
                name: 'Graph 1',
                nodes: [{ id: '1', type: 'demo.node' }],
                connections: [],
                nodeCounter: 1,
            },
            {
                id: 'graph-2',
                name: 'Graph 2',
                nodes: [{ id: '2', type: 'demo.node' }],
                connections: [],
                nodeCounter: 1,
            },
        ],
        activeGraphIdx: 0,
    };
}

/**
 * Snapshot the definition-derived state of a node.
 * @param {object} node - Node to read.
 * @returns {object} Comparable state.
 */
function readNodeState(node) {
    return {
        typeName: node.typeName,
        icon: node.icon,
        color: node.color,
        inputs: node.inputs,
        outputs: node.outputs,
        controls: node.controls,
        controlValues: node.controlValues,
        inputDefaults: node.inputDefaults,
    };
}

describe('Collection definition hydration', () => {
    it('hydrates every graph when the lookup is installed', () => {
        const collection = Collection.fromData(createStoredCollection());

        collection.setNodeTypeDefinitionLookup(createLookup());

        collection.getGraphArray().forEach((graph) => {
            const node = graph.getNodes()[0];
            assert.equal(node.icon, 'icons/demo_24dp.svg');
            assert.deepEqual(
                node.inputs.map((input) => input.id),
                ['in0']
            );
            assert.deepEqual(
                node.controls.map((control) => control.id),
                ['mode']
            );
            assert.deepEqual(node.controlValues, { mode: 'auto' });
        });
    });

    it('hydrates a graph that enters the collection after the lookup', () => {
        const collection = Collection.fromData(createStoredCollection());
        collection.setNodeTypeDefinitionLookup(createLookup());

        const graph = new NodeGraph({
            id: 'graph-3',
            nodes: [{ id: '3', type: 'demo.node' }],
        });
        collection.addGraph(graph);

        const node = graph.getNode('3');
        assert.deepEqual(
            node.controls.map((control) => control.id),
            ['mode']
        );
        assert.deepEqual(node.controlValues, { mode: 'auto' });
    });

    it('changes nothing when the same lookup is installed twice', () => {
        const collection = Collection.fromData(createStoredCollection());
        const lookup = createLookup();
        collection.setNodeTypeDefinitionLookup(lookup);
        const firstPass = collection
            .getGraphArray()
            .map((graph) => readNodeState(graph.getNodes()[0]));

        collection.setNodeTypeDefinitionLookup(lookup);
        const secondPass = collection
            .getGraphArray()
            .map((graph) => readNodeState(graph.getNodes()[0]));

        assert.deepEqual(secondPass, firstPass);
    });

    it('emits no change event and leaves a clean collection clean', () => {
        const collection = Collection.fromData(createStoredCollection());
        const emitted = [];
        collection.on('*', (event) => emitted.push(event.name));

        collection.setNodeTypeDefinitionLookup(createLookup());

        assert.deepEqual(emitted, []);
        assert.equal(collection.getVersion().isDirty(), false);
        assert.equal(collection.getVersionString(), '1.0.0');
    });
});

/**
 * Build a one-graph collection around a single stored node record.
 * @param {object} node - Stored node record.
 * @param {string} collectionId - Id of the collection to build.
 * @returns {Collection} Collection holding that node.
 */
function createCollectionWithNode(node, collectionId) {
    return Collection.fromData({
        id: collectionId,
        title: 'Re-hydration',
        targetId: 'generic_micropython',
        deviceRuntimeId: 'general',
        version: {
            major: 1,
            minor: 0,
            patch: 0,
            dirty: { major: false, minor: false, patch: false },
        },
        graphs: [
            {
                id: 'graph-1',
                name: 'Graph 1',
                nodes: [node],
                connections: [],
                nodeCounter: 1,
            },
        ],
        activeGraphIdx: 0,
    });
}

/**
 * Read the single node of a one-node collection.
 * @param {Collection} collection - Collection to read.
 * @returns {object} The node.
 */
function readOnlyNode(collection) {
    return collection.getGraphArray()[0].getNodes()[0];
}

describe('Collection re-hydration of an existing node', () => {
    it('refreshes the controls from the definition and keeps the user values', () => {
        const collection = createCollectionWithNode(
            {
                id: 'node-1',
                type: 'core.math',
                typeName: { en: 'Math' },
                controls: [
                    {
                        id: 'operation',
                        type: 'dropdown',
                        label: 'Operation',
                        options: [
                            { value: 'add', label: 'Add', activeInputs: ['in0', 'in1'] },
                            {
                                value: 'subtract',
                                label: 'Subtract',
                                activeInputs: ['in0', 'in1'],
                            },
                        ],
                    },
                ],
                controlValues: { operation: 'subtract' },
                inputs: [
                    { id: 'in0', name: 'In 1' },
                    { id: 'in1', name: 'In 2' },
                ],
                outputs: [{ id: 'out0', name: 'Out' }],
                inputDefaults: { in0: 0, staleInput: 123 },
            },
            '323e4567-e89b-42d3-a456-426614174111'
        );

        collection.setNodeTypeDefinitionLookup(
            createNodeDefinitionLookup({
                getNodeType: (typeId) =>
                    typeId === 'core.math'
                        ? {
                              title: { en: 'Math' },
                              icon: 'icons/calculate_24dp.svg',
                              color: '#6b8b9e',
                              inputs: [
                                  { id: 'in0', name: { en: 'In 1' } },
                                  { id: 'in1', name: { en: 'In 2' } },
                              ],
                              outputs: [{ id: 'out0', name: { en: 'Out' } }],
                              controls: [
                                  {
                                      id: 'operation',
                                      type: 'dropdown',
                                      label: { en: 'Operation' },
                                      defaultValue: 'add',
                                      options: [
                                          { value: 'add', label: { en: 'Add' } },
                                          { value: 'modulus', label: { en: 'Modulus' } },
                                          { value: 'fraction', label: { en: 'Fraction' } },
                                      ],
                                  },
                                  {
                                      id: 'angleUnit',
                                      type: 'dropdown',
                                      label: { en: 'Angle Unit' },
                                      defaultValue: 'degrees',
                                      options: [
                                          { value: 'degrees', label: { en: 'Degrees' } },
                                          { value: 'radians', label: { en: 'Radians' } },
                                      ],
                                  },
                              ],
                          }
                        : null,
            })
        );

        const node = readOnlyNode(collection);
        const operationControl = node.controls.find((control) => control.id === 'operation');
        assert.ok(operationControl, 'Expected the operation control after hydration');

        const optionValues = operationControl.options.map((option) => option.value);
        assert.ok(optionValues.includes('modulus'));
        assert.ok(optionValues.includes('fraction'));

        assert.equal(node.controlValues.operation, 'subtract');
        assert.equal(node.controlValues.angleUnit, 'degrees');
        assert.deepEqual(node.inputDefaults, { in0: 0 });
    });

    it('keeps localized connector and control labels', () => {
        const collection = createCollectionWithNode(
            {
                id: 'node-locale',
                type: 'core.localized',
                typeName: { en: 'Localized', de: 'Lokalisiert' },
                controls: [
                    {
                        id: 'mode',
                        type: 'dropdown',
                        label: 'Mode',
                        options: [{ value: 'a', label: 'A' }],
                    },
                ],
                controlValues: { mode: 'a' },
                inputs: [{ id: 'in0', name: 'Input' }],
                outputs: [{ id: 'out0', name: 'Output' }],
                inputDefaults: {},
            },
            '423e4567-e89b-42d3-a456-426614174112'
        );

        collection.setNodeTypeDefinitionLookup(
            createNodeDefinitionLookup({
                getNodeType: (typeId) =>
                    typeId === 'core.localized'
                        ? {
                              title: { en: 'Localized', de: 'Lokalisiert' },
                              icon: 'icons/localized.svg',
                              color: '#123456',
                              inputs: [{ id: 'in0', name: { en: 'Input', de: 'Eingang' } }],
                              outputs: [{ id: 'out0', name: { en: 'Output', de: 'Ausgang' } }],
                              controls: [
                                  {
                                      id: 'mode',
                                      type: 'dropdown',
                                      label: { en: 'Mode', de: 'Modus' },
                                      defaultValue: 'a',
                                      options: [{ value: 'a', label: { en: 'A', de: 'A' } }],
                                  },
                              ],
                          }
                        : null,
            })
        );

        const node = readOnlyNode(collection);
        assert.deepEqual(node.inputs[0].name, { en: 'Input', de: 'Eingang' });
        assert.deepEqual(node.outputs[0].name, { en: 'Output', de: 'Ausgang' });
        assert.deepEqual(node.controls[0].label, { en: 'Mode', de: 'Modus' });
    });

    it('keeps control layout metadata from the definition', () => {
        const collection = createCollectionWithNode(
            {
                id: 'node-layout',
                type: 'webview.web-root',
                typeName: { en: 'Web Root' },
                controls: [{ id: 'title', type: 'text', label: 'Page Title' }],
                controlValues: { title: 'Home' },
                inputs: [],
                outputs: [{ id: 'root', name: 'Root' }],
                inputDefaults: {},
            },
            '523e4567-e89b-42d3-a456-426614174113'
        );

        collection.setNodeTypeDefinitionLookup(
            createNodeDefinitionLookup({
                getNodeType: (typeId) =>
                    typeId === 'webview.web-root'
                        ? {
                              title: { en: 'Web Root' },
                              icon: 'icons/web_root_24dp.svg',
                              color: '#8f5f86',
                              inputs: [],
                              outputs: [{ id: 'root', name: { en: 'Root' } }],
                              controls: [
                                  {
                                      id: 'title',
                                      type: 'text',
                                      label: { en: 'Page Title' },
                                      layout: 'stacked',
                                      defaultValue: 'Micro Otter',
                                  },
                              ],
                          }
                        : null,
            })
        );

        const titleControl = readOnlyNode(collection).controls.find(
            (control) => control.id === 'title'
        );
        assert.ok(titleControl, 'Expected the title control after hydration');
        assert.equal(titleControl.layout, 'stacked');
        assert.equal(readOnlyNode(collection).controlValues.title, 'Home');
    });

    it('normalizes the width of an existing node from the definition metadata', () => {
        const collection = createCollectionWithNode(
            {
                id: 'node-width',
                type: 'core.width-aware',
                typeName: { en: 'Width Aware' },
                width: 480,
                controls: [],
                controlValues: {},
                inputs: [],
                outputs: [],
                inputDefaults: {},
            },
            '623e4567-e89b-42d3-a456-426614174114'
        );

        collection.setNodeTypeDefinitionLookup(
            createNodeDefinitionLookup({
                getNodeType: (typeId) =>
                    typeId === 'core.width-aware'
                        ? {
                              title: { en: 'Width Aware' },
                              icon: 'icons/width_24dp.svg',
                              color: '#8f5f86',
                              controls: [],
                              inputs: [],
                              outputs: [],
                              defaultWidth: 200,
                              minWidth: 120,
                              maxWidth: 240,
                          }
                        : null,
            })
        );

        assert.equal(readOnlyNode(collection).width, 240);
    });
});
