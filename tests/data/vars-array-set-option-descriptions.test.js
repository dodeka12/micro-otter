// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * @file Option descriptions on a real definition (`vars.array-set`).
 *
 * Phase 1 seeds the `setType` dropdown of `vars.array-set` so the field is proven on a
 * shipped package: the definition declares a sentence per option, the app's own hydration
 * surfaces it through `getOptions()`, and a document round trip keeps it.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

import { Collection } from '../../src/micro_otter/nodes/html/js/data/collection.js';
import { createNodeDefinitionLookup } from '../../src/micro_otter/nodes/html/js/data/node-definition-resolver.js';
import { NodeType } from '../../src/micro_otter/nodes/html/js/data/node-type.js';

const DEFINITIONS_PATH = 'src/micro_otter/nodes/device/node_pkgs/vars/node_definitions.json';
const TYPE_ID = 'vars.array-set';
const COLLECTION_ID = '123e4567-e89b-42d3-a456-426614174240';

/**
 * Read the raw `vars.array-set` definition with its type id applied.
 *
 * @returns {object} Node type definition as shipped in the `vars` package.
 */
function loadArraySetDefinition() {
    const { nodeTypes } = JSON.parse(readFileSync(path.resolve(DEFINITIONS_PATH), 'utf8'));
    return { ...nodeTypes['array-set'], type: TYPE_ID };
}

/**
 * Hydrate the definition the way the app does and expose it as a runtime lookup.
 *
 * @returns {(typeId: string) => object | null} Definition lookup for the collection.
 */
function createLookup() {
    const nodeType = NodeType.fromDefinition(loadArraySetDefinition(), '/device/node_pkgs/vars');
    return createNodeDefinitionLookup({
        getNodeType: (typeId) => (typeId === TYPE_ID ? nodeType : null),
    });
}

/**
 * A stored collection holding one unhydrated `vars.array-set` node.
 *
 * @returns {object} Stored collection record.
 */
function createStoredCollection() {
    return {
        id: COLLECTION_ID,
        title: 'Option Description Collection',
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
                nodes: [{ id: '1', type: TYPE_ID }],
                connections: [],
                nodeCounter: 1,
            },
        ],
        activeGraphIdx: 0,
    };
}

/**
 * Collect the option descriptions of the `setType` control of one node.
 *
 * A hydrated node record holds the snapshot the app writes (plain option records), while a
 * live control offers `getOptions()`; both shapes have to carry the prose.
 *
 * @param {object} node - Hydrated node record.
 * @returns {Record<string, string>} Option value to `description.en`.
 */
function readSetTypeDescriptions(node) {
    const control = node.controls.find((entry) => entry.id === 'setType');
    assert.ok(control, 'hydrated node must carry the setType control');

    const options =
        typeof control.getOptions === 'function' ? control.getOptions() : control.options;

    const descriptions = {};
    for (const option of options) {
        descriptions[option.value] = option.description?.en;
    }
    return descriptions;
}

describe('vars.array-set option descriptions', () => {
    it('declares a description for every setType option', () => {
        const definition = loadArraySetDefinition();
        const setType = definition.controls.find((control) => control.id === 'setType');
        assert.ok(setType, 'vars.array-set must declare the setType dropdown');
        assert.ok(setType.options.length > 0, 'setType must declare options');

        for (const option of setType.options) {
            assert.ok(
                typeof option.description?.en === 'string' && option.description.en.trim().length > 0,
                `setType option '${option.value}' missing description.en`
            );
            assert.ok(
                typeof option.description?.de === 'string' && option.description.de.trim().length > 0,
                `setType option '${option.value}' missing description.de`
            );
        }
    });

    it('surfaces the descriptions through the app hydration', () => {
        const nodeType = NodeType.fromDefinition(loadArraySetDefinition(), '/device/node_pkgs/vars');
        const control = nodeType.getControlById('setType');

        assert.ok(control, 'hydrated node type must carry the setType control');
        const options = control.getOptions();
        assert.equal(options.length, 11);
        assert.deepEqual(options.find((option) => option.value === 'sin').description, {
            en: 'Writes a sine over Period × Period Count samples from Start, phase in radians around the offset.',
            de: 'Schreibt eine Sinuskurve über Periode × Periodenanzahl Samples ab Start, Phasenversatz in Radiant um den Offset.',
        });
        for (const option of options) {
            assert.ok(option.description?.en, `option '${option.value}' lost its description`);
        }
    });

    it('keeps the descriptions across a document round trip', () => {
        const collection = Collection.fromData(createStoredCollection());
        collection.setNodeTypeDefinitionLookup(createLookup());

        const before = readSetTypeDescriptions(
            collection.getGraphArray()[0].getNodes()[0]
        );
        assert.ok(before.sin, 'hydrated node lost the sine description');

        const stored = JSON.parse(JSON.stringify(collection.toData()));
        const reloaded = Collection.fromData(stored);
        reloaded.setNodeTypeDefinitionLookup(createLookup());

        assert.deepEqual(
            readSetTypeDescriptions(reloaded.getGraphArray()[0].getNodes()[0]),
            before
        );
    });
});
