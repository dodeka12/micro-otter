// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * @file Pins the device metadata allow-list.
 *
 * The claim "the wiring diagram never reaches the board" rests on
 * `CollectionDeployment._generateCollectionMetadata()` naming the keys it copies explicitly, not on
 * the `diagram` block itself. This test pins that list so a later "just send the whole document"
 * simplification cannot quietly ship the user's picture to a device — and pins the download
 * direction too, where the device response is turned back into a collection.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { Collection } from '../../src/micro_otter/nodes/html/js/data/collection.js';
import { CollectionDeployment } from '../../src/micro_otter/nodes/html/js/deployment/collection-deployment.js';
import { generateUuidV4 } from '../../src/micro_otter/nodes/html/js/data/uuid.js';

/** A tiny drawing, so the block is unmistakably populated. */
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10"/></svg>';

/**
 * Build the metadata subject without running the deployment constructor.
 *
 * `_generateCollectionMetadata()` reads no instance state, so a prototype-backed object is the
 * smallest faithful subject and needs no device connection.
 * @returns {CollectionDeployment} The subject.
 */
function makeSubject() {
    return Object.create(CollectionDeployment.prototype);
}

/**
 * Build a collection whose document carries every block a collection can hold.
 * @returns {Collection} A populated collection.
 */
function makeFullCollection() {
    const graph = {
        id: generateUuidV4(),
        name: 'Graph 1',
        nodes: [],
        connections: [],
        executionType: 'startup',
    };

    return new Collection({
        id: generateUuidV4(),
        title: 'Allow-list Collection',
        targetId: 'generic_micropython',
        deviceRuntimeId: 'general',
        version: '1.2.3',
        graphs: [graph],
        activeGraphIdx: 0,
        metadata: { description: 'Blink an LED', tags: ['basics'] },
        verifiedRun: {
            verifiedAt: '2026-12-01T10:15:30.000Z',
            appVersion: '1.44.3',
            deviceRuntimeId: 'general',
            targetId: 'generic_micropython',
            collectionVersion: '1.2.3',
            packages: [{ id: 'core', version: '0.46.5' }],
        },
        wiring: { version: 1, notes: { 'graph-1/led-1': { pinId: 'GPIO4' } } },
        diagram: { version: 1, fileName: 'bench.svg', caption: 'Bench', svg: SVG },
    });
}

describe('collection metadata allow-list', () => {
    it('sends only the four base keys when the full definition is off', () => {
        const subject = makeSubject();
        const collection = makeFullCollection();

        const metadata = subject._generateCollectionMetadata(collection, false);

        assert.deepEqual(Object.keys(metadata).sort(), [
            'hasFullDefinition',
            'name',
            'uuid',
            'version',
        ]);
        assert.equal(metadata.hasFullDefinition, false);
    });

    it('sends the four base keys plus the graph keys when the full definition is on', () => {
        const subject = makeSubject();
        const collection = makeFullCollection();

        const metadata = subject._generateCollectionMetadata(collection, true);

        assert.deepEqual(Object.keys(metadata).sort(), [
            'activeGraphIdx',
            'deviceRuntimeId',
            'graphs',
            'hasFullDefinition',
            'name',
            'targetId',
            'uuid',
            'version',
        ]);
        for (const leaked of ['diagram', 'wiring', 'metadata', 'verifiedRun']) {
            assert.equal(Object.hasOwn(metadata, leaked), false, `leaked key: ${leaked}`);
        }
        assert.equal(metadata.hasFullDefinition, true);
    });

    it('reads a device response back into a collection with an empty diagram', () => {
        const collection = Collection.fromData({
            id: generateUuidV4(),
            title: 'From the device',
            version: { version_string: '1.2.3' },
            graphs: [],
            activeGraphIdx: 0,
        });

        assert.deepEqual(collection.getDiagram(), {
            version: 1,
            fileName: '',
            caption: '',
            svg: '',
        });
        assert.equal(collection.getVersionString(), '0.0.0');
    });
});
