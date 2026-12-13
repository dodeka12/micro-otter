// Copyright (c) 2026 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * @file The persisted node record `NodeData.toData()` writes.
 *
 * Pins the nine-key shape (Locked Decision 2): identity, the name the user typed, geometry,
 * collapse state and the two value maps, always in the same order. The definition snapshot stays
 * in memory only, which `toInternalData()` covers for the in-memory copy paths.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import NodeData from '../../src/micro_otter/nodes/html/js/data/node-data.js';

const PERSISTED_KEYS = [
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

const DEFINITION_KEYS = [
    'typeName',
    'title',
    'icon',
    'color',
    'height',
    'inputs',
    'outputs',
    'controls',
];

describe('NodeData persisted shape', () => {
    it('writes exactly the nine persisted keys, in the documented order', () => {
        const node = new NodeData({ id: 'node-1', type: 'core.constant' });

        assert.deepEqual(Object.keys(node.toData()), PERSISTED_KEYS);
    });

    it('round-trips the authored state through a document', () => {
        const node = new NodeData({
            id: 'node-1',
            type: 'core.constant',
            userName: { en: 'My Constant' },
            x: 120,
            y: 240,
            width: 260,
            collapsed: true,
            controlValues: { value: 7 },
            inputDefaults: { in0: 3 },
        });

        const restored = NodeData.fromData(JSON.parse(JSON.stringify(node.toData())));

        assert.deepEqual(restored.toData(), node.toData());
        assert.equal(restored.getUserName(), 'My Constant');
        assert.equal(restored.x, 120);
        assert.equal(restored.y, 240);
        assert.equal(restored.width, 260);
        assert.equal(restored.collapsed, true);
        assert.deepEqual(restored.controlValues, { value: 7 });
        assert.deepEqual(restored.inputDefaults, { in0: 3 });
    });

    it('keeps the definition snapshot out of the record and in the in-memory copy', () => {
        const node = new NodeData({
            id: 'node-1',
            type: 'core.constant',
            typeName: { en: 'Constant' },
            icon: 'mdi:alpha-c-box',
            color: '#abcdef',
            height: 140,
            inputs: [{ id: 'in0', name: { en: 'Value' }, allowedTypes: ['float'] }],
            outputs: [{ id: 'out0', name: { en: 'Value' }, outputType: 'float' }],
            controls: [{ id: 'value', type: 'number', label: { en: 'Value' } }],
        });

        const stored = node.toData();
        const internal = node.toInternalData();

        DEFINITION_KEYS.forEach((key) => {
            assert.equal(Object.hasOwn(stored, key), false, `stored record leaked '${key}'`);
        });

        assert.deepEqual(internal.typeName, { en: 'Constant' });
        assert.equal(internal.icon, 'mdi:alpha-c-box');
        assert.equal(internal.color, '#abcdef');
        assert.equal(internal.height, 140);
        assert.equal(internal.inputs.length, 1);
        assert.equal(internal.inputs[0].id, 'in0');
        assert.deepEqual(internal.inputs[0].allowedTypes, ['float']);
        assert.equal(internal.outputs.length, 1);
        assert.equal(internal.outputs[0].id, 'out0');
        assert.equal(internal.outputs[0].outputType, 'float');
        assert.equal(internal.controls.length, 1);
        assert.equal(internal.controls[0].id, 'value');
    });

    it('writes plain data, so a JSON round trip is a deep copy', () => {
        const node = new NodeData({
            id: 'node-1',
            type: 'core.constant',
            controlValues: { mode: ['auto', 'manual'], value: 7 },
            inputDefaults: { in0: { nested: true } },
        });

        const stored = node.toData();

        assert.deepEqual(JSON.parse(JSON.stringify(stored)), stored);
    });
});
