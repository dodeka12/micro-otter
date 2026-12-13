// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * @file Tests for the pin-slot derivation: row order, slot selection, optional slots, stale and
 * missing pins, unknown node types, note keying by graph and node, localisation and purity. Every
 * input is a plain object, so the derivation is exercised without a runtime and without a DOM.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { WIRING_SCHEMA_VERSION } from '../../src/micro_otter/nodes/html/js/data/collection-wiring.js';
import {
    TARGET_PINS_DYNAMIC_SOURCE,
    deriveWiringPins,
    isPinPickerControl,
} from '../../src/micro_otter/nodes/html/js/data/wiring-pin-derivation.js';

/**
 * Build a pin-picker control.
 * @param {string} id Control id.
 * @param {string} capabilityKey Capability the picker lists pins for.
 * @param {{ allowNone?: boolean, label?: unknown, description?: unknown }} [options] Extra fields.
 * @returns {object} A dropdown control carrying `dynamicOptions`.
 */
function pinControl(id, capabilityKey, options = {}) {
    return {
        id,
        type: 'dropdown',
        label: options.label ?? id,
        description: options.description ?? '',
        dynamicOptions: {
            source: TARGET_PINS_DYNAMIC_SOURCE,
            capabilityKey,
            allowNone: options.allowNone === true,
        },
    };
}

/**
 * Build a node.
 * @param {string} id Node id.
 * @param {string} type Node type id.
 * @param {Record<string, unknown>} [controlValues] Stored control values.
 * @param {unknown} [displayName] Display name or locale map.
 * @returns {object} A structural node.
 */
function node(id, type, controlValues = {}, displayName = id) {
    return {
        getId: () => id,
        type,
        controlValues,
        getDisplayName: (locale = 'en') =>
            displayName && typeof displayName === 'object'
                ? displayName[locale] || displayName.en || ''
                : displayName,
    };
}

/**
 * Build a graph.
 * @param {string} id Graph id.
 * @param {string} name Graph name.
 * @param {object[]} nodes Nodes in draw order.
 * @returns {object} A structural graph.
 */
function graph(id, name, nodes) {
    return { getId: () => id, getName: () => name, getNodes: () => nodes };
}

/**
 * Build a collection.
 * @param {{ graphs: object[], notes?: Record<string, Record<string, string>>,
 *     targetId?: string | null }} options Collection fields.
 * @returns {object} A structural collection whose `getWiring()` returns a copy.
 */
function collection({ graphs, notes = {}, targetId = 'esp32-devkit' }) {
    const wiring = {
        version: WIRING_SCHEMA_VERSION,
        notes: JSON.parse(JSON.stringify(notes)),
    };
    return {
        getGraphArray: () => graphs,
        getTargetId: () => targetId,
        getWiring: () => JSON.parse(JSON.stringify(wiring)),
    };
}

/**
 * Build a node-type lookup over a map.
 * @param {Record<string, object>} map Node types keyed by type id.
 * @returns {(typeId: string) => object | null} The lookup.
 */
function nodeTypes(map) {
    return (typeId) => map[typeId] || null;
}

/**
 * Build a device target with a pin table.
 * @param {Record<number, { label: string, capabilities: string[] }>} pins Pin table.
 * @returns {object} A structural device target.
 */
function target(pins) {
    return {
        getPinCapability: (pin) => (pins[pin] ? { label: pins[pin].label } : null),
        hasPinCapability: (pin, capability) =>
            Boolean(pins[pin] && pins[pin].capabilities.includes(capability)),
    };
}

const TARGET_PINS = {
    2: { label: 'GPIO2', capabilities: ['digitalOutput', 'pwm'] },
    4: { label: 'GPIO4', capabilities: ['digitalOutput', 'pwm'] },
    5: { label: 'GPIO5', capabilities: ['digitalOutput'] },
};
describe('deriveWiringPins row order', () => {
    it('follows graph order, then node order, then control order', () => {
        const types = {
            'stdmo.led': { controls: [pinControl('pinId', 'digitalOutput')] },
            'stdmo.servo': {
                controls: [
                    pinControl('pinId', 'pwm'),
                    { id: 'angle', type: 'number', label: 'Angle' },
                    pinControl('enablePin', 'digitalOutput', { allowNone: true }),
                ],
            },
        };
        const graphs = [
            graph('graph-1', 'Init', [
                node('led-1', 'stdmo.led', { pinId: 2 }),
                node('servo-1', 'stdmo.servo', { pinId: 4 }),
            ]),
            graph('graph-2', 'Loop', [node('led-2', 'stdmo.led', { pinId: 5 })]),
        ];

        const { rows, skippedNodes } = deriveWiringPins({
            collection: collection({ graphs }),
            getNodeType: nodeTypes(types),
            getDeviceTarget: () => target(TARGET_PINS),
        });

        assert.equal(skippedNodes, 0);
        assert.deepEqual(
            rows.map((row) => row.graphId),
            ['graph-1', 'graph-1', 'graph-1', 'graph-2']
        );
        assert.deepEqual(
            rows.map((row) => row.nodeId),
            ['led-1', 'servo-1', 'servo-1', 'led-2']
        );
        assert.deepEqual(
            rows.map((row) => row.controlId),
            ['pinId', 'pinId', 'enablePin', 'pinId']
        );
        assert.deepEqual(
            rows.map((row) => row.graphName),
            ['Init', 'Init', 'Init', 'Loop']
        );
    });

    it('builds every row field in the documented order', () => {
        const types = {
            'stdmo.led': {
                controls: [pinControl('pinId', 'digitalOutput', { label: 'LED Pin' })],
            },
        };
        const graphs = [graph('graph-1', 'Init', [node('led-1', 'stdmo.led', { pinId: 2 })])];

        const { rows } = deriveWiringPins({
            collection: collection({
                graphs,
                notes: { 'graph-1/led-1': { pinId: 'bench LED' } },
            }),
            getNodeType: nodeTypes(types),
            getDeviceTarget: () => target(TARGET_PINS),
        });

        assert.deepEqual(Object.keys(rows[0]), [
            'graphId',
            'graphName',
            'nodeId',
            'nodeName',
            'nodeTypeId',
            'controlId',
            'slotLabel',
            'slotDescription',
            'capability',
            'optional',
            'pin',
            'pinLabel',
            'pinAvailable',
            'note',
        ]);
        assert.equal(rows[0].pin, 2);
        assert.equal(rows[0].pinLabel, 'GPIO2');
        assert.equal(rows[0].note, 'bench LED');
    });
});



describe('deriveWiringPins slot selection', () => {
    it('takes pin pickers and ignores every other control', () => {
        const types = {
            'stdmo.mixed': {
                controls: [
                    pinControl('pinId', 'digitalOutput'),
                    { id: 'height', type: 'number', label: 'Height', default: 0 },
                    {
                        id: 'mode',
                        type: 'dropdown',
                        label: 'Mode',
                        dynamicOptions: { source: 'availabilityRefs' },
                    },
                    {
                        id: 'nameless',
                        type: 'dropdown',
                        label: 'Broken picker',
                        dynamicOptions: { source: TARGET_PINS_DYNAMIC_SOURCE },
                    },
                ],
            },
        };
        const graphs = [graph('graph-1', 'Init', [node('mixed-1', 'stdmo.mixed', {})])];

        const { rows } = deriveWiringPins({
            collection: collection({ graphs }),
            getNodeType: nodeTypes(types),
            getDeviceTarget: () => target(TARGET_PINS),
        });

        assert.deepEqual(
            rows.map((row) => row.controlId),
            ['pinId']
        );
    });

    it('classifies controls through isPinPickerControl', () => {
        assert.equal(isPinPickerControl(pinControl('pinId', 'pwm')), true);
        assert.equal(isPinPickerControl({ id: 'pinId' }), false);
        assert.equal(
            isPinPickerControl({
                id: 'pinId',
                dynamicOptions: { source: TARGET_PINS_DYNAMIC_SOURCE, capabilityKey: '  ' },
            }),
            false
        );
        assert.equal(isPinPickerControl(null), false);
        assert.equal(isPinPickerControl('pinId'), false);
    });

    it('reads a pin stored as a numeric string and ignores a blank one', () => {
        const types = {
            'stdmo.led': { controls: [pinControl('pinId', 'digitalOutput')] },
        };
        const graphs = [
            graph('graph-1', 'Init', [
                node('led-1', 'stdmo.led', { pinId: '4' }),
                node('led-2', 'stdmo.led', { pinId: '  ' }),
                node('led-3', 'stdmo.led', { pinId: 'not-a-pin' }),
            ]),
        ];

        const { rows } = deriveWiringPins({
            collection: collection({ graphs }),
            getNodeType: nodeTypes(types),
            getDeviceTarget: () => target(TARGET_PINS),
        });

        assert.deepEqual(
            rows.map((row) => row.pin),
            [4, null, null]
        );
        assert.deepEqual(
            rows.map((row) => row.pinLabel),
            ['GPIO4', '', '']
        );
    });
});

describe('deriveWiringPins optional slots', () => {
    it('marks an allowNone slot optional and reports a missing pin as null', () => {
        const types = {
            'stdmo.audio': {
                controls: [pinControl('sdPin', 'digitalOutput', { allowNone: true, label: 'SD Pin' })],
            },
        };
        const graphs = [
            graph('graph-1', 'Init', [
                node('audio-1', 'stdmo.audio', { sdPin: false }),
                node('audio-2', 'stdmo.audio', {}),
                node('audio-3', 'stdmo.audio', { sdPin: 5 }),
            ]),
        ];

        const { rows } = deriveWiringPins({
            collection: collection({ graphs }),
            getNodeType: nodeTypes(types),
            getDeviceTarget: () => target(TARGET_PINS),
        });

        assert.deepEqual(
            rows.map((row) => row.optional),
            [true, true, true]
        );
        assert.deepEqual(
            rows.map((row) => row.pin),
            [null, null, 5]
        );
        assert.deepEqual(
            rows.map((row) => row.capability),
            ['digitalOutput', 'digitalOutput', 'digitalOutput']
        );
        assert.deepEqual(
            rows.map((row) => row.slotLabel),
            ['SD Pin', 'SD Pin', 'SD Pin']
        );
    });
});

describe('deriveWiringPins pin availability', () => {
    it('keeps a stale pin, flags it unavailable and keeps its note', () => {
        const types = {
            'stdmo.led': { controls: [pinControl('pinId', 'pwm', { label: 'PWM Pin' })] },
        };
        const graphs = [graph('graph-1', 'Init', [node('led-1', 'stdmo.led', { pinId: 5 })])];

        const { rows } = deriveWiringPins({
            collection: collection({
                graphs,
                notes: { 'graph-1/led-1': { pinId: 'soldered to the buzzer' } },
            }),
            getNodeType: nodeTypes(types),
            getDeviceTarget: () => target(TARGET_PINS),
        });

        assert.equal(rows[0].pin, 5);
        assert.equal(rows[0].pinLabel, 'GPIO5');
        assert.equal(rows[0].pinAvailable, false);
        assert.equal(rows[0].note, 'soldered to the buzzer');
    });

    it('reports every row as available when no target is loaded', () => {
        const types = {
            'stdmo.led': { controls: [pinControl('pinId', 'digitalOutput')] },
        };
        const graphs = [
            graph('graph-1', 'Init', [node('led-1', 'stdmo.led', { pinId: 99 })]),
            graph('graph-2', 'Loop', [node('led-2', 'stdmo.led', {})]),
        ];

        const { rows } = deriveWiringPins({
            collection: collection({ graphs, targetId: null }),
            getNodeType: nodeTypes(types),
            getDeviceTarget: () => null,
        });

        assert.equal(rows.length, 2);
        assert.deepEqual(
            rows.map((row) => row.pinLabel),
            ['', '']
        );
        assert.deepEqual(
            rows.map((row) => row.pinAvailable),
            [true, true]
        );
        assert.deepEqual(
            rows.map((row) => row.pin),
            [99, null]
        );
    });

    it('passes the collection target id to the target lookup', () => {
        const seen = [];
        const types = {
            'stdmo.led': { controls: [pinControl('pinId', 'digitalOutput')] },
        };
        const graphs = [graph('graph-1', 'Init', [node('led-1', 'stdmo.led', { pinId: 2 })])];

        deriveWiringPins({
            collection: collection({ graphs, targetId: 'esp32-s3' }),
            getNodeType: nodeTypes(types),
            getDeviceTarget: (targetId) => {
                seen.push(targetId);
                return target(TARGET_PINS);
            },
        });

        assert.deepEqual(seen, ['esp32-s3']);
    });
});

describe('deriveWiringPins unknown node types', () => {
    it('counts a node whose type is unknown and renders no row for it', () => {
        const types = {
            'stdmo.led': { controls: [pinControl('pinId', 'digitalOutput')] },
        };
        const graphs = [
            graph('graph-1', 'Init', [
                node('led-1', 'stdmo.led', { pinId: 2 }),
                node('ghost-1', 'missing.package', { pinId: 4 }),
                node('ghost-2', '', { pinId: 4 }),
            ]),
        ];

        const { rows, skippedNodes } = deriveWiringPins({
            collection: collection({ graphs }),
            getNodeType: nodeTypes(types),
            getDeviceTarget: () => target(TARGET_PINS),
        });

        assert.equal(skippedNodes, 2);
        assert.deepEqual(
            rows.map((row) => row.nodeId),
            ['led-1']
        );
    });

    it('derives no pin for a placeholder, even when a pin is still stored on it', () => {
        const types = {
            'stdmo.led': { controls: [pinControl('pinId', 'digitalOutput')] },
        };
        // A placeholder keeps its stored control values, so the picker control it once had may
        // still look like a slot. Only a resolved type may contribute rows.
        const flagged = node('ghost-1', 'hello.pin', { pinId: 4 });
        flagged.definitionMissing = true;
        const flaggedThroughModel = {
            ...node('ghost-2', 'hello.pin', { pinId: 5 }),
            isDefinitionMissing: () => true,
        };
        const graphs = [
            graph('graph-1', 'Init', [
                node('led-1', 'stdmo.led', { pinId: 2 }),
                flagged,
                flaggedThroughModel,
            ]),
        ];

        const { rows, skippedNodes } = deriveWiringPins({
            collection: collection({ graphs }),
            getNodeType: nodeTypes(types),
            getDeviceTarget: () => target(TARGET_PINS),
        });

        assert.equal(skippedNodes, 2);
        assert.deepEqual(
            rows.map((row) => row.nodeId),
            ['led-1']
        );
    });

    it('returns an empty result when the collection is missing', () => {
        assert.deepEqual(deriveWiringPins({ collection: null }), { rows: [], skippedNodes: 0 });
        assert.deepEqual(deriveWiringPins({}), { rows: [], skippedNodes: 0 });
    });
});



describe('deriveWiringPins notes', () => {
    it('puts a note on its own row only and keys it by graph and node', () => {
        const types = {
            'stdmo.led': {
                controls: [pinControl('pinId', 'digitalOutput'), pinControl('extraPin', 'pwm')],
            },
        };
        const graphs = [
            graph('graph-1', 'Init', [node('led-1', 'stdmo.led', { pinId: 2, extraPin: 4 })]),
            graph('graph-2', 'Loop', [node('led-1', 'stdmo.led', { pinId: 5 })]),
        ];
        const notes = {
            'graph-1/led-1': { pinId: 'bench LED' },
            'graph-2/led-1': { pinId: 'spare' },
            'graph-1/vanished': { pinId: 'kept, not shown' },
        };

        const { rows } = deriveWiringPins({
            collection: collection({ graphs, notes }),
            getNodeType: nodeTypes(types),
            getDeviceTarget: () => target(TARGET_PINS),
        });

        assert.deepEqual(
            rows.map((row) => `${row.graphId}/${row.nodeId}:${row.controlId}=${row.note}`),
            [
                'graph-1/led-1:pinId=bench LED',
                'graph-1/led-1:extraPin=',
                'graph-2/led-1:pinId=spare',
                'graph-2/led-1:extraPin=',
            ]
        );
    });

    it('does not leak a note from the same node id in another graph', () => {
        const types = {
            'stdmo.led': { controls: [pinControl('pinId', 'digitalOutput')] },
        };
        const graphs = [graph('graph-2', 'Loop', [node('led-1', 'stdmo.led', { pinId: 5 })])];

        const { rows } = deriveWiringPins({
            collection: collection({
                graphs,
                notes: { 'graph-1/led-1': { pinId: 'belongs to graph 1' } },
            }),
            getNodeType: nodeTypes(types),
            getDeviceTarget: () => target(TARGET_PINS),
        });

        assert.equal(rows[0].note, '');
    });
});

describe('deriveWiringPins names and locale', () => {
    it('localises control labels and asks the node for the locale name', () => {
        const seenLocales = [];
        const types = {
            'stdmo.led': {
                controls: [
                    pinControl('pinId', 'digitalOutput', {
                        label: { en: 'LED Pin', de: 'LED-Anschluss' },
                        description: { en: 'Pin the LED is on', de: 'Pin der LED' },
                    }),
                ],
            },
        };
        const nodeWithName = node('led-1', 'stdmo.led', { pinId: 2 });
        nodeWithName.getDisplayName = (locale) => {
            seenLocales.push(locale);
            return locale === 'de' ? 'Meine LED' : 'My LED';
        };
        const graphs = [graph('graph-1', 'Init', [nodeWithName])];

        const { rows } = deriveWiringPins({
            collection: collection({ graphs }),
            getNodeType: nodeTypes(types),
            getDeviceTarget: () => target(TARGET_PINS),
            locale: 'de',
        });

        assert.deepEqual(seenLocales, ['de']);
        assert.equal(rows[0].slotLabel, 'LED-Anschluss');
        assert.equal(rows[0].slotDescription, 'Pin der LED');
        assert.equal(rows[0].nodeName, 'Meine LED');
        assert.equal(rows[0].nodeTypeId, 'stdmo.led');
    });

    it('falls back to English when no locale is given', () => {
        const types = {
            'stdmo.led': {
                controls: [pinControl('pinId', 'digitalOutput', { label: { en: 'LED Pin' } })],
            },
        };
        const graphs = [graph('graph-1', 'Init', [node('led-1', 'stdmo.led', { pinId: 2 })])];

        const { rows } = deriveWiringPins({
            collection: collection({ graphs }),
            getNodeType: nodeTypes(types),
            getDeviceTarget: () => target(TARGET_PINS),
        });

        assert.equal(rows[0].slotLabel, 'LED Pin');
        assert.equal(rows[0].slotDescription, '');
    });
});

describe('deriveWiringPins purity', () => {
    it('returns equal results for two calls and never mutates the collection', () => {
        const types = {
            'stdmo.led': { controls: [pinControl('pinId', 'digitalOutput')] },
        };
        const notes = { 'graph-1/led-1': { pinId: 'bench LED' } };
        const graphs = [graph('graph-1', 'Init', [node('led-1', 'stdmo.led', { pinId: 2 })])];
        const wiringSource = collection({ graphs, notes });
        const before = JSON.stringify(wiringSource.getWiring());

        const first = deriveWiringPins({
            collection: wiringSource,
            getNodeType: nodeTypes(types),
            getDeviceTarget: () => target(TARGET_PINS),
        });
        const second = deriveWiringPins({
            collection: wiringSource,
            getNodeType: nodeTypes(types),
            getDeviceTarget: () => target(TARGET_PINS),
        });

        assert.deepEqual(first, second);
        assert.notEqual(first.rows, second.rows);
        assert.equal(JSON.stringify(wiringSource.getWiring()), before);
        assert.deepEqual(notes, { 'graph-1/led-1': { pinId: 'bench LED' } });
    });

    it('tolerates structural inputs without the optional methods', () => {
        const bare = deriveWiringPins({
            collection: { getGraphArray: () => [{ getNodes: () => [{}] }] },
            getNodeType: () => ({ controls: [] }),
        });

        assert.deepEqual(bare, { rows: [], skippedNodes: 1 });
    });
});

