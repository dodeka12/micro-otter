// Copyright (c) 2026 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * @file Reader tolerance for both node shapes.
 *
 * A record written by an earlier build carries the full definition snapshot, a record written
 * now carries nine keys. Both have to construct a node that holds the same user data, which is
 * what keeps every stored and exported collection loadable (Locked Decision 4).
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import NodeData from '../../src/micro_otter/nodes/html/js/data/node-data.js';

/**
 * A node record in the shape an earlier build wrote: the definition snapshot plus the
 * user-authored fields.
 * @returns {object} Legacy node record.
 */
function createLegacyRecord() {
    return {
        id: 'node-1',
        type: 'core.constant',
        typeName: { en: 'Constant', de: 'Konstante' },
        userName: { en: 'My Constant' },
        title: 'My Constant',
        icon: 'mdi:alpha-c-box',
        color: '#abcdef',
        x: 12,
        y: 34,
        width: 200,
        height: 140,
        inputs: [{ id: 'in0', name: { en: 'Value' }, allowedTypes: ['float'] }],
        outputs: [{ id: 'out0', name: { en: 'Value' }, outputType: 'float' }],
        controls: [{ id: 'value', type: 'number', label: { en: 'Value' }, default: 1 }],
        controlValues: { value: 5 },
        inputDefaults: { in0: 2 },
        collapsed: true,
    };
}

describe('NodeData reader tolerance', () => {
    it('keeps every definition block of a legacy record', () => {
        const node = NodeData.fromData(createLegacyRecord());

        assert.deepEqual(node.typeName, { en: 'Constant', de: 'Konstante' });
        assert.equal(node.icon, 'mdi:alpha-c-box');
        assert.equal(node.color, '#abcdef');
        assert.equal(node.height, 140);
        assert.equal(node.inputs.length, 1);
        assert.equal(node.outputs.length, 1);
        assert.equal(node.controls.length, 1);
        assert.equal(node.getDisplayName(), 'My Constant');
    });

    it('constructs a nine-key record with empty connector and control lists', () => {
        const node = NodeData.fromData({
            id: 'node-1',
            type: 'core.constant',
            userName: null,
            x: 12,
            y: 34,
            width: 200,
            collapsed: false,
            controlValues: {},
            inputDefaults: {},
        });

        assert.deepEqual(node.inputs, []);
        assert.deepEqual(node.outputs, []);
        assert.deepEqual(node.controls, []);
        assert.deepEqual(node.typeName, { en: 'core.constant' });
        assert.equal(node.getDisplayName(), 'core.constant');
        // The presentation falls back to the model defaults until hydration runs.
        assert.equal(node.color, '#5b7fc7');
        assert.equal(node.height, 90);
        assert.equal(node.x, 12);
        assert.equal(node.y, 34);
        assert.equal(node.width, 200);
    });

    it('reads an empty and a missing control map as an empty map', () => {
        const empty = NodeData.fromData({
            id: 'node-1',
            type: 'core.constant',
            controlValues: {},
        });
        const missing = NodeData.fromData({ id: 'node-1', type: 'core.constant' });

        assert.deepEqual(empty.controlValues, {});
        assert.deepEqual(missing.controlValues, {});
        assert.deepEqual(empty.inputDefaults, {});
        assert.deepEqual(missing.inputDefaults, {});
    });

    it('treats an explicit null user name like an absent one', () => {
        const explicitNull = NodeData.fromData({
            id: 'node-1',
            type: 'core.constant',
            typeName: { en: 'Constant' },
            userName: null,
        });
        const absent = NodeData.fromData({
            id: 'node-1',
            type: 'core.constant',
            typeName: { en: 'Constant' },
        });

        assert.equal(explicitNull.getUserNames(), null);
        assert.equal(absent.getUserNames(), null);
        assert.equal(explicitNull.getDisplayName(), 'Constant');
        assert.equal(absent.getDisplayName(), 'Constant');
        assert.deepEqual(explicitNull.toData(), absent.toData());
    });
});
