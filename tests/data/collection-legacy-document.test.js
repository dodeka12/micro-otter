// Copyright (c) 2026 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * @file A document written with full node snapshots still loads and re-saves slim.
 *
 * Locked Decision 4 is the promise that makes the slim writer safe for every collection an
 * earlier build saved: the reader keeps accepting the stored definition blocks, hydration
 * overwrites them from the current definition, and the next save drops them (Locked Decision 2).
 * The fixture is deliberately hand-written and small, and it holds only what the promise needs:
 * one node whose type resolves and one whose type nothing provides.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { Collection } from '../../src/micro_otter/nodes/html/js/data/collection.js';
import { cloneFixture, loadJsonFixture } from '../helpers/fixtures/loaders.js';

/** The nine keys a saved node carries; a legacy document's snapshot keys must not survive. */
const STORED_NODE_KEYS = [
    'id',
    'type',
    'userName',
    'x',
    'y',
    'width',
    'collapsed',
    'controlValues',
    'inputDefaults',
];

/** The snapshot keys an earlier build stored on every node and the writer no longer writes. */
const DROPPED_NODE_KEYS = [
    'typeName',
    'title',
    'icon',
    'color',
    'height',
    'inputs',
    'outputs',
    'controls',
];

/**
 * Read the legacy fixture.
 * @returns {Promise<object>} The stored document, in the shape an earlier build wrote.
 */
function loadLegacyDocument() {
    return loadJsonFixture('tests', 'fixtures', 'collections', 'legacy-node-snapshot.json');
}

/**
 * The definition set the fixture's node ids resolve against.
 *
 * `core.gain` deliberately disagrees with the fixture on every snapshot value — title, icon,
 * colour and both control descriptors — so an assertion below cannot pass on the stored copy.
 * @param {string} typeId - Node type id to resolve.
 * @returns {object|null} Runtime node type stub, or `null` for a type nothing provides.
 */
function resolveFixtureDefinition(typeId) {
    if (typeId !== 'core.gain') {
        return null;
    }

    return {
        title: { en: 'Gain' },
        icon: 'trending_up',
        color: '#00aa88',
        defaultWidth: 180,
        inputs: [{ id: 'in', name: { en: 'In' }, allowedTypes: ['float'] }],
        outputs: [{ id: 'out', name: { en: 'Out' }, outputType: 'float' }],
        controls: [
            {
                id: 'gain',
                type: 'number',
                label: { en: 'Gain' },
                defaultValue: 1,
                legacyDefault: 0.25,
            },
            {
                id: 'mode',
                type: 'text',
                label: { en: 'Mode' },
                defaultValue: 'linear',
                legacyDefault: 'legacy',
            },
        ],
    };
}

/**
 * Load the fixture and install the definition set.
 * @returns {Promise<Collection>} The hydrated collection.
 */
async function loadHydratedCollection() {
    const collection = Collection.fromData(cloneFixture(await loadLegacyDocument()));
    collection.setNodeTypeDefinitionLookup(resolveFixtureDefinition);
    return collection;
}

describe('Collection legacy document with node snapshots', () => {
    it('hydrates the resolvable node from its definition', async () => {
        const collection = await loadHydratedCollection();
        const node = collection.getGraphs()['graph-main'].getNode('1');

        assert.deepEqual(
            node.inputs.map((input) => input.id),
            ['in']
        );
        assert.deepEqual(
            node.outputs.map((output) => output.id),
            ['out']
        );
        assert.deepEqual(
            node.controls.map((control) => control.id),
            ['gain', 'mode']
        );
        assert.deepEqual(
            node.controls.map((control) => control.label),
            [{ en: 'Gain' }, { en: 'Mode' }]
        );
        // The stored presentation is replaced, not merged: an earlier build's caption, icon and
        // colour are exactly the duplication this plan removes.
        assert.deepEqual(node.typeName, { en: 'Gain' });
        assert.equal(node.icon, 'trending_up');
        assert.equal(node.color, '#00aa88');
        // Geometry is authored data and survives hydration.
        assert.equal(node.width, 220);
        assert.equal(node.x, 40);
        assert.equal(node.y, 60);
    });

    it('fills a control value the stored map is missing from the definition default', async () => {
        const collection = await loadHydratedCollection();
        const node = collection.getGraphs()['graph-main'].getNode('1');

        // `gain` was authored, `mode` was not: the saved control list already declared `mode`, so
        // the definition's `default` seeds it and its `legacyDefault` is not used.
        assert.deepEqual(node.controlValues, { gain: 7, mode: 'linear' });
    });

    it('shows the node whose type nothing provides as a placeholder instead of throwing', async () => {
        const collection = Collection.fromData(cloneFixture(await loadLegacyDocument()));
        assert.doesNotThrow(() => collection.setNodeTypeDefinitionLookup(resolveFixtureDefinition));

        const graph = collection.getGraphs()['graph-main'];
        const node = graph.getNode('2');

        assert.equal(node.isDefinitionMissing(), true);
        assert.equal(node.type, 'hello.unavailable');
        assert.equal(graph.getConnections().length, 1);
    });


    it('saves no node snapshot key, whatever the node resolved to', async () => {
        const collection = await loadHydratedCollection();
        const stored = collection.toData();

        stored.graphs.forEach((graph) => {
            graph.nodes.forEach((node) => {
                assert.deepEqual(Object.keys(node), STORED_NODE_KEYS);
                DROPPED_NODE_KEYS.forEach((key) => {
                    assert.equal(
                        Object.prototype.hasOwnProperty.call(node, key),
                        false,
                        `node ${node.id} still stores ${key}`
                    );
                });
            });
        });
    });

    it('round-trips through the writer and writes the same text twice', async () => {
        const collection = await loadHydratedCollection();

        const firstSave = collection.toData();
        const reloaded = Collection.fromData(cloneFixture(firstSave));
        const secondSave = reloaded.toData();

        assert.deepEqual(secondSave, firstSave);
        assert.equal(JSON.stringify(secondSave, null, 4), JSON.stringify(firstSave, null, 4));
    });
});
