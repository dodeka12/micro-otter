// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * @file Tests for the `verifiedRun` record: the value type and the normaliser, the node-type
 * collector, the builder, and the `Collection` field with its event and its round trip.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { assertAppEventPayloadType } from '../../src/micro_otter/nodes/html/js/core/app-event.js';
import { Collection } from '../../src/micro_otter/nodes/html/js/data/collection.js';
import {
    buildCollectionVerifiedRun,
    collectVerifiedNodeTypeIds,
    copyCollectionVerifiedRun,
    normalizeCollectionVerifiedRun,
} from '../../src/micro_otter/nodes/html/js/data/collection-verified-run.js';
import { generateUuidV4 } from '../../src/micro_otter/nodes/html/js/data/uuid.js';

const APP_VERSION = '1.44.3.dev1+gbb05ead28.d20261128';
const VERIFIED_AT = '2026-12-01T10:15:30.000Z';

/** Package descriptors as the device runtime carries them. */
const RUNTIME_PACKAGES = [
    { id: 'core', version: '0.46.5', requiredPackages: [] },
    { id: 'led', version: '0.3.1', requiredPackages: ['core'] },
    { id: 'mqtt', version: '0.2.0', requiredPackages: ['core'] },
];

/**
 * Build a complete stored record.
 * @param {object} overrides Fields to replace.
 * @returns {object} The record.
 */
function createRecord(overrides = {}) {
    return {
        verifiedAt: VERIFIED_AT,
        appVersion: APP_VERSION,
        deviceRuntimeId: 'general',
        targetId: 'generic_micropython',
        collectionVersion: '1.2.3',
        packages: [
            { id: 'core', version: '0.46.5' },
            { id: 'led', version: '0.3.1' },
        ],
        ...overrides,
    };
}

/**
 * Build a minimal collection with one graph.
 * @returns {Collection} A fresh collection.
 */
function createCollection() {
    return new Collection({
        id: generateUuidV4(),
        title: 'Verified Run Collection',
        graphs: [{ id: 'graph-1', name: 'Graph 1', nodes: [], connections: [] }],
    });
}

/**
 * Collect the `verifiedRun` events a collection emits from now on.
 * @param {Collection} collection Collection to observe.
 * @returns {Array<object>} Live list of received events.
 */
function captureVerifiedRunEvents(collection) {
    const received = [];
    collection.on('*', (event) => {
        if (event.name === 'verifiedRun') {
            received.push(event);
        }
    });
    return received;
}

/**
 * Build the options a *Record successful run* click passes to the builder.
 * @param {object} overrides Fields to replace.
 * @returns {object} Builder options.
 */
function buildOptions(overrides = {}) {
    return {
        nodeTypeIds: [],
        packages: RUNTIME_PACKAGES,
        appVersion: APP_VERSION,
        deviceRuntimeId: 'general',
        targetId: 'generic_micropython',
        collectionVersion: '0.0.0',
        verifiedAt: VERIFIED_AT,
        ...overrides,
    };
}

describe('normalizeCollectionVerifiedRun', () => {
    it('round-trips a complete record without reporting a change', () => {
        const { verifiedRun, changed } = normalizeCollectionVerifiedRun(createRecord());

        assert.equal(changed, false);
        assert.deepEqual(verifiedRun, createRecord());
    });

    it('reads an absent record as null without reporting a change', () => {
        assert.deepEqual(normalizeCollectionVerifiedRun(undefined), {
            verifiedRun: null,
            changed: false,
        });
        assert.deepEqual(normalizeCollectionVerifiedRun(null), {
            verifiedRun: null,
            changed: false,
        });
    });

    it('drops a value that is not a plain object', () => {
        for (const value of ['nonsense', 42, [], {}]) {
            assert.deepEqual(
                normalizeCollectionVerifiedRun(value),
                { verifiedRun: null, changed: true },
                `value ${JSON.stringify(value)} should be dropped`
            );
        }
    });

    it('drops a record that cannot say when or with which app it was made', () => {
        assert.deepEqual(normalizeCollectionVerifiedRun(createRecord({ verifiedAt: 'yesterday' })), {
            verifiedRun: null,
            changed: true,
        });
        assert.deepEqual(normalizeCollectionVerifiedRun(createRecord({ appVersion: '   ' })), {
            verifiedRun: null,
            changed: true,
        });
    });

    it('normalizes a junk package list and reports the change', () => {
        const { verifiedRun, changed } = normalizeCollectionVerifiedRun(
            createRecord({
                packages: [
                    { id: 'led', version: 7 },
                    { id: 'core', version: '0.46.5' },
                    { version: '1.0.0' },
                    { id: 'core', version: '9.9.9' },
                    { id: '   ', version: '1.0.0' },
                ],
            })
        );

        assert.equal(changed, true);
        assert.deepEqual(verifiedRun.packages, [
            { id: 'core', version: '0.46.5' },
            { id: 'led', version: null },
        ]);
    });

    it('turns a package list that is not a list into an empty one', () => {
        const { verifiedRun, changed } = normalizeCollectionVerifiedRun(
            createRecord({ packages: 'core' })
        );

        assert.equal(changed, true);
        assert.deepEqual(verifiedRun.packages, []);
    });

    it('drops an unknown key and reports it', () => {
        const { verifiedRun, changed } = normalizeCollectionVerifiedRun({
            ...createRecord(),
            bogus: 'dropped',
        });

        assert.equal(changed, true);
        assert.equal(Object.hasOwn(verifiedRun, 'bogus'), false);
        assert.deepEqual(verifiedRun, createRecord());
    });

    it('re-serialises the instant as an ISO string', () => {
        const { verifiedRun, changed } = normalizeCollectionVerifiedRun(
            createRecord({ verifiedAt: '2026-12-01T10:15:30Z' })
        );

        assert.equal(changed, true);
        assert.equal(verifiedRun.verifiedAt, VERIFIED_AT);
    });

    it('keeps an absent collection version as an empty string without a change', () => {
        const { verifiedRun, changed } = normalizeCollectionVerifiedRun(
            createRecord({ collectionVersion: undefined })
        );

        assert.equal(changed, false);
        assert.equal(verifiedRun.collectionVersion, '');
    });

    it('keeps a record whose runtime and target are missing', () => {
        const { verifiedRun, changed } = normalizeCollectionVerifiedRun(
            createRecord({ deviceRuntimeId: null, targetId: undefined })
        );

        assert.equal(changed, false);
        assert.equal(verifiedRun.deviceRuntimeId, null);
        assert.equal(verifiedRun.targetId, null);
    });

    it('folds blank context ids to null and reports it', () => {
        const { verifiedRun, changed } = normalizeCollectionVerifiedRun(
            createRecord({ deviceRuntimeId: '  ', targetId: '  generic_micropython  ' })
        );

        assert.equal(changed, true);
        assert.equal(verifiedRun.deviceRuntimeId, null);
        assert.equal(verifiedRun.targetId, 'generic_micropython');
    });
});

describe('copyCollectionVerifiedRun', () => {
    it('returns null for an absent record', () => {
        assert.equal(copyCollectionVerifiedRun(null), null);
    });

    it('copies the record and its package list', () => {
        const record = createRecord();
        const copy = copyCollectionVerifiedRun(record);

        assert.deepEqual(copy, record);
        assert.notEqual(copy, record);

        copy.packages.push({ id: 'extra', version: null });
        assert.equal(record.packages.length, 2);
    });
});

describe('collectVerifiedNodeTypeIds', () => {
    it('collects distinct non-blank type ids and skips what it cannot read', () => {
        const graphs = [
            {
                getNodes: () => [
                    { getType: () => 'led.led-neopixel-output' },
                    { getType: () => '   ' },
                    { getType: () => 'led.led-neopixel-output' },
                ],
            },
            { getNodes: () => [{}, { getType: () => 'mqtt.publish' }, { getType: () => 42 }] },
            { nodes: [] },
            null,
        ];

        assert.deepEqual(collectVerifiedNodeTypeIds(graphs), [
            'led.led-neopixel-output',
            'mqtt.publish',
        ]);
    });

    it('accepts no graphs at all', () => {
        assert.deepEqual(collectVerifiedNodeTypeIds([]), []);
    });
});

describe('buildCollectionVerifiedRun', () => {
    it('names the used packages and their required closure with loaded versions', () => {
        const record = buildCollectionVerifiedRun(
            buildOptions({
                nodeTypeIds: ['led.led-neopixel-output', 'mqtt.publish'],
            })
        );

        assert.deepEqual(record, {
            verifiedAt: VERIFIED_AT,
            appVersion: APP_VERSION,
            deviceRuntimeId: 'general',
            targetId: 'generic_micropython',
            collectionVersion: '0.0.0',
            packages: [
                { id: 'core', version: '0.46.5' },
                { id: 'led', version: '0.3.1' },
                { id: 'mqtt', version: '0.2.0' },
            ],
        });
    });

    it('records a used package the runtime did not supply with a null version', () => {
        const record = buildCollectionVerifiedRun(
            buildOptions({ nodeTypeIds: ['oled.ssd1306'] })
        );

        assert.deepEqual(record.packages, [{ id: 'oled', version: null }]);
    });

    it('never names a function-graph-managed type as a package', () => {
        const record = buildCollectionVerifiedRun(
            buildOptions({
                nodeTypeIds: [
                    'graph.function.input',
                    'graph.function.output',
                    'function_graph.graph-1',
                    'led.led-neopixel-output',
                ],
            })
        );

        assert.deepEqual(
            record.packages.map((entry) => entry.id),
            ['core', 'led']
        );
        assert.equal(
            record.packages.some((entry) => entry.id.includes('function')),
            false
        );
    });

    it('throws when the app version is blank', () => {
        assert.throws(
            () => buildCollectionVerifiedRun(buildOptions({ appVersion: '   ' })),
            /non-blank appVersion/
        );
    });
});


describe('Collection verified run', () => {
    it('starts without a record and writes null to the stored record', () => {
        const collection = createCollection();

        assert.equal(collection.getVerifiedRun(), null);
        assert.equal(collection.toData().verifiedRun, null);
    });

    it('emits exactly one event carrying the full record', () => {
        const collection = createCollection();
        const received = captureVerifiedRunEvents(collection);

        collection.setVerifiedRun(createRecord());

        assert.equal(received.length, 1);
        assertAppEventPayloadType(
            received[0],
            'Collection.VerifiedRunChanged.v1',
            'collection verified run test'
        );
        assert.equal(received[0].detail.collectionId, collection.getId());
        assert.deepEqual(received[0].detail.verifiedRun, createRecord());
    });

    it('emits nothing for an equal record', () => {
        const collection = createCollection();
        collection.setVerifiedRun(createRecord());
        const received = captureVerifiedRunEvents(collection);

        collection.setVerifiedRun(createRecord());

        assert.equal(received.length, 0);
    });

    it('emits when the record differs', () => {
        const collection = createCollection();
        collection.setVerifiedRun(createRecord());
        const received = captureVerifiedRunEvents(collection);

        collection.setVerifiedRun(createRecord({ collectionVersion: '2.0.0' }));

        assert.equal(received.length, 1);
        assert.equal(collection.getVerifiedRun().collectionVersion, '2.0.0');
    });

    it('clears the record and emits when cleared', () => {
        const collection = createCollection();
        collection.setVerifiedRun(createRecord());
        const received = captureVerifiedRunEvents(collection);

        collection.setVerifiedRun(null);

        assert.equal(collection.getVerifiedRun(), null);
        assert.equal(collection.toData().verifiedRun, null);
        assert.equal(received.length, 1);
        assert.equal(received[0].detail.verifiedRun, null);
    });

    it('emits nothing when clearing an absent record', () => {
        const collection = createCollection();
        const received = captureVerifiedRunEvents(collection);

        collection.setVerifiedRun(null);

        assert.equal(received.length, 0);
    });

    it('hands out a copy that cannot mutate the stored claim', () => {
        const collection = createCollection();
        collection.setVerifiedRun(createRecord());

        const handedOut = collection.getVerifiedRun();
        handedOut.appVersion = 'tampered';
        handedOut.packages.push({ id: 'tampered', version: '1.0.0' });

        assert.deepEqual(collection.getVerifiedRun(), createRecord());
    });

    it('leaves the version flags untouched when recording and clearing', () => {
        const collection = createCollection();
        const versionBefore = collection.getVersion().toData();

        collection.setVerifiedRun(createRecord());
        assert.equal(collection.getVersion().isDirty(), false);

        collection.setVerifiedRun(null);
        assert.deepEqual(collection.getVersion().toData(), versionBefore);
    });

    it('restores the record through fromData() and clone()', () => {
        const collection = createCollection();
        collection.setVerifiedRun(createRecord());

        assert.deepEqual(Collection.fromData(collection.toData()).getVerifiedRun(), createRecord());
        assert.deepEqual(collection.clone().getVerifiedRun(), createRecord());
    });

    it('takes the record through the constructor option', () => {
        const collection = new Collection({
            id: generateUuidV4(),
            graphs: [{ id: 'graph-1', name: 'Graph 1', nodes: [], connections: [] }],
            verifiedRun: createRecord({ appVersion: `  ${APP_VERSION}  ` }),
        });

        assert.deepEqual(collection.getVerifiedRun(), createRecord());
    });
});


describe('Collection.fromDataWithRepair verified run', () => {
    it('reports nothing for a record that never carried one', () => {
        const collection = createCollection();
        const stored = collection.toData();
        delete stored.verifiedRun;

        const { normalizations, repairs, collection: restored } =
            Collection.fromDataWithRepair(stored);

        assert.deepEqual(normalizations, []);
        assert.deepEqual(repairs, []);
        assert.equal(restored.getVerifiedRun(), null);
    });

    it('reports a dropped record as a normalization, never a repair', () => {
        const collection = createCollection();
        const stored = { ...collection.toData(), verifiedRun: { appVersion: APP_VERSION } };

        const {
            normalizations,
            repairs,
            repairedData,
            collection: restored,
        } = Collection.fromDataWithRepair(stored);

        assert.deepEqual(repairs, []);
        assert.equal(normalizations.length, 1);
        assert.equal(normalizations[0].code, 'verified-run-dropped');
        assert.equal(normalizations[0].field, 'verifiedRun');
        assert.equal(repairedData.verifiedRun, null);
        assert.equal(restored.getVerifiedRun(), null);
    });

    it('reports a tightened record as normalized', () => {
        const collection = createCollection();
        const stored = {
            ...collection.toData(),
            verifiedRun: createRecord({ deviceRuntimeId: '  ' }),
        };

        const {
            normalizations,
            repairs,
            repairedData,
            collection: restored,
        } = Collection.fromDataWithRepair(stored);

        assert.deepEqual(repairs, []);
        assert.equal(normalizations.length, 1);
        assert.equal(normalizations[0].code, 'verified-run-normalized');
        assert.equal(repairedData.verifiedRun.deviceRuntimeId, null);
        assert.deepEqual(restored.getVerifiedRun(), createRecord({ deviceRuntimeId: null }));
    });

    it('leaves an intact record alone', () => {
        const collection = createCollection();
        collection.setVerifiedRun(createRecord());
        const stored = collection.toData();

        const { normalizations, collection: restored } =
            Collection.fromDataWithRepair(stored);

        assert.deepEqual(normalizations, []);
        assert.deepEqual(restored.getVerifiedRun(), createRecord());
    });
});


describe('Collection verified run round trip', () => {
    it('survives an export file and its import', () => {
        const collection = createCollection();
        collection.setVerifiedRun(createRecord());

        const exported = JSON.parse(JSON.stringify(collection.toData()));
        assert.deepEqual(exported.verifiedRun, createRecord());
        assert.deepEqual(Collection.fromData(exported).getVerifiedRun(), createRecord());
    });

    it('keeps the record and drops an unknown key beside it', () => {
        const collection = createCollection();
        collection.setVerifiedRun(createRecord());
        const imported = { ...collection.toData(), legacyRunNote: 'dropped on import' };

        const restored = Collection.fromData(imported);
        const secondExport = restored.toData();

        assert.deepEqual(restored.getVerifiedRun(), createRecord());
        assert.equal(Object.hasOwn(secondExport, 'legacyRunNote'), false);
        assert.deepEqual(secondExport.verifiedRun, createRecord());
    });

    it('writes an explicit null for a collection without a record', () => {
        const exported = writeAndReadCollection(createCollection());
        assert.equal(Object.hasOwn(exported, 'verifiedRun'), true);
        assert.equal(exported.verifiedRun, null);
    });
});

/**
 * Write a collection's stored document to JSON text and read it back.
 * @param {Collection} collection The collection to export.
 * @returns {object} The document as a reader receives it.
 */
function writeAndReadCollection(collection) {
    return JSON.parse(JSON.stringify(collection.toData()));
}

